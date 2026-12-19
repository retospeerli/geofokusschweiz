/** Gitterpositionen, Modellkoordinaten und gedrehte Weltkoordinaten aufeinander abbilden. */

export function localGroundToWorld(d, lx, ly) {
  const a = d.angleRad || 0;
  const ca = Math.cos(a),
    sa = Math.sin(a);
  return {
    x: d.centerX + lx * ca - ly * sa,
    y: d.centerY + lx * sa + ly * ca
  };
}
export function worldToLocalGround(d, x, y) {
  const dx = x - d.centerX,
    dy = y - d.centerY;
  const a = d.angleRad || 0;
  const ca = Math.cos(a),
    sa = Math.sin(a);
  return {
    lx: dx * ca + dy * sa,
    ly: -dx * sa + dy * ca
  };
}
export function gridPointWorld(d, grid, c, r) {
  const fx = grid.cols <= 1 ? 0 : c / (grid.cols - 1);
  const fy = grid.rows <= 1 ? 0 : r / (grid.rows - 1);
  const lx = (fx - 0.5) * d.groundW;
  const ly = (0.5 - fy) * d.groundH;
  return localGroundToWorld(d, lx, ly);
}
export function worldToGridFraction(d, grid, x, y) {
  const { lx, ly } = worldToLocalGround(d, x, y);
  const cf = (lx / d.groundW + 0.5) * (grid.cols - 1);
  const rf = (0.5 - ly / d.groundH) * (grid.rows - 1);
  return {
    cf,
    rf,
    lx,
    ly
  };
}
export function selectionCornersWorld(state) {
  const hw = state.groundW / 2,
    hh = state.groundH / 2;
  return [
    localGroundToWorld(state, -hw, hh),
    localGroundToWorld(state, hw, hh),
    localGroundToWorld(state, hw, -hh),
    localGroundToWorld(state, -hw, -hh)
  ];
}
