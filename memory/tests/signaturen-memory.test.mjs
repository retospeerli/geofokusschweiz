import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CATEGORIES,
  QUERIES,
  a4Grid,
  sheetForCard,
  validateDimensions,
  categoryItems,
  permittedLicense,
  extractCandidates,
  csvRecords,
  makeCommonsRequest
} from '../signaturen/signaturen-memory-core.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, 'assets/memory_signaturen_set/manifest.json'), 'utf8')
);
const items = manifest.items;

test('Memory contains exactly 22 unambiguous slots in 4 categories', () => {
  assert.equal(items.length, 22);
  assert.equal(new Set(items.map((x) => x.slug)).size, 22);
  assert.deepEqual(
    [...new Set(items.map((x) => x.category))],
    CATEGORIES.map((x) => x.key)
  );
  for (const i of items) {
    assert.ok(QUERIES[i.slug]);
    assert.ok(fs.existsSync(path.join(root, 'assets/memory_signaturen_set', i.symbol_file)));
  }
});
test('All category selections cover the full 22 without duplication', () => {
  const summed = CATEGORIES.reduce((s, c) => s + categoryItems(items, c.key).length, 0);
  assert.equal(summed, 22);
  assert.equal(categoryItems(items, 'alle').length, 22);
  assert.equal(categoryItems(items, 'gebaeude').length, 5);
  assert.equal(categoryItems(items, 'landschaft').length, 7);
  assert.equal(categoryItems(items, 'verkehr').length, 5);
  assert.equal(categoryItems(items, 'sonstiges').length, 5);
});
test('60mm at 300 dpi yields 709 px and 12 cards on A4', () => {
  assert.deepEqual(validateDimensions(60, 300), { mm: 60, dpi: 300, pixels: 709 });
  const g = a4Grid(60);
  assert.equal(g.cols, 3);
  assert.equal(g.rows, 4);
  assert.equal(g.perPage, 12);
  assert.deepEqual(sheetForCard(0, 60), { page: 0, x: 15, y: 28.5 });
  assert.deepEqual(sheetForCard(12, 60), { page: 1, x: 15, y: 28.5 });
});
test('Custom card dimension choices preserve physical mm and reject invalid', () => {
  assert.equal(a4Grid(95).cols, 2);
  assert.equal(a4Grid(95).rows, 2);
  assert.equal(validateDimensions(65, 600).pixels, 1535);
  assert.throws(() => validateDimensions(25, 300));
  assert.throws(() => validateDimensions(60, 900));
});
test('Licensing: only known compatible free photo licenses', () => {
  for (const ok of ['CC BY-SA 4.0', 'CC BY 3.0', 'CC0 1.0', 'Public domain', 'PD-self'])
    assert.ok(permittedLicense(ok), ok);
  for (const bad of ['CC BY-NC-SA 4.0', 'CC BY-ND 4.0', 'all rights reserved', 'GFDL'])
    assert.equal(permittedLicense(bad), false, bad);
});
test('Commons API request uses CORS and native file search with metadata', () => {
  const url = new URL(makeCommonsRequest('Swiss forest photo'));
  assert.equal(url.origin, 'https://commons.wikimedia.org');
  assert.equal(url.searchParams.get('origin'), '*');
  assert.equal(url.searchParams.get('gsrnamespace'), '6');
  assert.ok(url.searchParams.get('iiprop').includes('extmetadata'));
});
test('Commons candidate extraction retains only large, free JPG photographs', () => {
  const f = (license, mime, width, height) => ({
    imageinfo: [
      {
        mime,
        width,
        height,
        url: 'https://upload.wikimedia.org/a.jpg',
        descriptionurl: 'https://commons.wikimedia.org/wiki/File:Example',
        extmetadata: { LicenseShortName: { value: license } }
      }
    ]
  });
  const input = {
    query: {
      pages: {
        1: { title: 'File:A.jpg', ...f('CC BY-SA 4.0', 'image/jpeg', 1200, 900) },
        2: { title: 'File:B.jpg', ...f('CC BY-NC 4.0', 'image/jpeg', 1200, 900) },
        3: { title: 'File:C.svg', ...f('CC0', 'image/svg+xml', 1200, 900) },
        4: { title: 'File:D.jpg', ...f('CC0 1.0', 'image/jpeg', 400, 300) }
      }
    }
  };
  assert.equal(extractCandidates(input).length, 1);
  assert.equal(extractCandidates(input)[0].title, 'File:A.jpg');
});
test('Credits CSV supports author quotes and umlauts', () => {
  const csv = csvRecords([
    {
      index: 1,
      category: 'bau',
      label: 'Ruine',
      author: 'A, B; "C"',
      license: 'CC BY 4.0',
      sourcePage: 'https://commons.wikimedia.org',
      note: 'Zuschnitt'
    }
  ]);
  assert.match(csv, /"A, B; ""C"""/);
  assert.match(csv, /Ruine/);
});
test('Static A4 print templates shipped and index links to photo studio', () => {
  for (const f of ['memory_kartenzeichen_A4_60mm.pdf', 'memory_rueckseiten_A4_60mm.pdf']) {
    const b = fs.readFileSync(path.join(root, 'assets/memory_print', f));
    assert.ok(b.subarray(0, 7).toString().startsWith('%PDF-1.'));
    assert.ok(b.length > 1000);
  }
  const page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(page.includes('signaturen-memory.html'));
  assert.ok(page.includes('id="generateBtn"'));
});
