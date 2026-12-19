/** Offene Gebäudeflächen am Geländerand schliessen. */
import { els } from '../basis/kontext.mjs';
import { terrainElevationAtXY } from '../hoehen/statistik.mjs';
import { modelPointKey2D } from './schnittpfade.mjs';
import * as THREE from 'three';

export function borderTerrainPoint(t, plane, uMm) {
  const baseMm = Number(els.baseThickness.value);
  const zExag = Number(els.zExaggeration.value);
  let x, y, px, py;
  if (plane.axis === 0) {
    x = plane.coord < 0 ? t.dims.minX : t.dims.maxX;
    y = t.dims.minY + (uMm + t.dims.depthMm / 2) / t.dims.mmPerMeter;
    px = plane.coord;
    py = uMm;
  } else {
    y = plane.coord < 0 ? t.dims.minY : t.dims.maxY;
    x = t.dims.minX + (uMm + t.dims.widthMm / 2) / t.dims.mmPerMeter;
    px = uMm;
    py = plane.coord;
  }
  x = Math.max(t.dims.minX, Math.min(t.dims.maxX, x));
  y = Math.max(t.dims.minY, Math.min(t.dims.maxY, y));
  const terr = terrainElevationAtXY(t, x, y);
  const z = baseMm + (terr - t.stats.min) * t.dims.mmPerMeter * zExag;
  return {
    p: [px, py, z]
  };
}
export function planeU(v, plane) {
  return plane.axis === 0 ? v.p[1] : v.p[0];
}
export function sampleTerrainClosure(t, plane, uFrom, uTo) {
  const span = Math.abs(uTo - uFrom);
  // Sample finely enough to match the visible side-wall profile, without
  // exploding triangle counts. The terrain mesh spacing is the natural scale.
  const meshStepMm = Math.max(0.08, Math.min(0.5, t.dims.widthMm / Math.max(2, t.grid.cols - 1)));
  const n = Math.max(1, Math.ceil(span / meshStepMm));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    pts.push(borderTerrainPoint(t, plane, uFrom + (uTo - uFrom) * f));
  }
  return pts;
}
export function compactCapContour(points, plane) {
  const out = [];
  const dist2 = (a, b) => {
    const au = planeU(a, plane),
      bu = planeU(b, plane);
    const dz = a.p[2] - b.p[2],
      du = au - bu;
    return du * du + dz * dz;
  };
  for (const p of points) {
    if (!out.length || dist2(out[out.length - 1], p) > 1e-10) out.push(p);
  }
  if (out.length > 2 && dist2(out[0], out[out.length - 1]) < 1e-10) out.pop();
  // Remove nearly collinear intermediate points in the 2D cut plane.
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i - 1 + out.length) % out.length],
        b = out[i],
        c = out[(i + 1) % out.length];
      const ax = planeU(b, plane) - planeU(a, plane),
        ay = b.p[2] - a.p[2];
      const bx = planeU(c, plane) - planeU(b, plane),
        by = c.p[2] - b.p[2];
      const cross = Math.abs(ax * by - ay * bx);
      const scale = Math.max(1e-9, Math.hypot(ax, ay) * Math.hypot(bx, by));
      if (cross / scale < 1e-7) {
        out.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return out;
}
export function appendTerrainClosedCaps(out, paths, plane, t) {
  let count = 0;
  for (const pathInfo of paths) {
    let chain = pathInfo.points.slice();
    if (pathInfo.closed && chain.length > 1) {
      if (modelPointKey2D(chain[0], plane) === modelPointKey2D(chain[chain.length - 1], plane))
        chain.pop();
    }
    if (chain.length < 2)
      return {
        ok: false,
        count
      };
    let contour;
    if (pathInfo.closed) {
      contour = chain;
    } else {
      const a = chain[0],
        b = chain[chain.length - 1];
      const ua = planeU(a, plane),
        ub = planeU(b, plane);
      const terrB = borderTerrainPoint(t, plane, ub);
      const terrA = borderTerrainPoint(t, plane, ua);
      // Cross-section follows the actual building shell from A→B, then drops
      // vertically to the terrain and follows the exact relief edge back to A.
      const ground = sampleTerrainClosure(t, plane, ub, ua);
      contour = [...chain, terrB, ...ground.slice(1, -1), terrA];
    }
    contour = compactCapContour(contour, plane);
    if (contour.length < 3)
      return {
        ok: false,
        count
      };
    const pts2 = contour.map((v) =>
      plane.axis === 0 ? new THREE.Vector2(v.p[1], v.p[2]) : new THREE.Vector2(v.p[0], v.p[2])
    );
    const tris = THREE.ShapeUtils.triangulateShape(pts2, []);
    if (!tris.length)
      return {
        ok: false,
        count
      };
    for (const tr of tris) {
      const A = contour[tr[0]].p.slice(),
        B = contour[tr[1]].p.slice(),
        C = contour[tr[2]].p.slice();
      const ux = B[0] - A[0],
        uy = B[1] - A[1],
        uz = B[2] - A[2];
      const vx = C[0] - A[0],
        vy = C[1] - A[1],
        vz = C[2] - A[2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz;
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
  return {
    ok: true,
    count
  };
}
export function appendValidatedCaps(out, loopSets, plane) {
  let count = 0;
  for (const loop of loopSets) {
    const contour = loop.map((v) =>
      plane.axis === 0 ? new THREE.Vector2(v.p[1], v.p[2]) : new THREE.Vector2(v.p[0], v.p[2])
    );
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    if (!tris.length && loop.length > 2)
      return {
        ok: false,
        count
      };
    for (const tr of tris) {
      const A = loop[tr[0]].p.slice(),
        B = loop[tr[1]].p.slice(),
        C = loop[tr[2]].p.slice();
      const ux = B[0] - A[0],
        uy = B[1] - A[1],
        uz = B[2] - A[2];
      const vx = C[0] - A[0],
        vy = C[1] - A[1],
        vz = C[2] - A[2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz;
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
  return {
    ok: true,
    count
  };
}
