import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const source = [
  'einstellungen/druck.js',
  'karte/grundkarte.js',
  'auswahl/kartenpaare.js',
  'karte/ebenen.js',
  'export/bilddienst.js',
  'export/archiv.js'
]
  .map((p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8'))
  .join('\n');
function createHarness() {
  const elements = new Map();
  const defaults = {
    groundSize: '500',
    maxSelections: '20',
    printSizeMm: '60',
    dpi: '300',
    outputPx: '709',
    mapLayout: 'ch.swisstopo.pixelkarte-farbe',
    previewLayer: 'ch.swisstopo.pixelkarte-farbe'
  };
  function el(id) {
    if (!elements.has(id))
      elements.set(id, {
        id,
        value: defaults[id] || '',
        className: '',
        textContent: '',
        innerHTML: '',
        listeners: new Map(),
        children: [],
        addEventListener(type, fn) {
          this.listeners.set(type, fn);
        },
        appendChild(node) {
          this.children.push(node);
        },
        dispatch(type, value) {
          if (value !== undefined) this.value = value;
          this.listeners.get(type)?.({});
        },
        click() {
          this.didClick = true;
        },
        setAttribute() {},
        style: {}
      });
    return elements.get(id);
  }
  const doc = {
    getElementById: el,
    createElement: (tag) => ({ tagName: tag, appendChild() {}, click() {}, className: '', style: {} })
  };
  const callbacks = {};
  class Emitter {
    constructor(options = {}) {
      this.options = options;
      this.handlers = new Map();
    }
    on(event, fn) {
      const list = this.handlers.get(event) || [];
      list.push(fn);
      this.handlers.set(event, list);
    }
    emit(event) {
      for (const fn of this.handlers.get(event) || []) fn();
    }
  }
  class Source extends Emitter {
    constructor(options) {
      super(options);
      this.features = [];
    }
    clear() {
      this.features = [];
    }
    addFeature(f) {
      this.features.push(f);
    }
  }
  class Layer {
    constructor(options) {
      this.options = options;
      this.source = options.source;
    }
    getSource() {
      return this.source;
    }
  }
  class Collection {
    constructor(items) {
      this.items = items;
    }
    insertAt(index, item) {
      this.items.splice(index, 0, item);
    }
  }
  class MapFake {
    constructor(options) {
      this.options = options;
      this.layers = new Collection(options.layers);
      this.handlers = {};
      callbacks.map = this;
    }
    on(event, fn) {
      this.handlers[event] = fn;
    }
    getLayers() {
      return this.layers;
    }
    removeLayer(layer) {
      this.layers.items = this.layers.items.filter((l) => l !== layer);
    }
  }
  class Proj {
    setExtent(e) {
      this.extent = e;
    }
  }
  const projection = new Proj();
  const ol = {
    proj: {
      proj4: { register() {} },
      get() {
        return projection;
      }
    },
    source: {
      WMTS: class WMTS extends Source {},
      TileWMS: class TileWMS extends Source {},
      Vector: class Vector extends Source {}
    },
    layer: { Tile: Layer, Vector: Layer },
    tilegrid: {
      WMTS: class WMTS {
        constructor(options) {
          this.options = options;
        }
      }
    },
    Map: MapFake,
    View: class View {
      constructor(options) {
        this.options = options;
      }
    },
    Feature: class Feature {
      constructor(geometry) {
        this.geometry = geometry;
      }
      set(name, v) {
        this[name] = v;
      }
    },
    geom: {
      Polygon: class Polygon {
        constructor(x) {
          this.coords = x;
        }
      }
    },
    style: { Style: class Style {}, Stroke: class Stroke {}, Fill: class Fill {}, Text: class Text {} }
  };
  const requestUrls = [],
    zipFiles = [];
  class JSZip {
    file(name, contents) {
      zipFiles.push({ name, contents });
    }
    async generateAsync() {
      return new Blob(['zip'], { type: 'application/zip' });
    }
  }
  const objectURLs = [];
  const UrlMock = URL;
  const URLShim = class extends UrlMock {};
  URLShim.createObjectURL = (blob) => {
    objectURLs.push(blob);
    return 'blob:mock';
  };
  URLShim.revokeObjectURL = () => {};
  const context = {
    window: { addEventListener() {} },
    document: doc,
    ol,
    proj4: Object.assign(function () {}, { defs() {} }),
    JSZip,
    // Dieser Test prüft die beiden Bildanfragen isoliert vom Canvas-Druck.
    async addSolution() { return { sheets: [] }; },
    console,
    Blob,
    URL: URLShim,
    URLSearchParams,
    setTimeout(fn) {
      fn();
    },
    fetch: async (url) => {
      requestUrls.push(url);
      return { ok: true, blob: async () => new Blob(['jpeg'], { type: 'image/jpeg' }) };
    }
  };
  vm.runInNewContext(
    source + `\nglobalThis.__test={baseLayer,makeWmtsLayer,buildWmsUrl,bboxForSelection,map,state};`,
    context,
    { timeout: 1000 }
  );
  return { context, elements, el, requests: requestUrls, zipFiles, objectURLs, projection, callbacks };
}

test('Kartenbibliotheken initialisieren und WMTS verwendet REST und TileCol/TileRow', () => {
  const t = createHarness();
  const opts = t.context.__test.baseLayer.getSource().options;
  assert.equal(opts.requestEncoding, 'REST');
  assert.match(opts.url, /\{TileMatrix\}\/\{TileCol\}\/\{TileRow\}\.jpeg$/);
  assert.equal(opts.layer, 'ch.swisstopo.pixelkarte-farbe');
  assert.equal(opts.matrixSet, '2056');
  assert.deepEqual(Array.from(t.projection.extent), [2420000, 1030000, 2900000, 1350000]);
});

test('Kachelfehler führen zum WMS-Fallback statt zu einer leeren Karte', () => {
  const t = createHarness();
  const wmts = t.context.__test.baseLayer.getSource();
  wmts.emit('tileloaderror');
  wmts.emit('tileloaderror');
  assert.equal(t.context.__test.map.getLayers().items[0].getSource(), wmts);
  wmts.emit('tileloaderror');
  const fallback = t.context.__test.map.getLayers().items[0].getSource();
  assert.notEqual(fallback, wmts);
  assert.equal(fallback.options.params.LAYERS, 'ch.swisstopo.pixelkarte-farbe');
  assert.match(fallback.options.url, /wms\.geo\.admin\.ch/);
});

test('Schweizer Kartennamen LK10 bis LK1000 stimmen mit offiziellem Verzeichnis überein', () => {
  const expected = [
    'ch.swisstopo.landeskarte-farbe-10',
    'ch.swisstopo.pixelkarte-farbe-pk25.noscale',
    'ch.swisstopo.pixelkarte-farbe-pk50.noscale',
    'ch.swisstopo.pixelkarte-farbe-pk100.noscale',
    'ch.swisstopo.pixelkarte-farbe-pk200.noscale',
    'ch.swisstopo.pixelkarte-farbe-pk500.noscale',
    'ch.swisstopo.pixelkarte-farbe-pk1000.noscale'
  ];
  for (const layer of expected) assert.ok(html.includes(`value="${layer}"`), `${layer} fehlt`);
  assert.ok(!html.includes('ch.swisstopo.landeskarte-farbe-25'));
});

test('Karte und Luftbild nutzen dieselbe BBOX und dasselbe Pixelmass', async () => {
  const t = createHarness();
  t.callbacks.map.handlers.singleclick({ coordinate: [2693000, 1231000] });
  assert.equal(t.context.__test.state.selections.length, 1);
  await t.el('generateBtn').onclick();
  assert.equal(t.requests.length, 2);
  const a = new URL(t.requests[0]),
    b = new URL(t.requests[1]);
  assert.equal(a.searchParams.get('BBOX'), b.searchParams.get('BBOX'));
  assert.equal(a.searchParams.get('BBOX'), '2692750,1230750,2693250,1231250');
  assert.equal(a.searchParams.get('WIDTH'), b.searchParams.get('WIDTH'));
  assert.equal(a.searchParams.get('WIDTH'), '709');
  assert.equal(a.searchParams.get('HEIGHT'), '709');
  assert.equal(a.searchParams.get('LAYERS'), 'ch.swisstopo.pixelkarte-farbe');
  assert.equal(b.searchParams.get('LAYERS'), 'ch.swisstopo.swissimage-product');
  assert.deepEqual(
    t.zipFiles.map((f) => f.name),
    ['map_01.jpg', 'air_01.jpg', 'manifest.json']
  );
});

test('LK25 festes Kartenlayout ändert nur das Kartenbild, nicht das Luftbild', async () => {
  const t = createHarness();
  t.el('mapLayout').value = 'ch.swisstopo.pixelkarte-farbe-pk25.noscale';
  t.callbacks.map.handlers.singleclick({ coordinate: [2693000, 1231000] });
  await t.el('generateBtn').onclick();
  assert.equal(
    new URL(t.requests[0]).searchParams.get('LAYERS'),
    'ch.swisstopo.pixelkarte-farbe-pk25.noscale'
  );
  assert.equal(new URL(t.requests[1]).searchParams.get('LAYERS'), 'ch.swisstopo.swissimage-product');
});

test('60 mm bei 300 dpi werden als 709 px exportiert', () => {
  const t = createHarness();
  assert.equal(t.el('outputPx').value, 709);
});
