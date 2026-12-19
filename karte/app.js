/** Start und Ereignisse. Die fachlichen Berechnungen liegen in den verlinkten Unterordnern. */
import { appState, $, railway, drawingHistory, inputs, canvas, view } from './basis/kontext.mjs';
import { validateSmudges } from './luftbild/pinsel/verwisch.mjs';
import { safeDrawing, TRANSPORT, drawingCount } from './zeichnen/spiel.mjs';
import {
  activateDrawTool,
  endRouteEditing,
  drawingDescription,
  refreshDrawingItems,
  commitDrawing,
  rememberDrawing
} from './zeichnen/projekt.mjs';
import { syncRailKind, findRailStops } from './zeichnen/bahn/suche.mjs';
import { CANTONS, resetSwissLandGeometry, searchRegions } from './gebiete/regions.mjs';
import { clearRegion, findMunicipality, assignRegion } from './gebiete/auswahl.mjs';
import { requestSwissLandFor } from './gebiete/landesgrenze.mjs';
import {
  status,
  errorText,
  syncAllowMissingOrtho,
  syncPaperFields,
  invalidateContours,
  setMode,
  updateContourPdfLabel,
  cfg
} from './einstellungen/formular.mjs';
import { schedule } from './ansicht/vorschau.mjs';
import { saveBlob } from './druck/pdf/dokument.mjs';
import {
  persistSmudges,
  finishSmudge,
  setSmudgeActive,
  syncSmudgeUI,
  startSmudge,
  continueSmudge
} from './luftbild/pinsel/werkzeug.mjs';
import { setGeographyLock, resetVisualView, visualZoom, applyView } from './ansicht/zoom.mjs';
import { searchPlace } from './ortssuche/suche.mjs';
import { runTask, downloadPdf } from './druck/export.mjs';
import { prepareContours } from './hoehenlinien/berechnung.mjs';
import { downloadSvg, downloadStageZip } from './hoehenlinien/export.mjs';
import { drawingClick } from './zeichnen/eingabe.mjs';
import { layout } from './grundlagen/core.mjs';

try {
  appState.smudgeStrokes = validateSmudges(
    JSON.parse(localStorage.getItem('ch-kartengenerator-ausland-verwisch-v1') || '[]')
  );
} catch {}
try {
  const loaded = localStorage.getItem('ch-kartengenerator-spielfeld-v3.6');
  if (loaded) appState.drawing = safeDrawing(JSON.parse(loaded));
} catch {}
$('railKind').addEventListener('change', () => {
  activateDrawTool('route');
  $('railName').value = '';
  $('railMatches').replaceChildren();
  syncRailKind();
});
$('railName').addEventListener('input', findRailStops);
$('railName').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    $('railMatches').querySelector('button')?.click();
  }
});
// Political boundaries: searchable municipality, fixed selection of all 26 cantons.
for (const [code, name] of CANTONS) {
  const opt = document.createElement('option');
  opt.value = name;
  opt.textContent = `${code} – ${name}`;
  $('cantonSelect').appendChild(opt);
}
$('cantonSelect').value = 'Zug';
$('regionType').addEventListener('change', () => {
  if (appState.working) return;
  const kind = $('regionType').value;
  clearRegion();
  $('municipalityArea').hidden = kind !== 'gemeinde';
  $('cantonArea').hidden = kind !== 'kanton';
});
$('clearRegion').addEventListener('click', () =>
  clearRegion({
    resetType: true
  })
);
$('retryCountryBorder').addEventListener('click', () => {
  if (!appState.selectedRegion) return;
  resetSwissLandGeometry();
  void requestSwissLandFor(appState.selectedRegion);
});
$('findMunicipality').addEventListener('click', findMunicipality);
$('municipalitySearch').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') findMunicipality();
});
$('selectCanton').addEventListener('click', async () => {
  const name = $('cantonSelect').value;
  $('regionStatus').textContent = `Suche Kanton ${name} …`;
  try {
    const matches = await searchRegions(name, 'kanton');
    if ($('regionType').value !== 'kanton') return;
    if (!matches.length) throw new Error('Kanton nicht gefunden.');
    const normalized = (x) =>
      x
        .replace(/<[^>]*>/g, '')
        .toLowerCase()
        .replace(/^kanton\s+/, '')
        .trim();
    const record = matches.find((x) => normalized(x.name) === normalized(name)) || matches[0];
    await assignRegion(record, 'kanton');
  } catch (e) {
    status('Kantonswahl fehlgeschlagen: ' + errorText(e), 'error');
  }
});
$('exportSource').addEventListener('change', () => {
  syncAllowMissingOrtho();
  schedule();
});
$('allowMissingOrtho').addEventListener('change', () => {
  $('allowMissingOrtho').dataset.touched = '1';
  schedule();
});
$('gameGridEnabled').addEventListener('change', () => {
  if (!$('gameGridEnabled').checked) $('gameGridFullCells').checked = false;
  $('gameGridFullCells').disabled = !$('gameGridEnabled').checked;
  schedule();
});
$('gameGridFullCells').addEventListener('change', () => {
  if ($('gameGridFullCells').checked) $('gameGridEnabled').checked = true;
  $('gameGridFullCells').disabled = !$('gameGridEnabled').checked;
  schedule();
});
$('mapFiles').addEventListener('change', () => {
  status(`${$('mapFiles').files.length} lokale Karten-GeoTIFFs ausgewählt.`);
  if ($('mapFiles').files.length && $('exportSource').value === 'wmts')
    $('exportSource').value = 'original';
  schedule();
});
for (const button of document.querySelectorAll('[data-drawtool]'))
  button.addEventListener('click', () => activateDrawTool(button.dataset.drawtool));
