/** Kacheln mit beschränkter Parallelität laden und GeoTIFF-Werte ins Modellraster übertragen. */
import { REQUEST_RETRIES, RETRY_BASE_MS, els, TILE_CONCURRENCY } from '../basis/kontext.mjs';
import { worldToGridFraction, gridPointWorld } from '../koordinaten/modell.mjs';
import { debug } from '../status/anzeige.mjs';

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
export async function fetchWithRetry(url, options = {}, retries = REQUEST_RETRIES) {
  let lastErr;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const r = await fetch(url, options);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r;
    } catch (err) {
      lastErr = err;
      if (attempt + 1 < retries) await sleep(RETRY_BASE_MS * 2 ** attempt);
    }
  }
  throw lastErr || new Error('Download fehlgeschlagen');
}
export function outputGrid(d) {
  const maxN = Number(els.gridSize.value);
  let cols, rows;
  if (d.groundW >= d.groundH) {
    cols = maxN;
    rows = Math.max(2, Math.round((maxN * d.groundH) / d.groundW));
  } else {
    rows = maxN;
    cols = Math.max(2, Math.round((maxN * d.groundW) / d.groundH));
  }
  return {
    cols,
    rows,
    values: new Float32Array(cols * rows).fill(NaN),
    sums: new Float64Array(cols * rows),
    counts: new Uint16Array(cols * rows)
  };
}
export function indexRangeForTile(tileBox, d, grid) {
  const overlap = {
    minX: Math.max(tileBox[0], d.minX),
    minY: Math.max(tileBox[1], d.minY),
    maxX: Math.min(tileBox[2], d.maxX),
    maxY: Math.min(tileBox[3], d.maxY)
  };
  if (overlap.maxX <= overlap.minX || overlap.maxY <= overlap.minY) return null;
  const pts = [
    [overlap.minX, overlap.minY],
    [overlap.maxX, overlap.minY],
    [overlap.maxX, overlap.maxY],
    [overlap.minX, overlap.maxY]
  ].map(([x, y]) => worldToGridFraction(d, grid, x, y));
  let c0 = Math.floor(Math.min(...pts.map((p) => p.cf))) - 2;
  let c1 = Math.ceil(Math.max(...pts.map((p) => p.cf))) + 2;
  let r0 = Math.floor(Math.min(...pts.map((p) => p.rf))) - 2;
  let r1 = Math.ceil(Math.max(...pts.map((p) => p.rf))) + 2;
  if (c1 < 0 || c0 > grid.cols - 1 || r1 < 0 || r0 > grid.rows - 1) return null;
  c0 = Math.max(0, c0);
  c1 = Math.min(grid.cols - 1, c1);
  r0 = Math.max(0, r0);
  r1 = Math.min(grid.rows - 1, r1);
  return {
    c0,
    c1,
    r0,
    r1
  };
}
export async function sampleTile(url, d, grid, resolution = 2, options = {}) {
  const { onlyMissing = false, forceRange = false } = options;
  let tiff;
  // 2 m COGs are small enough to download completely. 0.5 m COGs continue
  // to use HTTP range access so a large landscape remains practical.
  if (resolution >= 2 && !forceRange) {
    const response = await fetchWithRetry(url, {
      cache: 'force-cache'
    });
    const buffer = await response.arrayBuffer();
    tiff = await GeoTIFF.fromArrayBuffer(buffer);
  } else {
    let lastErr;
    for (let attempt = 0; attempt < REQUEST_RETRIES; attempt++) {
      try {
        tiff = await GeoTIFF.fromUrl(url, {
          allowFullFile: false,
          cacheSize: 64 * 1024 * 1024
        });
        break;
      } catch (err) {
        lastErr = err;
        if (attempt + 1 < REQUEST_RETRIES) await sleep(RETRY_BASE_MS * 2 ** attempt);
      }
    }
    if (!tiff) {
      // v9.3: Ein gescheiterter HTTP-Range-Zugriff bedeutet NICHT, dass die
      // hochaufgelöste Kachel fehlt. Dieselbe 0.5-m-GeoTIFF-Datei wird als
      // vollständige Datei geladen, bevor irgendein Datenfallback erlaubt ist.
      try {
        const response = await fetchWithRetry(
          url,
          {
            cache: 'no-cache'
          },
          Math.max(REQUEST_RETRIES, 4)
        );
        const buffer = await response.arrayBuffer();
        tiff = await GeoTIFF.fromArrayBuffer(buffer);
        debug(
          '0.5-m-Kachel: Range-Zugriff fehlgeschlagen, Voll-Download derselben GeoTIFF-Datei erfolgreich.'
        );
      } catch (fullErr) {
        throw (
          fullErr ||
          lastErr ||
          new Error('GeoTIFF konnte weder per Range noch vollständig geladen werden')
        );
      }
    }
  }
  try {
    const image = await tiff.getImage();
    const box = image.getBoundingBox(); // pixel-edge bbox [minX,minY,maxX,maxY]
    const ir = indexRangeForTile(box, d, grid);
    if (!ir) return 0;
    const imgW = image.getWidth(),
      imgH = image.getHeight();
    const resX = (box[2] - box[0]) / imgW;
    const resY = (box[3] - box[1]) / imgH;

    // Read native pixels around the required output points. Do NOT ask
    // GeoTIFF.js to resize every tile independently: independent resize grids
    // are the main cause of visible 1-km seams in the final terrain.
    const subsetCorners = [
      gridPointWorld(d, grid, ir.c0, ir.r0),
      gridPointWorld(d, grid, ir.c1, ir.r0),
      gridPointWorld(d, grid, ir.c1, ir.r1),
      gridPointWorld(d, grid, ir.c0, ir.r1)
    ];
    const xMin = Math.min(...subsetCorners.map((p) => p.x));
    const xMax = Math.max(...subsetCorners.map((p) => p.x));
    const yMin = Math.min(...subsetCorners.map((p) => p.y));
    const yMax = Math.max(...subsetCorners.map((p) => p.y));

    // Pixel centres are half a pixel inside the bounding box. Keep a small
    // native-pixel halo for bilinear interpolation right across tile edges.
    const px0f = (xMin - box[0]) / resX - 0.5;
    const px1f = (xMax - box[0]) / resX - 0.5;
    const py0f = (box[3] - yMax) / resY - 0.5;
    const py1f = (box[3] - yMin) / resY - 0.5;
    const wx0 = Math.max(0, Math.floor(Math.min(px0f, px1f)) - 2);
    const wx1 = Math.min(imgW, Math.ceil(Math.max(px0f, px1f)) + 3);
    const wy0 = Math.max(0, Math.floor(Math.min(py0f, py1f)) - 2);
    const wy1 = Math.min(imgH, Math.ceil(Math.max(py0f, py1f)) + 3);
    if (wx1 <= wx0 || wy1 <= wy0) return 0;
    const data = await image.readRasters({
      window: [wx0, wy0, wx1, wy1],
      samples: [0],
      interleave: true
    });
    const srcW = wx1 - wx0,
      srcH = wy1 - wy0;
    const noDataRaw = image.getGDALNoData();
    const noData = noDataRaw == null ? null : Number(noDataRaw);
    const valid = (v) =>
      Number.isFinite(v) && !(noData != null && Math.abs(v - noData) < 1e-6) && v >= -1000;
    const at = (x, y) => {
      x = Math.max(0, Math.min(srcW - 1, x));
      y = Math.max(0, Math.min(srcH - 1, y));
      return Number(data[y * srcW + x]);
    };
    const bilinearAtMap = (x, y) => {
      // Convert the exact global LV95 coordinate to native pixel-centre space.
      const px = (x - box[0]) / resX - 0.5 - wx0;
      const py = (box[3] - y) / resY - 0.5 - wy0;
      const x0 = Math.floor(px),
        y0 = Math.floor(py);
      const tx = px - x0,
        ty = py - y0;
      const v00 = at(x0, y0),
        v10 = at(x0 + 1, y0);
      const v01 = at(x0, y0 + 1),
        v11 = at(x0 + 1, y0 + 1);
      if (valid(v00) && valid(v10) && valid(v01) && valid(v11)) {
        const a = v00 * (1 - tx) + v10 * tx;
        const b = v01 * (1 - tx) + v11 * tx;
        return a * (1 - ty) + b * ty;
      }
      // Near a NoData edge use the nearest valid native sample instead of
      // inventing a low value that could create a trench.
      const nearest = [v00, v10, v01, v11].filter(valid);
      return nearest.length ? nearest.reduce((a, b) => a + b, 0) / nearest.length : NaN;
    };
    let written = 0;
    for (let r = ir.r0; r <= ir.r1; r++) {
      for (let c = ir.c0; c <= ir.c1; c++) {
        const pt = gridPointWorld(d, grid, c, r);
        const x = pt.x,
          y = pt.y;
        if (x < box[0] - 1e-6 || x > box[2] + 1e-6 || y < box[1] - 1e-6 || y > box[3] + 1e-6) continue;
        const v = bilinearAtMap(x, y);
        if (!valid(v)) continue;
        const gi = r * grid.cols + c;
        if (onlyMissing && Number.isFinite(grid.values[gi])) continue;
        const wasMissing = grid.counts[gi] === 0;
        grid.sums[gi] += v;
        grid.counts[gi] += 1;
        grid.values[gi] = grid.sums[gi] / grid.counts[gi];
        if (wasMissing) written++;
      }
    }
    return written;
  } finally {
    if (typeof tiff?.close === 'function') tiff.close();
  }
}
export async function loadTilePlan(plan, d, grid) {
  const errors = [];
  const candidate = plan.candidates[0];
  if (!candidate)
    return {
      written: 0,
      candidate: null,
      errors: ['keine Primärquelle']
    };
  // Mehrfach dieselbe Quelle versuchen. Kein Jahrgangs-/Auflösungswechsel nach
  // Netzfehlern. Lieber Generation abbrechen als verschiedene Terrainstände mischen.
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const written = await sampleTile(candidate.asset.href, d, grid, candidate.resolution);
      if (written > 0)
        return {
          written,
          candidate,
          errors
        };
      errors.push(
        `${candidate.item.id} (${candidate.resolution} m), Versuch ${attempt}: kein Überlappungsbereich`
      );
      break;
    } catch (err) {
      errors.push(
        `${candidate.item.id} (${candidate.resolution} m), Versuch ${attempt}: ${err.message}`
      );
      if (attempt < 4) await sleep(650 * attempt);
    }
  }
  return {
    written: 0,
    candidate: null,
    errors
  };
}
export async function loadPlansConcurrent(plans, d, grid, progressCb) {
  let next = 0,
    done = 0,
    totalWritten = 0;
  const failed = [];
  const fallbackUsed = [];
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= plans.length) return;
      const plan = plans[i];
      const result = await loadTilePlan(plan, d, grid);
      totalWritten += result.written;
      if (!result.candidate)
        failed.push({
          plan,
          errors: result.errors
        });
      else if (result.candidate !== plan.candidates[0]) fallbackUsed.push(result.candidate);
      done++;
      progressCb(done, plans.length);
      if (done % 12 === 0) await sleep(0);
    }
  }
  const workers = Array.from(
    {
      length: Math.min(TILE_CONCURRENCY, plans.length)
    },
    () => worker()
  );
  await Promise.all(workers);
  return {
    totalWritten,
    failed,
    fallbackUsed
  };
}
