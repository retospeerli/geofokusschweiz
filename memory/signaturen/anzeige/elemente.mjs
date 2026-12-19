/** Statusmeldungen, Textfelder und Bildnachweise sicher als DOM-Elemente ausgeben. */
import { $, selected, appState, itemElements } from '../basis/kontext.mjs';
import { categoryItems } from '../signaturen-memory-core.mjs';

export function status(t, error = false) {
  $('status').textContent = t;
  $('status').className = error ? 'error' : '';
}
export function textNode(tag, str, className = '') {
  const el = document.createElement(tag);
  el.textContent = str;
  if (className) el.className = className;
  return el;
}
export function plain(html) {
  return (
    new DOMParser().parseFromString(html || '', 'text/html').body.textContent?.trim() || 'Unbekannt'
  );
}
export function imageUrl(u) {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' &&
      (x.hostname.endsWith('wikimedia.org') || x.hostname.endsWith('wikipedia.org'))
      ? x.href
      : '';
  } catch {
    return '';
  }
}
export function filename(item) {
  return String(item.index).padStart(2, '0') + '_' + item.slug;
}
export function infoFor(item) {
  const choice = selected.get(item.slug);
  return choice
    ? `${choice.author || 'unbekannt'} · ${choice.license || 'eigene Aufnahme'}`
    : 'Kein echtes Foto ausgewählt';
}
export function updateCounts() {
  $('count').textContent = `${selected.size} / ${appState.items.length} Fotos ausgewählt`;
  const types = [
    ['exportAll', 'alle'],
    ['exportGebaeude', 'gebaeude'],
    ['exportLandschaft', 'landschaft'],
    ['exportVerkehr', 'verkehr'],
    ['exportSonstiges', 'sonstiges']
  ];
  for (const [button, key] of types) {
    const list = categoryItems(appState.items, key);
    $(button).disabled = appState.busy || !list.length || list.some((i) => !selected.has(i.slug));
    $(button).title = list.some((i) => !selected.has(i.slug))
      ? 'Zuerst alle Fotos dieser Kategorie auswählen'
      : '';
  }
  $('searchAll').disabled = appState.busy;
}
export function updateItem(item) {
  const el = itemElements.get(item.slug);
  if (!el) return;
  const choice = selected.get(item.slug);
  el.preview.src = choice?.url || '';
  el.preview.alt = choice ? `Foto: ${item.label}` : 'Kein Foto ausgewählt';
  el.preview.style.visibility = choice ? 'visible' : 'hidden';
  el.source.textContent = infoFor(item);
  el.source.title = choice?.sourcePage || '';
  el.sourceLink.href = choice?.sourcePage || '#';
  el.sourceLink.style.display = choice?.sourcePage ? 'inline' : 'none';
  updateCounts();
}
