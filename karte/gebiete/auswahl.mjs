/** Gemeinden und Kantone auswählen, Seegrenzen ergänzen und alte Anfragen abbrechen. */
import { appState, $ } from '../basis/kontext.mjs';
import { schedule } from '../ansicht/vorschau.mjs';
import {
  getAdjacentLakeGeometry,
  simplifyGeometryForPreview,
  getRegionGeometry,
  fitRegion,
  searchRegions
} from './regions.mjs';
import { format, status, errorText, cfg, invalidateContours } from '../einstellungen/formular.mjs';
import { updateCountryZoneStatus, requestSwissLandFor } from './landesgrenze.mjs';
import { layout } from '../grundlagen/core.mjs';

export function cancelRegionRequests() {
  // Incrementing the generation makes already-resolved stale API responses inert.
  appState.regionGeneration++;
  appState.regionController?.abort();
  appState.regionController = null;
  appState.lakeController?.abort();
  appState.lakeController = null;
}
export function cancelSearchRequest() {
  appState.searchController?.abort();
  appState.searchController = null;
}
export function clearRegion({ resetType = false } = {}) {
  cancelRegionRequests();
  cancelSearchRequest();
  appState.selectedRegion = null;
  appState.smudgeActive = false;
  appState.smudgePointer = null;
  $('clearRegion').hidden = true;
  $('regionStatus').textContent =
    'Keine Farbmaske gewählt. Innerhalb der gewählten Gemeinde bzw. des Kantons bleibt die Karte farbig; ausserhalb wird sie heller grau. Bei Gemeinden werden angrenzende Seen farbig mit hervorgehoben.';
  $('regionResults').hidden = true;
  if (resetType) {
    $('regionType').value = 'none';
    $('municipalityArea').hidden = true;
    $('cantonArea').hidden = true;
  }
  schedule();
}
export function lakeSummary(region) {
  const list = region.lakeGeometries || [],
    names = region.lakeNames || [];
  if (!list.length) return '';
  return ` · ${list.length} See${list.length === 1 ? '' : 'n'} vollständig farbig${names.length ? ' (' + names.slice(0, 3).join(', ') + (names.length > 3 ? ' …' : '') + ')' : ''}`;
}
export function isActiveRegion(selection, gen) {
  return gen === appState.regionGeneration && appState.selectedRegion === selection;
}
export async function loadLakesInBackground(selection, gen, signal) {
  try {
    const extra = await getAdjacentLakeGeometry(selection.geometry, signal, {
      concurrency: 3,
      onProgress: ({ completed, total }) => {
        if (!isActiveRegion(selection, gen) || signal.aborted) return;
        // A brief, independent progress line; the map itself is already usable.
        $('regionStatus').textContent =
          `Gemeinde ${selection.name}: Grenze geladen (${format(selection.geometry.points)} Punkte). Seen werden im Hintergrund geprüft: ${completed}/${total} Teilabfragen. Karte bereits verwendbar.`;
      }
    });
    if (!isActiveRegion(selection, gen) || signal.aborted) return;
    selection.lakeGeometries = extra.geometries || [];
    selection.lakeNames = extra.lakes || [];
    selection.previewLakeGeometries = selection.lakeGeometries.map((g) =>
      simplifyGeometryForPreview(g, 3)
    );
    selection.lakesPending = false;
    const warnings = extra.warnings || [];
    const summary = lakeSummary(selection);
    const lack =
      !selection.lakeGeometries.length && !warnings.length ? ' · Keine angrenzenden Seen gefunden' : '';
    const warn = warnings.length
      ? ` · Seenprüfung teilweise fehlgeschlagen (${warnings.length} Hinweis${warnings.length === 1 ? '' : 'e'}): ${warnings.slice(0, 2).join(' / ')}`
      : '';
    $('regionStatus').textContent =
      `Gemeinde ${selection.name}: Grenze geladen (${format(selection.geometry.points)} Punkte)${summary}${lack}${warn}.`;
    schedule(false);
    if (warnings.length)
      status(
        `Gemeinde ${selection.name} geladen; die Seenabfrage war teilweise unvollständig. ${warnings[0]}`,
        ''
      );
  } catch (e) {
    if (!isActiveRegion(selection, gen) || signal.aborted) return;
    selection.lakesPending = false;
    $('regionStatus').textContent =
      `Gemeinde ${selection.name}: Grenze vollständig geladen; angrenzende Seen konnten nicht zuverlässig geprüft werden (${errorText(e)}).`;
    status(
      'Die Gemeinde ist bereits verwendbar. Zusätzliche Seeflächen konnten nicht geladen werden.',
      ''
    );
  } finally {
    if (isActiveRegion(selection, gen) && appState.lakeController?.signal === signal)
      appState.lakeController = null;
  }
}
export async function assignRegion(record, kind) {
  if (appState.working) return;
  cancelRegionRequests();
  const gen = appState.regionGeneration,
    controller = new AbortController();
  appState.regionController = controller;
  $('regionStatus').textContent = `Lade amtliche Grenze von ${record.name} …`;
  try {
    const geometry = await getRegionGeometry(record.id, kind, controller.signal);
    if (gen !== appState.regionGeneration || controller.signal.aborted || $('regionType').value !== kind)
      return;
    // Apply immediately. No second API call is required before displaying Scuol.
    const selection = {
      name: record.name,
      kind,
      geometry,
      previewGeometry: simplifyGeometryForPreview(geometry, 3),
      lakeGeometries: [],
      previewLakeGeometries: [],
      lakeNames: [],
      lakesPending: kind === 'gemeinde'
    };
    appState.selectedRegion = selection;
    updateCountryZoneStatus();
    void requestSwissLandFor(selection);
    $('clearRegion').hidden = false;
    $('regionResults').hidden = true;
    if ($('fitRegion').checked) {
      const l = layout(cfg()),
        f = fitRegion(geometry, l.innerW, l.innerH);
      $('east').value = Math.round(f.e);
      $('north').value = Math.round(f.n);
      $('scale').value = f.scale;
      invalidateContours();
    }
    const ready = `${kind === 'kanton' ? 'Kanton' : 'Gemeinde'} ${record.name}: Grenze geladen (${format(geometry.points)} amtliche Grenzpunkte).`;
    $('regionStatus').textContent =
      kind === 'gemeinde' ? ready + ' Seen werden separat im Hintergrund geprüft.' : ready;
    appState.regionController = null;
    schedule(false);
    status(`${record.name}: Gemeindegrenze sofort aktiv.`, 'success');
    if (kind === 'gemeinde') {
      const lakes = new AbortController();
      appState.lakeController = lakes;
      // Never await lake lookup here: even large communes remain interactive.
      void loadLakesInBackground(selection, gen, lakes.signal);
    }
  } catch (e) {
    if (gen !== appState.regionGeneration || controller.signal.aborted) return;
    appState.regionController = null;
    // A failed new request does not erase a previously valid selection.
    status('Grenzdaten fehlgeschlagen: ' + errorText(e), 'error');
    $('regionStatus').textContent =
      `Grenzabruf für ${record.name} fehlgeschlagen. ${appState.selectedRegion ? 'Vorheriges Gebiet bleibt gewählt.' : 'Keine Maske aktiviert.'}`;
    schedule();
  }
}
export async function findMunicipality() {
  const q = $('municipalitySearch').value.trim();
  if (!q) return;
  cancelSearchRequest();
  const controller = new AbortController();
  appState.searchController = controller;
  $('regionStatus').textContent = `Suche politische Gemeinde «${q}» …`;
  $('regionResults').hidden = true;
  try {
    const matches = await searchRegions(q, 'gemeinde', controller.signal);
    if (
      appState.searchController !== controller ||
      controller.signal.aborted ||
      $('regionType').value !== 'gemeinde'
    )
      return;
    if (!matches.length) {
      $('regionStatus').textContent =
        `Keine politische Gemeinde zu «${q}» gefunden (beide swisstopo-Suchwege geprüft).`;
      return;
    }
    const target = $('regionResults');
    target.replaceChildren();
    for (const record of matches) {
      const b = document.createElement('button');
      b.textContent = record.name;
      b.addEventListener('click', () => assignRegion(record, 'gemeinde'));
      target.appendChild(b);
    }
    target.hidden = false;
    $('regionStatus').textContent = `${matches.length} Treffer – eine Gemeinde auswählen.`;
  } catch (e) {
    if (controller.signal.aborted || appState.searchController !== controller) return;
    $('regionStatus').textContent = 'Gemeindesuche fehlgeschlagen: ' + errorText(e);
    status('Gemeindesuche fehlgeschlagen: ' + errorText(e), 'error');
  } finally {
    if (appState.searchController === controller) appState.searchController = null;
  }
}
