// Deckungsgleiche WMS-Abfragen für Landeskarte und Luftbild.
const SWISSTOPO_WMS = 'https://wms.geo.admin.ch/';
function bboxForSelection(center, groundSize) {
  const h = groundSize / 2;
  return [center[0] - h, center[1] - h, center[0] + h, center[1] + h];
}
function buildWmsUrl(layer, bbox, px) {
  const params = new URLSearchParams({
    SERVICE: 'WMS',
    VERSION: '1.3.0',
    REQUEST: 'GetMap',
    FORMAT: 'image/jpeg',
    TRANSPARENT: 'false',
    LAYERS: layer,
    STYLES: 'default',
    CRS: 'EPSG:2056',
    BBOX: `${bbox[0]},${bbox[1]},${bbox[2]},${bbox[3]}`,
    WIDTH: String(px),
    HEIGHT: String(px)
  });
  return `${SWISSTOPO_WMS}?${params.toString()}`;
}
async function fetchAsBlob(url) {
  const r = await fetch(url, { mode: 'cors' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const blob = await r.blob();
  if (!blob.type.toLowerCase().startsWith('image/')) {
    const info = (await blob.text())
      .slice(0, 220)
      .replace(/<[^>]+>/g, ' ')
      .trim();
    throw new Error(`Kartendienst lieferte kein Bild: ${info || blob.type || 'unbekannte Antwort'}`);
  }
  return blob;
}
