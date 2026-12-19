/** Pinselstriche in LV95 erfassen. Die Landesgrenze beschränkt die Wirkung auf das Ausland. */
import { appState, $, sheet, smudgePointCount, canvas, drawId } from '../../basis/kontext.mjs';
import { updateCountryZoneStatus } from '../../gebiete/landesgrenze.mjs';
import { endRouteEditing } from '../../zeichnen/projekt.mjs';
import { setGeographyLock } from '../../ansicht/zoom.mjs';
import { schedule } from '../../ansicht/vorschau.mjs';
import { layout } from '../../grundlagen/core.mjs';
import { cfg } from '../../einstellungen/formular.mjs';
import { geometryContainsPoint } from '../../gebiete/regions.mjs';
import { SMUDGE_DIAMETER_DEFAULT, SMUDGE_LIMIT } from './verwisch.mjs';

export function persistSmudges() {
  try {
    localStorage.setItem(
      'ch-kartengenerator-ausland-verwisch-v1',
      JSON.stringify(appState.smudgeStrokes)
    );
  } catch {}
}
export function syncSmudgeUI() {
  updateCountryZoneStatus();
  const enabled = appState.mode === 'luftbild' && Boolean(appState.selectedRegion?.geometry);
  const ready = enabled && Boolean(appState.selectedRegion.swissLandGeometry);
  $('smudgeArea').hidden = !enabled;
  $('smudgeTool').disabled = !ready;
  $('smudgeUndo').disabled = !appState.smudgeStrokes.length;
  $('smudgeClear').disabled = !appState.smudgeStrokes.length;
  if (!ready && appState.smudgeActive) {
    appState.smudgeActive = false;
    appState.smudgePointer = null;
  }
  $('smudgeTool').setAttribute('aria-pressed', String(appState.smudgeActive));
  $('smudgeTool').textContent = appState.smudgeActive
    ? 'Verwischen beenden'
    : 'Verwisch-Pinsel einschalten';
  sheet.classList.toggle('tool-smudge', appState.smudgeActive);
  if (enabled && !ready)
    $('smudgeStatus').textContent =
      'Amtliche Schweizer Landesgrenze wird geladen. Bis dahin bleibt der Pinsel gesperrt.';
  else if (!appState.smudgePointer)
    $('smudgeStatus').textContent =
      `${smudgePointCount()} Pinselpunkt(e) in ${appState.smudgeStrokes.length} Strich(en). ${appState.smudgeActive ? 'Im Ausland klicken und ziehen. Esc beendet den Pinsel.' : 'Pinsel zum Kaschieren von Auslands-Kacheln aktivieren.'}`;
}
export function setSmudgeActive(active) {
  if (active && !(appState.mode === 'luftbild' && appState.selectedRegion?.swissLandGeometry)) return;
  appState.smudgeActive = Boolean(active);
  if (appState.smudgeActive) {
    endRouteEditing();
    appState.drawTool = 'move';
    sheet.classList.remove('tool-route', 'tool-circle', 'tool-erase');
    document
      .querySelectorAll('[data-drawtool]')
      .forEach((button) => button.classList.toggle('active', button.dataset.drawtool === 'move'));
    setGeographyLock(true);
  }
  appState.smudgePointer = null;
  syncSmudgeUI();
  schedule(false);
}
export function smudgePointFromEvent(e) {
  if (!appState.selectedRegion?.swissLandGeometry || appState.mode !== 'luftbild') return null;
  const b = canvas.getBoundingClientRect(),
    l = layout(cfg());
  const x = ((e.clientX - b.left) / b.width) * l.w,
    y = ((e.clientY - b.top) / b.height) * l.h;
  if (x < l.margin || x > l.margin + l.innerW || y < l.margin || y > l.margin + l.innerH) return null;
  const pt = {
    e: l.b.minE + ((x - l.margin) * l.scale) / 1000,
    n: l.b.maxN - ((y - l.margin) * l.scale) / 1000
  };
  if (
    geometryContainsPoint(
      appState.selectedRegion.previewSwissLandGeometry || appState.selectedRegion.swissLandGeometry,
      [pt.e, pt.n]
    ) ||
    geometryContainsPoint(appState.selectedRegion.previewGeometry || appState.selectedRegion.geometry, [
      pt.e,
      pt.n
    ])
  )
    return null;
  return pt;
}
export function eraseSmudgeAt(pt) {
  const radius =
    Math.max(25, Math.min(2000, Number($('smudgeDiameter').value) || SMUDGE_DIAMETER_DEFAULT)) / 2;
  let removed = 0;
  for (const stroke of appState.smudgeStrokes) {
    const before = stroke.points.length;
    stroke.points = stroke.points.filter((p) => Math.hypot(p.e - pt.e, p.n - pt.n) > radius);
    removed += before - stroke.points.length;
  }
  if (removed) {
    appState.smudgeStrokes = appState.smudgeStrokes.filter((s) => s.points.length);
    $('smudgeStatus').textContent = `${removed} Verwischpunkt(e) entfernt.`;
    schedule(false);
  }
}
export function startSmudge(e) {
  if (appState.working || !appState.smudgeActive || e.button !== 0 || e.shiftKey) return false;
  const point = smudgePointFromEvent(e);
  if (!point) {
    $('smudgeStatus').textContent =
      'Der Pinsel arbeitet ausschliesslich im Ausland – nicht in der Schweiz.';
    return true;
  }
  if ($('smudgeErase').checked) {
    appState.smudgePointer = {
      id: e.pointerId,
      erase: true,
      last: point
    };
    eraseSmudgeAt(point);
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
    return true;
  }
  if (smudgePointCount() >= SMUDGE_LIMIT) {
    $('smudgeStatus').textContent = 'Pinselgrenze erreicht. Ältere Striche entfernen.';
    return true;
  }
  const diameter = Math.max(
    25,
    Math.min(2000, Number($('smudgeDiameter').value) || SMUDGE_DIAMETER_DEFAULT)
  );
  const strength = Math.max(0.05, Math.min(1, (Number($('smudgeStrength').value) || 75) / 100));
  const softness = Math.max(0.1, Math.min(1, (Number($('smudgeSoftness').value) || 80) / 100));
  const stroke = {
    id: drawId(),
    diameter,
    strength,
    softness,
    points: [point]
  };
  appState.smudgeStrokes.push(stroke);
  appState.smudgePointer = {
    id: e.pointerId,
    stroke,
    last: point
  };
  canvas.setPointerCapture(e.pointerId);
  e.preventDefault();
  schedule(false);
  return true;
}
export function continueSmudge(e) {
  if (!appState.smudgePointer || appState.smudgePointer.id !== e.pointerId) return false;
  const next = smudgePointFromEvent(e);
  if (!next) return true;
  if (appState.smudgePointer.erase) {
    eraseSmudgeAt(next);
    appState.smudgePointer.last = next;
    return true;
  }
  const stroke = appState.smudgePointer.stroke,
    last = appState.smudgePointer.last;
  const distance = Math.hypot(next.e - last.e, next.n - last.n);
  const spacing = Math.max(12, stroke.diameter / 4);
  if (distance < spacing) return true;
  for (let j = 1; j <= Math.min(30, Math.ceil(distance / spacing)); j++) {
    if (smudgePointCount() >= SMUDGE_LIMIT) break;
    const step = Math.min(1, (j * spacing) / distance),
      pt = {
        e: last.e + (next.e - last.e) * step,
        n: last.n + (next.n - last.n) * step
      };
    // The brush may cross the national boundary; the raster mask protects A/B anyway.
    if (
      !geometryContainsPoint(
        appState.selectedRegion.previewSwissLandGeometry || appState.selectedRegion.swissLandGeometry,
        [pt.e, pt.n]
      )
    )
      stroke.points.push(pt);
  }
  appState.smudgePointer.last = next;
  schedule(false);
  return true;
}
export function finishSmudge() {
  if (!appState.smudgePointer) return;
  appState.smudgePointer = null;
  persistSmudges();
  syncSmudgeUI();
  schedule(false);
}
