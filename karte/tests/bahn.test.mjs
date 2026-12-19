import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../zeichnen/bahn/bahnnetz.mjs';
import { nearest, stations, railLeg, loadedSegments, sectionAt } from '../zeichnen/bahn/bahn.mjs';
const byName = (n) => stations.find((s) => s.name === n);
test('Alle gelieferten Abschnitte im Netz', () => {
  assert.equal(loadedSegments, data[1].length);
  assert.equal(loadedSegments, 4203);
  for (const [a, b, xy] of data[1])
    assert.ok(xy.length >= 4 && xy.length % 2 === 0 && xy.every(Number.isFinite));
});
test('Ungenaue Klicks in Bahnhofsnähe und Abschnittswahl', () => {
  const a = nearest({ e: 2692920, n: 1231450 }),
    b = nearest({ e: 2696510, n: 1229210 });
  assert.equal(a.name, 'Wädenswil');
  assert.equal(b.name, 'Richterswil');
  assert.throws(() => railLeg(a, a));
  assert.throws(() => nearest({ e: 0, n: 0 }));
  const leg = sectionAt(a);
  assert.ok(leg.points.length > 1 && leg.distance > 0);
});
for (const [a, b, min, max] of [
  ['Wädenswil', 'Richterswil', 3, 4],
  ['Wädenswil', 'Einsiedeln', 16, 17],
  ['Wädenswil', 'Zürich HB', 23, 25],
  ['Wädenswil', 'Rapperswil SG', 13, 15],
  ['Wädenswil', 'Zug', 27, 31],
  ['Zermatt', 'Gornergrat', 9, 10],
  ['Chur', 'Arosa', 25, 27],
  ['Zermatt', 'St. Moritz', 260, 280],
  ['Arth-Goldau', 'Rigi Kulm', 8, 9],
  ['Montreux', 'Zweisimmen', 60, 64],
  ['Lugano', 'Ponte Tresa', 11, 14],
  ['Alpnachstad', 'Pilatus Kulm', 4, 5],
  ['Interlaken Ost', 'Jungfraujoch', 30, 34],
  ['Zürich HB', 'Uetliberg', 10, 13],
  ['Luzern', 'Engelberg', 31, 34],
  ['St. Gallen', 'Appenzell', 18, 22],
  ['Basel SBB', 'Genève', 210, 240],
  ['Schwyz Stoosbahn (Talstation)', 'Stoos SZ', 1, 3],
  ['Adliswil (Luftseilbahnstation)', 'Felsenegg', 0.8, 2],
  ['Zürich, Bellevue', 'Zürich, Paradeplatz', 0.3, 2]
])
  test(a + ' – ' + b, () => {
    const r = railLeg(byName(a), byName(b));
    assert.ok(r.distance >= min * 1000 && r.distance <= max * 1000, String(r.distance));
    assert.ok(r.legs.every((l) => l.points.length > 1));
    assert.ok(Math.abs(railLeg(byName(b), byName(a)).distance - r.distance) < 1);
  });
