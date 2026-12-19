/** Papiergrenzen, Raster und Höhenlinien in der Bildschirmvorschau positionieren. */
import { sheet, view, canvas, ctx, $ } from '../basis/kontext.mjs';
import { applyView } from './zoom.mjs';
import { buildGameGrid } from '../koordinaten/grid.mjs';
import { cfg } from '../einstellungen/formular.mjs';
import { toPaper } from '../grundlagen/core.mjs';

export function resizeSheet(l) {
  const stage = document.querySelector('.paper-stage'),
    maxW = Math.max(80, stage.clientWidth - 40),
    maxH = Math.max(80, stage.clientHeight - 40);
  const k = Math.min(maxW / l.w, maxH / l.h),
    cw = Math.round(l.w * k),
    ch = Math.round(l.h * k);
  sheet.style.width = cw + 'px';
  sheet.style.height = ch + 'px';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const detail = Math.min(view.zoom, 3);
  canvas.width = Math.round(cw * dpr * detail);
  canvas.height = Math.round(ch * dpr * detail);
  ctx.setTransform(canvas.width / l.w, 0, 0, canvas.height / l.h, 0, 0);
  applyView();
  return {
    cw,
    ch
  };
}
export function renderFrame(l) {
  ctx.clearRect(0, 0, l.w, l.h);
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, l.w, l.h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(l.margin, l.margin, l.innerW, l.innerH);
  ctx.clip();
}
export function finishFrame(l) {
  ctx.restore();
  if (l.margin > 0) {
    ctx.strokeStyle = '#d7dce5';
    ctx.lineWidth = 0.15;
    ctx.strokeRect(l.margin, l.margin, l.innerW, l.innerH);
  }
}
export function currentGameGrid(l) {
  return buildGameGrid(l, cfg().gameGridEnabled, cfg().gameGridStep, cfg().gameGridFullCells);
}
export function drawContours(l, result) {
  ctx.strokeStyle = '#243a50';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  let i = 0;
  for (const lev of result.levels) {
    const major = Number($('majorEvery').value),
      it = Number($('interval').value);
    ctx.lineWidth =
      major && Math.abs(lev.height / (major * it) - Math.round(lev.height / (major * it))) < 1e-8
        ? 0.2
        : 0.14;
    for (const path of lev.paths) {
      ctx.beginPath();
      for (let j = 0; j < path.length; j++) {
        const [x, y] = toPaper(l, path[j][0], path[j][1]);
        if (!j) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    i++;
  }
}
