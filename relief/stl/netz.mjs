/** Geschlossenes Dreiecksnetz mit Boden und Seitenflächen aufbauen und prüfen. */
import { appState } from '../basis/kontext.mjs';
import {
  roundedRectPolygon,
  zMm,
  pointInsideRoundedRect,
  clipPolyAgainstConvexXY
} from '../modell/kontur.mjs';

export async function getManifoldModule() {
  if (!appState.ManifoldModulePromise) {
    appState.ManifoldModulePromise = (async () => {
      const mod = await import('../../bibliotheken/manifold-3d/manifold.js');
      const Module = mod.default;
      if (typeof Module !== 'function') throw new Error('Manifold-Modulfactory fehlt');
      const wasm = await Module({
        locateFile: (name) =>
          name.endsWith('.wasm') ? '../bibliotheken/manifold-3d/manifold.wasm' : name
      });
      wasm.setup();
      return wasm;
    })();
  }
  return appState.ManifoldModulePromise;
}
export function validateIndexedManifold(triVerts) {
  const edges = new Map();
  const add = (a, b) => {
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    edges.set(k, (edges.get(k) || 0) + 1);
  };
  for (let i = 0; i + 2 < triVerts.length; i += 3) {
    const a = triVerts[i],
      b = triVerts[i + 1],
      c = triVerts[i + 2];
    add(a, b);
    add(b, c);
    add(c, a);
  }
  let open = 0,
    multi = 0;
  for (const n of edges.values()) {
    if (n === 1) open++;
    else if (n !== 2) multi++;
  }
  return {
    ok: open === 0 && multi === 0,
    open,
    multi,
    edges: edges.size
  };
}
export function buildTerrainIndexedSolid(t) {
  const { cols, rows, values } = t.grid;
  const w = t.dims.widthMm,
    h = t.dims.depthMm;
  const clip = roundedRectPolygon(w, h);
  const verts = [];
  const topTris = [];
  const gridRef = new Int32Array(cols * rows);
  gridRef.fill(-1);
  const boundaryRef = new Map();
  const addVertex = (p) => {
    const i = verts.length / 3;
    verts.push(p[0], p[1], p[2]);
    return i;
  };
  const gridPoint = (r, c) => [
    (c / (cols - 1)) * w - w / 2,
    h / 2 - (r / (rows - 1)) * h,
    zMm(values[r * cols + c], t)
  ];
  const gridVertex = (r, c) => {
    const k = r * cols + c;
    if (gridRef[k] >= 0) return gridRef[k];
    const id = addVertex(gridPoint(r, c));
    gridRef[k] = id;
    return id;
  };

  // Schnittpunkte auf dem Reliefumriss werden absichtlich NUR über XY
  // verschweisst. Derselbe geometrische Randpunkt kann von zwei benachbarten
  // Geländedreiecken mit winzig unterschiedlichen Float-Z-Werten berechnet
  // werden. Würde Z Bestandteil des Schlüssels sein, entstünden dort zwei
  // getrennte Vertices und damit offene Kanten.
  const boundaryKey = (p) => `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)}`;
  const boundaryVertex = (p) => {
    const k = boundaryKey(p);
    if (boundaryRef.has(k)) return boundaryRef.get(k);
    const id = addVertex(p);
    boundaryRef.set(k, id);
    return id;
  };
  const sameXY = (a, b) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
  const polyVertex = (p, src) => {
    for (const q of src) if (sameXY(p, q.p)) return gridVertex(q.r, q.c);
    return boundaryVertex(p);
  };
  const pushTri = (a, b, c) => {
    if (a === b || b === c || c === a) return;
    const ax = verts[a * 3],
      ay = verts[a * 3 + 1],
      az = verts[a * 3 + 2];
    const bx = verts[b * 3],
      by = verts[b * 3 + 1],
      bz = verts[b * 3 + 2];
    const cx = verts[c * 3],
      cy = verts[c * 3 + 1],
      cz = verts[c * 3 + 2];
    const ux = bx - ax,
      uy = by - ay,
      uz = bz - az,
      vx = cx - ax,
      vy = cy - ay,
      vz = cz - az;
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-12) return;
    topTris.push(a, b, c);
  };
  for (let r = 0; r < rows - 1; r++)
    for (let c = 0; c < cols - 1; c++) {
      const q00 = {
          r,
          c,
          p: gridPoint(r, c)
        },
        q10 = {
          r,
          c: c + 1,
          p: gridPoint(r, c + 1)
        };
      const q01 = {
          r: r + 1,
          c,
          p: gridPoint(r + 1, c)
        },
        q11 = {
          r: r + 1,
          c: c + 1,
          p: gridPoint(r + 1, c + 1)
        };
      for (const src of [
        [q00, q01, q10],
        [q10, q01, q11]
      ]) {
        const pts = src.map((q) => q.p);
        let poly;
        if (pts.every((p) => pointInsideRoundedRect(p[0], p[1], w, h))) poly = pts;
        else poly = clipPolyAgainstConvexXY(pts, clip);
        if (poly.length < 3) continue;

        // Aufeinanderfolgende Doppelvertices aus dem Clipper entfernen.
        const clean = [];
        for (const p of poly) {
          if (!clean.length || !sameXY(p, clean[clean.length - 1])) clean.push(p);
        }
        if (clean.length > 2 && sameXY(clean[0], clean[clean.length - 1])) clean.pop();
        if (clean.length < 3) continue;
        const ids = clean.map((p) => polyVertex(p, src));
        for (let i = 1; i < ids.length - 1; i++) pushTri(ids[0], ids[i], ids[i + 1]);
      }
    }

  // Der Relief-Rand wird NICHT separat rekonstruiert. Er wird direkt aus der
  // fertigen Oberflächen-Topologie abgeleitet: Randkante = exakt eine angrenzende
  // Top-Fläche. Damit teilen Oberseite und Seitenwand zwingend dieselben Vertices.
  const edgeUse = new Map();
  const addEdge = (a, b) => {
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    const e = edgeUse.get(k);
    if (e) e.count++;
    else
      edgeUse.set(k, {
        a,
        b,
        count: 1
      });
  };
  for (let i = 0; i < topTris.length; i += 3) {
    const a = topTris[i],
      b = topTris[i + 1],
      c = topTris[i + 2];
    addEdge(a, b);
    addEdge(b, c);
    addEdge(c, a);
  }
  const boundaryEdges = [...edgeUse.values()].filter((e) => e.count === 1).map((e) => [e.a, e.b]);
  const internalBad = [...edgeUse.values()].filter((e) => e.count > 2).length;
  if (internalBad)
    throw new Error(
      `Relief-Oberfläche intern nicht 2-manifold: ${internalBad} mehrfach belegte Oberflächenkanten.`
    );

  // Eine einzige geschlossene Randkontur wird erwartet (konvexes abgerundetes
  // Rechteck). Jede Randvertex muss Grad 2 besitzen.
  const adj = new Map();
  const addAdj = (a, b) => {
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a).push(b);
  };
  for (const [a, b] of boundaryEdges) {
    addAdj(a, b);
    addAdj(b, a);
  }
  for (const [v, ns] of adj) {
    const unique = [...new Set(ns)];
    adj.set(v, unique);
    if (unique.length !== 2)
      throw new Error(`Relief-Randtopologie ungültig: Vertex ${v} hat Grad ${unique.length} statt 2.`);
  }
  if (!adj.size) throw new Error('Relief-Randkontur fehlt.');
  const start = adj.keys().next().value;
  const loop = [start];
  let prev = -1,
    curr = start;
  for (let guard = 0; guard <= boundaryEdges.length + 1; guard++) {
    const ns = adj.get(curr);
    const next = ns[0] === prev ? ns[1] : ns[0];
    if (next === start) break;
    if (loop.includes(next)) throw new Error('Relief-Randkontur kreuzt oder wiederholt sich.');
    loop.push(next);
    prev = curr;
    curr = next;
  }
  if (loop.length !== boundaryEdges.length)
    throw new Error(
      `Relief-Randkontur unvollständig: ${loop.length} Vertices für ${boundaryEdges.length} Randkanten.`
    );

  // Orientierung in XY auf CCW normalisieren.
  let area = 0;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i],
      b = loop[(i + 1) % loop.length];
    area += verts[a * 3] * verts[b * 3 + 1] - verts[b * 3] * verts[a * 3 + 1];
  }
  if (area < 0) loop.reverse();
  const tris = topTris.slice();
  const bottom = [];
  for (const ti of loop) bottom.push(addVertex([verts[ti * 3], verts[ti * 3 + 1], 0]));

  // Seitenwand: jede Top-Randkante wird exakt einmal mit ihrem eigenen
  // Bottom-Gegenstück verbunden.
  for (let i = 0; i < loop.length; i++) {
    const j = (i + 1) % loop.length;
    const A = loop[i],
      B = loop[j],
      a = bottom[i],
      b = bottom[j];
    tris.push(A, a, B, B, a, b);
  }

  // Der Umriss ist konvex (abgerundetes Rechteck), daher ist ein gemeinsamer
  // Zentrumspunkt eine garantiert lückenlose Bodentriangulation ohne T-Junctions.
  const center = addVertex([0, 0, 0]);
  for (let i = 0; i < bottom.length; i++) {
    const j = (i + 1) % bottom.length;
    tris.push(center, bottom[j], bottom[i]);
  }
  const triArray = new Uint32Array(tris);
  const check = validateIndexedManifold(triArray);
  if (!check.ok)
    throw new Error(
      `Relief-Grundkörper intern ungültig: ${check.open} offene / ${check.multi} mehrfach belegte Kanten.`
    );
  return {
    vertProperties: new Float32Array(verts),
    triVerts: triArray,
    check,
    boundaryVertices: loop.length
  };
}
