/** Three.js-Szene einrichten und beim Modellwechsel alte Ressourcen freigeben. */
import { appState, els } from '../basis/kontext.mjs';
import * as THREE from 'three';
import { OrbitControls } from '../../bibliotheken/three/OrbitControls.js';
import {
  roundedRectPolygon,
  zMm,
  pointInsideRoundedRect,
  clipPolyAgainstConvexXY
} from '../modell/kontur.mjs';

export function initPreview() {
  if (appState.renderer) return;
  els.preview.querySelector('.preview-placeholder')?.remove();
  appState.scene = new THREE.Scene();
  appState.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 5000);
  appState.renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true
  });
  appState.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  els.preview.appendChild(appState.renderer.domElement);
  appState.controls = new OrbitControls(appState.camera, appState.renderer.domElement);
  appState.controls.enableDamping = true;
  appState.controls.dampingFactor = 0.08;
  appState.scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 1.7));
  const light = new THREE.DirectionalLight(0xffffff, 2.2);
  light.position.set(-2, 3, 4);
  appState.scene.add(light);
  const animate = () => {
    requestAnimationFrame(animate);
    appState.controls.update();
    appState.renderer.render(appState.scene, appState.camera);
  };
  animate();
  resizePreview();
}
export function clearPreview() {
  if (appState.terrainGroup && appState.scene) {
    appState.scene.remove(appState.terrainGroup);
    appState.terrainGroup = null;
  }
  if (!appState.renderer && !els.preview.querySelector('.preview-placeholder')) {
    const p = document.createElement('div');
    p.className = 'preview-placeholder';
    p.textContent = 'Nach dem Laden erscheint hier das Relief.';
    els.preview.appendChild(p);
  }
}
export function renderTerrainPreview(t, buildingTriangles = null) {
  initPreview();
  if (appState.terrainGroup) appState.scene.remove(appState.terrainGroup);
  appState.terrainGroup = new THREE.Group();
  const src = t.grid;
  const maxPreview = 260;
  const step = Math.max(1, Math.ceil(Math.max(src.cols, src.rows) / maxPreview));
  const cols = Math.floor((src.cols - 1) / step) + 1;
  const rows = Math.floor((src.rows - 1) / step) + 1;
  const clip = roundedRectPolygon(t.dims.widthMm, t.dims.depthMm);
  const verts = [];
  const p = (r, c) => {
    const sr = Math.min(src.rows - 1, r * step),
      sc = Math.min(src.cols - 1, c * step);
    return [
      (sc / (src.cols - 1)) * t.dims.widthMm - t.dims.widthMm / 2,
      t.dims.depthMm / 2 - (sr / (src.rows - 1)) * t.dims.depthMm,
      zMm(src.values[sr * src.cols + sc], t)
    ];
  };
  for (let r = 0; r < rows - 1; r++)
    for (let c = 0; c < cols - 1; c++) {
      const p00 = p(r, c),
        p10 = p(r, c + 1),
        p01 = p(r + 1, c),
        p11 = p(r + 1, c + 1);
      for (const srcTri of [
        [p00, p01, p10],
        [p10, p01, p11]
      ]) {
        const poly = srcTri.every((q) =>
          pointInsideRoundedRect(q[0], q[1], t.dims.widthMm, t.dims.depthMm)
        )
          ? srcTri
          : clipPolyAgainstConvexXY(srcTri, clip);
        for (let i = 1; i < poly.length - 1; i++) verts.push(...poly[0], ...poly[i], ...poly[i + 1]);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({
    color: 0xc8c2b7,
    roughness: 0.88,
    metalness: 0,
    side: THREE.DoubleSide
  });
  appState.terrainGroup.add(new THREE.Mesh(g, m));
  const shape = new THREE.Shape();
  shape.moveTo(clip[0][0], clip[0][1]);
  for (let i = 1; i < clip.length; i++) shape.lineTo(clip[i][0], clip[i][1]);
  shape.closePath();
  const baseT = Number(els.baseThickness.value);
  const baseGeo = new THREE.ExtrudeGeometry(shape, {
    depth: baseT,
    bevelEnabled: false,
    steps: 1
  });
  const baseMesh = new THREE.Mesh(
    baseGeo,
    new THREE.MeshStandardMaterial({
      color: 0x88837b,
      roughness: 1
    })
  );
  appState.terrainGroup.add(baseMesh);
  if (buildingTriangles && buildingTriangles.length) {
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(buildingTriangles, 3));
    bg.computeVertexNormals();
    const bm = new THREE.MeshStandardMaterial({
      color: 0xddd8cf,
      roughness: 0.82,
      metalness: 0,
      side: THREE.DoubleSide
    });
    appState.terrainGroup.add(new THREE.Mesh(bg, bm));
  }
  appState.scene.add(appState.terrainGroup);
  resetCamera();
}
export function resetCamera() {
  if (!appState.camera || !appState.terrain) return;
  const size = Math.max(appState.terrain.dims.widthMm, appState.terrain.dims.depthMm);
  const relief =
    (appState.terrain.stats.max - appState.terrain.stats.min) *
      appState.terrain.dims.mmPerMeter *
      Number(els.zExaggeration.value) +
    Number(els.baseThickness.value);
  appState.camera.position.set(size * 0.72, -size * 0.92, Math.max(size * 0.7, relief * 3));
  appState.controls.target.set(0, 0, Math.min(relief / 3, size * 0.15));
  appState.controls.update();
}
export function resizePreview() {
  if (!appState.renderer || !appState.camera) return;
  const w = els.preview.clientWidth,
    h = els.preview.clientHeight;
  appState.renderer.setSize(w, h, false);
  appState.camera.aspect = w / h;
  appState.camera.updateProjectionMatrix();
}
