/** Gebäudepunkte zwischen Erdmittelpunkt und geografischen Koordinaten transformieren. */
import * as THREE from 'three';

export function geodeticToEcef(lonDeg, latDeg, h = 0) {
  const a = 6378137.0,
    e2 = 6.69437999014e-3;
  const lon = (lonDeg * Math.PI) / 180,
    lat = (latDeg * Math.PI) / 180;
  const sl = Math.sin(lat),
    cl = Math.cos(lat),
    so = Math.sin(lon),
    co = Math.cos(lon);
  const N = a / Math.sqrt(1 - e2 * sl * sl);
  return new THREE.Vector3((N + h) * cl * co, (N + h) * cl * so, (N * (1 - e2) + h) * sl);
}
export function ecefToGeodetic(x, y, z) {
  const a = 6378137.0,
    e2 = 6.69437999014e-3,
    b = a * Math.sqrt(1 - e2);
  const ep2 = (a * a - b * b) / (b * b),
    p = Math.hypot(x, y);
  const th = Math.atan2(a * z, b * p);
  const sth = Math.sin(th),
    cth = Math.cos(th);
  const lon = Math.atan2(y, x);
  const lat = Math.atan2(z + ep2 * b * sth * sth * sth, p - e2 * a * cth * cth * cth);
  const sl = Math.sin(lat),
    N = a / Math.sqrt(1 - e2 * sl * sl);
  const h = p / Math.max(1e-12, Math.cos(lat)) - N;
  return [(lon * 180) / Math.PI, (lat * 180) / Math.PI, h];
}
export function percentile(arr, q) {
  if (!arr.length) return 0;
  const a = arr.slice().sort((x, y) => x - y);
  const pos = Math.max(0, Math.min(a.length - 1, Math.floor((a.length - 1) * q)));
  return a[pos];
}
