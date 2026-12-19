import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  makeMemoryPdf,
  makeMemoryZip,
  jpegDataUrlBytes
} from '../signaturen/signaturen-memory-export.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const image = new Uint8Array(
  fs.readFileSync(path.join(root, 'assets/memory_signaturen_set/bildkarten/01_haus.jpg'))
);

test('Memory-PDF front and back are properly defined PDF objects', () => {
  const cards = Array.from({ length: 44 }, () => ({ bytes: image, width: 1000, height: 1000 }));
  const front = makeMemoryPdf(cards, 60);
  const back = makeMemoryPdf(cards, 60, { back: true });
  assert.ok(front.length > image.length * 44);
  assert.ok(back.length < 100_000);
  assert.ok(Buffer.from(front).toString('latin1').startsWith('%PDF-1.4'));
  assert.match(Buffer.from(front).toString('latin1'), /\/Count 4/); // 44 cards at 12/page => 4 sheets
  assert.match(Buffer.from(back).toString('latin1'), /KARTENZEICHEN/);
});
test('ZIP archive of memory photos and PDF has intact file headers', async () => {
  const pdf = makeMemoryPdf([{ bytes: image, width: 1000, height: 1000 }], 60);
  const zip = await makeMemoryZip([
    { name: 'fotos/haus.jpg', data: image },
    { name: 'druck/memory.pdf', data: pdf },
    { name: 'hinweis.txt', data: 'Grüezi, Fotomemory!' }
  ]);
  assert.ok(zip.length > pdf.length + image.length);
  assert.equal(zip[0], 0x50);
  assert.equal(zip[1], 0x4b);
  assert.equal(zip[zip.length - 22], 0x50);
  assert.equal(zip[zip.length - 21], 0x4b);
});
test('JPEG data URLs are decoded without byte loss', () => {
  const url = 'data:image/jpeg;base64,' + Buffer.from(image).toString('base64');
  assert.deepEqual(jpegDataUrlBytes(url), image);
});
