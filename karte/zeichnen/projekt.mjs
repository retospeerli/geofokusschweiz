/** Zeichnungen speichern, rückgängig machen und in der Seitenleiste auflisten. */
import { appState, drawingHistory, $, sheet } from '../basis/kontext.mjs';
import { TRANSPORT, drawingCount } from './spiel.mjs';
import { schedule } from '../ansicht/vorschau.mjs';
import { syncSmudgeUI } from '../luftbild/pinsel/werkzeug.mjs';
import { setGeographyLock } from '../ansicht/zoom.mjs';

export function saveDrawingState() {
  try {
    localStorage.setItem('ch-kartengenerator-spielfeld-v3.6', JSON.stringify(appState.drawing));
  } catch {}
}
export function rememberDrawing() {
  drawingHistory.push(JSON.stringify(appState.drawing));
  if (drawingHistory.length > 45) drawingHistory.shift();
}
export function endRouteEditing() {
  appState.routeAbort?.abort();
  appState.routeAbort = null;
  appState.routeBusy = false;
  appState.pendingStart = null;
  appState.activeRouteId = null;
}
export function drawingDescription(message) {
  $('drawingStatus').textContent = message;
}
export function refreshDrawingItems() {
  const panel = $('drawingItems');
  panel.replaceChildren();
  for (const [idx, route] of appState.drawing.routes.entries()) {
    const item = document.createElement('div');
    item.className = 'drawing-item';
    const label = document.createElement('span');
    const distance = route.legs.reduce((a, l) => a + (Number(l.distance) || 0), 0);
    label.textContent = `${idx + 1}. ${TRANSPORT[route.mode]} · ${route.legs.length} Etappe(n) · ${(distance / 1000).toFixed(2)} km`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Löschen';
    btn.addEventListener('click', () => {
      if (appState.routeBusy) return;
      rememberDrawing();
      appState.drawing.routes = appState.drawing.routes.filter((r) => r.id !== route.id);
      if (appState.activeRouteId === route.id) endRouteEditing();
      commitDrawing();
      drawingDescription('Gesamte Route gelöscht.');
    });
    item.append(label, btn);
    panel.append(item);
  }
  if (appState.drawing.circles.length) {
    const item = document.createElement('div');
    item.className = 'drawing-item';
    item.textContent = `${appState.drawing.circles.length} Spielfigur(en) · jeweils Ø 12 mm`;
    panel.append(item);
  }
  $('drawingUndo').disabled = !drawingHistory.length && !appState.pendingStart;
  $('drawingClear').disabled = !drawingCount(appState.drawing);
}
export function routeCredit() {
  const sources = [];
  if (appState.drawing.routes.some((r) => r.legs.some((l) => l.source?.startsWith('BAV'))))
    sources.push('BAV');
  if (appState.drawing.routes.some((r) => r.legs.some((l) => !l.source?.startsWith('BAV'))))
    sources.push('OpenStreetMap-Mitwirkende');
  return sources.join(' + ');
}
export function commitDrawing() {
  saveDrawingState();
  refreshDrawingItems();
  schedule(false);
}
export function activateDrawTool(tool) {
  if (!['move', 'route', 'circle', 'erase'].includes(tool)) return;
  if (appState.smudgeActive) {
    appState.smudgeActive = false;
    appState.smudgePointer = null;
    syncSmudgeUI();
  }
  endRouteEditing();
  appState.drawTool = tool;
  if (tool !== 'move') setGeographyLock(true);
  sheet.classList.remove('tool-route', 'tool-circle', 'tool-erase');
  if (tool !== 'move') sheet.classList.add('tool-' + tool);
  document
    .querySelectorAll('[data-drawtool]')
    .forEach((button) => button.classList.toggle('active', button.dataset.drawtool === tool));
  const hints = {
    move: 'Karte ziehen oder zoomen. Bereits gezeichnete Wege und Spielfiguren bleiben erhalten.',
    route:
      'Startpunkt auf der Karte anklicken, danach Zwischenziele für weitere Etappen. Esc beendet die Route.',
    circle: 'Auf die Karte klicken, um eine weisse Spielfigur mit schwarzem Rand und Ø 12 mm zu setzen.',
    erase:
      'Auf eine Linie klicken: Alle Etappen dieser Route werden gelöscht. Spielfiguren lassen sich ebenfalls löschen.'
  };
  drawingDescription(hints[tool]);
  schedule(false);
}
