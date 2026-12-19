/** Gemeinsame Konfiguration und veränderlicher Zustand dieser Seite. Alle Eingaben werden erst nach dem Aufbau des Formulars gelesen. */

export const appState = {};
export const $ = (id) => document.getElementById(id);
export const sheet = $('sheet'),
  canvas = $('preview'),
  ctx = canvas.getContext('2d');
export const inputs = [
  'paper',
  'orientation',
  'customWidth',
  'customHeight',
  'east',
  'north',
  'scale',
  'mapStyle',
  'margin',
  'dpi',
  'interval',
  'sampling',
  'stroke',
  'majorEvery',
  'gameGridStep'
];
export const cache = new Map(),
  mapPreviewCache = new Map();
appState.mode = 'karte';
appState.contourResult = null;
appState.contourLayout = null;
appState.aborter = null;
appState.renderTimer = null;
appState.working = false;
appState.selectedRegion = null;
appState.regionGeneration = 0;
appState.regionController = null;
appState.lakeController = null;
appState.searchController = null;
export const MASK_LIGHTEN_ALPHA = 0.26;
// Screen mask: simplify complex borders without touching the full-resolution
// geometry used for PDF/COG print exports.
appState.geographyLocked = false;
export const view = {
  zoom: 1,
  x: 0,
  y: 0
};
export const abortErr = () => new DOMException('Abgebrochen', 'AbortError');
appState.drawing = {
  routes: [],
  circles: []
};
appState.drawTool = 'move';
appState.drawColor = 'rot';
appState.activeRouteId = null;
appState.pendingStart = null;
appState.routeAbort = null;
appState.routeBusy = false;
export const drawingHistory = [];
// Independent, non-destructive LV95 brush layer. Never touches original imagery.
appState.smudgeStrokes = [];
appState.smudgeActive = false;
appState.smudgePointer = null;
export const smudgePointCount = () =>
  appState.smudgeStrokes.reduce((sum, s) => sum + s.points.length, 0);
export const drawId = () =>
  globalThis.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
export const railway = () => import('../zeichnen/bahn/bahn.mjs');
export const normalName = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
appState.drag = null;
appState.suppressDrawingClick = false;
