/** Gebäudekacheln laden, dekodieren und in Modellkoordinaten umrechnen. */
import { buildingEligibility } from './verfuegbarkeit.mjs';
import {
  els,
  BUILDINGS_TILESET,
  appState,
  BUILDING_TYPICAL_HEIGHT_M,
  BUILDING_MAX_TRIANGLES
} from '../basis/kontext.mjs';
import { setStatus, debug } from '../status/anzeige.mjs';
import { geodeticToEcef, ecefToGeodetic, percentile } from './koordinaten.mjs';
import * as THREE from 'three';
import { getTilesRendererClass } from './kacheldienst.mjs';
import { DRACOLoader } from '../../bibliotheken/three/DRACOLoader.js';
import { GLTFLoader } from '../../bibliotheken/three/GLTFLoader.js';
import { sleep } from '../hoehen/download.mjs';
import { lv95FromLonLat } from '../koordinaten/projektion.mjs';
import { terrainElevationAtXY } from '../hoehen/statistik.mjs';
import {
  makeModelClipPlanes,
  cloneModelClipVertex,
  clipModelPolygonAgainstPlane,
  buildCutPaths
} from './schnittpfade.mjs';
import { triangleIndices } from './volumen.mjs';
import { appendTerrainClosedCaps } from './abschluss.mjs';