for (const button of document.querySelectorAll('#drawingColors button'))
  button.addEventListener('click', () => {
    if (appState.drawColor !== button.dataset.color) {
      appState.drawColor = button.dataset.color;
      if (appState.drawTool === 'route') endRouteEditing();
    }
    document
      .querySelectorAll('#drawingColors button')
      .forEach((b) => b.classList.toggle('chosen', b === button));
    drawingDescription(
      `Linienfarbe: ${button.title}. ${appState.drawTool === 'route' ? 'Neue Route beginnt mit dem nächsten Klick.' : ''}`
    );
    schedule(false);
  });
$('transportMode').addEventListener('change', () => {
  const rail = $('transportMode').value === 'rail';
  $('railPanel').hidden = !rail;
  $('railMatches').replaceChildren();
  $('railName').value = '';
  if (rail) {
    activateDrawTool('route');
    syncRailKind();
    railway().catch(() =>
      drawingDescription('Bahnnetz konnte nicht geladen werden. bahn.mjs und bahnnetz.mjs prüfen.')
    );
    return;
  }
  endRouteEditing();
  drawingDescription(`Verkehrsmittel: ${TRANSPORT[$('transportMode').value]}. Startpunkt anklicken.`);
  schedule(false);
});
$('drawingUndo').addEventListener('click', () => {
  if (appState.routeBusy) return;
  if (appState.pendingStart && !appState.activeRouteId) {
    endRouteEditing();
    drawingDescription('Unfertiger Startpunkt aufgehoben.');
    schedule(false);
    refreshDrawingItems();
    return;
  }
  if (!drawingHistory.length) return;
  appState.drawing = safeDrawing(JSON.parse(drawingHistory.pop()));
  endRouteEditing();
  commitDrawing();
  drawingDescription('Letzte Änderung rückgängig gemacht.');
});
$('drawingClear').addEventListener('click', () => {
  if (appState.routeBusy || !drawingCount(appState.drawing)) return;
  if (
    !confirm(
      `Alle ${appState.drawing.routes.length} Route(n) und ${appState.drawing.circles.length} Spielfigur(en) löschen?`
    )
  )
    return;
  rememberDrawing();
  endRouteEditing();
  appState.drawing = {
    routes: [],
    circles: []
  };
  commitDrawing();
  drawingDescription('Spielfeld vollständig gelöscht.');
});
$('drawingExport').addEventListener('click', () => {
  const data = {
    format: 'Schweizer Kartengenerator Spielfeld',
    version: 2,
    coordinateSystem: 'EPSG:2056',
    ...appState.drawing,
    smudges: appState.smudgeStrokes
  };
  saveBlob(JSON.stringify(data, null, 2), 'Spielfeld_CH_LV95.json', 'application/json');
  drawingDescription('Spielfeld als JSON gespeichert – Wege und Spielfiguren sind wieder ladbar.');
});
$('drawingImport').addEventListener('change', async () => {
  const file = $('drawingImport').files?.[0];
  if (!file) return;
  try {
    if (file.size > 10000000) throw new Error('JSON-Datei ist zu gross.');
    const json = JSON.parse(await file.text());
    if (json.coordinateSystem !== 'EPSG:2056')
      throw new Error('Die Datei ist nicht im Schweizer LV95-Koordinatensystem.');
    const next = safeDrawing(json);
    rememberDrawing();
    endRouteEditing();
    appState.drawing = next;
    if (Array.isArray(json.smudges)) {
      appState.smudgeStrokes = validateSmudges(json.smudges);
      persistSmudges();
    }
    commitDrawing();
    drawingDescription(
      `${next.routes.length} Routen, ${next.circles.length} Spielfiguren und ${appState.smudgeStrokes.length} Verwisch-Striche geladen.`
    );
  } catch (err) {
    status('Spielfeld konnte nicht geladen werden: ' + errorText(err), 'error');
  } finally {
    $('drawingImport').value = '';
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (appState.smudgeActive) {
    event.preventDefault();
    finishSmudge();
    setSmudgeActive(false);
    return;
  }
  if (appState.drawTool !== 'move') {
    event.preventDefault();
    activateDrawTool('move');
    drawingDescription('Zeichnen mit Esc beendet. Bereits gezeichnete Etappen bleiben erhalten.');
  }
});
refreshDrawingItems();
// Accordion: only one menu open. Closing a panel keeps its current committed values.
for (const panel of document.querySelectorAll('.settings-panel')) {
  panel.addEventListener('toggle', () => {
    if (!panel.open) return;
    for (const other of document.querySelectorAll('.settings-panel'))
      if (other !== panel && other.open) other.open = false;
    if (panel.id === 'spielSection') setGeographyLock(true);
  });
}
$('lockMap').addEventListener('click', () => setGeographyLock(!appState.geographyLocked));
for (const id of inputs) {
  $(id).addEventListener('change', () => {
    if (id === 'paper') syncPaperFields();
    if (!['stroke', 'majorEvery', 'mapStyle'].includes(id)) invalidateContours();
    schedule();
  });
  $(id).addEventListener('input', () => {
    if (id === 'paper') syncPaperFields();
    if (!['stroke', 'majorEvery', 'mapStyle'].includes(id)) invalidateContours();
    schedule();
  });
}
for (const btn of document.querySelectorAll('.mode'))
  btn.addEventListener('click', () => setMode(btn.dataset.mode));
for (const btn of document.querySelectorAll('#scales button'))
  btn.addEventListener('click', () => {
    $('scale').value = btn.dataset.scale;
    invalidateContours();
    schedule();
  });
$('findPlace').addEventListener('click', searchPlace);
$('searchText').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') searchPlace();
});
$('resetGeography').addEventListener('click', () => {
  if (appState.geographyLocked) {
    status('Karte zuerst entsperren, um das Kartenzentrum zu ändern.');
    return;
  }
  $('east').value = 2693000;
  $('north').value = 1231000;
  invalidateContours();
  resetVisualView();
  schedule();
});
$('resetCenter').addEventListener('click', resetVisualView);
$('zoomIn').addEventListener('click', () => visualZoom(1.35));
$('zoomOut').addEventListener('click', () => visualZoom(1 / 1.35));
$('makeContours').addEventListener('click', () => runTask(prepareContours));
$('pdfButton').addEventListener('click', downloadPdf);
$('contourBooklet').addEventListener('change', updateContourPdfLabel);
$('svgAll').addEventListener('click', downloadSvg);
$('zipLevels').addEventListener('click', downloadStageZip);
$('cancel').addEventListener('click', () => appState.aborter?.abort());
$('heightFiles').addEventListener('change', () => {
  invalidateContours();
  status(`${$('heightFiles').files.length} lokale GeoTIFF-Datei(en) ausgewählt.`);
  schedule();
});
$('smudgeTool').addEventListener('click', () => setSmudgeActive(!appState.smudgeActive));
$('smudgeUndo').addEventListener('click', () => {
  finishSmudge();
  appState.smudgeStrokes.pop();
  persistSmudges();
  syncSmudgeUI();
  schedule(false);
});
$('smudgeClear').addEventListener('click', () => {
  finishSmudge();
  if (!appState.smudgeStrokes.length) return;
  if (!confirm('Alle lokalen Verwisch-Striche entfernen?')) return;
  appState.smudgeStrokes = [];
  persistSmudges();
  syncSmudgeUI();
  schedule(false);
});
$('smudgeDiameter').addEventListener('change', syncSmudgeUI);
$('smudgeStrength').addEventListener('change', syncSmudgeUI);
$('smudgeSoftness').addEventListener('change', syncSmudgeUI);
$('smudgeErase').addEventListener('change', syncSmudgeUI);
canvas.addEventListener('pointerdown', (e) => {
  if (appState.smudgeActive && startSmudge(e)) return;
  if (appState.working || (appState.drawTool !== 'move' && !e.shiftKey && e.button !== 1)) return;
  appState.drag = {
    x: e.clientX,
    y: e.clientY,
    e: cfg().e,
    n: cfg().n,
    vx: view.x,
    vy: view.y,
    moved: false
  };
  appState.suppressDrawingClick = false;
  if (e.button === 1) e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('click', (e) => {
  if (appState.suppressDrawingClick) {
    appState.suppressDrawingClick = false;
    return;
  }
  drawingClick(e);
});
canvas.addEventListener('pointermove', (e) => {
  if (appState.smudgeActive && appState.smudgePointer) {
    continueSmudge(e);
    return;
  }
  if (!appState.drag) return;
  const dx = e.clientX - appState.drag.x,
    dy = e.clientY - appState.drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 3) {
    appState.drag.moved = true;
    appState.suppressDrawingClick = true;
  }
  if (appState.geographyLocked || e.shiftKey || e.buttons === 4) {
    view.x = appState.drag.vx + dx;
    view.y = appState.drag.vy + dy;
    applyView();
    return;
  }
  const l = layout(cfg());
  const metersPerPx = (l.w * l.scale) / (1000 * Math.max(1, canvas.clientWidth));
  $('east').value = Math.round(appState.drag.e - (dx * metersPerPx) / view.zoom);
  $('north').value = Math.round(appState.drag.n + (dy * metersPerPx) / view.zoom);
  invalidateContours();
  schedule(false);
});
for (const event of ['pointerup', 'pointercancel'])
  canvas.addEventListener(event, () => {
    finishSmudge();
    appState.drag = null;
  });
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    visualZoom(e.deltaY > 0 ? 1 / 1.18 : 1.18, e.clientX, e.clientY);
  },
  {
    passive: false
  }
);
window.addEventListener('resize', () => schedule());
syncPaperFields();
$('gameGridFullCells').disabled = !$('gameGridEnabled').checked;
schedule(false);
// Optional extension, isolated from map initialisation and export.
import('../hoehenprofil/engine/profile.mjs?v=3.8.3')
  .then((m) =>
    m.install({
      layoutNow: () => layout(cfg()),
      routes: () => appState.drawing.routes,
      move: () => activateDrawTool('move'),
      busy: () => appState.working || appState.routeBusy
    })
  )
  .catch((err) => {
    console.error(err);
    $('cutHint').textContent = 'Profilmodul konnte nicht geladen werden.';
  });
