/** WMS-Bilder und WMTS-Kacheln laden und für weitere Ansichtswechsel im Speicher halten. */
import {
  sheet,
  view,
  appState,
  cache,
  canvas,
  mapPreviewCache,
  $,
  ctx,
  MASK_LIGHTEN_ALPHA
} from '../basis/kontext.mjs';
import { resolutionZoom, RESOLUTIONS, enumerateTiles, toPaper } from '../grundlagen/core.mjs';
import { schedule } from './vorschau.mjs';
import { wmsGetMapUrl } from '../grundlagen/mapservice.mjs';
import { status } from '../einstellungen/formular.mjs';
import { previewParts } from '../gebiete/landesgrenze.mjs';
import { applyGeometryPath } from '../gebiete/regions.mjs';

export function previewTileZoom(l) {
  // Grid resolution needed for screen display (source pixels per CSS preview pixel).
  const perCssPx = l.groundW / (((l.innerW * sheet.clientWidth) / l.w) * view.zoom);
  const z = resolutionZoom(perCssPx, appState.mode);
  for (let i = z; i >= 14; i--) {
    if (RESOLUTIONS[i] != null && enumerateTiles(l.b, i).length <= 125) return i;
  }
  return 14;
}
export function previewTile(key, url) {
  if (cache.has(key)) return cache.get(key);
  const o = {
    state: 'loading',
    img: null
  };
  cache.set(key, o);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.onload = () => {
    o.state = 'ready';
    o.img = img;
    if (!appState.renderTimer) schedule(false);
  };
  img.onerror = () => {
    o.state = 'error';
    if (!appState.renderTimer) schedule(false);
  };
  img.src = url;
  if (cache.size > 450) {
    for (const [k, v] of cache) {
      if (v.state !== 'loading') {
        cache.delete(k);
        break;
      }
    }
  }
  return o;
}
export function getWmsPreview(l, style) {
  // One exact GetMap, not an arbitrary WMTS zoom that may not exist for this map.
  const width = Math.max(1, Math.round((canvas.width * l.innerW) / l.w));
  const height = Math.max(1, Math.round((canvas.height * l.innerH) / l.h));
  const key = [
    style.wmts,
    ...[l.b.minE, l.b.minN, l.b.maxE, l.b.maxN].map((v) => v.toFixed(3)),
    width,
    height
  ].join(':');
  let entry = mapPreviewCache.get(key);
  if (entry) return entry;
  entry = {
    state: 'loading',
    img: null,
    width,
    height
  };
  mapPreviewCache.set(key, entry);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.onload = () => {
    entry.state = 'ready';
    entry.img = img;
    schedule(false);
  };
  let usePng = false;
  img.onerror = () => {
    if (!usePng) {
      usePng = true;
      img.src = wmsGetMapUrl(style.wmts, l.b, width, height, 'image/png');
      return;
    }
    entry.state = 'error';
    schedule(false);
  };
  img.src = wmsGetMapUrl(style.wmts, l.b, width, height);
  if (mapPreviewCache.size > 12) {
    for (const [k, v] of mapPreviewCache)
      if (v.state !== 'loading' && k !== key) {
        mapPreviewCache.delete(k);
        break;
      }
  }
  return entry;
}
export function drawWmsPreview(l, style) {
  const entry = getWmsPreview(l, style);
  $('tileText').textContent =
    `WMS-Vorschau: ${entry.state === 'ready' ? 'geladen' : entry.state === 'error' ? 'Fehler beim Kartenabruf' : 'lädt …'} · ${style.label} · ${entry.width} × ${entry.height} Pixel`;
  if (entry.state === 'error') {
    ctx.fillStyle = '#f0f2f5';
    ctx.fillRect(l.margin, l.margin, l.innerW, l.innerH);
    status(
      `Die Karte ${style.label} konnte per WMS nicht geladen werden. Netzwerk oder wms.geo.admin.ch prüfen.`,
      'error'
    );
    return;
  }
  if (entry.state !== 'ready') {
    ctx.fillStyle = '#f0f2f5';
    ctx.fillRect(l.margin, l.margin, l.innerW, l.innerH);
    return;
  }
  const showGrey = appState.mode === 'grau' || Boolean(appState.selectedRegion);
  if (showGrey) {
    ctx.filter = 'grayscale(1)';
    ctx.drawImage(entry.img, l.margin, l.margin, l.innerW, l.innerH);
    ctx.filter = 'none';
    if (appState.selectedRegion && appState.mode !== 'grau') {
      ctx.fillStyle = `rgba(255,255,255,${MASK_LIGHTEN_ALPHA})`;
      ctx.fillRect(l.margin, l.margin, l.innerW, l.innerH);
    }
  } else ctx.drawImage(entry.img, l.margin, l.margin, l.innerW, l.innerH);
  if (appState.selectedRegion && appState.mode !== 'grau') {
    for (const geometry of previewParts(appState.selectedRegion)) {
      ctx.save();
      applyGeometryPath(ctx, geometry, (e, n) => toPaper(l, e, n));
      ctx.clip('evenodd');
      ctx.drawImage(entry.img, l.margin, l.margin, l.innerW, l.innerH);
      ctx.restore();
    }
  }
}
