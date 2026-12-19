/** Kartenklicks in LV95 umrechnen und je nach Werkzeug an das richtige Netz übergeben. */
import { appState, $, railway, drawId, canvas } from '../basis/kontext.mjs';
import {
  rememberDrawing,
  commitDrawing,
  drawingDescription,
  refreshDrawingItems,
  endRouteEditing
} from './projekt.mjs';
import { schedule } from '../ansicht/vorschau.mjs';
import { errorText, status, cfg } from '../einstellungen/formular.mjs';
import { TRANSPORT, findDrawingAt } from './spiel.mjs';
import { calculateRoute } from './routen/routing.mjs';
import { layout } from '../grundlagen/core.mjs';
import { currentGameGrid } from '../ansicht/papier.mjs';
import { pointInFullGrid } from '../koordinaten/grid.mjs';

export async function routeClick(clicked) {
  if (appState.routeBusy) return;
  if ($('transportMode').value === 'rail') {
    appState.routeBusy = true;
    const task = (appState.routeAbort = new AbortController());
    try {
      const rail = await railway();
      if (task.signal.aborted) return;
      if ($('railKind').value === 'segment') {
        const leg = rail.sectionAt(clicked);
        rememberDrawing();
        appState.drawing.routes.push({
          id: drawId(),
          mode: 'rail',
          color: appState.drawColor,
          legs: [leg]
        });
        commitDrawing();
        drawingDescription(
          'BAV-Abschnitt gezeichnet · ' +
            (leg.distance / 1000).toFixed(2) +
            ' km. Weiteren Abschnitt anklicken oder Esc drücken.'
        );
        return;
      }
      if (clicked.id == null) clicked = rail.nearest(clicked, $('railKind').value);
      if (!appState.pendingStart) {
        appState.pendingStart = clicked;
        refreshDrawingItems();
        schedule(false);
        drawingDescription('Startbahnhof ' + clicked.name + ' · Nächstes Ziel anklicken oder suchen.');
        return;
      }
    } catch (err) {
      if (!task.signal.aborted) drawingDescription('Bahn: ' + errorText(err));
      return;
    } finally {
      if (appState.routeAbort === task) {
        appState.routeBusy = false;
        appState.routeAbort = null;
      }
    }
  }
  if (!appState.pendingStart) {
    appState.pendingStart = clicked;
    drawingDescription(
      'Startpunkt gesetzt. Nächstes Ziel anklicken – die kürzeste erlaubte Strecke wird berechnet.'
    );
    schedule(false);
    return;
  }
  if (Math.hypot(clicked.e - appState.pendingStart.e, clicked.n - appState.pendingStart.n) < 3) {
    drawingDescription('Start und Ziel liegen zu nahe beieinander.');
    return;
  }
  const from = appState.pendingStart,
    transport = $('transportMode').value;
  appState.routeBusy = true;
  appState.routeAbort = new AbortController();
  const signal = appState.routeAbort.signal;
  drawingDescription(`Suche ${TRANSPORT[transport]}-Verbindung im Streckennetz …`);
  try {
    const leg =
      transport === 'rail'
        ? (await railway()).railLeg(from, clicked)
        : await calculateRoute(from, clicked, transport, {
            signal
          });
    if (signal.aborted || appState.drawTool !== 'route' || $('transportMode').value !== transport)
      return;
    rememberDrawing();
    let group = appState.drawing.routes.find((r) => r.id === appState.activeRouteId);
    if (!group) {
      group = {
        id: drawId(),
        mode: transport,
        color: appState.drawColor,
        legs: []
      };
      appState.drawing.routes.push(group);
      appState.activeRouteId = group.id;
    }
    group.legs.push(...(leg.legs || [leg]));
    appState.pendingStart = clicked;
    commitDrawing();
    drawingDescription(
      `${transport === 'rail' ? leg.snappedStops.join(' → ') + ' · ' : ''}${transport === 'rail' ? 'Strecke' : 'Etappe ' + group.legs.length} fertig · ${(leg.distance / 1000).toFixed(2)} km · ${leg.source}. Weiteres Ziel anklicken oder Esc zum Beenden.`
    );
  } catch (err) {
    if (err.name !== 'AbortError') {
      drawingDescription(
        `Keine Route gezeichnet: ${errorText(err)} Bitte einen anderen Zielpunkt wählen.`
      );
      status('Routing: ' + errorText(err), 'error');
    }
  } finally {
    if (appState.routeAbort?.signal === signal) {
      appState.routeBusy = false;
      appState.routeAbort = null;
      schedule(false);
    }
  }
}
export function drawingClick(event) {
  if (appState.smudgeActive) return;
  if (
    appState.working ||
    appState.drawTool === 'move' ||
    appState.routeBusy ||
    event.shiftKey ||
    event.button === 1
  )
    return;
  const rect = canvas.getBoundingClientRect(),
    l = layout(cfg());
  const x = ((event.clientX - rect.left) / rect.width) * l.w,
    y = ((event.clientY - rect.top) / rect.height) * l.h;
  if (x < l.margin || x > l.margin + l.innerW || y < l.margin || y > l.margin + l.innerH) return;
  const pt = {
    e: l.b.minE + ((x - l.margin) * l.scale) / 1000,
    n: l.b.maxN - ((y - l.margin) * l.scale) / 1000
  };
  const grid = currentGameGrid(l);
  if (!pointInFullGrid(l, grid, pt.e, pt.n)) {
    drawingDescription('Ausserhalb des Spielfelds: nur vollständige Kacheln können bearbeitet werden.');
    return;
  }
  if (appState.drawTool === 'route') {
    void routeClick(pt);
    return;
  }
  if (appState.drawTool === 'circle') {
    rememberDrawing();
    appState.drawing.circles.push({
      id: drawId(),
      ...pt
    });
    commitDrawing();
    drawingDescription(`Spielfigur gesetzt (Ø 12 mm). Insgesamt ${appState.drawing.circles.length}.`);
    return;
  }
  if (appState.drawTool === 'erase') {
    const found = findDrawingAt(l, appState.drawing, pt.e, pt.n);
    if (!found) {
      drawingDescription('Keine Route oder Spielfigur an dieser Position gefunden.');
      return;
    }
    rememberDrawing();
    if (found.type === 'route') {
      const [removed] = appState.drawing.routes.splice(found.index, 1);
      if (appState.activeRouteId === removed.id) endRouteEditing();
      drawingDescription('Route mit sämtlichen Etappen entfernt.');
    } else {
      appState.drawing.circles.splice(found.index, 1);
      drawingDescription('Spielfigur entfernt.');
    }
    commitDrawing();
  }
}
