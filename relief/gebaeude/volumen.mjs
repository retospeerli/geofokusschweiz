/** Gebäude als Volumenkörper beschneiden. */
import { appState } from '../basis/kontext.mjs';
import * as THREE from 'three';

export function triangleIndices(idx, ti) {
  return idx
    ? [idx.getX(ti * 3), idx.getX(ti * 3 + 1), idx.getX(ti * 3 + 2)]
    : [ti * 3, ti * 3 + 1, ti * 3 + 2];
}
export async function getCsgModule() {
  if (!appState.CsgModulePromise) {
    appState.CsgModulePromise = import('../../bibliotheken/csg.js');
  }
  return appState.CsgModulePromise;
}
export async function getBufferUtils() {
  if (!appState.BufferUtilsPromise) {
    appState.BufferUtilsPromise = import('three/addons/utils/BufferGeometryUtils.js');
  }
  return appState.BufferUtilsPromise;
}
export function geometryTrianglesToArray(geometry) {
  const out = [];
  const pos = geometry.getAttribute('position');
  const idx = geometry.index;
  if (!pos) return out;
  const start = Math.max(0, geometry.drawRange?.start || 0);
  const rawCount = Number.isFinite(geometry.drawRange?.count)
    ? geometry.drawRange.count
    : idx
      ? idx.count
      : pos.count;
  const end = Math.min(idx ? idx.count : pos.count, start + rawCount);
  const readVertex = (i) => [pos.getX(i), pos.getY(i), pos.getZ(i)];
  for (let i = start; i + 2 < end; i += 3) {
    const ia = idx ? idx.getX(i) : i;
    const ib = idx ? idx.getX(i + 1) : i + 1;
    const ic = idx ? idx.getX(i + 2) : i + 2;
    out.push(...readVertex(ia), ...readVertex(ib), ...readVertex(ic));
  }
  return out;
}
export async function hardCropBuildingSolid(fullTriangles, t) {
  // Second-stage boolean crop. This is intentionally used only for border
  // buildings where the lightweight polygon clip could not produce a validated
  // closed cap. The input remains the complete watertight building body.
  const { Brush, Evaluator, INTERSECTION } = await getCsgModule();
  const { mergeVertices } = await getBufferUtils();
  let geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(fullTriangles, 3));
  geom = mergeVertices(geom, 1e-5);
  geom.computeVertexNormals();
  geom.deleteAttribute('uv');
  geom.deleteAttribute('uv1');
  geom.deleteAttribute('color');
  geom.computeBoundingBox();
  const bb = geom.boundingBox;
  if (!bb || !Number.isFinite(bb.min.z) || !Number.isFinite(bb.max.z))
    throw new Error('ungültige Gebäude-Boundingbox');
  const padZ = Math.max(10, (bb.max.z - bb.min.z) * 0.25 + 2);
  const boxHeight = bb.max.z - bb.min.z + 2 * padZ;
  const boxCenterZ = (bb.max.z + bb.min.z) / 2;
  const boxGeom = new THREE.BoxGeometry(t.dims.widthMm, t.dims.depthMm, boxHeight);
  boxGeom.deleteAttribute('uv');
  boxGeom.computeVertexNormals();
  const a = new Brush(geom);
  a.updateMatrixWorld(true);
  const b = new Brush(boxGeom);
  b.position.set(0, 0, boxCenterZ);
  b.updateMatrixWorld(true);
  const evaluator = new Evaluator();
  evaluator.useGroups = false;
  evaluator.consolidateGroups = true;
  const result = evaluator.evaluate(a, b, INTERSECTION);
  result.updateMatrixWorld(true);
  let resultGeom = result.geometry;
  if (!resultGeom?.getAttribute('position')) throw new Error('CSG lieferte keine Geometrie');

  // Bake result matrix in case the implementation returns a transformed brush.
  resultGeom = resultGeom.clone();
  resultGeom.applyMatrix4(result.matrixWorld);
  const arr = geometryTrianglesToArray(resultGeom);
  if (!arr.length) throw new Error('CSG-Schnitt ist leer');
  const bx0 = -t.dims.widthMm / 2,
    bx1 = t.dims.widthMm / 2;
  const by0 = -t.dims.depthMm / 2,
    by1 = t.dims.depthMm / 2;
  for (let i = 0; i < arr.length; i += 3) {
    const x = arr[i],
      y = arr[i + 1];
    if (x < bx0 - 1e-3 || x > bx1 + 1e-3 || y < by0 - 1e-3 || y > by1 + 1e-3) {
      throw new Error('CSG-Ergebnis ragt noch über den Reliefrahmen');
    }
  }
  return arr;
}
