/** Ortsnamen oder Adressen suchen und die Karte am Treffer zentrieren. */
import { $ } from '../basis/kontext.mjs';
import { status, invalidateContours, format, errorText } from '../einstellungen/formular.mjs';
import { schedule } from '../ansicht/vorschau.mjs';

export async function searchPlace() {
  const q = $('searchText').value.trim();
  if (!q) return;
  status('Suche Ort …');
  $('searchResults').hidden = true;
  try {
    const url =
      'https://api3.geo.admin.ch/rest/services/ech/SearchServer?type=locations&sr=2056&limit=8&searchText=' +
      encodeURIComponent(q);
    const r = await fetch(url);
    if (!r.ok) throw new Error('Suchdienst HTTP ' + r.status);
    const j = await r.json();
    const items = (j.results || []).filter(
      (x) => Number.isFinite(+x.attrs?.x) && Number.isFinite(+x.attrs?.y)
    );
    const div = $('searchResults');
    div.replaceChildren();
    if (!items.length) {
      status('Keine Treffer. LV95-Koordinaten können auch direkt eingegeben werden.');
      return;
    }
    for (const item of items) {
      const b = document.createElement('button');
      const raw = item.attrs.label || item.attrs.detail || 'Ort';
      b.textContent = raw.replace(/<[^>]*>/g, '');
      b.addEventListener('click', () => {
        // The SearchServer historical attrs order is x=N, y=E, even with sr=2056.
        let e = Number(item.attrs.y),
          n = Number(item.attrs.x);
        if (e < 1800000 || n > 1700000) {
          e = Number(item.attrs.x);
          n = Number(item.attrs.y);
        }
        $('east').value = Math.round(e);
        $('north').value = Math.round(n);
        invalidateContours();
        div.hidden = true;
        schedule();
        status(`Zentrum gesetzt: ${format(e)} / ${format(n)}.`);
      });
      div.appendChild(b);
    }
    div.hidden = false;
    status(`${items.length} Ortsvorschläge.`);
  } catch (e) {
    status('Ortssuche fehlgeschlagen: ' + errorText(e), 'error');
  }
}
