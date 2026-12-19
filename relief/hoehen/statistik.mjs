/** Höhenbereich und interpolierte Bodenhöhe bestimmen. */

export function terrainStats(grid) {
  let min = Infinity,
    max = -Infinity,
    missing = 0;
  for (const v of grid.values) {
    if (!Number.isFinite(v)) {
      missing++;
      continue;
    }
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return {
    min,
    max,
    missing,
    total: grid.values.length
  };
}
export function terrainElevationAtXY(t, x, y) {
  const { cols, rows, values } = t.grid;
  const d = t.dims;
  const cf = ((x - d.minX) / d.groundW) * (cols - 1);
  const rf = ((d.maxY - y) / d.groundH) * (rows - 1);
  const c0 = Math.max(0, Math.min(cols - 1, Math.floor(cf)));
  const r0 = Math.max(0, Math.min(rows - 1, Math.floor(rf)));
  const c1 = Math.min(cols - 1, c0 + 1),
    r1 = Math.min(rows - 1, r0 + 1);
  const tx = Math.max(0, Math.min(1, cf - c0)),
    ty = Math.max(0, Math.min(1, rf - r0));
  const v00 = values[r0 * cols + c0],
    v10 = values[r0 * cols + c1];
  const v01 = values[r1 * cols + c0],
    v11 = values[r1 * cols + c1];
  return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
}
