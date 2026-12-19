/** Zulässige Vorschläge oder eine lokal gespeicherte Bildauswahl laden. */
import { appState, selected } from '../basis/kontext.mjs';
import { updateCounts, status, updateItem } from '../anzeige/elemente.mjs';
import { searchOne } from './vorschlaege.mjs';

export async function searchAll() {
  appState.busy = true;
  updateCounts();
  try {
    for (let i = 0; i < appState.items.length; i++) {
      status(`Wikimedia Commons: ${i + 1}/${appState.items.length} – «${appState.items[i].label}» …`);
      await searchOne(appState.items[i], true);
      // Serial requests reduce load on Commons and avoid browser API throttling.
    }
    status(
      'Fotovorschläge geladen. Wähle pro Motiv ein passendes Foto; danach werden die ZIP-Downloads freigeschaltet.'
    );
  } finally {
    appState.busy = false;
    updateCounts();
  }
}
export async function loadStored() {
  try {
    const res = await fetch('./assets/memory_signaturen_fotos/manifest.json', {
      cache: 'no-store'
    });
    if (!res.ok) throw new Error('Noch kein Foto-Manifest im GitHub-Ordner vorhanden.');
    const data = await res.json();
    let count = 0;
    for (const x of data.items || []) {
      if (!appState.items.some((i) => i.slug === x.slug) || !x.file) continue;
      const url = './assets/memory_signaturen_fotos/' + x.file;
      const test = await fetch(url);
      if (!test.ok) continue;
      selected.set(x.slug, {
        ...x,
        url,
        sourcePage: x.sourcePage || '',
        sourceUrl: x.sourceUrl || '',
        license: x.license || '',
        licenseUrl: x.licenseUrl || '',
        author: x.author || '',
        note: x.note || '',
        userBlob: await test.blob()
      });
      updateItem(appState.items.find((i) => i.slug === x.slug));
      count++;
    }
    status(`${count} bereits gespeicherte echte Fotos geladen.`);
  } catch (e) {
    status('Noch kein lokaler Fotoordner vorhanden: ' + e.message, true);
  }
}
