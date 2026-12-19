/** Raster und Zeichnung mit identischen Koordinaten in beide PDF-Verfahren einfügen. */
import { currentGameGrid } from '../ansicht/papier.mjs';
import { drawGameDrawingPdf, drawGameDrawingStreaming } from './spiel.mjs';
import { appState } from '../basis/kontext.mjs';
import {
  maskIncompletePdf,
  drawGameGridPdf,
  maskIncompleteStreaming,
  drawGameGridStreaming
} from '../koordinaten/grid.mjs';
import { routeCredit } from './projekt.mjs';

export function overlayPdf(pdf, l) {
  const grid = currentGameGrid(l);
  if (grid?.fullCellsOnly) {
    drawGameDrawingPdf(pdf, l, appState.drawing);
    maskIncompletePdf(pdf, l, grid);
    drawGameGridPdf(pdf, l, grid);
  } else {
    if (grid) drawGameGridPdf(pdf, l, grid);
    drawGameDrawingPdf(pdf, l, appState.drawing);
  }
}
export async function overlayStream(pdf, l) {
  const grid = currentGameGrid(l);
  if (grid?.fullCellsOnly) {
    await drawGameDrawingStreaming(pdf, l, appState.drawing);
    await maskIncompleteStreaming(pdf, l, grid);
    await drawGameGridStreaming(pdf, l, grid);
  } else {
    if (grid) await drawGameGridStreaming(pdf, l, grid);
    await drawGameDrawingStreaming(pdf, l, appState.drawing);
  }
  if (appState.drawing.routes.length)
    await pdf.drawTextMm('(c) ' + routeCredit(), 5, l.h - 2.1, {
      sizePt: 7,
      rgb: [45, 61, 84]
    });
}
