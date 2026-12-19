/** Zwischen geografischen Koordinaten und Schweizer LV95-Metern umrechnen. */

export function lv95FromLonLat(lon, lat) {
  return proj4('EPSG:4326', 'EPSG:2056', [lon, lat]);
}
export function lonLatFromLv95(x, y) {
  return proj4('EPSG:2056', 'EPSG:4326', [x, y]);
}
export function projectedExtent(bounds) {
  const corners = [
    [bounds.getWest(), bounds.getSouth()],
    [bounds.getEast(), bounds.getSouth()],
    [bounds.getEast(), bounds.getNorth()],
    [bounds.getWest(), bounds.getNorth()]
  ].map(([lon, lat]) => lv95FromLonLat(lon, lat));
  return {
    minX: Math.min(...corners.map((p) => p[0])),
    maxX: Math.max(...corners.map((p) => p[0])),
    minY: Math.min(...corners.map((p) => p[1])),
    maxY: Math.max(...corners.map((p) => p[1]))
  };
}
