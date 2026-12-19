/** Landesgrenze für die dreistufige Farbdarstellung anfordern und den Status aktualisieren. */
import { $, appState } from '../basis/kontext.mjs';
import { getSwissLandGeometry, simplifyGeometryForPreview, highlightParts } from './regions.mjs';
import { schedule } from '../ansicht/vorschau.mjs';
import { status } from '../einstellungen/formular.mjs';

export function updateCountryZoneStatus() {
  const el = $('countryZoneStatus'),
    retry = $('retryCountryBorder');
  if (!el || !retry) return;
  const shown = appState.mode === 'luftbild' && Boolean(appState.selectedRegion?.geometry);
  el.hidden = !shown;
  retry.hidden = !shown || appState.selectedRegion?.landState !== 'error';
  if (!shown) return;
  const state =
    appState.selectedRegion.landState ||
    (appState.selectedRegion.swissLandGeometry ? 'success' : 'loading');
  el.dataset.state = state;
  if (state === 'success')
    el.textContent =
      'DREIZONEN AKTIV: Auswahl farbig · übrige Schweiz schwarz-weiss · Ausland deutlich heller und kontrastärmer. Landesgrenze: swisstopo CH.';
  else if (state === 'error')
    el.textContent =
      'DREIZONEN NICHT VOLLSTÄNDIG: Schweizer Landesgrenze konnte nicht geladen werden. Die Auslandsdarstellung ist nicht aktiv. ' +
      (appState.selectedRegion.landError || '');
  else
    el.textContent = 'Lade Schweizer Landesgrenze für die eindeutige Trennung von Schweiz und Ausland …';
}
export function requestSwissLandFor(selection) {
  if (!selection || selection.swissLandGeometry) return Promise.resolve();
  selection.landState = 'loading';
  selection.landError = '';
  updateCountryZoneStatus();
  return getSwissLandGeometry()
    .then((land) => {
      if (appState.selectedRegion !== selection) return;
      selection.swissLandGeometry = land;
      selection.previewSwissLandGeometry = simplifyGeometryForPreview(land, 5);
      selection.landState = 'success';
      updateCountryZoneStatus();
      schedule(false);
    })
    .catch((err) => {
      if (appState.selectedRegion === selection) {
        console.warn('Amtliche Landesgrenze nicht geladen:', err);
        selection.landState = 'error';
        selection.landError = err?.message || String(err);
        updateCountryZoneStatus();
        status('Dreizonen: Landesgrenze fehlt. Siehe Gebietseinstellungen.', 'warning');
        schedule(false);
      }
    });
}
export // Screen mask: simplify complex borders without touching the full-resolution
// geometry used for PDF/COG print exports.
function previewParts(region) {
  if (!region) return [];
  return highlightParts({
    geometry: region.previewGeometry || region.geometry,
    lakeGeometries: region.previewLakeGeometries || region.lakeGeometries || []
  });
}
// Display-only viewport; it must never alter the LV95 export layout or paper scale.
