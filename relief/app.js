/** Start und Ereignisse. Die fachlichen Berechnungen liegen in den verlinkten Unterordnern. */
import {
  versionEl,
  APP_VERSION,
  APP_DATASETS,
  APP_SOURCE,
  map,
  els,
  drawControl,
  drawnItems,
  appState
} from './basis/kontext.mjs';
import { searchPlace, hidePlaceSearchResults } from './ortssuche/suche.mjs';
import { projectedExtent } from './koordinaten/projektion.mjs';
import { updateSelectionUI, updateMetrics } from './auswahl/masse.mjs';
import { hideSelectionHandles } from './auswahl/werkzeug.mjs';
import { updateBuildingEligibility } from './gebaeude/verfuegbarkeit.mjs';
import { clearPreview, resetCamera, resizePreview } from './vorschau/szene.mjs';
import { generateTerrain } from './modell/erzeugen.mjs';
import { downloadStl } from './stl/ausgabe.mjs';

if (versionEl) versionEl.textContent = `v${APP_VERSION}`;
document.title = `3D-Relief · GeoFokus Schweiz · ${APP_DATASETS} · Quelle: ${APP_SOURCE}`;
// CH1903+ / LV95 (EPSG:2056). proj4 contains the transformation logic; definition is explicit for portability.
proj4.defs(
  'EPSG:2056',
  '+proj=somerc +lat_0=46.95240555555556 +lon_0=7.439583333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs'
);
L.tileLayer(
  'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg',
  {
    maxZoom: 19,
    attribution: '© swisstopo'
  }
).addTo(map);
els.placeSearchBtn?.addEventListener('click', searchPlace);
els.placeSearchInput?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    searchPlace();
  }
  if (e.key === 'Escape') hidePlaceSearchResults();
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('#placeSearch')) hidePlaceSearchResults();
});
map.addControl(drawControl);
map.on(L.Draw.Event.CREATED, (e) => {
  drawnItems.clearLayers();
  const bounds = e.layer.getBounds();
  const ext = projectedExtent(bounds);
  appState.rawSelection = {
    centerX: (ext.minX + ext.maxX) / 2,
    centerY: (ext.minY + ext.maxY) / 2,
    groundW: ext.maxX - ext.minX,
    groundH: ext.maxY - ext.minY
  };
  appState.selectedLayer = null;
  appState.terrain = null;
  appState.lastStlBlob = null;
  appState.lastBuildingTriangles = null;
  appState.lastBuildingMeta = null;
  els.downloadBtn.disabled = true;
  updateSelectionUI();
});
els.clearBtn.addEventListener('click', () => {
  drawnItems.clearLayers();
  hideSelectionHandles();
  appState.selectedBounds = null;
  appState.selectedLayer = null;
  appState.rawSelection = null;
  appState.selectionState = null;
  appState.terrain = null;
  appState.lastStlBlob = null;
  appState.lastBuildingTriangles = null;
  appState.lastBuildingMeta = null;
  els.generateBtn.disabled = true;
  els.downloadBtn.disabled = true;
  els.selectionInfo.textContent = 'Noch kein Gebiet gewählt.';
  els.resultInfo.textContent = '';
  updateMetrics();
  updateBuildingEligibility();
  clearPreview();
});
['input', 'change'].forEach((evt) => {
  [
    els.selectionShape,
    els.ratioW,
    els.ratioH,
    els.rotationDeg,
    els.fixedScaleEnabled,
    els.mapScale,
    els.modelWidth,
    els.modelDepth,
    els.baseThickness,
    els.zExaggeration,
    els.gridSize,
    els.sourceResolution,
    els.includeBuildings
  ].forEach((el) =>
    el.addEventListener(evt, () => {
      if (appState.rawSelection) updateSelectionUI();
      else updateMetrics();
      if (appState.lastStlBlob) {
        appState.lastStlBlob = null;
        appState.lastBuildingTriangles = null;
        appState.lastBuildingMeta = null;
        els.downloadBtn.disabled = true;
        els.resultInfo.textContent = 'Einstellungen geändert – Relief bitte neu erzeugen.';
      }
    })
  );
});
els.generateBtn.addEventListener('click', generateTerrain);
els.downloadBtn.addEventListener('click', downloadStl);
els.resetViewBtn.addEventListener('click', resetCamera);
window.addEventListener('resize', resizePreview);
updateMetrics();
