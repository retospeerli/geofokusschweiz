/* Self-contained PDF 1.4 and ZIP (STORE) writers for the photo memory.
 * No external CDN, servers, browser libraries or build tools required.
 */
import { a4Grid, sheetForCard } from './signaturen-memory-core.mjs';
const enc = new TextEncoder();
const E = (x) =>
  typeof x === 'string' ? enc.encode(x) : x instanceof Uint8Array ? x : new Uint8Array(x);
const cat = (parts) => {
  const arr = parts.map(E),
    n = arr.reduce((s, b) => s + b.length, 0),
    out = new Uint8Array(n);
  let p = 0;
  for (const a of arr) {
    out.set(a, p);
    p += a.length;
  }
  return out;
};
const P = 72 / 25.4;
const n = (x) => {
  if (!Number.isFinite(x)) throw new Error('Ungültige PDF-Koordinate');
  return Number(x.toFixed(5)).toString();
};

/** cards: [{bytes: Uint8Array of JPEG, width: pixels, height: pixels}], or null placeholders for uniform backs */
export function makeMemoryPdf(cards, mm, { back = false } = {}) {
  if (!Array.isArray(cards) || !cards.length) throw new Error('Keine Memory-Karten für PDF vorhanden.');
  const grid = a4Grid(mm),
    pageCount = Math.ceil(cards.length / grid.perPage),
    objects = new Map();
  let nextId = 4;
  const add = (data) => {
    const id = nextId++;
    objects.set(id, E(data));
    return id;
  };
  const pageIds = [];
  for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
    const content = [],
      imageRefs = [];
    const first = pageIndex * grid.perPage,
      last = Math.min(cards.length, first + grid.perPage);
    for (let idx = first; idx < last; idx++) {
      const { x, y } = sheetForCard(idx, mm);
      const px = n(x * P),
        py = n((297 - y - mm) * P),
        side = n(mm * P);
      content.push('0.74 0.78 0.82 RG 0.25 w');
      content.push(`${px} ${py} ${side} ${side} re S`);
      if (back) {
        content.push('0.88 0.93 0.98 rg');
        content.push(
          `${n((x + 0.5) * P)} ${n((297 - y - mm + 0.5) * P)} ${n((mm - 1) * P)} ${n((mm - 1) * P)} re f`
        );
        content.push('0.16 0.37 0.62 RG 1.2 w');
        content.push(
          `${n((x + 3) * P)} ${n((297 - y - mm + 3) * P)} ${n((mm - 6) * P)} ${n((mm - 6) * P)} re S`
        );
        const cx = (x + mm / 2) * P,
          cy = (297 - y - mm / 2) * P;
        content.push(
          `BT /F1 15 Tf 0.11 0.26 0.45 rg 1 0 0 1 ${n(cx - 29)} ${n(cy + 4)} Tm (MEMORY) Tj ET`
        );
        content.push(
          `BT /F1 8 Tf 0.11 0.26 0.45 rg 1 0 0 1 ${n(cx - 34)} ${n(cy - 12)} Tm (KARTENZEICHEN) Tj ET`
        );
      } else {
        const image = cards[idx];
        if (
          !image ||
          !(image.width > 0 && image.height > 0) ||
          !(image.bytes instanceof Uint8Array) ||
          !image.bytes.length
        )
          throw new Error('JPEG für Karte ' + (idx + 1) + ' fehlt.');
        const imName = 'I' + (idx - first);
        const img = cat([
          `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.bytes.length} >>\nstream\n`,
          image.bytes,
          '\nendstream\n'
        ]);
        const imgId = add(img);
        imageRefs.push(`/${imName} ${imgId} 0 R`);
        const t = 0.35,
          ss = mm - 2 * t;
        content.push(
          `q ${n(ss * P)} 0 0 ${n(ss * P)} ${n((x + t) * P)} ${n((297 - y - mm + t) * P)} cm /${imName} Do Q`
        );
      }
    }
    const raw = E(content.join('\n') + '\n');
    const streamId = add(cat([`<< /Length ${raw.length} >>\nstream\n`, raw, 'endstream\n']));
    const pageId = add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(210 * P)} ${n(297 * P)}] /Resources << /Font << /F1 3 0 R >> /XObject << ${imageRefs.join(' ')} >> >> /Contents ${streamId} 0 R >>\n`
    );
    pageIds.push(pageId);
  }
  objects.set(1, E('<< /Type /Catalog /Pages 2 0 R >>\n'));
  objects.set(
    2,
    E(`<< /Type /Pages /Kids [${pageIds.map((id) => id + ' 0 R').join(' ')}] /Count ${pageCount} >>\n`)
  );
  objects.set(
    3,
    E('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\n')
  );
  const chunks = [E('%PDF-1.4\n%MemoryCards\n')],
    offsets = [0];
  let total = chunks[0].length;
  for (let id = 1; id < nextId; id++) {
    offsets[id] = total;
    const obj = cat([`${id} 0 obj\n`, objects.get(id), 'endobj\n']);
    chunks.push(obj);
    total += obj.length;
  }
  const xref = total;
  chunks.push(E(`xref\n0 ${nextId}\n0000000000 65535 f \n`));
  for (let id = 1; id < nextId; id++)
    chunks.push(E(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`));
  chunks.push(E(`trailer\n<< /Size ${nextId} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  return cat(chunks);
}

// ZIP (uncompressed STORE) is ideal here, since JPG and PDFs are already compact.
const CRC_TABLE = Array.from({ length: 256 }, (_, k) => {
  let c = k;
  for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(data) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const u16 = (a, p, v) => {
  a[p] = v & 255;
  a[p + 1] = (v >>> 8) & 255;
};
const u32 = (a, p, v) => {
  u16(a, p, v);
  u16(a, p + 2, v >>> 16);
};

/** entries [{name:string,data:Uint8Array|Blob|string}], returns Uint8Array */
export async function makeMemoryZip(entries) {
  if (!entries?.length) throw new Error('ZIP ist leer.');
  if (entries.length > 65535) throw new Error('Zu viele ZIP-Dateien.');
  const locals = [],
    centers = [];
  let offset = 0;
  for (const entry of entries) {
    const name = E(entry.name);
    if (!entry.name || name.length > 65535 || entry.name.includes('..') || entry.name.startsWith('/'))
      throw new Error('Ungültiger ZIP-Dateiname.');
    const data =
      typeof entry.data === 'string'
        ? E(entry.data)
        : entry.data instanceof Blob
          ? new Uint8Array(await entry.data.arrayBuffer())
          : E(entry.data);
    if (data.length >= 0xffffffff) throw new Error('ZIP-Datei zu gross.');
    const crc = crc32(data),
      flags = 0x800;
    const local = new Uint8Array(30 + name.length);
    u32(local, 0, 0x04034b50);
    u16(local, 4, 20);
    u16(local, 6, flags);
    u16(local, 8, 0);
    u32(local, 14, crc);
    u32(local, 18, data.length);
    u32(local, 22, data.length);
    u16(local, 26, name.length);
    local.set(name, 30);
    locals.push(local, data);
    const center = new Uint8Array(46 + name.length);
    u32(center, 0, 0x02014b50);
    u16(center, 4, 20);
    u16(center, 6, 20);
    u16(center, 8, flags);
    u16(center, 10, 0);
    u32(center, 16, crc);
    u32(center, 20, data.length);
    u32(center, 24, data.length);
    u16(center, 28, name.length);
    u32(center, 42, offset);
    center.set(name, 46);
    centers.push(center);
    offset += local.length + data.length;
    if (offset >= 0xffffffff) throw new Error('ZIP-Paket ist zu gross.');
  }
  const cSize = centers.reduce((s, b) => s + b.length, 0);
  const end = new Uint8Array(22);
  u32(end, 0, 0x06054b50);
  u16(end, 8, entries.length);
  u16(end, 10, entries.length);
  u32(end, 12, cSize);
  u32(end, 16, offset);
  return cat([...locals, ...centers, end]);
}

export function jpegDataUrlBytes(data) {
  const m = String(data).match(/^data:image\/jpeg;base64,(.+)$/);
  if (!m) throw new Error('Ungültiges JPEG-Bildformat.');
  if (typeof atob === 'function') {
    const raw = atob(m[1]);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  // Node tests in older runtimes
  return new Uint8Array(Buffer.from(m[1], 'base64'));
}
