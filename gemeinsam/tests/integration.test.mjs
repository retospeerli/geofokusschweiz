// Referenzen stammen aus dem freigegebenen Profil und dem vollständigen Memory-ZIP.
// Die Referenzen nur bei einer ausdrücklich gewünschten neuen Fassung ersetzen.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const root = new URL('../../',import.meta.url);
const read = file => readFileSync(new URL(file,root));
const reference = JSON.parse(read('gemeinsam/tests/referenz.json'));

test('Jeder Menüpunkt hat einen eigenen aufrufbaren Einstieg',()=>{
  const home = read('index.html').toString();
  for(const area of ['karte','memory','hoehenprofil','werkstatt','anleitung']){
    assert.ok(home.includes('href="./'+area+'/"'));
    assert.ok(read(area+'/index.html').toString().includes('gemeinsam/navigation.js'));
  }
});
test('Freigegebene Profilberechnung bleibt bytegenau erhalten',()=>{
  for(const [file,hash] of Object.entries(reference.engine)){
    assert.equal(createHash('sha256').update(read('hoehenprofil/engine/'+file)).digest('hex'),hash,file);
  }
});
test('Der Memory-Download ergibt genau das ursprüngliche ZIP',()=>{
  const hash=createHash('sha256');
  for(let i=0;i<5;i++)hash.update(read('downloads/memory/teil-0'+i+'.bin'));
  assert.equal(hash.digest('hex'),reference.memory);
});

test('Die Werkstatt öffnet beide Druckmodi und den Projektor',()=>{
  const menu = read('werkstatt/index.html').toString();
  for (const path of ['relief/', 'relief/?gross', 'projektor/']) {
    assert.ok(menu.includes('href="../'+path+'"'));
    assert.ok(read(path.split('?')[0]+'index.html').length);
  }
});

test('Der Projektor liest den Aufbauplan eines 120 × 60 cm grossen Modells',async()=>{
  const {splitTerrain} = await import('../../relief/teile.mjs');
  const {parseLayoutCsv} = (await import('../../projektor/core.v5.10.1.js')).default;
  const terrain = {
    grid:{cols:2,rows:2,values:[401,402,400,403]},stats:{min:400},
    dims:{angleDeg:0,widthMm:1200,depthMm:600,minX:2690000,maxY:1230000,
          groundW:12000,groundH:6000,mmPerMeter:0.1}
  };
  const files = [];
  const layout = parseLayoutCsv(splitTerrain(terrain,200,2,1,name=>files.push(name)));
  assert.deepEqual([layout.rows,layout.columns,layout.segments],[3,6,18]);
  assert.deepEqual(layout.bbox_lv95,[2690000,1224000,2702000,1230000]);
  assert.equal(files.length,18);
  assert.equal(files[0],'segment_R01_C01.stl');
});
