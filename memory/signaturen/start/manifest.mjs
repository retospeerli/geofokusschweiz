/** Kartenliste einlesen und die Ansicht aufbauen. */
import { appState } from '../basis/kontext.mjs';
import { render } from '../anzeige/liste.mjs';
import { status } from '../anzeige/elemente.mjs';

export async function init() {
  try {
    const r = await fetch('./assets/memory_signaturen_set/manifest.json');
    if (!r.ok) throw new Error('Signaturen-Manifest nicht gefunden');
    const doc = await r.json();
    appState.items = doc.items;
    if (appState.items.length !== 22) throw new Error('Es werden 22 Kartenzeichen erwartet.');
    render();
    status('Bereit: 22 Kategorienmotive. Echte Fotos suchen oder eigene Fotografien hinzufügen.');
  } catch (e) {
    status('Initialisierung fehlgeschlagen: ' + e.message, true);
  }
}
