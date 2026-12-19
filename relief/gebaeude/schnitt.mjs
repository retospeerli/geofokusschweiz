/** Dreiecke an den Rändern des Modells zuschneiden. */
import * as THREE from 'three';

export function cloneClipVertex(v) {
  return {
    x: v.x,
    y: v.y,
    p: [v.p[0], v.p[1], v.p[2]]
  };
}
export function lerpClipVertex(a, b, t) {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    p: [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t, a.p[2] + (b.p[2] - a.p[2]) * t]
  };
}
export function makeBuildingClipPlanes(t) {
  return [
    {
      name: 'xmin',
      axis: 'x',
      coord: t.dims.minX,
      modelCoord: -t.dims.widthMm / 2,
      keep: 'ge',
      outward: 'negx'
    },
    {
      name: 'xmax',
      axis: 'x',
      coord: t.dims.maxX,
      modelCoord: t.dims.widthMm / 2,
      keep: 'le',
      outward: 'posx'
    },
    {
      name: 'ymin',
      axis: 'y',
      coord: t.dims.minY,
      modelCoord: -t.dims.depthMm / 2,
      keep: 'ge',
      outward: 'negy'
    },
    {
      name: 'ymax',
      axis: 'y',
      coord: t.dims.maxY,
      modelCoord: t.dims.depthMm / 2,
      keep: 'le',
      outward: 'posy'
    }
  ];
}
export function clipInsidePlane(v, plane, eps = 1e-9) {
  return plane.keep === 'ge' ? v[plane.axis] >= plane.coord - eps : v[plane.axis] <= plane.coord + eps;
}
export function clipPolygonAgainstPlane(poly, plane, segmentsOut) {
  if (!poly.length) return poly;
  const out = [];
  const intersections = [];
  let prev = poly[poly.length - 1];
  let prevIn = clipInsidePlane(prev, plane);
  for (const curr of poly) {
    const currIn = clipInsidePlane(curr, plane);
    if (currIn !== prevIn) {
      const denom = curr[plane.axis] - prev[plane.axis];
      const t = Math.abs(denom) < 1e-12 ? 0 : (plane.coord - prev[plane.axis]) / denom;
      const inter = lerpClipVertex(prev, curr, Math.max(0, Math.min(1, t)));
      inter[plane.axis] = plane.coord;
      if (plane.axis === 'x') inter.p[0] = plane.modelCoord;
      else inter.p[1] = plane.modelCoord;
      intersections.push(inter);
      out.push(inter);
    }
    if (currIn) out.push(curr);
    prev = curr;
    prevIn = currIn;
  }
  if (intersections.length === 2) segmentsOut.push([intersections[0], intersections[1]]);
  return out;
}
export function pointKey2D(v, plane, scale = 10000) {
  const u = plane.axis === 'x' ? v.p[1] : v.p[0];
  const w = v.p[2];
  return `${Math.round(u * scale)}:${Math.round(w * scale)}`;
}
export function buildCapLoopsFromSegments(segments, plane) {
  const nodeMap = new Map();
  const edges = [];
  const addNode = (v) => {
    const key = pointKey2D(v, plane);
    if (!nodeMap.has(key))
      nodeMap.set(key, {
        key,
        pt: v,
        edges: []
      });
    return nodeMap.get(key);
  };
  for (const seg of segments) {
    const a = addNode(seg[0]),
      b = addNode(seg[1]);
    if (a.key === b.key) continue;
    const edge = {
      a: a.key,
      b: b.key,
      used: false
    };
    const idx = edges.push(edge) - 1;
    a.edges.push(idx);
    b.edges.push(idx);
  }
  const loops = [];
  for (let i = 0; i < edges.length; i++) {
    if (edges[i].used) continue;
    const first = edges[i];
    first.used = true;
    let startKey = first.a;
    let prevKey = first.a;
    let currKey = first.b;
    const loop = [nodeMap.get(startKey).pt, nodeMap.get(currKey).pt];
    let guard = 0;
    while (currKey !== startKey && guard++ < 10000) {
      const node = nodeMap.get(currKey);
      if (!node) break;
      const nextEdgeIdx =
        node.edges.find(
          (ei) =>
            !edges[ei].used &&
            ((edges[ei].a === currKey && edges[ei].b !== prevKey) ||
              (edges[ei].b === currKey && edges[ei].a !== prevKey))
        ) ?? node.edges.find((ei) => !edges[ei].used);
      if (nextEdgeIdx == null) break;
      const e = edges[nextEdgeIdx];
      e.used = true;
      const nextKey = e.a === currKey ? e.b : e.a;
      if (nextKey !== startKey) loop.push(nodeMap.get(nextKey).pt);
      prevKey = currKey;
      currKey = nextKey;
    }
    if (currKey === startKey && loop.length >= 3) loops.push(loop);
  }
  return loops;
}
export function appendCapTrianglesForPlane(out, segments, plane) {
  let count = 0;
  const loops = buildCapLoopsFromSegments(segments, plane);
  for (const loop of loops) {
    const contour = loop.map((v) =>
      plane.axis === 'x' ? new THREE.Vector2(v.p[1], v.p[2]) : new THREE.Vector2(v.p[0], v.p[2])
    );
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const tri of tris) {
      const A = loop[tri[0]].p.slice();
      const B = loop[tri[1]].p.slice();
      const C = loop[tri[2]].p.slice();
      const ux = B[0] - A[0],
        uy = B[1] - A[1],
        uz = B[2] - A[2];
      const vx = C[0] - A[0],
        vy = C[1] - A[1],
        vz = C[2] - A[2];
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const sign =
        plane.outward === 'negx'
          ? -nx
          : plane.outward === 'posx'
            ? nx
            : plane.outward === 'negy'
              ? -ny
              : ny;
      if (sign < 0) out.push(...A, ...C, ...B);
      else out.push(...A, ...B, ...C);
      count++;
    }
  }
  return count;
}
