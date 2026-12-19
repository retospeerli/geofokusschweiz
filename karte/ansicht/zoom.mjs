/** Bildschirmzoom und Kartensperre ändern weder das Papierformat noch den Druckmassstab. */
import { appState, $, view, sheet, canvas } from '../basis/kontext.mjs';
import { schedule } from './vorschau.mjs';

export function setGeographyLock(locked) {
  appState.geographyLocked = Boolean(locked);
  const b = $('lockMap');
  b.setAttribute('aria-pressed', String(appState.geographyLocked));
  b.textContent = appState.geographyLocked ? 'Karte gesperrt' : 'Karte sperren';
  for (const panel of document.querySelectorAll('.settings-panel')) {
    const title = panel.querySelector('summary h2')?.textContent || '';
    if (!/Kartentyp|Kartenausschnitt|Gebiet farbig|Format und Massstab/.test(title)) continue;
    for (const control of panel.querySelectorAll('input,select,button')) {
      if (control.closest('#smudgeArea')) continue; // The map is fixed, not the manual brush.
      control.disabled = appState.geographyLocked;
    }
  }
  updateViewStatus();
}
export function updateViewStatus() {
  const v = $('viewState');
  if (!v) return;
  v.textContent = `${appState.geographyLocked ? 'Kartenausschnitt und Druckmassstab gesperrt' : 'Kartenausschnitt bearbeitbar'} · Bildschirmansicht ${Math.round(view.zoom * 100)} %`;
}
export function clampView() {
  const cw = sheet.clientWidth,
    ch = sheet.clientHeight;
  const minX = Math.min(0, cw * (1 - view.zoom));
  const minY = Math.min(0, ch * (1 - view.zoom));
  view.x = Math.max(minX, Math.min(0, view.x));
  view.y = Math.max(minY, Math.min(0, view.y));
}
export function applyView() {
  clampView();
  canvas.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.zoom})`;
  updateViewStatus();
}
export function visualZoom(factor, clientX = null, clientY = null) {
  const old = view.zoom,
    next = Math.max(1, Math.min(12, old * factor));
  const rect = sheet.getBoundingClientRect();
  const ax = clientX === null ? rect.width / 2 : clientX - rect.left;
  const ay = clientY === null ? rect.height / 2 : clientY - rect.top;
  view.x = ax - ((ax - view.x) * next) / old;
  view.y = ay - ((ay - view.y) * next) / old;
  view.zoom = next;
  applyView();
  schedule(false); // Request a finer WMS/WMTS preview at higher visual magnification.
}
export function resetVisualView() {
  view.zoom = 1;
  view.x = 0;
  view.y = 0;
  applyView();
  schedule(false);
}
