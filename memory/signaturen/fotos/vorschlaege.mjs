/** Fotokandidaten bei Wikimedia Commons abrufen, prüfen und zur Auswahl anzeigen. */
import { itemElements, selected, candidateCache } from '../basis/kontext.mjs';
import { textNode, imageUrl, plain, updateItem, status } from '../anzeige/elemente.mjs';
import { QUERIES, makeCommonsRequest, extractCandidates } from '../signaturen-memory-core.mjs';

export function renderCandidates(item, candidates) {
  const el = itemElements.get(item.slug);
  el.gallery.replaceChildren();
  if (!candidates.length) {
    el.gallery.append(
      textNode(
        'small',
        'Keine eindeutig frei lizenzierten Fotos gefunden. Eigene Fotografie auswählen oder Suchbegriffe anpassen.',
        'error'
      )
    );
    return;
  }
  for (const x of candidates.slice(0, 8)) {
    const btn = document.createElement('button');
    btn.className = 'candidate';
    btn.type = 'button';
    const img = document.createElement('img');
    img.alt = x.title;
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.src = imageUrl(x.url);
    const label = textNode('small', x.title.replace(/^File:/, ''));
    btn.append(img, label);
    btn.onclick = () => {
      selected.set(item.slug, {
        ...x,
        author: plain(x.authorHtml),
        note: 'Aus Wikimedia Commons; mittiger quadratischer Bildausschnitt',
        userBlob: null
      });
      el.gallery.replaceChildren();
      updateItem(item);
      status(`Foto für «${item.label}» ausgewählt. Bei Bedarf kannst du ein anderes Foto suchen.`);
    };
    el.gallery.append(btn);
  }
}
export async function searchOne(item, automatic = false) {
  const el = itemElements.get(item.slug);
  if (!automatic) el.gallery.replaceChildren(textNode('small', 'Wikimedia Commons wird durchsucht …'));
  try {
    const query = el.query.value.trim() || QUERIES[item.slug] || item.label;
    const resp = await fetch(makeCommonsRequest(query), {
      mode: 'cors',
      credentials: 'omit'
    });
    if (!resp.ok) throw new Error('Commons API: HTTP ' + resp.status);
    const candidates = extractCandidates(await resp.json());
    candidateCache.set(item.slug, candidates);
    renderCandidates(item, candidates);
  } catch (e) {
    el.gallery.replaceChildren(
      textNode(
        'small',
        'Suche fehlgeschlagen: ' + e.message + ' – alternativ eigenes JPG wählen.',
        'error'
      )
    );
    if (!automatic) status('Foto-Suche fehlgeschlagen: ' + e.message, true);
  }
}
