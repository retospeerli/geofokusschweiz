/** Papierformat, Kartentyp und Massstab in eine gemeinsame Konfiguration überführen. */
import { appState, $ } from '../basis/kontext.mjs';
import { schedule } from '../ansicht/vorschau.mjs';

export function cfg() {
  return {
    source: appState.mode === 'kontur' ? 'grau' : appState.mode,
    paper: $('paper').value,
    orientation:
      $('paper').value === 'Benutzerdefiniert'
        ? Number($('customWidth').value) > Number($('customHeight').value)
          ? 'quer'
          : 'hoch'
        : $('orientation').value,
    customWidth: $('customWidth').value === '' ? NaN : Number($('customWidth').value),
    customHeight: $('customHeight').value === '' ? NaN : Number($('customHeight').value),
    e: Number($('east').value),
    n: Number($('north').value),
    scale: Number($('scale').value),
    mapStyle: $('mapStyle').value,
    margin: Number($('margin').value),
    dpi: Number($('dpi').value),
    gameGridEnabled: $('gameGridEnabled').checked,
    gameGridStep: Number($('gameGridStep').value),
    gameGridFullCells: $('gameGridFullCells').checked
  };
}
export function syncPaperFields() {
  const custom = $('paper').value === 'Benutzerdefiniert';
  $('customPaperArea').hidden = !custom;
  $('orientationField').hidden = custom;
  $('orientation').disabled = custom;
}
export function status(s, type = '') {
  $('messages').textContent = s;
  $('messages').className = 'messages ' + type;
}
export function errorText(e) {
  return e?.name === 'AbortError' ? 'Abgebrochen.' : e?.message || String(e);
}
export function format(n, d = 0) {
  return Number(n).toLocaleString('de-CH', {
    maximumFractionDigits: d
  });
}
export function setMode(m) {
  if (appState.working) return;
  appState.mode = m;
  document.querySelectorAll('.mode').forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
  $('contourSettings').hidden = m !== 'kontur';
  $('contourExports').hidden = !appState.contourResult || m !== 'kontur';
  $('rasterExportOptions').hidden = m === 'kontur';
  syncAllowMissingOrtho();
  updateContourPdfLabel();
  schedule();
}
export function syncAllowMissingOrtho() {
  const eligible = appState.mode === 'luftbild' && $('exportSource').value === 'original';
  $('allowMissingOrthoArea').hidden = !eligible;
  $('allowMissingOrtho').disabled = !eligible;
  if (eligible && !$('allowMissingOrtho').dataset.touched) {
    $('allowMissingOrtho').checked = true;
  }
}
export function updateContourPdfLabel() {
  $('pdfButton').textContent =
    appState.mode === 'kontur'
      ? $('contourBooklet').checked
        ? 'Höhenlinien-Büchlein als PDF herunterladen'
        : 'Höhenlinien-PDF erstellen'
      : 'Druck-PDF erstellen';
}
export function invalidateContours() {
  appState.contourResult = null;
  appState.contourLayout = null;
  $('contourExports').hidden = true;
}
export function syncScaleChips() {
  document
    .querySelectorAll('#scales button')
    .forEach((b) => b.classList.toggle('picked', Number(b.dataset.scale) === Number($('scale').value)));
}
