/** 3D-Tiles erst bei Bedarf laden. */
import { appState } from '../basis/kontext.mjs';

export async function getTilesRendererClass() {
  if (appState.TilesRendererClass) return appState.TilesRendererClass;
  try {
    // Gebäudecode darf die Grund-App niemals blockieren. Dieses Modul wird erst
    // geladen, wenn Gebäude ausdrücklich aktiviert wurden. esm.sh löst die
    // Paketabhängigkeiten browsergerecht auf; THREE bleibt über die Importmap extern.
    const mod = await import('../../bibliotheken/tiles.js');
    appState.TilesRendererClass = mod.TilesRenderer;
    if (!appState.TilesRendererClass) throw new Error('TilesRenderer-Export fehlt');
    return appState.TilesRendererClass;
  } catch (err) {
    throw new Error(`Gebäudemodul konnte nicht geladen werden: ${err?.message || err}`);
  }
}

// CH1903+ / LV95 (EPSG:2056). proj4 contains the transformation logic; definition is explicit for portability.
