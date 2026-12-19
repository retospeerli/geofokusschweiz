/** Gemeinsame Konfiguration und veränderlicher Zustand dieser Seite. Alle Eingaben werden erst nach dem Aufbau des Formulars gelesen. */

export const appState = {};
export const STAC_COLLECTION = 'ch.swisstopo.swissalti3d';
export const STAC_ITEMS = `https://data.geo.admin.ch/api/stac/v1/collections/${STAC_COLLECTION}/items`;
export const REGIO_COLLECTION = 'ch.swisstopo.swissaltiregio';
export const APP_VERSION = '9.4';
export const REGIO_ITEMS = `https://data.geo.admin.ch/api/stac/v1/collections/${REGIO_COLLECTION}/items`;
export const MAX_TILES = 1600;
export const MAX_STAC_PAGES = 120;
export const TILE_CONCURRENCY = 6;
export const REQUEST_RETRIES = 3;
export const RETRY_BASE_MS = 450;
export const BUILDINGS_TILESET =
  'https://3d.geo.admin.ch/ch.swisstopo.swissbuildings3d.3d/v1/tileset.json';
export const BUILDING_MAX_SCALE = 15000;
export const BUILDING_MAX_AREA_KM2 = 60;
export const BUILDING_MIN_TYPICAL_WIDTH_MM = 0.55;
export const BUILDING_TYPICAL_WIDTH_M = 8;
export const BUILDING_MIN_TYPICAL_HEIGHT_MM = 0.8;
export const BUILDING_TYPICAL_HEIGHT_M = 10;
export const BUILDING_MAX_TRIANGLES = 1500000;
export const APP_DATASETS = 'swissALTI³D · swissALTIRegio · swissBUILDINGS³D';
export const APP_SOURCE = 'swisstopo';
export const $ = (id) => document.getElementById(id);
export const els = {
  generateBtn: $('generateBtn'),
  downloadBtn: $('downloadBtn'),
  clearBtn: $('clearBtn'),
  resetViewBtn: $('resetViewBtn'),
  sourceResolution: $('sourceResolution'),
  selectionShape: $('selectionShape'),
  ratioW: $('ratioW'),
  ratioH: $('ratioH'),
  rotationDeg: $('rotationDeg'),
  fixedScaleEnabled: $('fixedScaleEnabled'),
  mapScale: $('mapScale'),
  modelWidth: $('modelWidth'),
  modelDepth: $('modelDepth'),
  baseThickness: $('baseThickness'),
  zExaggeration: $('zExaggeration'),
  gridSize: $('gridSize'),
  smoothMissing: $('smoothMissing'),
  includeBuildings: $('includeBuildings'),
  buildingEligibility: $('buildingEligibility'),
  selectionInfo: $('selectionInfo'),
  metrics: $('metrics'),
  statusText: $('statusText'),
  statusPct: $('statusPct'),
  progress: $('progress'),
  preview: $('preview'),
  resultInfo: $('resultInfo'),
  debug: $('debug'),
  placeSearchInput: $('placeSearchInput'),
  placeSearchBtn: $('placeSearchBtn'),
  placeSearchResults: $('placeSearchResults')
};
export const versionEl = $('appVersion');
appState.selectedBounds = null;
appState.selectedLayer = null;
appState.rawSelection = null;
appState.selectionState = null;
appState.terrain = null;
appState.lastStlBlob = null;
appState.renderer = undefined;
appState.scene = undefined;
appState.camera = undefined;
appState.controls = undefined;
appState.terrainGroup = undefined;
appState.lastBuildingTriangles = null;
appState.ManifoldModulePromise = null;
appState.lastBuildingMeta = null;
appState.TilesRendererClass = null;
appState.CsgModulePromise = null;
appState.BufferUtilsPromise = null;
appState.centerHandle = null;
appState.rotateHandle = null;
appState.rotateGuide = null;
export const map = L.map('map', {
  zoomControl: true
}).setView([46.82, 8.23], 8);
export const LOCATION_SEARCH_URL = 'https://api3.geo.admin.ch/rest/services/ech/SearchServer';
appState.placeSearchMarker = null;
appState.placeSearchAbort = null;
export const drawnItems = new L.FeatureGroup().addTo(map);
export const drawControl = new L.Control.Draw({
  draw: {
    polygon: false,
    polyline: false,
    circle: false,
    circlemarker: false,
    marker: false,
    rectangle: {
      shapeOptions: {
        color: '#b82025',
        weight: 2
      }
    }
  },
  edit: {
    featureGroup: drawnItems,
    edit: false,
    remove: false
  }
});
export const MODEL_CORNER_RADIUS_MM = 5;
export const MODEL_CORNER_ARC_SEGMENTS = 16;
