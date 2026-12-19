/** Höhenlinien für den Kartonmodellbau berechnen und auf Papier übertragen. */
import { layout, toPaper } from '../grundlagen/core.mjs';
import { cfg, status, format } from '../einstellungen/formular.mjs';
import { $, abortErr, appState } from '../basis/kontext.mjs';
import { getHeightGrid } from './heights.mjs';
import { computeContours } from './contours.mjs';
import { schedule } from '../ansicht/vorschau.mjs';
import { freshPdf, addAttribution } from '../druck/pdf/dokument.mjs';
import { overlayPdf } from '../zeichnen/ausgabe.mjs';

export async function prepareContours(signal) {
  const l = layout(cfg());
  const step = Number($('sampling').value),
    interval = Number($('interval').value);
  if (!(interval >= 1 && interval <= 1000))
    throw new Error('Äquidistanz muss zwischen 1 und 1 000 m liegen.');
  if (step < 2 || step > 50) throw new Error('Rasterprobe muss 2 bis 50 m betragen.');
  const files = [...$('heightFiles').files];
  const grid = await getHeightGrid(l.b, step, {
    files,
    onProgress: (s) => status(s),
    signal,
    retries: 2
  });
  if (signal.aborted) throw abortErr();
  status('Berechne Höhenlinien (Marching Squares) …');
  const result = computeContours(grid, interval);
  if (!result.levels.length) throw new Error('Keine Höhenlinien bei dieser Äquidistanz im Gebiet.');
  appState.contourResult = result;
  appState.contourLayout = {
    ...l,
    contourInterval: interval
  };
  $('contourExports').hidden = false;
  schedule(false);
  status(
    `${result.levels.length} Höhenstufen zwischen ${format(result.min, 1)} und ${format(result.max, 1)} m · ${format(result.totalSegments)} Liniensegmente.`,
    'success'
  );
  return result;
}
export function pdfContour(l, result) {
  const pdf = freshPdf(l);
  pdf.saveGraphicsState();
  pdf.rect(l.margin, l.margin, l.innerW, l.innerH, null);
  pdf.clip();
  pdf.discardPath();
  pdf.setDrawColor(20, 27, 35);
  pdf.setLineCap('round');
  pdf.setLineJoin('round');
  const it = Number($('interval').value),
    major = Number($('majorEvery').value),
    stroke = Number($('stroke').value);
  for (const lev of result.levels) {
    const thick =
      major > 0 && Math.abs(lev.height / (major * it) - Math.round(lev.height / (major * it))) < 1e-8;
    pdf.setLineWidth(stroke * (thick ? 1.45 : 1));
    for (const path of lev.paths) {
      const first = toPaper(l, ...path[0]);
      pdf.moveTo(...first);
      for (let i = 1; i < path.length; i++) pdf.lineTo(...toPaper(l, ...path[i]));
      pdf.stroke();
    }
  }
  pdf.restoreGraphicsState();
  overlayPdf(pdf, l);
  addAttribution(pdf, l);
  return pdf;
}
