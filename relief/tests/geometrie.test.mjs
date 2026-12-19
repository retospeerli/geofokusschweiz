import test from 'node:test';
import assert from 'node:assert/strict';
import { gridPointWorld, worldToGridFraction } from '../koordinaten/modell.mjs';
import { terrainStats } from '../hoehen/statistik.mjs';

test('Auch bei gedrehtem Modell bleibt jeder Rasterpunkt an seinem Ort', () => {
  const grid = {cols: 101, rows: 51};
  for (const angleRad of [0, Math.PI / 3, Math.PI, -Math.PI / 4]) {
    const model = {centerX: 2693500, centerY: 1231500, groundW: 800, groundH: 400, angleRad};
    for (const [col, row] of [[0,0], [100,50], [50,25], [17,29]]) {
      const {x,y} = gridPointWorld(model, grid, col, row);
      const {cf,rf} = worldToGridFraction(model, grid, x, y);
      assert.ok(Math.abs(cf-col)<1e-7 && Math.abs(rf-row)<1e-7);
    }
  }
});
test('Fehlende Höhen zählen als Lücke und verfälschen den Höhenbereich nicht',()=>{
  assert.deepEqual(terrainStats({values:[453,NaN,560,501]}),{min:453,max:560,missing:1,total:4});
});
