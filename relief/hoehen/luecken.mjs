/** Fehlende Abdeckung bestimmen und weitere Kacheln abrufen. */
import { gridPointWorld } from '../koordinaten/modell.mjs';
import { terrainStats } from './statistik.mjs';
import { stacBboxForDims, fetchStacItemsForBbox, makeTilePlans } from './katalog.mjs';
import { setStatus } from '../status/anzeige.mjs';
import { loadPlansConcurrent } from './download.mjs';

export // Missing-coverage recovery works in the same 1-km tile index system.
function missingTileKeys(grid, d, neighbourRing = 1) {
  const keys = new Set();
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.cols; c++) {
      const i = r * grid.cols + c;
      if (Number.isFinite(grid.values[i])) continue;
      const pt = gridPointWorld(d, grid, c, r);
      const x = pt.x;
      const y = pt.y;
      const tx = Math.floor(x / 1000);
      const ty = Math.floor(y / 1000);
      for (let dx = -neighbourRing; dx <= neighbourRing; dx++) {
        for (let dy = -neighbourRing; dy <= neighbourRing; dy++) {
          keys.add(`${tx + dx}-${ty + dy}`);
        }
      }
    }
  }
  return keys;
}
export async function recoverMissingCoverage(grid, d, preferredResolution, progressBase = 82) {
  let stats = terrainStats(grid);
  if (!stats.missing)
    return {
      passes: 0,
      recovered: 0,
      queried: 0
    };
  const before = stats.missing;
  let queried = 0;

  // A larger catalogue bbox guarantees that tiles intersecting the true LV95
  // model rectangle are discoverable even close to projection/selection edges.
  for (let pass = 1; pass <= 2 && stats.missing > 0; pass++) {
    const needed = missingTileKeys(grid, d, 1);
    const bbox = stacBboxForDims(d, pass === 1 ? 1600 : 2600);
    setStatus(`Abdeckung vervollständigen · Durchgang ${pass}`, progressBase + pass * 2);
    const items = await fetchStacItemsForBbox(bbox);
    queried += items.length;
    const plans = makeTilePlans(items, preferredResolution).filter((p) => needed.has(p.key));
    if (!plans.length) break;
    await loadPlansConcurrent(plans, d, grid, () => {});
    stats = terrainStats(grid);
  }
  return {
    passes: 2,
    recovered: before - stats.missing,
    queried
  };
}
