/** Modellmasse in Millimetern und effektiven Massstab anzeigen. */
import { appState, els } from '../basis/kontext.mjs';
import { getSelectionState } from './geometrie.mjs';
import { selectionCornersWorld } from '../koordinaten/modell.mjs';
import { refreshSelectionOverlay } from './werkzeug.mjs';
import { updateBuildingEligibility } from '../gebaeude/verfuegbarkeit.mjs';

export function modelDimensions() {
  if (!appState.rawSelection) return null;
  appState.selectionState = getSelectionState();
  const angleRad = (appState.selectionState.angleDeg * Math.PI) / 180;
  const d = {
    ...appState.selectionState,
    angleRad,
    mmPerMeter: appState.selectionState.widthMm / appState.selectionState.groundW
  };
  const corners = selectionCornersWorld(d);
  d.corners = corners;
  d.minX = Math.min(...corners.map((p) => p.x));
  d.maxX = Math.max(...corners.map((p) => p.x));
  d.minY = Math.min(...corners.map((p) => p.y));
  d.maxY = Math.max(...corners.map((p) => p.y));
  return d;
}
export function updateSelectionUI() {
  if (!appState.rawSelection) return;
  refreshSelectionOverlay();
  const d = modelDimensions();
  const areaKm2 = (d.groundW * d.groundH) / 1e6;
  const mode = els.fixedScaleEnabled?.checked
    ? ` · 1:${Math.round(Number(els.mapScale.value) || 25000).toLocaleString('de-CH')}`
    : '';
  els.selectionInfo.textContent = `${(d.groundW / 1000).toFixed(2)} × ${(d.groundH / 1000).toFixed(2)} km · ca. ${areaKm2.toFixed(1)} km² · Drehung ${d.angleDeg.toFixed(1)}°${mode} · Mittelpunkt ziehen = verschieben · ↻ ziehen = drehen`;
  els.generateBtn.disabled = false;
  updateMetrics();
}
export function updateMetrics() {
  const rows = els.metrics.querySelectorAll('b');
  if (!appState.rawSelection) {
    rows.forEach((x) => (x.textContent = '–'));
    return;
  }
  const d = modelDimensions();
  const maxN = Number(els.gridSize.value);
  const cols = d.groundW >= d.groundH ? maxN : Math.max(2, Math.round((maxN * d.groundW) / d.groundH));
  const rowsN = d.groundH >= d.groundW ? maxN : Math.max(2, Math.round((maxN * d.groundH) / d.groundW));
  const spacing = d.widthMm / Math.max(1, cols - 1);
  const tri = 2 * (cols - 1) * (rowsN - 1) + 2 * (cols - 1 + (rowsN - 1)) + 2;
  rows[0].textContent = `${d.widthMm.toFixed(0)} × ${d.depthMm.toFixed(1)} mm`;
  rows[1].textContent = `1 : ${Math.round((d.groundW * 1000) / d.widthMm).toLocaleString('de-CH')}`;
  rows[2].textContent = `${spacing.toFixed(3)} mm`;
  rows[3].textContent = `${(tri / 1e6).toFixed(2)} Mio.`;
  updateBuildingEligibility(d);
}