export async function loadBuildingTriangles(t) {
  const elig = buildingEligibility(t.dims);
  if (!els.includeBuildings.checked || !elig.ok)
    return {
      triangles: null,
      meta: null
    };
  setStatus('Gebäude laden · swissBUILDINGS³D', 96);
  debug(`Gebäude: ${BUILDINGS_TILESET}`);
  debug(
    `Gebäude aktiviert · Massstab ca. 1:${Math.round(elig.scale).toLocaleString('de-CH')} · Fläche ${elig.areaKm2.toFixed(2)} km².`
  );
  const b = appState.selectedBounds;
  const center = b.getCenter();
  const centerEcef = geodeticToEcef(center.lng, center.lat, 0);
  const up = centerEcef.clone().normalize();
  const lon = (center.lng * Math.PI) / 180,
    lat = (center.lat * Math.PI) / 180;
  const north = new THREE.Vector3(
    -Math.sin(lat) * Math.cos(lon),
    -Math.sin(lat) * Math.sin(lon),
    Math.cos(lat)
  ).normalize();
  const span = Math.max(t.dims.groundW, t.dims.groundH);
  const altitude = Math.max(1200, span * 1.25);
  const tileCam = new THREE.PerspectiveCamera(
    58,
    Math.max(0.4, t.dims.groundW / t.dims.groundH),
    10,
    Math.max(50000, altitude * 5)
  );
  tileCam.position.copy(centerEcef).addScaledVector(up, altitude);
  tileCam.up.copy(north);
  tileCam.lookAt(centerEcef);
  tileCam.updateProjectionMatrix();
  tileCam.updateMatrixWorld(true);
  const TilesRenderer = await getTilesRendererClass();
  const tiles = new TilesRenderer(BUILDINGS_TILESET);

  // swissBUILDINGS³D currently delivers Draco-compressed glTF payloads inside
  // B3DM tiles. 3d-tiles-renderer delegates embedded glTF/GLB decoding to its
  // LoadingManager, so install one shared GLTFLoader with a DRACOLoader here.
  // Without this every tile fails with "No DRACOLoader instance provided".
  const dracoLoader = new DRACOLoader(tiles.manager);
  dracoLoader.setDecoderPath('../bibliotheken/three/gltf/');
  dracoLoader.setWorkerLimit(4);
  const gltfLoader = new GLTFLoader(tiles.manager);
  gltfLoader.setDRACOLoader(dracoLoader);
  tiles.manager.addHandler(/\.(gltf|glb)(\?.*)?$/i, gltfLoader);
  debug('Gebäude-Decoder: Draco aktiviert (three 0.180.0).');
  tiles.setCamera(tileCam);
  tiles.setResolution(tileCam, 1600, 1600);
  if ('errorTarget' in tiles) tiles.errorTarget = 2.5;
  if (tiles.lruCache) {
    if ('maxSize' in tiles.lruCache)
      tiles.lruCache.maxSize = Math.max(tiles.lruCache.maxSize || 0, 1200);
    if ('maxBytesSize' in tiles.lruCache)
      tiles.lruCache.maxBytesSize = Math.max(tiles.lruCache.maxBytesSize || 0, 700e6);
  }
  let loadedEvents = 0,
    lastEvents = -1,
    stable = 0;
  // Keep references to every model that was successfully loaded. A 3D-Tiles
  // renderer can mark parent / refined tiles invisible even though their
  // geometry is valid and already in memory. Visibility is a rendering state,
  // not a criterion for whether we may use the mesh for STL extraction.
  const loadedRoots = new Set();
  const onLoad = (ev) => {
    loadedEvents++;
    stable = 0;
    if (ev?.scene) loadedRoots.add(ev.scene);
  };
  tiles.addEventListener?.('load-model', onLoad);
  tiles.addEventListener?.('load-error', (ev) => {
    debug(`Gebäude-Tile Fehler: ${ev?.url || ''} ${ev?.error?.message || ev?.error || ''}`);
  });
  const tmpScene = new THREE.Scene();
  tmpScene.add(tiles.group);
  for (let i = 0; i < 180; i++) {
    tileCam.updateMatrixWorld(true);
    tiles.group.updateMatrixWorld(true);
    tiles.update();
    await sleep(80);
    if (loadedEvents === lastEvents) stable++;
    else stable = 0;
    lastEvents = loadedEvents;
    if (i > 25 && stable > 18) break;
  }
  tiles.group.updateMatrixWorld(true);

  // Add models still managed by the renderer as well. Do NOT filter by
  // root.visible / mesh.visible: refinement and frustum selection routinely
  // make loaded tiles invisible, which caused v0.6.3 to report zero meshes.
  tiles.forEachLoadedModel?.((root) => {
    if (root) loadedRoots.add(root);
  });
  const meshes = [];
  const seenMeshes = new Set();
  for (const root of loadedRoots) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (o.isMesh && o.geometry?.attributes?.position && !seenMeshes.has(o)) {
        seenMeshes.add(o);
        meshes.push(o);
      }
    });
  }
  debug(
    `swissBUILDINGS³D: ${meshes.length} auswertbare Meshes aus ${loadedRoots.size} geladenen Tile-Szenen (${loadedEvents} Tile-Ladevorgänge).`
  );
  if (!meshes.length) {
    dracoLoader.dispose?.();
    tiles.dispose?.();
    throw new Error(
      `Gebäude waren aktiviert, aber swissBUILDINGS³D lieferte keine auswertbaren Meshes (Tile-Ladevorgänge: ${loadedEvents}).`
    );
  }

  // Estimate the local ellipsoid→terrain vertical offset from low building vertices.
  const diffs = [];
  const wp = new THREE.Vector3();
  for (const mesh of meshes) {
    const pos = mesh.geometry.attributes.position;
    const stride = Math.max(1, Math.floor(pos.count / 1200));
    for (let i = 0; i < pos.count; i += stride) {
      wp.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      const [lo, la, h] = ecefToGeodetic(wp.x, wp.y, wp.z);
      const [x, y] = lv95FromLonLat(lo, la);
      if (x < t.dims.minX || x > t.dims.maxX || y < t.dims.minY || y > t.dims.maxY) continue;
      diffs.push(h - terrainElevationAtXY(t, x, y));
      if (diffs.length > 80000) break;
    }
    if (diffs.length > 80000) break;
  }
  if (!diffs.length) {
    dracoLoader.dispose?.();
    tiles.dispose?.();
    throw new Error('Gebäudedaten liegen ausserhalb des gewählten Reliefausschnitts.');
  }
  const geoidOffset = percentile(diffs, 0.03);
  const heightFactor = 1;
  debug(
    `Gebäude-Höhenabgleich: lokaler Offset ≈ ${geoidOffset.toFixed(2)} m · Gebäudehöhe 1.00× (keine Relief-Überhöhung).`
  );
  const out = [];
  let triCount = 0,
    clippedTriangles = 0,
    capTriangles = 0,
    foundationVertices = 0,
    borderBuildingsClipped = 0,
    borderFallbackFull = 0,
    borderHardCropped = 0,
    borderHardCropFailed = 0;
  const va = new THREE.Vector3(),
    vb = new THREE.Vector3(),
    vc = new THREE.Vector3();
  const modelClipPlanes = makeModelClipPlanes(t);
  const baseMm = Number(els.baseThickness.value);
  const zExag = Number(els.zExaggeration.value);
  const embedMm = 0.18;
  const typicalHeightMm = BUILDING_TYPICAL_HEIGHT_M * t.dims.mmPerMeter;
  // A true foundation vertex should lie close to the terrain. Eaves and gable
  // shoulders are substantially higher and must never be pulled down. The
  // tolerance scales with print scale so steep-slope downhill foundations are
  // still caught without mistaking roof/eave vertices for the building base.
  const foundationBandMm = Math.max(0.35, Math.min(2.2, typicalHeightMm * 0.45));
  const toModelBase = (v) => {
    const [lo, la, h] = ecefToGeodetic(v.x, v.y, v.z);
    const [x, y] = lv95FromLonLat(lo, la);
    const terr = terrainElevationAtXY(t, x, y);
    const correctedH = h - geoidOffset;
    const xm = (x - t.dims.minX) * t.dims.mmPerMeter - t.dims.widthMm / 2;
    const ym = (y - t.dims.minY) * t.dims.mmPerMeter - t.dims.depthMm / 2;
    const terrainZ = baseMm + (terr - t.stats.min) * t.dims.mmPerMeter * zExag;
    // Gebäudehöhe selbst bleibt massstäblich 1:1. Die Relief-Überhöhung wird
    // später als EIN konstanter Z-Versatz pro zusammenhängendem Gebäudekörper
    // hinzugefügt. So bleiben Wände und Dächer geometrisch starr.
    const unexaggeratedZ = baseMm + (correctedH - t.stats.min) * t.dims.mmPerMeter;
    return {
      x,
      y,
      terr,
      correctedH,
      terrainZ,
      p: [xm, ym, unexaggeratedZ]
    };
  };
  for (const mesh of meshes) {
    const pos = mesh.geometry.attributes.position,
      idx = mesh.geometry.index;
    // Transform every mesh vertex exactly once. This keeps all triangles that
    // share a vertex watertight after the foundation correction.
    const verts = new Array(pos.count);
    for (let vi = 0; vi < pos.count; vi++) {
      va.fromBufferAttribute(pos, vi).applyMatrix4(mesh.matrixWorld);
      verts[vi] = toModelBase(va);
    }

    // Zusammenhängende Gebäudekörper bestimmen. Die Randbearbeitung muss pro
    // Gebäude erfolgen, nicht pro Tile-Mesh: ein swisstopo-Tile enthält viele Häuser.
    const parent = new Int32Array(pos.count);
    for (let i = 0; i < parent.length; i++) parent[i] = i;
    const find = (a) => {
      while (parent[a] !== a) {
        parent[a] = parent[parent[a]];
        a = parent[a];
      }
      return a;
    };
    const unite = (a, b) => {
      a = find(a);
      b = find(b);
      if (a !== b) parent[b] = a;
    };
    const ntri = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
    for (let ti = 0; ti < ntri; ti++) {
      const [ia, ib, ic] = triangleIndices(idx, ti);
      unite(ia, ib);
      unite(ib, ic);
    }
    // WICHTIG: swissBUILDINGS³D / glTF dupliziert Vertices oft an harten
    // Kanten (Fassade ↔ Dach, Giebel ↔ Dach), AUCH bei indexierten Meshes.
    // Topologisch sind diese Flächen dann über Indizes nicht verbunden, obwohl
    // sie geometrisch exakt dieselben Eckpunkte besitzen. Für das saubere
    // Schneiden eines Randhauses müssen wir deshalb IMMER geometrisch
    // identische Punkte verschweissen, nicht nur bei nicht-indexierten Meshes.
    // v8.3.12: Dach-, Fassaden- und Bodenteile aus swissBUILDINGS3D liegen
    // teilweise nur wenige Tausendstel Millimeter auseinander. 0.01 mm im
    // fertigen Modell ist drucktechnisch unsichtbar, verbindet aber diese
    // nominell identischen Gebäudekanten zuverlässig zu einer Topologie.
    const weld = new Map();
    let weldedVertices = 0;
    const WELD_SCALE = 100; // 0.01 mm
    for (let vi = 0; vi < verts.length; vi++) {
      const v = verts[vi];
      const k = `${Math.round(v.p[0] * WELD_SCALE)}:${Math.round(v.p[1] * WELD_SCALE)}:${Math.round(v.p[2] * WELD_SCALE)}`;
      if (weld.has(k)) {
        const other = weld.get(k);
        if (find(vi) !== find(other)) {
          unite(vi, other);
          weldedVertices++;
        }
      } else weld.set(k, vi);
    }
    if (weldedVertices)
      debug(
        `Gebäude-Topologie: ${weldedVertices.toLocaleString('de-CH')} geometrisch identische Vertex-Verbindungen verschweisst.`
      );
    const compTris = new Map(),
      compVerts = new Map(),
      compTerr = new Map();
    for (let ti = 0; ti < ntri; ti++) {
      const inds = triangleIndices(idx, ti);
      const r = find(inds[0]);
      if (!compTris.has(r)) compTris.set(r, []);
      compTris.get(r).push(inds);
    }
    for (let vi = 0; vi < verts.length; vi++) {
      const r = find(vi);
      if (!compVerts.has(r)) compVerts.set(r, []);
      compVerts.get(r).push(vi);
      if (!compTerr.has(r)) compTerr.set(r, []);
      compTerr.get(r).push(verts[vi].terr);
    }
    for (const [r, tris] of compTris) {
      const vis = compVerts.get(r) || [];
      if (!vis.length) continue;
      const arr = (compTerr.get(r) || []).slice().sort((a, b) => a - b);
      const qi = Math.min(arr.length - 1, Math.max(0, Math.floor(arr.length * 0.15)));
      const refTerr = arr[qi];
      const exaggerationShift = (refTerr - t.stats.min) * t.dims.mmPerMeter * (zExag - 1);
      for (const vi of vis) verts[vi].p[2] += exaggerationShift;

      // Nur echte Sockelpunkte dieses Gebäudes bis leicht ins Terrain ziehen.
      const foundationIdx = new Set();
      for (const [ia, ib, ic] of tris) {
        const A = verts[ia],
          B = verts[ib],
          C = verts[ic];
        const ax = B.p[0] - A.p[0],
          ay = B.p[1] - A.p[1],
          az = B.p[2] - A.p[2];
        const bx = C.p[0] - A.p[0],
          by = C.p[1] - A.p[1],
          bz = C.p[2] - A.p[2];
        const nx = ay * bz - az * by,
          ny = az * bx - ax * bz,
          nz = ax * by - ay * bx;
        const nlen = Math.hypot(nx, ny, nz) || 1;
        if (Math.abs(nz) / nlen > 0.45) continue;
        for (const vi of [ia, ib, ic]) {
          const v = verts[vi],
            above = v.p[2] - v.terrainZ;
          if (above >= -0.25 && above <= foundationBandMm) foundationIdx.add(vi);
        }
      }
      for (const vi of foundationIdx) {
        const v = verts[vi],
          target = v.terrainZ - embedMm;
        if (v.p[2] > target) {
          v.p[2] = target;
          foundationVertices++;
        }
      }

      // Klassifikation ausschliesslich in den fertigen Modellkoordinaten (mm).
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const vi of vis) {
        const p = verts[vi].p;
        minX = Math.min(minX, p[0]);
        maxX = Math.max(maxX, p[0]);
        minY = Math.min(minY, p[1]);
        maxY = Math.max(maxY, p[1]);
      }
      const bx0 = -t.dims.widthMm / 2,
        bx1 = t.dims.widthMm / 2,
        by0 = -t.dims.depthMm / 2,
        by1 = t.dims.depthMm / 2;
      const eps = 1e-5;
      const disjoint = maxX < bx0 - eps || minX > bx1 + eps || maxY < by0 - eps || minY > by1 + eps;
      if (disjoint) continue;
      const inside = minX >= bx0 - eps && maxX <= bx1 + eps && minY >= by0 - eps && maxY <= by1 + eps;
      if (inside) {
        for (const [ia, ib, ic] of tris) {
          out.push(...verts[ia].p, ...verts[ib].p, ...verts[ic].p);
          triCount++;
        }
        continue;
      }
      borderBuildingsClipped++;
      const temp = [];
      const segs = {
        xmin: [],
        xmax: [],
        ymin: [],
        ymax: []
      };
      let localClipped = 0;
      for (const [ia, ib, ic] of tris) {
        let poly = [
          cloneModelClipVertex(verts[ia]),
          cloneModelClipVertex(verts[ib]),
          cloneModelClipVertex(verts[ic])
        ];
        for (const plane of modelClipPlanes) {
          poly = clipModelPolygonAgainstPlane(poly, plane, segs[plane.name]);
          if (poly.length < 3) break;
        }
        if (poly.length < 3) {
          localClipped++;
          continue;
        }
        for (let i = 1; i < poly.length - 1; i++)
          temp.push(...poly[0].p, ...poly[i].p, ...poly[i + 1].p);
      }

      // Die swissBUILDINGS³D-Hülle ist am Gebäudeboden häufig offen. Deshalb
      // entsteht am Reliefrahmen keine geschlossene Ringkontur, sondern eine
      // offene Kette zwischen zwei Fundamentpunkten. Diese wird exakt auf der
      // Relief-Seitenebene bis zur lokalen Terrainkante geschlossen. So bildet
      // die neue Schnittfassade unten eine einzige Fläche mit dem Reliefrand.
      let valid = true,
        localCaps = 0;
      for (const plane of modelClipPlanes) {
        const info = buildCutPaths(segs[plane.name], plane);
        if (!info.ok) {
          valid = false;
          break;
        }
        const cap = appendTerrainClosedCaps(temp, info.paths, plane, t);
        if (!cap.ok) {
          valid = false;
          break;
        }
        localCaps += cap.count;
      }

      // Harte Kontrolle: Kein ausgegebener Randhauspunkt darf ausserhalb liegen.
      if (valid) {
        for (let i = 0; i < temp.length; i += 3) {
          const x = temp[i],
            y = temp[i + 1];
          if (x < bx0 - 1e-5 || x > bx1 + 1e-5 || y < by0 - 1e-5 || y > by1 + 1e-5) {
            valid = false;
            break;
          }
        }
      }
      if (localCaps === 0) valid = false;
      if (!valid || !temp.length) {
        // Kein Vollhaus-Fallback mehr: ein über den Reliefrahmen ragendes Haus
        // darf niemals ausgegeben werden. Lieber gezielt dieses Randhaus
        // verwerfen als ein geometrisch falsches, überstehendes Modell erzeugen.
        borderHardCropFailed++;
        debug(
          'Randhaus konnte nicht eindeutig geschlossen werden und wurde verworfen (kein Vollhaus-Fallback).'
        );
        continue;
      }
      out.push(...temp);
      const added = Math.floor(temp.length / 9);
      triCount += added;
      capTriangles += localCaps;
      clippedTriangles += localClipped;
      borderHardCropped++;
      if (triCount > BUILDING_MAX_TRIANGLES) {
        tiles.dispose?.();
        throw new Error(
          `Zu viele Gebäudedreiecke (> ${BUILDING_MAX_TRIANGLES.toLocaleString('de-CH')}). Bitte einen kleineren Ausschnitt wählen oder Gebäude deaktivieren.`
        );
      }
    }
  }
  debug(`Gebäude-Fundamentband: ${foundationBandMm.toFixed(2)} mm über lokalem Terrain.`);
  tiles.dispose?.();
  if (!triCount) throw new Error('Keine Gebäudedreiecke innerhalb des Reliefausschnitts gefunden.');
  // v8.3.11: swissBUILDINGS³D can expose the same geometric shell through
  // overlapping/duplicated tile scene meshes. Never export coincident duplicate
  // triangles: they create non-manifold buildings although the visible geometry
  // looks correct. Deduplicate by geometry, independent of winding order.
  const dedup = [];
  const seenTriangles = new Set();
  const qv = (v) => Math.round(v * 100000); // 0.00001 mm: effectively exact for STL output
  for (let i = 0; i < out.length; i += 9) {
    const pts = [
      `${qv(out[i])},${qv(out[i + 1])},${qv(out[i + 2])}`,
      `${qv(out[i + 3])},${qv(out[i + 4])},${qv(out[i + 5])}`,
      `${qv(out[i + 6])},${qv(out[i + 7])},${qv(out[i + 8])}`
    ].sort();
    const key = pts.join('|');
    if (seenTriangles.has(key)) continue;
    seenTriangles.add(key);
    dedup.push(
      out[i],
      out[i + 1],
      out[i + 2],
      out[i + 3],
      out[i + 4],
      out[i + 5],
      out[i + 6],
      out[i + 7],
      out[i + 8]
    );
  }
  const rawTriCount = Math.floor(out.length / 9);
  const dedupTriCount = Math.floor(dedup.length / 9);
  const duplicateTriangles = rawTriCount - dedupTriCount;
  if (duplicateTriangles > 0)
    debug(
      `Gebäude-Duplikate entfernt: ${duplicateTriangles.toLocaleString('de-CH')} exakt deckungsgleiche Dreiecke verworfen (${rawTriCount.toLocaleString('de-CH')} → ${dedupTriCount.toLocaleString('de-CH')}).`
    );
  triCount = dedupTriCount;
  debug(
    `Gebäude: ${triCount.toLocaleString('de-CH')} eindeutige Dreiecke übernommen; ${borderBuildingsClipped.toLocaleString('de-CH')} Randhäuser bearbeitet; ${capTriangles.toLocaleString('de-CH')} Abschluss-Dreiecke im Primärschnitt; Randhäuser exakt gekappt/geschlossen: ${borderHardCropped.toLocaleString('de-CH')}; Randhäuser verworfen statt überstehend ausgegeben: ${borderHardCropFailed.toLocaleString('de-CH')}; ${foundationVertices.toLocaleString('de-CH')} Fassaden-Bodenpunkte ins Terrain verlängert.`
  );
  return {
    triangles: new Float32Array(dedup),
    meta: {
      triangleCount: triCount,
      meshCount: meshes.length,
      heightFactor,
      geoidOffset,
      duplicateTrianglesRemoved: duplicateTriangles
    }
  };
}
