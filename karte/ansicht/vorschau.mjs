/** Vorschau aus Kartenbild, Gebietsmaske, Koordinatennetz und Zeichnung zusammensetzen. */
import { appState, $, ctx, MASK_LIGHTEN_ALPHA, cache, canvas } from '../basis/kontext.mjs';
import {
  layout,
  tilePlan,
  tileSpan,
  enumerateTiles,
  toPaper,
  SOURCES,
  tileUrl
} from '../grundlagen/core.mjs';
import { cfg, status, errorText, format, syncScaleChips } from '../einstellungen/formular.mjs';
import { cartographyForScale, cartographyDescription } from '../grundlagen/cartography.mjs';
import { resizeSheet, renderFrame, drawContours, finishFrame, currentGameGrid } from './papier.mjs';
import { drawWmsPreview, previewTileZoom, previewTile } from './kacheln.mjs';
import { previewParts } from '../gebiete/landesgrenze.mjs';
import { applyGeometryPath } from '../gebiete/regions.mjs';
import { renderAerialZones } from '../luftbild/luftbildzonen.mjs';
import { drawGameDrawingCanvas } from '../zeichnen/spiel.mjs';
import { maskIncompleteCanvas, drawGameGridCanvas } from '../koordinaten/grid.mjs';
import { routeCredit } from '../zeichnen/projekt.mjs';
import { newHeightGrid, estimatedHeightTileCount } from '../hoehenlinien/heights.mjs';
import { printPixels, choosePrintProduct, expectedNativeDpi } from '../druck/printdata.mjs';
import { syncSmudgeUI } from '../luftbild/pinsel/werkzeug.mjs';

