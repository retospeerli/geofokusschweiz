/** Symbole und Auswahl je Karte auf der Seite anordnen. */
import { $, itemElements, appState, selected } from '../basis/kontext.mjs';
import { CATEGORIES, QUERIES } from '../signaturen-memory-core.mjs';
import { textNode, status, updateItem, updateCounts } from './elemente.mjs';
import { searchOne } from '../fotos/vorschlaege.mjs';

export function render() {
  const root = $('items');
  root.replaceChildren();
  itemElements.clear();
  for (const category of CATEGORIES) {
    root.append(textNode('h2', category.name, 'category'));
    for (const item of appState.items.filter((x) => x.category === category.key)) {
      const row = document.createElement('article');
      row.className = 'item';
      const sym = document.createElement('img');
      sym.className = 'icon';
      sym.alt = 'Schematisches Kartenzeichen: ' + item.label;
      sym.src = './assets/memory_signaturen_set/' + item.symbol_file;
      const head = document.createElement('div');
      head.append(textNode('strong', `${String(item.index).padStart(2, '0')} · ${item.label}`));
      const query = document.createElement('input');
      query.type = 'search';
      query.value = QUERIES[item.slug] || item.label;
      query.style.width = '100%';
      query.setAttribute('aria-label', 'Suchbegriff für ' + item.label);
      head.append(query);
      const preview = document.createElement('img');
      preview.className = 'photo';
      preview.alt = 'Kein Foto ausgewählt';
      preview.style.visibility = 'hidden';
      const right = document.createElement('div');
      right.className = 'right';
      const source = textNode('div', 'Kein echtes Foto ausgewählt', 'caption');
      const sourceLink = document.createElement('a');
      sourceLink.textContent = 'Bildquelle';
      sourceLink.target = '_blank';
      sourceLink.rel = 'noopener noreferrer';
      sourceLink.style.display = 'none';
      sourceLink.className = 'caption';
      const controls = document.createElement('div');
      controls.className = 'controls';
      const searchBtn = document.createElement('button');
      searchBtn.textContent = 'Fotos suchen';
      searchBtn.onclick = () => searchOne(item);
      const upload = document.createElement('input');
      upload.type = 'file';
      upload.accept = 'image/jpeg,image/png';
      upload.className = 'hidden';
      const ownBtn = document.createElement('button');
      ownBtn.textContent = 'Eigenes Foto';
      ownBtn.onclick = () => upload.click();
      upload.onchange = () => {
        const f = upload.files?.[0];
        if (!f) return;
        if (!/^image\/(jpeg|png)$/.test(f.type)) {
          status('Bitte ein JPG oder PNG auswählen.', true);
          return;
        }
        const old = selected.get(item.slug);
        if (old?.userBlob && old?.url) URL.revokeObjectURL(old.url);
        selected.set(item.slug, {
          url: URL.createObjectURL(f),
          sourceUrl: '',
          sourcePage: '',
          author: 'Eigene Fotografie',
          license: 'Eigene Aufnahme',
          licenseUrl: '',
          note: 'Vom Benutzer bereitgestellt, Rechte eigenverantwortlich geprüft',
          userBlob: f
        });
        itemElements.get(item.slug).gallery.replaceChildren();
        updateItem(item);
        status(`Eigenes Foto für ${item.label} ausgewählt.`);
      };
      controls.append(searchBtn, ownBtn, upload);
      const gallery = document.createElement('div');
      gallery.className = 'gallery';
      right.append(source, sourceLink, controls, gallery);
      row.append(sym, head, preview, right);
      root.append(row);
      itemElements.set(item.slug, {
        row,
        head,
        query,
        preview,
        source,
        sourceLink,
        gallery
      });
    }
  }
  updateCounts();
}
