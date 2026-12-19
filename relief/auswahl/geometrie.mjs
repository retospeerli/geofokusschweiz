/** Grösse, Seitenverhältnis und Drehung des Modellausschnitts bestimmen. */
import { els, appState } from '../basis/kontext.mjs';

export function normalizeAngleDeg(v) {
  let a = Number(v) || 0;
  while (a > 180) a -= 360;
  while (a < -180) a += 360;
  return a;
}
export function ratioValues() {
  const rw = Math.max(1, Number(els.ratioW?.value) || 1);
  const rh = Math.max(1, Number(els.ratioH?.value) || 1);
  return {
    rw,
    rh,
    ratio: rw / rh
  };
}
export function effectiveModelSizeMm(shape = null) {
  shape = shape || els.selectionShape?.value || 'free';
  if (els.ratioW) els.ratioW.disabled = shape !== 'ratio';
  if (els.ratioH) els.ratioH.disabled = shape !== 'ratio';
  if (els.mapScale) els.mapScale.disabled = !els.fixedScaleEnabled?.checked;
  const widthMm = Math.max(1, Number(els.modelWidth.value) || 220);
  let depthMm = Math.max(1, Number(els.modelDepth?.value) || 165);
  if (shape === 'square') depthMm = widthMm;
  else if (shape === 'ratio') {
    const { rw, rh } = ratioValues();
    depthMm = (widthMm * rh) / rw;
  }
  if (els.modelDepth) {
    els.modelDepth.value = depthMm.toFixed(depthMm % 1 ? 1 : 0);
    els.modelDepth.disabled = shape !== 'free';
  }
  return {
    widthMm,
    depthMm
  };
}
export function selectionSizeFromRaw(raw) {
  if (!raw) return null;
  let groundW = raw.groundW,
    groundH = raw.groundH;
  const shape = els.selectionShape?.value || 'free';
  if (shape === 'square') {
    const side = Math.max(groundW, groundH);
    groundW = side;
    groundH = side;
  } else if (shape === 'ratio') {
    const { ratio } = ratioValues();
    if (groundW / groundH >= ratio) groundH = groundW / ratio;
    else groundW = groundH * ratio;
  }
  return {
    groundW,
    groundH
  };
}
export function getSelectionState() {
  if (!appState.rawSelection) return null;
  const { widthMm, depthMm } = effectiveModelSizeMm();
  let { groundW, groundH } = selectionSizeFromRaw(appState.rawSelection);
  if (els.fixedScaleEnabled?.checked) {
    const scale = Math.max(100, Number(els.mapScale?.value) || 25000);
    groundW = (widthMm * scale) / 1000;
    groundH = (depthMm * scale) / 1000;
  }
  const angleDeg = normalizeAngleDeg(els.rotationDeg?.value);
  return {
    centerX: appState.rawSelection.centerX,
    centerY: appState.rawSelection.centerY,
    groundW,
    groundH,
    angleDeg,
    widthMm,
    depthMm
  };
}