export function draw() {
  appState.renderTimer = null;
  let l, plan;
  try {
    l = layout(cfg());
    plan = appState.mode === 'luftbild' ? tilePlan(cfg()) : null;
  } catch (e) {
    status(errorText(e), 'error');
    $('cartographyInfo').textContent = errorText(e);
    $('quality').textContent = 'Keine massstabsgetreue Landeskarten-Ausgabe möglich.';
    return;
  }
  const style =
    appState.mode === 'karte' || appState.mode === 'grau'
      ? cartographyForScale(l.scale, l.mapStyle)
      : null;
  $('cartographyInfo').hidden = !style;
  if (style) {
    $('cartographyInfo').textContent = cartographyDescription(style);
    $('cartographyInfo').classList.toggle('scale-warning', !style.exact);
  }
  resizeSheet(l);
  renderFrame(l);
  if (appState.mode === 'kontur') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(l.margin, l.margin, l.innerW, l.innerH);
    if (
      appState.contourResult &&
      appState.contourLayout?.b.minE === l.b.minE &&
      appState.contourLayout?.b.maxN === l.b.maxN &&
      appState.contourLayout?.scale === l.scale
    )
      drawContours(l, appState.contourResult);
    else {
      ctx.fillStyle = '#71829a';
      ctx.textAlign = 'center';
      ctx.font = '4px system-ui,sans-serif';
      ctx.fillText('Höhenlinien berechnen', l.w / 2, l.h / 2);
    }
  } else if (style) {
    drawWmsPreview(l, style);
  } else {
    const z = previewTileZoom(l),
      span = tileSpan(z),
      tiles = enumerateTiles(l.b, z),
      size = (span * 1000) / l.scale;
    let missing = 0,
      loaded = 0;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    for (const tile of tiles) {
      const [x, y] = toPaper(l, tile.minE, tile.maxN),
        k = `${appState.mode}:${style?.wmts || SOURCES[appState.mode].id}:${z}:${tile.x}:${tile.y}`;
      const entry = previewTile(k, tileUrl(appState.mode, z, tile.x, tile.y, l.scale, l.mapStyle));
      if (entry.state === 'ready') {
        if (
          (appState.selectedRegion && appState.mode !== 'grau' && appState.mode !== 'luftbild') ||
          appState.mode === 'grau'
        ) {
          ctx.filter = 'grayscale(1)';
          ctx.drawImage(entry.img, x - 0.003, y - 0.003, size + 0.006, size + 0.006);
          ctx.filter = 'none';
          if (appState.mode !== 'grau') {
            ctx.fillStyle = `rgba(255,255,255,${MASK_LIGHTEN_ALPHA})`;
            ctx.fillRect(x - 0.003, y - 0.003, size + 0.006, size + 0.006);
          }
        } else ctx.drawImage(entry.img, x - 0.003, y - 0.003, size + 0.006, size + 0.006);
        ctx.filter = 'none';
        loaded++;
      } else {
        missing++;
        ctx.fillStyle = '#eaf0f6';
        ctx.fillRect(x, y, size, size);
      }
    }
    if (appState.selectedRegion && appState.mode !== 'grau' && appState.mode !== 'luftbild') {
      // Each feature is a SEPARATE clipping pass: do not combine municipality
      // and lakes with evenodd, because overlapping polygons would cancel.
      for (const geometry of previewParts(appState.selectedRegion)) {
        ctx.save();
        applyGeometryPath(ctx, geometry, (e, n) => toPaper(l, e, n));
        ctx.clip('evenodd');
        for (const tile of tiles) {
          const [x, y] = toPaper(l, tile.minE, tile.maxN),
            entry = cache.get(
              `${appState.mode}:${style?.wmts || SOURCES[appState.mode].id}:${z}:${tile.x}:${tile.y}`
            );
          if (entry?.state === 'ready')
            ctx.drawImage(entry.img, x - 0.003, y - 0.003, size + 0.006, size + 0.006);
        }
        ctx.restore();
      }
    }
    if (
      missing &&
      missing === tiles.length &&
      tiles.every(
        (t) =>
          cache.get(`${appState.mode}:${style?.wmts || SOURCES[appState.mode].id}:${z}:${t.x}:${t.y}`)
            ?.state === 'error'
      )
    )
      status(
        'WMTS-Vorschau konnte nicht geladen werden. Internetzugang oder Zugriff auf swisstopo prüfen.',
        'error'
      );
    $('tileText').textContent =
      `WMTS: ${loaded}/${tiles.length} Kacheln · ${style?.label || 'SWISSIMAGE'} · Zoom ${z}`;
  }
  if (appState.mode === 'luftbild' && appState.selectedRegion) {
    // Apply the full selected municipality/canton mask once over the assembled
    // image; do NOT apply grayscale tile by tile and accidentally erase colours.
    const sx = Math.round((canvas.width * l.margin) / l.w),
      sy = Math.round((canvas.height * l.margin) / l.h);
    const sw = Math.max(1, Math.round((canvas.width * l.innerW) / l.w));
    const sh = Math.max(1, Math.round((canvas.height * l.innerH) / l.h));
    const raw = document.createElement('canvas');
    raw.width = sw;
    raw.height = sh;
    raw.getContext('2d').drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
    const local = {
      ...appState.selectedRegion,
      geometry: appState.selectedRegion.previewGeometry || appState.selectedRegion.geometry,
      swissLandGeometry:
        appState.selectedRegion.previewSwissLandGeometry || appState.selectedRegion.swissLandGeometry
    };
    const result = renderAerialZones(
      raw,
      sw,
      sh,
      local,
      local.swissLandGeometry,
      l,
      {
        width: sw,
        height: sh
      },
      0,
      0,
      appState.smudgeStrokes
    );
    ctx.drawImage(result, l.margin, l.margin, l.innerW, l.innerH);
  }
  finishFrame(l);
  let gameGrid = null,
    gridError = null;
  try {
    gameGrid = currentGameGrid(l);
  } catch (err) {
    gridError = errorText(err);
    $('gameGridInfo').textContent = gridError;
  }
  if (gameGrid?.fullCellsOnly) {
    drawGameDrawingCanvas(ctx, l, appState.drawing, {
      pending: appState.drawTool === 'route' ? appState.pendingStart : null
    });
    maskIncompleteCanvas(ctx, l, gameGrid);
    drawGameGridCanvas(ctx, l, gameGrid);
  } else {
    if (gameGrid) drawGameGridCanvas(ctx, l, gameGrid);
    drawGameDrawingCanvas(ctx, l, appState.drawing, {
      pending: appState.drawTool === 'route' ? appState.pendingStart : null
    });
  }
  if (gameGrid?.fullCellsOnly) {
    $('gameGridInfo').textContent = gameGrid.empty
      ? 'Kein vollständiges Rasterfeld im Ausschnitt! Kleinere Rasterweite oder grösseren Kartenausschnitt wählen.'
      : `${gameGrid.cols.length} ganze Spalten × ${gameGrid.rows.length} ganze Zeilen = ${gameGrid.cols.length * gameGrid.rows.length} vollständige Felder. Abgeschnittene Kacheln sind weiss ausgeblendet.`;
  } else if (!gridError) $('gameGridInfo').textContent = 'Aus: Randfelder werden wie bisher angezeigt.';
  document.querySelector('.map-credit').textContent = appState.drawing.routes.length
    ? '© swisstopo · Routing: © ' + routeCredit()
    : '© swisstopo';
  const n = appState.mode === 'kontur' ? 'Höhenlinien – swissALTI³D' : SOURCES[appState.mode].label;
  $('extentText').textContent =
    `${(l.groundW / 1000).toFixed(2)} × ${(l.groundH / 1000).toFixed(2)} km Gelände`;
  $('detailText').textContent = `Zentrum: ${format(l.e)} / ${format(l.n)} · ${n}`;
  $('paperText').textContent =
    `${cfg().paper === 'Benutzerdefiniert' ? `Benutzerdefiniert ${format(l.w, 1)} × ${format(l.h, 1)} mm` : cfg().paper + ' ' + (cfg().orientation === 'quer' ? 'quer' : 'hoch')} · 1:${format(l.scale)}`;
  if (appState.mode === 'kontur') {
    try {
      let h = newHeightGrid(l.b, Number($('sampling').value));
      $('tileText').textContent =
        `Raster: ${format(h.nx)} × ${format(h.ny)} · ${format(h.nx * h.ny)} Werte · ca. ${format(estimatedHeightTileCount(l.b))} Höhenkacheln (2 m)`;
    } catch (e) {
      $('tileText').textContent = e.message;
    }
    $('quality').textContent =
      `Vektor-PDF und SVG: exakt 1:${format(l.scale)} bei 100 % Druck. Höhenraster aus swissALTI³D (2 m Quelldaten).`;
  } else {
    const target = printPixels(l),
      p = choosePrintProduct(l.scale, appState.mode, l.mapStyle),
      expected = expectedNativeDpi(l.scale, p.expectedGsd);
    if ($('exportSource').value === 'original') {
      $('quality').textContent =
        `${style ? style.label + ' · ' : ''}${appState.mode === 'luftbild' ? 'SWISSIMAGE-Streaming-PDF (A0-fähig)' : 'Originaldruck'}: ${l.dpi} dpi · ${format(target.width)} × ${format(target.height)} Pixel · ${format(target.blocks)} Blöcke. Quelle: ${p.description}. Erwartete Quellauflösung: ${format(expected)} dpi${appState.mode === 'luftbild' ? ' (SWISSIMAGE je nach Gebiet)' : ''}. ${expected + 1 < l.dpi ? 'Achtung: Quellendetails unter Druck-DPI, keine künstlichen Details!' : ''}${appState.mode === 'luftbild' && $('allowMissingOrtho').checked ? ' · Hinweis: Fehlende SWISSIMAGE-Originaldaten werden zuerst mit dem swisstopo-Bilddienst ergänzt, verbleibende Restlücken nötigenfalls weiss markiert.' : ''}`;
    } else if (style)
      $('quality').textContent =
        `${style.label} · WMS-Schnelldruck: ${l.dpi} dpi als PDF-Ausgaberaster. Kein Original-COG: WMS-Kartenbilder ersetzen die originalen 508-dpi-Druckdaten NICHT.`;
    else {
      const effective = plan.actualDpi,
        limit = plan.tiles.length > 3200;
      $('quality').textContent =
        `WMTS-Schnelldruck: ${l.dpi} dpi PDF-Ziel · WMTS-Raster: ${plan.resolution} m/Pixel (≈ ${format(effective)} Quellen-dpi) · ${format(plan.tiles.length)} Kacheln${limit ? ' · zu viele für Browser' : ''}. Die WMTS-Bilder ersetzen die originalen Druckdaten NICHT.`;
    }
  }
}
export function schedule(debounce = true) {
  syncSmudgeUI();
  if (appState.renderTimer) clearTimeout(appState.renderTimer);
  appState.renderTimer = setTimeout(draw, debounce ? 90 : 60);
  syncScaleChips();
}
