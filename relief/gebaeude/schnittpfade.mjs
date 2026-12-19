/** Zusammenhängende Schnittkanten und geschlossene Pfade bilden. */

export function makeModelClipPlanes(t) {
  return [
    {
      name: 'xmin',
      axis: 0,
      coord: -t.dims.widthMm / 2,
      keep: 'ge',
      outward: 'negx'
    },
    {
      name: 'xmax',
      axis: 0,
      coord: t.dims.widthMm / 2,
      keep: 'le',
      outward: 'posx'
    },
    {
      name: 'ymin',
      axis: 1,
      coord: -t.dims.depthMm / 2,
      keep: 'ge',
      outward: 'negy'
    },
    {
      name: 'ymax',
      axis: 1,
      coord: t.dims.depthMm / 2,
      keep: 'le',
      outward: 'posy'
    }
  ];
}
export function cloneModelClipVertex(v) {
  return {
    p: [v.p[0], v.p[1], v.p[2]]
  };
}
export function lerpModelClipVertex(a, b, t) {
  return {
    p: [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t, a.p[2] + (b.p[2] - a.p[2]) * t]
  };
}
export function modelInsidePlane(v, plane, eps = 1e-8) {
  const q = v.p[plane.axis];
  return plane.keep === 'ge' ? q >= plane.coord - eps : q <= plane.coord + eps;
}
export function clipModelPolygonAgainstPlane(poly, plane, segmentsOut) {
  if (!poly.length) return poly;
  const out = [],
    intersections = [];
  let prev = poly[poly.length - 1],
    prevIn = modelInsidePlane(prev, plane);
  for (const curr of poly) {
    const currIn = modelInsidePlane(curr, plane);
    if (currIn !== prevIn) {
      const denom = curr.p[plane.axis] - prev.p[plane.axis];
      const tt = Math.abs(denom) < 1e-14 ? 0 : (plane.coord - prev.p[plane.axis]) / denom;
      const inter = lerpModelClipVertex(prev, curr, Math.max(0, Math.min(1, tt)));
      inter.p[plane.axis] = plane.coord;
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
export function modelPointKey2D(v, plane, scale = 100000) {
  const u = plane.axis === 0 ? v.p[1] : v.p[0];
  return `${Math.round(u * scale)}:${Math.round(v.p[2] * scale)}`;
}
export function normalizeCutSegments(segments, plane) {
  const unique = new Map();
  for (const seg of segments) {
    const a = modelPointKey2D(seg[0], plane),
      b = modelPointKey2D(seg[1], plane);
    if (a === b) continue;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (!unique.has(key)) unique.set(key, seg);
  }
  return [...unique.values()];
}
export function buildValidatedCutLoops(segments, plane) {
  const clean = normalizeCutSegments(segments, plane);
  if (!clean.length)
    return {
      ok: true,
      loops: [],
      segments: clean
    };
  const nodes = new Map(),
    edges = [];
  const add = (v) => {
    const k = modelPointKey2D(v, plane);
    if (!nodes.has(k))
      nodes.set(k, {
        pt: v,
        edges: []
      });
    return k;
  };
  for (const seg of clean) {
    const a = add(seg[0]),
      b = add(seg[1]);
    if (a === b) continue;
    const ei = edges.length;
    edges.push({
      a,
      b,
      used: false
    });
    nodes.get(a).edges.push(ei);
    nodes.get(b).edges.push(ei);
  }
  // A watertight manifold cross-section must be a union of closed 2-regular loops.
  for (const n of nodes.values())
    if (n.edges.length !== 2)
      return {
        ok: false,
        loops: [],
        segments: clean
      };
  const loops = [];
  for (let i = 0; i < edges.length; i++) {
    if (edges[i].used) continue;
    const e0 = edges[i];
    e0.used = true;
    const start = e0.a;
    let prev = e0.a,
      curr = e0.b;
    const loop = [nodes.get(start).pt, nodes.get(curr).pt];
    let guard = 0;
    while (curr !== start && guard++ < 100000) {
      const opts = nodes.get(curr).edges.filter((ei) => !edges[ei].used);
      if (opts.length !== 1)
        return {
          ok: false,
          loops: [],
          segments: clean
        };
      const e = edges[opts[0]];
      e.used = true;
      const next = e.a === curr ? e.b : e.a;
      if (next !== start) loop.push(nodes.get(next).pt);
      prev = curr;
      curr = next;
    }
    if (curr !== start || loop.length < 3)
      return {
        ok: false,
        loops: [],
        segments: clean
      };
    loops.push(loop);
  }
  return {
    ok: true,
    loops,
    segments: clean
  };
}
export function buildCutPaths(segments, plane) {
  const clean = normalizeCutSegments(segments, plane);
  if (!clean.length)
    return {
      ok: true,
      paths: [],
      segments: clean
    };
  const nodes = new Map(),
    edges = [];
  const add = (v) => {
    const k = modelPointKey2D(v, plane);
    if (!nodes.has(k))
      nodes.set(k, {
        pt: v,
        edges: []
      });
    return k;
  };
  for (const seg of clean) {
    const a = add(seg[0]),
      b = add(seg[1]);
    if (a === b) continue;
    const ei = edges.length;
    edges.push({
      a,
      b,
      used: false
    });
    nodes.get(a).edges.push(ei);
    nodes.get(b).edges.push(ei);
  }
  // A sliced shell may legitimately be open at the building foundation. We
  // accept degree 1 endpoints and degree 2 chain vertices. Branches indicate
  // ambiguous/non-manifold source geometry and are rejected here.
  for (const n of nodes.values())
    if (n.edges.length < 1 || n.edges.length > 2)
      return {
        ok: false,
        paths: [],
        segments: clean
      };
  const paths = [];
  const walk = (startKey, startEdge) => {
    const path = [nodes.get(startKey).pt];
    let curr = startKey,
      edgeIdx = startEdge,
      guard = 0;
    while (edgeIdx != null && guard++ < 100000) {
      const e = edges[edgeIdx];
      if (e.used) break;
      e.used = true;
      const next = e.a === curr ? e.b : e.a;
      path.push(nodes.get(next).pt);
      curr = next;
      const opts = nodes.get(curr).edges.filter((ei) => !edges[ei].used);
      edgeIdx = opts.length ? opts[0] : null;
      if (curr === startKey) break;
    }
    return {
      points: path,
      closed: curr === startKey
    };
  };

  // Open chains first, starting at degree-1 endpoints.
  for (const [k, n] of nodes) {
    if (n.edges.length !== 1) continue;
    const ei = n.edges.find((e) => !edges[e].used);
    if (ei != null) paths.push(walk(k, ei));
  }
  // Remaining edges are closed loops.
  for (let i = 0; i < edges.length; i++) {
    if (edges[i].used) continue;
    paths.push(walk(edges[i].a, i));
  }
  if (edges.some((e) => !e.used))
    return {
      ok: false,
      paths: [],
      segments: clean
    };
  return {
    ok: true,
    paths,
    segments: clean
  };
}
