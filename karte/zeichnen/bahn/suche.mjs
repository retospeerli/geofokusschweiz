/** Stationsnamen filtern und den gewählten Bahnhof als Start oder Ziel übergeben. */
import { $, normalName, railway, appState } from '../../basis/kontext.mjs';
import { activateDrawTool, drawingDescription } from '../projekt.mjs';
import { routeClick } from '../eingabe.mjs';

export async function findRailStops() {
  const list = $('railMatches'),
    q = normalName($('railName').value);
  list.replaceChildren();
  if (!q) return;
  try {
    const { stations } = await railway();
    if (q !== normalName($('railName').value)) return;
    const hits = stations
      .filter((s) => s.kind === $('railKind').value && normalName(s.name).includes(q))
      .sort((a, b) => normalName(a.name).indexOf(q) - normalName(b.name).indexOf(q));
    for (const st of hits.slice(0, 12)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = st.name;
      btn.onclick = () => {
        if (appState.routeBusy || $('transportMode').value !== 'rail') return;
        if (appState.drawTool !== 'route') activateDrawTool('route');
        $('railName').value = '';
        list.replaceChildren();
        void routeClick(st);
      };
      list.append(btn);
    }
    if (!hits.length) list.textContent = 'Kein passender Bahnhof.';
  } catch {
    list.textContent = 'Bahnnetz fehlt. bahn.mjs und bahnnetz.mjs prüfen.';
  }
}
export function syncRailKind() {
  const direct = $('railKind').value === 'segment';
  $('stationControls').hidden = direct;
  $('segmentHint').hidden = !direct;
  drawingDescription(
    direct
      ? 'Auf den gewünschten Streckenabschnitt klicken.'
      : 'Startstation in der Nähe anklicken oder suchen.'
  );
}
