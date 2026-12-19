/** STAC-Katalog abfragen und pro Kachel die geeigneten Jahrgänge bestimmen. */
import { lonLatFromLv95 } from '../koordinaten/projektion.mjs';
import { STAC_ITEMS, MAX_STAC_PAGES } from '../basis/kontext.mjs';
import { setStatus } from '../status/anzeige.mjs';
import { fetchWithRetry } from './download.mjs';

export function stacBbox(bounds) {
  return [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()]
    .map((v) => v.toFixed(8))
    .join(',');
}

// IMPORTANT: the STL grid is an axis-aligned LV95 rectangle. A Leaflet/WGS84
// rectangle transformed to LV95 is not exactly the same area. Query STAC from
// the actual LV95 model rectangle, otherwise narrow uncovered strips can appear
// at the model edges. Padding is in metres and only affects catalogue discovery.
export function stacBboxForDims(d, paddingM = 100) {
  const corners = [
    [d.minX - paddingM, d.minY - paddingM],
    [d.maxX + paddingM, d.minY - paddingM],
    [d.maxX + paddingM, d.maxY + paddingM],
    [d.minX - paddingM, d.maxY + paddingM]
  ].map(([x, y]) => lonLatFromLv95(x, y));
  const lons = corners.map((p) => p[0]);
  const lats = corners.map((p) => p[1]);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)]
    .map((v) => v.toFixed(8))
    .join(',');
}
export async function fetchStacItemsForBbox(bboxString, itemsUrl = STAC_ITEMS, label = 'STAC-Katalog') {
  let url = `${itemsUrl}?bbox=${encodeURIComponent(bboxString)}&limit=100`;
  const all = [];
  let page = 0;
  while (url && page < MAX_STAC_PAGES) {
    page++;
    setStatus(`${label} abfragen · Seite ${page}`, Math.min(12, page));
    const r = await fetchWithRetry(url, {
      cache: 'no-cache'
    });
    const json = await r.json();
    all.push(...(json.features || []));
    if (all.length > 12000)
      throw new Error('Zu viele STAC-Einträge. Bitte einen kleineren Ausschnitt wählen.');
    const next = (json.links || []).find((l) => l.rel === 'next');
    url = next?.href ? new URL(next.href, itemsUrl).href : null;
  }
  if (page >= MAX_STAC_PAGES && url)
    throw new Error('Sehr grosser Ausschnitt: STAC-Seitenlimit erreicht. Bitte Gebiet verkleinern.');
  return all;
}
export function tileKey(item) {
  const m = String(item.id || '').match(/(\d{4}-\d{4})$/);
  if (m) return m[1];
  const b = item.bbox || [];
  return b.length >= 4 ? b.map((v) => Number(v).toFixed(5)).join('/') : item.id;
}
export function itemYear(item) {
  const dt = item.properties?.datetime || item.properties?.start_datetime || '';
  const y = Number(String(dt).slice(0, 4));
  if (Number.isFinite(y)) return y;
  const m = String(item.id || '').match(/_(\d{4})_/);
  return m ? Number(m[1]) : 0;
}
export function findGeoTiffAsset(item, resolution) {
  const assets = Object.values(item.assets || {});
  const candidates = assets.filter((a) => {
    const href = String(a.href || '');
    const type = String(a.type || '').toLowerCase();
    const gsd = Number(a['eo:gsd']);
    const isTif =
      /\.tiff?(?:$|\?)/i.test(href) || type.includes('geotiff') || type.includes('image/tiff');
    return isTif && Math.abs(gsd - resolution) < 1e-9;
  });
  if (candidates.length) return candidates[0];
  // Fallback for older metadata where eo:gsd may be absent.
  const token = resolution === 0.5 ? '_0.5_' : '_2_';
  return (
    assets.find(
      (a) => /\.tiff?(?:$|\?)/i.test(String(a.href || '')) && String(a.href).includes(token)
    ) || null
  );
}
export function groupTileCandidates(items) {
  const groups = new Map();
  for (const item of items) {
    const key = tileKey(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  for (const arr of groups.values()) arr.sort((a, b) => itemYear(b) - itemYear(a));
  return groups;
}
export function makeTilePlans(items, preferredResolution) {
  const groups = groupTileCandidates(items);
  const fallbackResolution = preferredResolution === 0.5 ? 2 : 0.5;
  const plans = [];
  for (const [key, versions] of groups) {
    // v8.3.8: pro räumlicher Kachel genau EINE deterministische Primärquelle.
    // Niemals wegen eines temporären Downloadfehlers auf einen älteren Jahrgang
    // wechseln: genau dieses Mischen kann rechteckige Kachelunterschiede erzeugen.
    let chosen = null;
    for (const item of versions) {
      const asset = findGeoTiffAsset(item, preferredResolution);
      if (asset) {
        chosen = {
          item,
          asset,
          resolution: preferredResolution
        };
        break;
      }
    }
    // Nur wenn für diese räumliche Kachel die gewünschte Auflösung überhaupt
    // nicht publiziert ist, darf die alternative Auflösung als feste Primärquelle
    // verwendet werden. Auch dann nur der neueste verfügbare Stand.
    if (!chosen) {
      for (const item of versions) {
        const asset = findGeoTiffAsset(item, fallbackResolution);
        if (asset) {
          chosen = {
            item,
            asset,
            resolution: fallbackResolution
          };
          break;
        }
      }
    }
    if (chosen)
      plans.push({
        key,
        candidates: [chosen],
        primary: chosen
      });
  }
  return plans;
}
export function chooseAutomaticResolution(d, grid) {
  const sx = d.groundW / Math.max(1, grid.cols - 1);
  const sy = d.groundH / Math.max(1, grid.rows - 1);
  const meshGroundSpacing = Math.max(sx, sy);
  // 2 m source is still comfortably finer than a mesh with >= 4 m spacing.
  // This reduces a typical tile from ~26 MB to ~1 MB without reducing STL detail.
  return meshGroundSpacing >= 4 ? 2 : 0.5;
}
