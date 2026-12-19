/** Verarbeitungsschritte koordinieren. Fehlende Höhen verhindern einen unvollständigen Export. */
import { appState, els, STAC_ITEMS, MAX_TILES, TILE_CONCURRENCY } from '../basis/kontext.mjs';
import { modelDimensions } from '../auswahl/masse.mjs';
import { outputGrid, loadPlansConcurrent } from '../hoehen/download.mjs';
import {
  chooseAutomaticResolution,
  stacBboxForDims,
  stacBbox,
  fetchStacItemsForBbox,
  makeTilePlans
} from '../hoehen/katalog.mjs';
import { debug, setStatus } from '../status/anzeige.mjs';
import { terrainStats } from '../hoehen/statistik.mjs';
import { recoverMissingCoverage } from '../hoehen/luecken.mjs';
import { recoverWithSwissAltiRegio } from '../hoehen/regio.mjs';
import { fillSmallGaps } from '../hoehen/naehte.mjs';
import { loadBuildingTriangles } from '../gebaeude/laden.mjs';
import { renderTerrainPreview } from '../vorschau/szene.mjs';
import { buildBinaryStl } from '../stl/ausgabe.mjs';

export async function generateTerrain() {
  if (!appState.rawSelection) return;
  els.generateBtn.disabled = true;
  els.downloadBtn.disabled = true;
  els.debug.textContent = '';
  els.resultInfo.textContent = '';
  appState.lastStlBlob = null;
  try {
    const d = modelDimensions();
    if (d.groundW > 80000 || d.groundH > 80000)
      throw new Error(
        'Version 8 ist auf Ausschnitte bis etwa 80 × 80 km begrenzt. Bitte ein kleineres Gebiet wählen.'
      );
    const grid = outputGrid(d);
    const sourceSetting = els.sourceResolution.value;
    const sourceRes =
      sourceSetting === 'auto' ? chooseAutomaticResolution(d, grid) : Number(sourceSetting);
    const meshSpacingM = Math.max(
      d.groundW / Math.max(1, grid.cols - 1),
      d.groundH / Math.max(1, grid.rows - 1)
    );
    const catalogueBbox = stacBboxForDims(d, 100);
    debug(`STAC: ${STAC_ITEMS}`);
    debug(`Karten-BBOX: ${stacBbox(appState.selectedBounds)}`);
    debug(
      `Rahmen: ${els.selectionShape.value} · Drehung ${d.angleDeg.toFixed(0)}°${els.fixedScaleEnabled.checked ? ` · fixer Massstab 1:${Math.round(Number(els.mapScale.value) || 25000).toLocaleString('de-CH')}` : ''}`
    );
    debug(`Abdeckungs-BBOX (aus tatsächlichem LV95-Modell): ${catalogueBbox}`);
    debug(
      `Mesh-Bodenabstand: ${meshSpacingM.toFixed(2)} m · gewählte Quelle: ${sourceRes} m${sourceSetting === 'auto' ? ' (automatisch)' : ''}`
    );
    const items = await fetchStacItemsForBbox(catalogueBbox);
    debug(`${items.length} STAC-Items gefunden.`);
    const plans = makeTilePlans(items, sourceRes);
    debug(
      `${plans.length} räumliche 1-km-Kacheln geplant; deterministische Primärquelle je Kachel; kein Jahrgangs-Fallback bei Downloadfehlern.`
    );
    if (!plans.length) throw new Error(`Keine swissALTI³D-GeoTIFFs für diesen Ausschnitt gefunden.`);
    if (plans.length > MAX_TILES)
      throw new Error(`${plans.length} Kacheln wären nötig. Bitte einen kleineren Ausschnitt wählen.`);
    const loadResult = await loadPlansConcurrent(plans, d, grid, (done, total) => {
      const pct = 12 + 68 * (done / total);
      setStatus(`Höhendaten ${done}/${total} · ${TILE_CONCURRENCY} parallele Downloads`, pct);
    });
    if (loadResult.fallbackUsed.length)
      debug(`${loadResult.fallbackUsed.length} Kacheln mit alternativer Primärquelle geladen.`);
    if (loadResult.failed.length) {
      debug(`${loadResult.failed.length} Kacheln nach allen Versuchen nicht geladen:`);
      for (const f of loadResult.failed.slice(0, 30))
        debug(`  ${f.plan.key}: ${f.errors.slice(-2).join(' | ')}`);
      if (loadResult.failed.length > 30) debug(`  … ${loadResult.failed.length - 30} weitere`);
    }
    setStatus('Rasterabdeckung prüfen', 82);
    let statsBeforeRecovery = terrainStats(grid);
    let recovery = {
      passes: 0,
      recovered: 0,
      queried: 0
    };
    if (statsBeforeRecovery.missing > 0) {
      debug(
        `Nach Erstladung fehlen ${statsBeforeRecovery.missing.toLocaleString('de-CH')} Punkte. Coverage-Recovery wird gestartet.`
      );
      recovery = await recoverMissingCoverage(grid, d, sourceRes, 82);
      debug(`Coverage-Recovery: ${recovery.recovered.toLocaleString('de-CH')} Punkte nachgeladen.`);
    }

    // If swissALTI³D has no coverage (typically just across the national border),
    // fill ONLY missing cells from swissALTIRegio. Existing high-resolution cells
    // remain untouched.
    let regioRecovery = {
      recovered: 0,
      items: 0,
      assetsTried: 0
    };
    const afterAlti3d = terrainStats(grid);
    if (afterAlti3d.missing > 0) {
      debug(
        `${afterAlti3d.missing.toLocaleString('de-CH')} Punkte weiterhin ohne swissALTI³D-Abdeckung. swissALTIRegio (10 m) wird als Grenzgebiets-Fallback versucht.`
      );
      regioRecovery = await recoverWithSwissAltiRegio(grid, d, 91);
      debug(
        `swissALTIRegio: ${regioRecovery.recovered.toLocaleString('de-CH')} Punkte ergänzt (${regioRecovery.items} STAC-Items; XYZ: ${regioRecovery.xyzTried || 0}, COG: ${regioRecovery.cogTried || 0} geprüft).`
      );
    }

    // Interpolate only genuinely isolated residual NoData cells after every
    // possible source has been tried. Never use interpolation to hide a
    // missing catalogue/download strip.
    setStatus('Isolierte Restlücken prüfen', 94);
    let filled = 0;
    let preFill = terrainStats(grid);
    if (els.smoothMissing.checked && preFill.missing > 0 && preFill.missing / preFill.total < 0.001) {
      filled = fillSmallGaps(grid, 20);
    }
    debug('Kachelregel v8.3.8: keine nachträgliche starre Z-Verschiebung einzelner 1-km-Kacheln.');
    const stats = terrainStats(grid);
    const missingPct = (stats.missing / stats.total) * 100;
    debug(
      `Raster: ${grid.cols} × ${grid.rows}; Erstbelegung: ${loadResult.totalWritten}; swissALTI³D-Recovery: ${recovery.recovered}; swissALTIRegio: ${regioRecovery.recovered}; isoliert interpoliert: ${filled}; Restlücken: ${missingPct.toFixed(4)} %`
    );
    if (!Number.isFinite(stats.min)) throw new Error('Keine gültigen Höhenwerte geladen.');
    // Critical invariant: never export a terrain with NaN / missing elevations.
    // A failed generation is preferable to a rectangular crater in the print.
    if (stats.missing > 0) {
      throw new Error(
        `Relief nicht erzeugt: ${stats.missing.toLocaleString('de-CH')} Höhenpunkte (${missingPct.toFixed(3)} %) fehlen noch. Es wird bewusst KEINE fehlerhafte STL mit Löchern erzeugt. Die Abdeckung wurde automatisch mit swissALTI³D-Fallbacks und swissALTIRegio geprüft. Bitte das technische Log melden; eine defekte STL wird nicht ausgegeben.`
      );
    }
    appState.terrain = {
      grid,
      dims: d,
      stats
    };
    appState.lastBuildingTriangles = null;
    appState.lastBuildingMeta = null;
    if (els.includeBuildings.checked) {
      const buildings = await loadBuildingTriangles(appState.terrain);
      appState.lastBuildingTriangles = buildings.triangles;
      appState.lastBuildingMeta = buildings.meta;
    }
    setStatus('3D-Vorschau erzeugen', 98);
    renderTerrainPreview(appState.terrain, appState.lastBuildingTriangles);
    await new Promise((r) => setTimeout(r, 20));
    setStatus('STL vorbereiten', 99);
    appState.lastStlBlob = await buildBinaryStl(appState.terrain, appState.lastBuildingTriangles);
    const stlMb = appState.lastStlBlob.size / 1024 / 1024;
    const elevRange = stats.max - stats.min;
    const modelReliefHeight = elevRange * d.mmPerMeter * Number(els.zExaggeration.value);
    const bInfo = appState.lastBuildingMeta
      ? ` · Gebäude: ${appState.lastBuildingMeta.triangleCount.toLocaleString('de-CH')} Dreiecke`
      : '';
    els.resultInfo.textContent = `Höhen: ${stats.min.toFixed(1)}–${stats.max.toFixed(1)} m · Reliefhöhe: ${modelReliefHeight.toFixed(1)} mm + Basis${bInfo} · STL: ${stlMb.toFixed(1)} MB`;
    els.downloadBtn.disabled = false;
    setStatus('Fertig', 100);
  } catch (err) {
    console.error(err);
    setStatus('Fehler', 0);
    els.statusText.textContent = err.message || String(err);
    debug(err.stack || String(err));
  } finally {
    els.generateBtn.disabled = !appState.rawSelection;
  }
}
