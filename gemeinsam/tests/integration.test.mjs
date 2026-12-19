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
  for(const area of ['karte','memory','hoehenprofil','relief']){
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
