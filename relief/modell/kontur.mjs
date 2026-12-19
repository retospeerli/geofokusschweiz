/** Form der Grundplatte und abgerundete Ränder bestimmen. */
import { els, MODEL_CORNER_RADIUS_MM, MODEL_CORNER_ARC_SEGMENTS } from '../basis/kontext.mjs';

export function zMm(elev, terrainObj) {
  const base = Number(els.baseThickness.value);
  const exag = Number(els.zExaggeration.value);
  return base + (elev - terrainObj.stats.min) * terrainObj.dims.mmPerMeter * exag;
}
export function roundedRectPolygon(
  w,
  h,
  radius = MODEL_CORNER_RADIUS_MM,
  arcSegments = MODEL_CORNER_ARC_SEGMENTS
) {
  const hw = w / 2,
    hh = h / 2;
  const r = Math.max(0, Math.min(radius, hw, hh));
  if (r <= 1e-9)
    return [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh]
    ];
  const out = [];
  const arcs = [
    [hw - r, -hh + r, -Math.PI / 2, 0],
    [hw - r, hh - r, 0, Math.PI / 2],
    [-hw + r, hh - r, Math.PI / 2, Math.PI],
    [-hw + r, -hh + r, Math.PI, (3 * Math.PI) / 2]
  ];
  for (const [cx, cy, a0, a1] of arcs) {
    for (let i = 0; i <= arcSegments; i++) {
      const a = a0 + (a1 - a0) * (i / arcSegments);
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  }
  return out;
}
export function pointInsideRoundedRect(x, y, w, h, radius = MODEL_CORNER_RADIUS_MM) {
  const hw = w / 2,
    hh = h / 2,
    r = Math.max(0, Math.min(radius, hw, hh));
  const ax = Math.abs(x),
    ay = Math.abs(y);
  if (ax > hw + 1e-7 || ay > hh + 1e-7) return false;
  if (r <= 1e-9 || ax <= hw - r || ay <= hh - r) return true;
  const dx = ax - (hw - r),
    dy = ay - (hh - r);
  return dx * dx + dy * dy <= r * r + 1e-7;
}
export function clipPolyAgainstConvexXY(poly, clip) {
  let out = poly;
  const eps = 1e-8;
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i],
      b = clip[(i + 1) % clip.length];
    const ex = b[0] - a[0],
      ey = b[1] - a[1];
    const inside = (p) => ex * (p[1] - a[1]) - ey * (p[0] - a[0]) >= -eps;
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const P = input[j],
        Q = input[(j + 1) % input.length];
      const pin = inside(P),
        qin = inside(Q);
      if (pin && qin) out.push(Q);
      else if (pin !== qin) {
        const dx = Q[0] - P[0],
          dy = Q[1] - P[1];
        const den = ex * dy - ey * dx;
        if (Math.abs(den) > 1e-12) {
          const t = (ey * (P[0] - a[0]) - ex * (P[1] - a[1])) / den;
          const u = Math.max(0, Math.min(1, t));
          const I = [P[0] + dx * u, P[1] + dy * u, P[2] + (Q[2] - P[2]) * u];
          out.push(I);
        }
        if (!pin && qin) out.push(Q);
      }
    }
  }
  return out;
}
export function clipBoundarySegmentsForEdge(p, q, clip) {
  // Return every rounded-rectangle segment on which BOTH endpoints lie.
  // This is the key to a watertight wall: the wall is generated from the
  // exact boundary edges produced by clipping the terrain triangles.
  const hits = [];
  const eps = 1e-5;
  const onSegment = (v, a, b) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-16) return false;
    const cross = Math.abs(dx * (v[1] - a[1]) - dy * (v[0] - a[0]));
    if (cross > eps * Math.sqrt(l2)) return false;
    const t = ((v[0] - a[0]) * dx + (v[1] - a[1]) * dy) / l2;
    return t >= -eps && t <= 1 + eps;
  };
  for (let i = 0; i < clip.length; i++) {
    const a = clip[i],
      b = clip[(i + 1) % clip.length];
    if (onSegment(p, a, b) && onSegment(q, a, b)) hits.push(i);
  }
  return hits;
}
export function clippedPolyBoundaryEdges(poly, clip) {
  const edges = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    if (clipBoundarySegmentsForEdge(a, b, clip).length) edges.push([a, b]);
  }
  return edges;
}
export function terrainZAtModelXY(t, x, y) {
  const { cols, rows, values } = t.grid;
  const w = t.dims.widthMm,
    h = t.dims.depthMm;
  const cf = (x / w + 0.5) * (cols - 1);
  const rf = (0.5 - y / h) * (rows - 1);
  const c0 = Math.max(0, Math.min(cols - 1, Math.floor(cf)));
  const r0 = Math.max(0, Math.min(rows - 1, Math.floor(rf)));
  const c1 = Math.min(cols - 1, c0 + 1),
    r1 = Math.min(rows - 1, r0 + 1);
  const tx = Math.max(0, Math.min(1, cf - c0)),
    ty = Math.max(0, Math.min(1, rf - r0));
  const z00 = zMm(values[r0 * cols + c0], t),
    z10 = zMm(values[r0 * cols + c1], t);
  const z01 = zMm(values[r1 * cols + c0], t),
    z11 = zMm(values[r1 * cols + c1], t);
  return (z00 * (1 - tx) + z10 * tx) * (1 - ty) + (z01 * (1 - tx) + z11 * tx) * ty;
}
