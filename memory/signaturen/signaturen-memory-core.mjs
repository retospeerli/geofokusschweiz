/** Pure helpers for the Memorykartengenerator photo set. No DOM / network. */
export const CATEGORIES = Object.freeze([
  { key: 'gebaeude', name: 'Gebäude und Bauwerke' },
  { key: 'landschaft', name: 'Landschaft' },
  { key: 'verkehr', name: 'Verkehrswege' },
  { key: 'sonstiges', name: 'Weitere Karteninhalte' }
]);

export const QUERIES = Object.freeze({
  haus: 'Swiss traditional farmhouse building photograph',
  ruine: 'ruins of a medieval castle Switzerland photograph',
  reservoir: 'water reservoir tank pumping station Switzerland photograph',
  kanal: 'canal water Switzerland photograph',
  staudamm: 'dam Switzerland hydropower concrete wall photograph',
  see: 'Swiss lake shoreline aerial landscape photograph',
  auengebiet: 'Swiss river floodplain alluvial forest photograph',
  feuchtgebiet: 'wetland reeds nature reserve Switzerland photograph',
  wald: 'Swiss forest conifer trees photograph',
  reben: 'vineyard terraces Switzerland photograph',
  plantage: 'apple orchard Switzerland photograph',
  einzelbaum: 'solitary tree in pasture Switzerland photograph',
  autobahn: 'Swiss motorway highway Switzerland photograph',
  hauptstrasse: 'main road Switzerland street photograph',
  nebenstrasse: 'minor rural road Switzerland photograph',
  eisenbahn: 'Swiss railway tracks train photograph',
  bahnhof: 'Swiss railway station platform photograph',
  hoehenlinien: 'Swiss Alps mountains terrain hillside photograph',
  seetiefen: 'lake deep water shoreline Switzerland photograph',
  gelaendepunkt: 'summit triangulation point Switzerland marker photograph',
  grenze: 'Swiss border stone boundary marker photograph',
  leitung: 'high voltage power lines pylons Switzerland photograph'
});

export function escapeCsv(val) {
  const s = String(val ?? '');
  return /[\n",;]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
}
export function csvRecords(records) {
  const cols = [
    'nr',
    'kategorie',
    'bezeichnung',
    'autor',
    'lizenz',
    'lizenz_url',
    'dateiseite',
    'bild_url',
    'bearbeitung'
  ];
  return (
    '\ufeff' +
    cols.join(';') +
    '\n' +
    records
      .map((x) =>
        [
          x.index,
          x.category,
          x.label,
          x.author,
          x.license,
          x.licenseUrl,
          x.sourcePage,
          x.sourceUrl,
          x.note
        ]
          .map(escapeCsv)
          .join(';')
      )
      .join('\n') +
    '\n'
  );
}

/** A free license does not necessarily permit every use without proper attribution. */
export function permittedLicense(name, url = '') {
  const n = String(name || '')
    .trim()
    .toLowerCase();
  const u = String(url || '').toLowerCase();
  if (/(?:non.?commercial|no.?deriv|\bnc\b|\bnd\b)/i.test(n + ' ' + u)) return false;
  return (
    /^(?:cc\s*by(?:-sa)?\s*[234]\.0|cc0\s*1\.0|cc0|public domain|pd-old|pd-self|pd-us|pd-usa|pd-art|pd-mark)/i.test(
      n
    ) ||
    /creativecommons\.org\/licenses\/by(?:-sa)?\/[234]\.0/.test(u) ||
    /creativecommons\.org\/publicdomain\/(?:zero|mark)\/1\.0/.test(u)
  );
}

export function validateDimensions(mm, dpi) {
  const side = Number(mm),
    resolution = Number(dpi);
  if (!Number.isFinite(side) || side < 30 || side > 95)
    throw new Error('Kartenformat: 30–95 mm wählen.');
  if (!Number.isFinite(resolution) || resolution < 150 || resolution > 600)
    throw new Error('Druckauflösung: 150–600 dpi wählen.');
  return { mm: side, dpi: resolution, pixels: Math.round((side / 25.4) * resolution) };
}

export function a4Grid(mm) {
  const s = Number(mm);
  if (!Number.isFinite(s) || s < 30 || s > 95)
    throw new Error('Seitenlänge muss zwischen 30 und 95 mm liegen.');
  const W = 210,
    H = 297,
    minEdge = 7;
  const cols = Math.floor((W - 2 * minEdge) / s),
    rows = Math.floor((H - 2 * minEdge) / s);
  if (cols < 1 || rows < 1) throw new Error('Quadrate passen nicht auf A4.');
  return {
    width: W,
    height: H,
    cols,
    rows,
    perPage: cols * rows,
    x0: (W - cols * s) / 2,
    y0: (H - rows * s) / 2
  };
}

export function sheetForCard(i, mm) {
  const g = a4Grid(mm);
  const q = i % g.perPage;
  return {
    page: Math.floor(i / g.perPage),
    x: g.x0 + (q % g.cols) * mm,
    y: g.y0 + Math.floor(q / g.cols) * mm
  };
}
export function categoryItems(items, key) {
  return key === 'alle' ? items : items.filter((i) => i.category === key);
}
export function makeCommonsRequest(query, limit = 12) {
  const p = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: query,
    gsrnamespace: '6',
    gsrlimit: String(limit),
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: '1000',
    format: 'json',
    origin: '*'
  });
  return 'https://commons.wikimedia.org/w/api.php?' + p.toString();
}
export function extractCandidates(data) {
  return Object.values(data?.query?.pages || {})
    .filter((x) => x.imageinfo?.length)
    .map((x) => {
      const inf = x.imageinfo[0],
        meta = inf.extmetadata || {};
      const license = meta.LicenseShortName?.value || '',
        licenseUrl = meta.LicenseUrl?.value || '';
      return {
        title: x.title,
        url: inf.thumburl || inf.url,
        sourceUrl: inf.url,
        sourcePage:
          inf.descriptionurl ||
          'https://commons.wikimedia.org/wiki/' + encodeURIComponent(x.title.replaceAll(' ', '_')),
        authorHtml: meta.Artist?.value || meta.Credit?.value || 'Unbekannt',
        license,
        licenseUrl,
        width: inf.width,
        height: inf.height,
        mime: inf.mime,
        eligible: permittedLicense(license, licenseUrl)
      };
    })
    .filter(
      (x) => x.eligible && /image\/(jpeg|png)/.test(x.mime || '') && x.width >= 600 && x.height >= 450
    );
}
