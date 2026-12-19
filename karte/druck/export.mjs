/** Passendes PDF-Verfahren auswählen und laufende Aufträge abbrechbar halten. */
import { appState, $, abortErr } from '../basis/kontext.mjs';
import { status, errorText, cfg, format } from '../einstellungen/formular.mjs';
import { layout } from '../grundlagen/core.mjs';
import { currentGameGrid } from '../ansicht/papier.mjs';
import { openLargePdfOutput, IncrementalA0Pdf } from './pdf/streamedpdf.mjs';
import { fileStem, freshPdf, addAttribution } from './pdf/dokument.mjs';
import { prepareContours, pdfContour } from '../hoehenlinien/berechnung.mjs';
import { ContourBookletPdf } from '../hoehenlinien/contourbook.mjs';
import { requestSwissLandFor } from '../gebiete/landesgrenze.mjs';
import { createOriginalRasterPdf } from './raster/rasterexport.mjs';
import { overlayStream, overlayPdf } from '../zeichnen/ausgabe.mjs';
import { pdfMap } from './pdf/kartenbild.mjs';

export async function runTask(fn) {
  if (appState.working) return;
  appState.working = true;
  appState.aborter = new AbortController();
  $('cancel').hidden = false;
  for (const id of ['pdfButton', 'makeContours', 'svgAll', 'zipLevels']) $(id).disabled = true;
  try {
    await fn(appState.aborter.signal);
  } catch (e) {
    status(errorText(e), 'error');
    console.error(e);
  } finally {
    appState.working = false;
    appState.aborter = null;
    $('cancel').hidden = true;
    for (const id of ['pdfButton', 'makeContours', 'svgAll', 'zipLevels']) $(id).disabled = false;
  }
}
export async function downloadPdf() {
  await runTask(async (signal) => {
    const l = layout(cfg());
    const exportGrid = currentGameGrid(l);
    if (exportGrid?.empty && !(appState.mode === 'kontur' && $('contourBooklet').checked))
      throw new Error(
        'Es passt keine vollständige Kachel in den Ausschnitt. Bitte Rasterweite verkleinern oder Ausschnitt vergrössern.'
      );
    if (appState.mode === 'kontur') {
      if ($('contourBooklet').checked) {
        // Den Dateidialog VOR dem asynchronen Geländedownload öffnen,
        // da Chromium nach einem await die Nutzeraktivierung verlieren kann.
        const output = await openLargePdfOutput(
          'Graukarton_Hoehenstufen_Buechlein_' + fileStem() + '.pdf',
          {
            onProgress: (s) => status(s)
          }
        );
        let booklet = null;
        try {
          const result = appState.contourResult || (await prepareContours(signal));
          if (signal.aborted) throw abortErr();
          booklet = new ContourBookletPdf(output.sink, l, result, {
            strokeMm: Number($('stroke').value),
            title: 'Graukarton Hoehenstufen 1:' + l.scale,
            onProgress: (s) => status(s)
          });
          const info = await booklet.create(signal);
          if (output.reveal) await output.reveal();
          status(
            `Höhenlinien-Büchlein erstellt: ${info.pages} Seiten, Blatt 1 Übersicht und danach je eine Höhenstufe mit Relief-Rand und Höhenzahl, ${l.w} × ${l.h} mm, Massstab 1:${format(l.scale)}. Druck bei 100 %.`,
            'success'
          );
        } catch (e) {
          if (booklet) await booklet.abort().catch(() => {});
          else await output.sink.abort().catch(() => {});
          throw e;
        }
        return;
      }
      const result = appState.contourResult || (await prepareContours(signal));
      if (signal.aborted) throw abortErr();
      status('Erzeuge Vektor-PDF …');
      const pdf = pdfContour(l, result);
      pdf.save('Hoehenlinien_' + fileStem() + '.pdf');
    } else {
      if (appState.mode === 'luftbild' && $('exportSource').value === 'original') {
        // IMPORTANT: open the system Save dialog now, while the click still
        // carries user activation. Delayed picker calls fail in Chrome.
        const output = await openLargePdfOutput(
          ($('allowMissingOrtho').checked ? 'SWISSIMAGE_mit_Datenluecken_' : 'SWISSIMAGE_') +
            fileStem() +
            '.pdf',
          {
            onProgress: (s) => status(s)
          }
        );
        const streamed = new IncrementalA0Pdf(output.sink, {
          pageWidthMm: l.w,
          pageHeightMm: l.h,
          title: 'SWISSIMAGE Luftbild ' + fileStem(),
          scale: l.scale
        });
        try {
          await streamed.start();
          if (appState.selectedRegion) await requestSwissLandFor(appState.selectedRegion);
          const { nativeDpi, gapBlocks, fallbackBlocks } = await createOriginalRasterPdf(
            l,
            appState.mode,
            appState.selectedRegion,
            [...$('mapFiles').files],
            {
              signal,
              onProgress: (s) => status(s),
              streamPdf: streamed,
              allowMissingOrtho: $('allowMissingOrtho').checked,
              smudges:
                appState.selectedRegion && appState.mode === 'luftbild' ? appState.smudgeStrokes : [],
              drawStreamOverlay: overlayStream
            }
          );
          if (signal.aborted) throw abortErr();
          const info = await streamed.finish();
          if (output.reveal) await output.reveal();
          status(
            `SWISSIMAGE-Druck-PDF fertig: ${l.w} × ${l.h} mm · ${l.dpi} dpi · ${format(info.images)} Bildblöcke · ${format(info.bytes / 1e6, 1)} MB · Quelle effektiv ca. ${Math.round(nativeDpi)} dpi.${fallbackBlocks ? ` ${format(fallbackBlocks)} Bildblöcke ausserhalb/ohne Originaldaten wurden mit dem swisstopo-Bilddienst ergänzt.` : ''}${gapBlocks ? ` ACHTUNG: ${format(gapBlocks)} Bildblöcke bleiben als weisse Restlücken sichtbar.` : ''} Drucken mit 100 %.`,
            gapBlocks ? 'warning' : 'success'
          );
        } catch (e) {
          await streamed.abort().catch(() => {});
          throw e;
        }
        return;
      }
      if ($('exportSource').value === 'original') {
        if (appState.selectedRegion && appState.mode === 'luftbild')
          await requestSwissLandFor(appState.selectedRegion);
        const { pdf, nativeDpi, gapBlocks, fallbackBlocks } = await createOriginalRasterPdf(
          l,
          appState.mode,
          appState.selectedRegion,
          [...$('mapFiles').files],
          {
            signal,
            onProgress: (s) => status(s),
            freshPdf,
            addAttribution,
            drawPdfOverlay: overlayPdf,
            drawStreamOverlay: overlayStream,
            allowMissingOrtho: $('allowMissingOrtho').checked,
            smudges:
              appState.selectedRegion && appState.mode === 'luftbild' ? appState.smudgeStrokes : []
          }
        );
        if (signal.aborted) throw abortErr();
        pdf.save('Original_' + l.dpi + 'dpi_' + fileStem() + '.pdf');
        status(
          `Druck-PDF mit ${l.dpi} dpi erstellt (Quelle effektiv ca. ${Math.round(nativeDpi)} dpi).${fallbackBlocks ? ` ${format(fallbackBlocks)} Bildblöcke wurden mit dem swisstopo-Bilddienst ergänzt.` : ''}${gapBlocks ? ` ${format(gapBlocks)} Blöcke bleiben als weisse Restlücken markiert.` : ''} Massstab beim Druck 100 %.`,
          gapBlocks ? 'warning' : 'success'
        );
        return;
      }
      if (appState.selectedRegion && appState.mode === 'luftbild')
        await requestSwissLandFor(appState.selectedRegion);
      const pdf = await pdfMap(l, signal);
      if (signal.aborted) throw abortErr();
      pdf.save('WMTS_' + fileStem() + '.pdf');
    }
    status('PDF erstellt. Beim Ausdrucken 100 % / tatsächliche Grösse wählen.', 'success');
  });
}
