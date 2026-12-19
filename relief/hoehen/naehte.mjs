/** Kleine Rasterlücken und systematische Höhenunterschiede an Kachelgrenzen behandeln. */
import { worldToGridFraction, gridPointWorld } from '../koordinaten/modell.mjs';

export function fillSmallGaps(grid, passes = 12) {
  const { cols, rows } = grid;
  let src = grid.values;
  let totalChanged = 0;
  for (let pass = 0; pass < passes; pass++) {
    let changed = 0;
    const dst = new Float32Array(src);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (Number.isFinite(src[i])) continue;
        let sum = 0,
          n = 0;
        for (let dr = -1; dr <= 1; dr++)
          for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            const rr = r + dr,
              cc = c + dc;
            if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
            const v = src[rr * cols + cc];
            if (Number.isFinite(v)) {
              sum += v;
              n++;
            }
          }
        if (n >= 4) {
          dst[i] = sum / n;
          changed++;
        }
      }
    src = dst;
    totalChanged += changed;
    if (!changed) break;
  }
  grid.values = src;
  return totalChanged;
}

// Robust post-check for systematic vertical offsets between neighbouring
// 1-km swissALTI³D tiles. This is intentionally NOT a blur: a whole affected
// tile receives one small rigid Z correction derived from both sides of its
// shared seam. True local slope is estimated independently on each side.
export function gridElevationAtWorld(grid, d, x, y) {
  const { cf, rf, lx, ly } = worldToGridFraction(d, grid, x, y);
  if (Math.abs(lx) > d.groundW / 2 + 1e-6 || Math.abs(ly) > d.groundH / 2 + 1e-6) return NaN;
  if (cf < 0 || rf < 0 || cf > grid.cols - 1 || rf > grid.rows - 1) return NaN;
  const c0 = Math.floor(cf),
    r0 = Math.floor(rf);
  const c1 = Math.min(grid.cols - 1, c0 + 1),
    r1 = Math.min(grid.rows - 1, r0 + 1);
  const tx = cf - c0,
    ty = rf - r0;
  const v00 = grid.values[r0 * grid.cols + c0],
    v10 = grid.values[r0 * grid.cols + c1];
  const v01 = grid.values[r1 * grid.cols + c0],
    v11 = grid.values[r1 * grid.cols + c1];
  if (![v00, v10, v01, v11].every(Number.isFinite)) return NaN;
  return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
}
export function robustMedian(values) {
  if (!values.length) return NaN;
  const a = values.slice().sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
export function tileNodeKey(tx, ty) {
  return `${tx},${ty}`;
}
export function estimateTileSeamConstraints(grid, d) {
  const sx = d.groundW / Math.max(1, grid.cols - 1),
    sy = d.groundH / Math.max(1, grid.rows - 1);
  const meshM = Math.max(sx, sy);
  const delta = Math.max(4, Math.min(65, meshM * 2.25));
  const sampleStep = Math.max(65, Math.min(180, delta * 3.0));
  const constraints = [];
  const minTx = Math.floor(d.minX / 1000) - 1,
    maxTx = Math.floor(d.maxX / 1000) + 1;
  const minTy = Math.floor(d.minY / 1000) - 1,
    maxTy = Math.floor(d.maxY / 1000) + 1;
  const accept = (a, b, errs, axis, seamCoord) => {
    if (errs.length < 4) return;
    const med = robustMedian(errs);
    const mad = robustMedian(errs.map((v) => Math.abs(v - med)));
    const abs = Math.abs(med);
    // Below 8 cm is irrelevant for a printed relief. Above 1.75 m is much
    // more likely real terrain / incompatible source and is deliberately not
    // auto-corrected. A coherent seam has low scatter along its shared edge.
    if (abs < 0.08 || abs > 1.75) return;
    if (mad > Math.max(0.22, abs * 0.75)) return;
    constraints.push({
      a,
      b,
      target: -med,
      measured: med,
      mad,
      n: errs.length,
      axis,
      seamCoord,
      weight: errs.length / Math.max(0.06, mad + 0.04)
    });
  };

  // Vertical 1-km seams: left tile -> right tile.
  for (let tx = minTx; tx < maxTx; tx++) {
    const x = (tx + 1) * 1000;
    if (x <= d.minX + 2 * delta || x >= d.maxX - 2 * delta) continue;
    for (let ty = minTy; ty <= maxTy; ty++) {
      const y0 = Math.max(d.minY + 2 * delta, ty * 1000 + 2 * delta);
      const y1 = Math.min(d.maxY - 2 * delta, (ty + 1) * 1000 - 2 * delta);
      if (y1 <= y0) continue;
      const errs = [];
      for (let y = y0; y <= y1 + 1e-6; y += sampleStep) {
        const l1 = gridElevationAtWorld(grid, d, x - delta, y),
          l2 = gridElevationAtWorld(grid, d, x - 2 * delta, y);
        const r1 = gridElevationAtWorld(grid, d, x + delta, y),
          r2 = gridElevationAtWorld(grid, d, x + 2 * delta, y);
        if ([l1, l2, r1, r2].every(Number.isFinite)) errs.push(2 * r1 - r2 - (2 * l1 - l2));
      }
      accept(tileNodeKey(tx, ty), tileNodeKey(tx + 1, ty), errs, 'x', x);
    }
  }
  // Horizontal 1-km seams: lower tile -> upper tile.
  for (let ty = minTy; ty < maxTy; ty++) {
    const y = (ty + 1) * 1000;
    if (y <= d.minY + 2 * delta || y >= d.maxY - 2 * delta) continue;
    for (let tx = minTx; tx <= maxTx; tx++) {
      const x0 = Math.max(d.minX + 2 * delta, tx * 1000 + 2 * delta);
      const x1 = Math.min(d.maxX - 2 * delta, (tx + 1) * 1000 - 2 * delta);
      if (x1 <= x0) continue;
      const errs = [];
      for (let x = x0; x <= x1 + 1e-6; x += sampleStep) {
        const b1 = gridElevationAtWorld(grid, d, x, y - delta),
          b2 = gridElevationAtWorld(grid, d, x, y - 2 * delta);
        const t1 = gridElevationAtWorld(grid, d, x, y + delta),
          t2 = gridElevationAtWorld(grid, d, x, y + 2 * delta);
        if ([b1, b2, t1, t2].every(Number.isFinite)) errs.push(2 * t1 - t2 - (2 * b1 - b2));
      }
      accept(tileNodeKey(tx, ty), tileNodeKey(tx, ty + 1), errs, 'y', y);
    }
  }
  return {
    constraints,
    delta,
    meshM
  };
}
export function solveTileCorrections(constraints, d) {
  if (!constraints.length) return new Map();
  const neighbours = new Map();
  const add = (k, rec) => {
    if (!neighbours.has(k)) neighbours.set(k, []);
    neighbours.get(k).push(rec);
  };
  for (const e of constraints) {
    // c_b - c_a = target
    add(e.a, {
      other: e.b,
      delta: -e.target,
      w: e.weight
    }); // c_a = c_b - target
    add(e.b, {
      other: e.a,
      delta: e.target,
      w: e.weight
    }); // c_b = c_a + target
  }
  const anchor = tileNodeKey(Math.floor(d.centerX / 1000), Math.floor(d.centerY / 1000));
  const corr = new Map([...neighbours.keys()].map((k) => [k, 0]));
  if (!corr.has(anchor)) corr.set(anchor, 0);
  for (let iter = 0; iter < 120; iter++) {
    let maxChange = 0;
    const next = new Map(corr);
    for (const [k, list] of neighbours) {
      if (k === anchor) {
        next.set(k, 0);
        continue;
      }
      let sum = 0,
        ws = 0;
      for (const r of list) {
        if (!corr.has(r.other)) continue;
        sum += (corr.get(r.other) + r.delta) * r.w;
        ws += r.w;
      }
      if (!ws) continue;
      const v = Math.max(-1.75, Math.min(1.75, sum / ws));
      maxChange = Math.max(maxChange, Math.abs(v - (corr.get(k) || 0)));
      next.set(k, v);
    }
    for (const [k, v] of next) corr.set(k, v);
    if (maxChange < 1e-5) break;
  }
  return corr;
}
export function correctionAtWorld(corr, x, y, blendM) {
  const tx = Math.floor(x / 1000),
    ty = Math.floor(y / 1000);
  let base = corr.get(tileNodeKey(tx, ty)) || 0;
  let sum = base,
    w = 1;
  const fx = x - tx * 1000,
    fy = y - ty * 1000;
  const mix = (other, dist) => {
    if (dist >= blendM) return;
    const k = tileNodeKey(other[0], other[1]);
    if (!corr.has(k)) return;
    const a = 0.5 * (1 - dist / blendM); // exactly on seam -> equal 50/50
    sum += (corr.get(k) || 0) * a;
    w += a;
  };
  mix([tx - 1, ty], fx);
  mix([tx + 1, ty], 1000 - fx);
  mix([tx, ty - 1], fy);
  mix([tx, ty + 1], 1000 - fy);
  return sum / w;
}
export function harmonizeSwissAltiTileSeams(grid, d) {
  const est = estimateTileSeamConstraints(grid, d);
  if (!est.constraints.length)
    return {
      corrected: false,
      constraints: 0,
      tiles: 0,
      maxCorrection: 0,
      details: []
    };
  const corr = solveTileCorrections(est.constraints, d);
  const significant = [...corr.entries()].filter(([, v]) => Math.abs(v) >= 0.04);
  if (!significant.length)
    return {
      corrected: false,
      constraints: est.constraints.length,
      tiles: 0,
      maxCorrection: 0,
      details: est.constraints
    };
  const blendM = Math.max(1.0, Math.min(30, est.meshM * 0.85));
  for (let r = 0; r < grid.rows; r++)
    for (let c = 0; c < grid.cols; c++) {
      const i = r * grid.cols + c;
      if (!Number.isFinite(grid.values[i])) continue;
      const pt = gridPointWorld(d, grid, c, r);
      grid.values[i] += correctionAtWorld(corr, pt.x, pt.y, blendM);
    }
  const maxCorrection = Math.max(...significant.map(([, v]) => Math.abs(v)));
  return {
    corrected: true,
    constraints: est.constraints.length,
    tiles: significant.length,
    maxCorrection,
    details: est.constraints
  };
}

// Missing-coverage recovery works in the same 1-km tile index system.
