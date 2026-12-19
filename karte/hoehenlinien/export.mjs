/** Höhenstufen als SVG oder als einzelne Dateien im ZIP ausgeben. */
import { appState, $, abortErr } from '../basis/kontext.mjs';
import { layout } from '../grundlagen/core.mjs';
import { cfg, status, errorText } from '../einstellungen/formular.mjs';
import { currentGameGrid } from '../ansicht/papier.mjs';
import { svgForContours } from './contours.mjs';
import { drawingGridSvg } from '../zeichnen/spiel.mjs';
import { saveBlob, fileStem } from '../druck/pdf/dokument.mjs';
import { runTask } from '../druck/export.mjs';

export function ensureContours() {
  if (!appState.contourResult || !appState.contourLayout)
    throw new Error('Zuerst Höhenlinien berechnen.');
  if (
    appState.contourLayout.b.minE !== layout(cfg()).b.minE ||
    appState.contourLayout.b.maxN !== layout(cfg()).b.maxN
  )
    throw new Error('Ausschnitt verändert. Höhenlinien erneut berechnen.');
  return {
    result: appState.contourResult,
    l: appState.contourLayout
  };
}
export function downloadSvg() {
  try {
    const { result, l } = ensureContours();
    const stroke = Number($('stroke').value),
      majorEvery = Number($('majorEvery').value);
    const grid = currentGameGrid(l);
    if (grid?.empty)
      throw new Error(
        'Kein vollständiges Spielfeld im Ausschnitt. Rasterweite oder Kartenausschnitt ändern.'
      );
    const baseSvg = svgForContours(result, l, {
      stroke,
      majorEvery
    });
    const withDrawings = baseSvg.replace(
      '</svg>',
      drawingGridSvg(l, appState.drawing, grid) + '\n</svg>'
    );
    saveBlob(withDrawings, 'Hoehenlinien_' + fileStem() + '.svg', 'image/svg+xml;charset=utf-8');
    status('SVG-Gesamtkarte erstellt (echte Vektorkonturen).', 'success');
  } catch (e) {
    status(errorText(e), 'error');
  }
}
export async function downloadStageZip() {
  await runTask(async (signal) => {
    const Zip = globalThis.JSZip;
    if (!Zip) throw new Error('JSZip nicht geladen. CDN/Internet prüfen.');
    const { result, l } = ensureContours(),
      zip = new Zip(),
      stroke = Number($('stroke').value),
      majorEvery = Number($('majorEvery').value);
    zip.file(
      'Hoehenlinien_GESAMT.svg',
      svgForContours(result, l, {
        stroke,
        majorEvery
      })
    );
    zip.file(
      'README.txt',
      `Schnittvorlagen aus swissALTI3D (© swisstopo)\nMassstab 1:${l.scale}, Blatt ${l.w} x ${l.h} mm\nÄquidistanz ${l.contourInterval} m; Höhen LN02\nJede Datei enthält die Linien einer Höhenstufe als echte Vektoren.\nAlle Dateien beim Druck 100 Prozent / tatsächliche Grösse.\nRandberührende Kurven sind offene Höhenlinien (KEINE geschlossenen Schneideflächen).\n`
    );
    for (let i = 0; i < result.levels.length; i++) {
      if (signal.aborted) throw abortErr();
      const level = result.levels[i].height,
        name = `Stufe_${String(level).replace('.', '_').padStart(5, '0')}m.svg`;
      zip.file(
        name,
        svgForContours(result, l, {
          level,
          stroke,
          majorEvery: 0
        })
      );
      if (i % 10 === 0) status(`Packe Höhenstufe ${i + 1}/${result.levels.length} …`);
    }
    const blob = await zip.generateAsync(
      {
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: {
          level: 6
        }
      },
      (meta) => status(`Erzeuge ZIP: ${Math.round(meta.percent)} % …`)
    );
    if (signal.aborted) throw abortErr();
    saveBlob(blob, 'Graukarton_Stufen_' + fileStem() + '.zip', 'application/zip');
    status(`${result.levels.length} separate Höhenstufen als SVG-ZIP erstellt.`, 'success');
  });
}

// Political boundaries: searchable municipality, fixed selection of all 26 cantons.
