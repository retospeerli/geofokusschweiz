/** Gelände und optionale Gebäude verbinden und als binäre STL-Datei herunterladen. */
import * as THREE from 'three';
import { validateIndexedManifold, buildTerrainIndexedSolid, getManifoldModule } from './netz.mjs';
import { setStatus, debug } from '../status/anzeige.mjs';
import { modelDimensions } from '../auswahl/masse.mjs';
import { appState } from '../basis/kontext.mjs';

export function manifoldMeshToBinaryStl(mesh) {
  const vp = mesh.vertProperties,
    tv = mesh.triVerts,
    stride = mesh.numProp || 3;
  const triCount = Math.floor(tv.length / 3);
  const buffer = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buffer);
  const header = new TextEncoder().encode(
    'Swiss Relief STL Generator · Manifold unified solid · swisstopo'
  );
  new Uint8Array(buffer, 0, Math.min(80, header.length)).set(header.slice(0, 80));
  view.setUint32(80, triCount, true);
  let off = 84;
  const P = (idx) => [vp[idx * stride], vp[idx * stride + 1], vp[idx * stride + 2]];
  for (let i = 0; i < tv.length; i += 3) {
    const a = P(tv[i]),
      b = P(tv[i + 1]),
      c = P(tv[i + 2]);
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2];
    const vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    for (const n of [nx, ny, nz]) {
      view.setFloat32(off, n, true);
      off += 4;
    }
    for (const p of [a, b, c])
      for (const n of p) {
        view.setFloat32(off, n, true);
        off += 4;
      }
    view.setUint16(off, 0, true);
    off += 2;
  }
  return new Blob([buffer], {
    type: 'model/stl'
  });
}
export async function buildActualBuildingManifold(buildingTriangles, wasm) {
  if (!buildingTriangles?.length)
    return {
      solid: null,
      sourceTriangles: 0,
      caps: 0,
      check: {
        ok: true,
        open: 0,
        multi: 0
      }
    };
  const { Manifold, Mesh } = wasm;
  const SCALE = 100; // 0.01 mm: identische Gebäudekanten verschweissen
  const verts = [];
  const tris = [];
  const vmap = new Map();
  const triSeen = new Set();
  const vid = (x, y, z) => {
    const k = `${Math.round(x * SCALE)},${Math.round(y * SCALE)},${Math.round(z * SCALE)}`;
    let i = vmap.get(k);
    if (i != null) return i;
    i = verts.length / 3;
    verts.push(x, y, z);
    vmap.set(k, i);
    return i;
  };
  for (let i = 0; i + 8 < buildingTriangles.length; i += 9) {
    const a = vid(buildingTriangles[i], buildingTriangles[i + 1], buildingTriangles[i + 2]);
    const b = vid(buildingTriangles[i + 3], buildingTriangles[i + 4], buildingTriangles[i + 5]);
    const c = vid(buildingTriangles[i + 6], buildingTriangles[i + 7], buildingTriangles[i + 8]);
    if (a === b || b === c || c === a) continue;
    const key = [a, b, c].sort((x, y) => x - y).join('|');
    if (triSeen.has(key)) continue;
    triSeen.add(key);
    tris.push([a, b, c]);
  }
  const edgeKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  let capCount = 0;
  for (let pass = 0; pass < 4; pass++) {
    const edges = new Map();
    const add = (a, b, ti) => {
      const k = edgeKey(a, b);
      let e = edges.get(k);
      if (!e) {
        e = {
          a,
          b,
          uses: []
        };
        edges.set(k, e);
      }
      e.uses.push(ti);
    };
    tris.forEach((t, ti) => {
      add(t[0], t[1], ti);
      add(t[1], t[2], ti);
      add(t[2], t[0], ti);
    });
    const bedges = [...edges.values()].filter((e) => e.uses.length === 1);
    if (!bedges.length) break;
    const adj = new Map();
    const ae = (a, b) => {
      if (!adj.has(a)) adj.set(a, []);
      adj.get(a).push(b);
    };
    bedges.forEach((e) => {
      ae(e.a, e.b);
      ae(e.b, e.a);
    });
    const used = new Set();
    let added = 0;
    for (const e0 of bedges) {
      const ek = edgeKey(e0.a, e0.b);
      if (used.has(ek)) continue;
      const loop = [e0.a];
      let prev = e0.a,
        curr = e0.b;
      used.add(ek);
      let closed = false;
      for (let guard = 0; guard < 100000; guard++) {
        loop.push(curr);
        const ns = [...new Set(adj.get(curr) || [])].filter((n) => n !== prev);
        let next = null;
        for (const n of ns) {
          if (!used.has(edgeKey(curr, n))) {
            next = n;
            break;
          }
        }
        if (next == null) {
          closed = curr === loop[0];
          break;
        }
        used.add(edgeKey(curr, next));
        prev = curr;
        curr = next;
        if (curr === loop[0]) {
          closed = true;
          break;
        }
      }
      if (!closed || loop.length < 3) continue;
      if (loop[loop.length - 1] === loop[0]) loop.pop();
      const spans = [0, 1, 2].map((ax) => {
        const a = loop.map((i) => verts[i * 3 + ax]);
        return Math.max(...a) - Math.min(...a);
      });
      const drop = spans.indexOf(Math.min(...spans));
      const pts = loop.map((i) => {
        const p = [verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2]];
        return drop === 0
          ? new THREE.Vector2(p[1], p[2])
          : drop === 1
            ? new THREE.Vector2(p[0], p[2])
            : new THREE.Vector2(p[0], p[1]);
      });
      const tt = THREE.ShapeUtils.triangulateShape(pts, []);
      for (const q of tt) {
        tris.push([loop[q[0]], loop[q[1]], loop[q[2]]]);
        capCount++;
        added++;
      }
    }
    if (!added) break;
  }
  // Konsistente Orientierung über gemeinsam benutzte Kanten.
  const edgeUses = new Map();
  tris.forEach((t, ti) => {
    for (const [a, b] of [
      [t[0], t[1]],
      [t[1], t[2]],
      [t[2], t[0]]
    ]) {
      const k = edgeKey(a, b);
      if (!edgeUses.has(k)) edgeUses.set(k, []);
      edgeUses.get(k).push({
        ti,
        a,
        b
      });
    }
  });
  const nbr = Array.from(
    {
      length: tris.length
    },
    () => []
  );
  for (const uses of edgeUses.values())
    if (uses.length === 2) {
      const u = uses[0],
        v = uses[1];
      nbr[u.ti].push({
        j: v.ti,
        same: u.a === v.a && u.b === v.b
      });
      nbr[v.ti].push({
        j: u.ti,
        same: u.a === v.a && u.b === v.b
      });
    }
  const flip = new Int8Array(tris.length);
  flip.fill(-1);
  for (let seed = 0; seed < tris.length; seed++)
    if (flip[seed] < 0) {
      flip[seed] = 0;
      const q = [seed];
      while (q.length) {
        const i = q.pop();
        for (const e of nbr[i]) {
          const want = flip[i] ^ (e.same ? 1 : 0);
          if (flip[e.j] < 0) {
            flip[e.j] = want;
            q.push(e.j);
          }
        }
      }
    }
  for (let i = 0; i < tris.length; i++) if (flip[i]) [tris[i][1], tris[i][2]] = [tris[i][2], tris[i][1]];
  // Jede zusammenhängende Komponente nach außen orientieren (positives Volumen).
  const seen = new Uint8Array(tris.length);
  for (let seed = 0; seed < tris.length; seed++)
    if (!seen[seed]) {
      let vol = 0;
      const comp = [];
      const q = [seed];
      seen[seed] = 1;
      while (q.length) {
        const i = q.pop();
        comp.push(i);
        const t = tris[i],
          A = [verts[t[0] * 3], verts[t[0] * 3 + 1], verts[t[0] * 3 + 2]],
          B = [verts[t[1] * 3], verts[t[1] * 3 + 1], verts[t[1] * 3 + 2]],
          C = [verts[t[2] * 3], verts[t[2] * 3 + 1], verts[t[2] * 3 + 2]];
        vol +=
          (A[0] * (B[1] * C[2] - B[2] * C[1]) -
            A[1] * (B[0] * C[2] - B[2] * C[0]) +
            A[2] * (B[0] * C[1] - B[1] * C[0])) /
          6;
        for (const e of nbr[i])
          if (!seen[e.j]) {
            seen[e.j] = 1;
            q.push(e.j);
          }
      }
      if (vol < 0) for (const i of comp) [tris[i][1], tris[i][2]] = [tris[i][2], tris[i][1]];
    }
  const triVerts = new Uint32Array(tris.flat());
  const check = validateIndexedManifold(triVerts);
  if (!check.ok)
    throw new Error(
      `Gebäudehülle nicht geschlossen: ${check.open} offene / ${check.multi} mehrfach belegte Kanten.`
    );
  const mesh = new Mesh({
    numProp: 3,
    vertProperties: new Float32Array(verts),
    triVerts
  });
  return {
    solid: new Manifold(mesh),
    sourceTriangles: Math.floor(buildingTriangles.length / 9),
    caps: capCount,
    check
  };
}
export async function buildBinaryStl(t, buildingTriangles = null) {
  setStatus('Geschlossenen Reliefkörper aufbauen', 99);
  const terrainMeshData = buildTerrainIndexedSolid(t);
  const wasm = await getManifoldModule();
  const { Manifold, Mesh } = wasm;
  const terrainSolid = new Manifold(
    new Mesh({
      numProp: 3,
      vertProperties: terrainMeshData.vertProperties,
      triVerts: terrainMeshData.triVerts
    })
  );
  let finalSolid = terrainSolid;
  if (buildingTriangles?.length) {
    setStatus('Echte 3D-Gebäude vereinigen', 99);
    const b = await buildActualBuildingManifold(buildingTriangles, wasm);
    if (b.solid) {
      finalSolid = terrainSolid.add(b.solid);
      terrainSolid.delete?.();
      b.solid.delete?.();
    }
    debug(
      `Gebäude-Volumen v9.3: ${b.sourceTriangles.toLocaleString('de-CH')} echte Dach-/Fassadendreiecke · ${b.caps.toLocaleString('de-CH')} Lochschluss-Dreiecke · Gebäudehülle vor Union MANIFOLD.`
    );
  }
  const finalMesh = finalSolid.getMesh();
  const check = validateIndexedManifold(finalMesh.triVerts);
  debug(
    `Finale STL-Topologie: ${check.ok ? 'MANIFOLD' : 'FEHLER'} · offene Kanten ${check.open} · mehrfach belegte Kanten ${check.multi}.`
  );
  if (!check.ok)
    throw new Error(`Interner CAD-Fehler: finale Union nicht manifold (${check.open}/${check.multi}).`);
  const blob = manifoldMeshToBinaryStl(finalMesh);
  finalSolid.delete?.();
  return blob;
}
export function fileName() {
  const d = modelDimensions();
  return `swiss-relief_${(d.groundW / 1000).toFixed(1)}x${(d.groundH / 1000).toFixed(1)}km_${Math.round(d.widthMm)}mm.stl`
    .replace(/\./g, '-')
    .replace('-stl', '.stl');
}
export function downloadStl() {
  if (!appState.lastStlBlob) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(appState.lastStlBlob);
  a.download = fileName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
