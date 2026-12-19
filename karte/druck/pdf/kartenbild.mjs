/** Druckkarte in begrenzten Blöcken abrufen und einpassen. */
import { cartographyForScale } from '../../grundlagen/cartography.mjs';
import { printPixels } from '../printdata.mjs';
import { freshPdf, addAttribution } from './dokument.mjs';
import { abortErr, appState, MASK_LIGHTEN_ALPHA } from '../../basis/kontext.mjs';
import { printedBlockBounds, wmsGetMapUrl } from '../../grundlagen/mapservice.mjs';
import { colourizeBlock } from '../raster/rasterexport.mjs';
import { status, cfg } from '../../einstellungen/formular.mjs';
import { overlayPdf } from '../../zeichnen/ausgabe.mjs';
import { tilePlan, tileUrl, toPaper } from '../../grundlagen/core.mjs';
import { highlightParts, applyGeometryPath } from '../../gebiete/regions.mjs';
import { renderAerialZones } from '../../luftbild/luftbildzonen.mjs';

export async function pdfWmsMap(l, signal) {
  const style = cartographyForScale(l.scale, l.mapStyle);
  const total = printPixels(l),
    chunk = 1024;
  const cols = Math.ceil(total.width / chunk),
    rows = Math.ceil(total.height / chunk);
  const blocks = cols * rows;
  if (blocks > 1200)
    throw new Error(
      `${blocks} WMS-Druckblöcke wären nötig. Bitte für grosse Formate Originaldruck oder geringere DPI wählen.`
    );
  const pdf = freshPdf(l);
  pdf.saveGraphicsState();
  pdf.rect(l.margin, l.margin, l.innerW, l.innerH, null);
  pdf.clip();
  pdf.discardPath();
  let count = 0;
  for (let iy = 0; iy < rows; iy++)
    for (let ix = 0; ix < cols; ix++) {
      if (signal?.aborted) throw abortErr();
      const x0 = ix * chunk,
        y0 = iy * chunk;
      const w = Math.min(chunk, total.width - x0),
        h = Math.min(chunk, total.height - y0);
      const bbox = printedBlockBounds(l, total, x0, y0, w, h);
      const url = wmsGetMapUrl(style.wmts, bbox, w, h);
      let response = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          response = await fetch(url, {
            signal
          });
          if (response.ok && (response.headers.get('content-type') || '').startsWith('image/')) break;
          if (response.ok)
            throw new Error(
              `WMS lieferte statt einer Karte ${response.headers.get('content-type') || 'unbekannten Inhalt'}.`
            );
          if (attempt === 2)
            throw new Error(`WMS HTTP ${response.status} bei Block ${ix + 1}/${iy + 1}.`);
        } catch (e) {
          if (signal.aborted) throw abortErr();
          if (attempt === 2) throw e;
        }
        await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
      }
      if (!response?.ok) throw new Error('Kartenabruf fehlgeschlagen.');
      const mime = response.headers.get('content-type') || 'image/jpeg';
      const bmp = await createImageBitmap(
        new Blob([await response.arrayBuffer()], {
          type: mime
        })
      );
      const raw = document.createElement('canvas');
      raw.width = w;
      raw.height = h;
      raw.getContext('2d').drawImage(bmp, 0, 0, w, h);
      bmp.close?.();
      const out = colourizeBlock(raw, w, h, appState.selectedRegion, l, total, x0, y0, appState.mode);
      const paperX = l.margin + (x0 / total.width) * l.innerW,
        paperY = l.margin + (y0 / total.height) * l.innerH;
      const paperW = (w / total.width) * l.innerW,
        paperH = (h / total.height) * l.innerH;
      pdf.addImage(
        out.toDataURL('image/jpeg', 0.97),
        'JPEG',
        paperX,
        paperY,
        paperW,
        paperH,
        undefined,
        'NONE'
      );
      count++;
      if (count % 3 === 0 || count === blocks) {
        status(`WMS-Kartendruck ${style.label}: ${count}/${blocks} Bildblöcke …`);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
  pdf.restoreGraphicsState();
  overlayPdf(pdf, l);
  addAttribution(pdf, l);
  return pdf;
}
export async function pdfMap(l, signal) {
  if (appState.mode === 'karte' || appState.mode === 'grau') return pdfWmsMap(l, signal);
  const plan = tilePlan(cfg());
  if (plan.tiles.length > 3200)
    throw new Error(
      `Zu viele Kacheln (${plan.tiles.length}). Papierformat/Massstab kleiner oder Ausgabeziel niedriger wählen.`
    );
  const pdf = freshPdf(l);
  pdf.saveGraphicsState();
  pdf.rect(l.margin, l.margin, l.innerW, l.innerH, null);
  pdf.clip();
  pdf.discardPath();
  const size = (plan.resolution * 256 * 1000) / l.scale;
  for (let index = 0; index < plan.tiles.length; index += 6) {
    if (signal.aborted) throw abortErr();
    const batch = plan.tiles.slice(index, index + 6);
    const loaded = await Promise.all(
      batch.map(async (tile) => {
        const url = tileUrl(appState.mode, plan.z, tile.x, tile.y, l.scale, l.mapStyle);
        let response = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            response = await fetch(url, {
              signal
            });
            if (response.ok) break;
          } catch (e) {
            if (signal.aborted) throw abortErr();
            if (attempt === 2) throw e;
          }
        }
        if (!response?.ok)
          throw new Error(
            `WMTS-Kachel ${tile.x}/${tile.y} fehlt (HTTP ${response?.status}). PDF nicht erstellt.`
          );
        const mime = response.headers.get('content-type') || '';
        if (!mime.includes('image/'))
          throw new Error('WMTS lieferte keine Bilddaten – Export abgebrochen.');
        return {
          tile,
          buffer: new Uint8Array(await response.arrayBuffer())
        };
      })
    );
    for (const { tile, buffer } of loaded) {
      const [x, y] = toPaper(l, tile.minE, tile.maxN);
      if (appState.selectedRegion || appState.mode === 'grau') {
        const bitmap = await createImageBitmap(
          new Blob([buffer], {
            type: 'image/jpeg'
          })
        );
        const base = document.createElement('canvas');
        base.width = 256;
        base.height = 256;
        const bctx = base.getContext('2d');
        bctx.drawImage(bitmap, 0, 0, 256, 256);
        bitmap.close?.();
        const composited = document.createElement('canvas');
        composited.width = 256;
        composited.height = 256;
        const cctx = composited.getContext('2d');
        cctx.filter = 'grayscale(1)';
        cctx.drawImage(base, 0, 0);
        cctx.filter = 'none';
        if (appState.selectedRegion && appState.mode !== 'grau' && appState.mode !== 'luftbild') {
          cctx.fillStyle = `rgba(255,255,255,${MASK_LIGHTEN_ALPHA})`;
          cctx.fillRect(0, 0, 256, 256);
          for (const geometry of highlightParts(appState.selectedRegion)) {
            cctx.save();
            applyGeometryPath(cctx, geometry, (e, n) => [
              (e - tile.minE) / plan.resolution,
              (tile.maxN - n) / plan.resolution
            ]);
            cctx.clip('evenodd');
            cctx.drawImage(base, 0, 0);
            cctx.restore();
          }
        }
        const finalTile =
          appState.selectedRegion && appState.mode === 'luftbild'
            ? renderAerialZones(
                base,
                256,
                256,
                appState.selectedRegion,
                appState.selectedRegion.swissLandGeometry,
                {
                  b: {
                    minE: tile.minE,
                    maxN: tile.maxN
                  },
                  groundW: plan.resolution * 256,
                  groundH: plan.resolution * 256
                },
                {
                  width: 256,
                  height: 256
                },
                0,
                0,
                appState.smudgeStrokes
              )
            : composited;
        pdf.addImage(
          finalTile.toDataURL('image/jpeg', 0.97),
          'JPEG',
          x,
          y,
          size,
          size,
          undefined,
          'FAST'
        );
      } else pdf.addImage(buffer, 'JPEG', x, y, size, size, undefined, 'FAST');
    }
    status(
      `Druck-PDF: ${Math.min(index + 6, plan.tiles.length)}/${plan.tiles.length} WMTS-Kacheln (${plan.resolution} m/Pixel) …`
    );
    // Yield to browser after each batch to keep buttons responsive.
    await new Promise((ok) => setTimeout(ok, 0));
  }
  pdf.restoreGraphicsState();
  overlayPdf(pdf, l);
  addAttribution(pdf, l);
  return pdf;
}
