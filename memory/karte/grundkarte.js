// OpenLayers mit der Schweizer Projektion LV95 einrichten.
// WMTS EPSG:2056: https://docs.geo.admin.ch/visualize-data/wmts.html
// ACHTUNG: Die URL hat die Reihenfolge TileMatrix / TileCol / TileRow.
// Version 1 hatte TileCol und TileRow verwechselt; die Karte blieb leer.
const SWISS_EXTENT = [2420000, 1030000, 2900000, 1350000];
const SWISS_RESOLUTIONS = [
  4000, 3750, 3500, 3250, 3000, 2750, 2500, 2250, 2000, 1750, 1500, 1250, 1000, 750, 650, 500, 250, 100,
  50, 20, 10, 5, 2.5, 2, 1.5, 1, 0.5, 0.25, 0.1
];
const swissProjection = ol.proj.get('EPSG:2056');
swissProjection.setExtent(SWISS_EXTENT);

function makeWmtsLayer(layerName) {
  return new ol.layer.Tile({
    source: new ol.source.WMTS({
      url: 'https://wmts.geo.admin.ch/1.0.0/{Layer}/default/current/2056/{TileMatrix}/{TileCol}/{TileRow}.jpeg',
      layer: layerName,
      matrixSet: '2056',
      format: 'image/jpeg',
      projection: swissProjection,
      tileGrid: new ol.tilegrid.WMTS({
        origin: [2420000, 1350000],
        extent: SWISS_EXTENT,
        resolutions: SWISS_RESOLUTIONS,
        matrixIds: SWISS_RESOLUTIONS.map((_, i) => String(i)),
        tileSize: 256
      }),
      style: 'default',
      requestEncoding: 'REST',
      crossOrigin: 'anonymous',
      attributions: '© swisstopo'
    })
  });
}

// Schaltet bei fehlgeschlagenen WMTS-Kacheln auf den amtlichen WMS um.
function makeWmsPreviewLayer(layerName) {
  return new ol.layer.Tile({
    source: new ol.source.TileWMS({
      url: 'https://wms.geo.admin.ch/',
      params: { LAYERS: layerName, STYLES: 'default', FORMAT: 'image/jpeg', VERSION: '1.3.0' },
      projection: swissProjection,
      crossOrigin: 'anonymous',
      attributions: '© swisstopo'
    })
  });
}

let baseLayer = makeWmtsLayer('ch.swisstopo.pixelkarte-farbe');

const vectorSource = new ol.source.Vector();
const vectorLayer = new ol.layer.Vector({
  source: vectorSource,
  style: (feature) =>
    new ol.style.Style({
      stroke: new ol.style.Stroke({ color: '#c00000', width: 2 }),
      fill: new ol.style.Fill({ color: 'rgba(200,0,0,0.08)' }),
      text: new ol.style.Text({
        text: String(feature.get('index')),
        font: 'bold 14px sans-serif',
        fill: new ol.style.Fill({ color: '#b30000' }),
        backgroundFill: new ol.style.Fill({ color: 'rgba(255,255,255,0.9)' }),
        padding: [2, 4, 2, 4],
        offsetY: -18
      })
    })
});

const map = new ol.Map({
  target: 'map',
  layers: [baseLayer, vectorLayer],
  view: new ol.View({
    projection: swissProjection,
    center: [2693000, 1231000],
    resolution: 5,
    extent: SWISS_EXTENT
  })
});
