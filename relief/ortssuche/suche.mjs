/** Suchanfragen abbrechbar halten und den gewählten Treffer auf der Karte anzeigen. */
import { els, map, appState, LOCATION_SEARCH_URL } from '../basis/kontext.mjs';

export function plainSearchLabel(html) {
  const el = document.createElement('div');
  el.innerHTML = String(html || '');
  return (el.textContent || el.innerText || '').replace(/\s+/g, ' ').trim();
}
export function hidePlaceSearchResults() {
  if (!els.placeSearchResults) return;
  els.placeSearchResults.hidden = true;
  els.placeSearchResults.innerHTML = '';
}
export function showPlaceSearchMessage(message) {
  if (!els.placeSearchResults) return;
  els.placeSearchResults.innerHTML = '';
  const div = document.createElement('div');
  div.className = 'place-search-message';
  div.textContent = message;
  els.placeSearchResults.appendChild(div);
  els.placeSearchResults.hidden = false;
}
export function focusSearchResult(attrs) {
  const lat = Number(attrs.lat),
    lon = Number(attrs.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  let zoom = Number(attrs.zoomlevel);
  if (!Number.isFinite(zoom) || zoom < 6 || zoom > 18) zoom = 14;
  zoom = Math.max(12, Math.min(17, zoom));
  map.setView([lat, lon], zoom, {
    animate: true
  });
  if (appState.placeSearchMarker) map.removeLayer(appState.placeSearchMarker);
  appState.placeSearchMarker = L.circleMarker([lat, lon], {
    radius: 7,
    weight: 2,
    color: '#b82025',
    fillColor: '#ffffff',
    fillOpacity: 0.95
  }).addTo(map);
  hidePlaceSearchResults();
}
export function renderPlaceSearchResults(results) {
  if (!els.placeSearchResults) return;
  els.placeSearchResults.innerHTML = '';
  if (!results.length) {
    showPlaceSearchMessage('Kein passender Ort oder Flurname gefunden.');
    return;
  }
  for (const result of results.slice(0, 12)) {
    const attrs = result.attrs || {};
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'place-search-result';
    const strong = document.createElement('strong');
    strong.textContent = plainSearchLabel(attrs.label) || attrs.detail || 'Treffer';
    button.appendChild(strong);
    const detail = plainSearchLabel(attrs.detail);
    const originLabels = {
      gazetteer: 'Flurname / geografischer Name',
      gg25: 'Gemeinde / Ort',
      kantone: 'Kanton',
      district: 'Bezirk',
      zipcode: 'PLZ / Ort',
      address: 'Adresse'
    };
    const meta = [
      originLabels[attrs.origin] || attrs.origin,
      detail && detail.toLowerCase() !== strong.textContent.toLowerCase() ? detail : ''
    ]
      .filter(Boolean)
      .join(' · ');
    if (meta) {
      const small = document.createElement('small');
      small.textContent = meta;
      button.appendChild(small);
    }
    button.addEventListener('click', () => focusSearchResult(attrs));
    els.placeSearchResults.appendChild(button);
  }
  els.placeSearchResults.hidden = false;
}
export async function searchPlace() {
  if (!els.placeSearchInput) return;
  const q = els.placeSearchInput.value.trim();
  if (q.length < 2) {
    showPlaceSearchMessage('Mindestens 2 Zeichen eingeben.');
    return;
  }
  if (appState.placeSearchAbort) appState.placeSearchAbort.abort();
  appState.placeSearchAbort = new AbortController();
  showPlaceSearchMessage('Suche …');
  try {
    const params = new URLSearchParams({
      searchText: q,
      type: 'locations',
      origins: 'gazetteer,gg25,kantone,district,zipcode,address',
      limit: '20',
      sr: '4326',
      lang: 'de'
    });
    const res = await fetch(`${LOCATION_SEARCH_URL}?${params}`, {
      signal: appState.placeSearchAbort.signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    renderPlaceSearchResults(Array.isArray(data.results) ? data.results : []);
  } catch (err) {
    if (err?.name === 'AbortError') return;
    showPlaceSearchMessage(`Suche nicht verfügbar: ${err?.message || err}`);
  }
}
