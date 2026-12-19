/** Prüfen, ob die Gebäude im gewählten Massstab druckbar sind. */
import {
  appState,
  BUILDING_TYPICAL_WIDTH_M,
  BUILDING_MAX_SCALE,
  BUILDING_MIN_TYPICAL_WIDTH_MM,
  BUILDING_MAX_AREA_KM2,
  els
} from '../basis/kontext.mjs';
import { modelDimensions } from '../auswahl/masse.mjs';

export function buildingEligibility(d = null) {
  if (!appState.rawSelection)
    return {
      ok: false,
      reason: 'Zuerst ein Gebiet wählen.'
    };
  d = d || modelDimensions();
  if (Math.abs(d.angleDeg || 0) > 1e-6)
    return {
      ok: false,
      reason:
        'Gebäude sind in v8.3.10 nur bei Nordausrichtung (0°) freigeschaltet, damit der stabile v0.6.17-Gebäudecode unverändert bleibt.'
    };
  const scale = (d.groundW * 1000) / d.widthMm;
  const areaKm2 = (d.groundW * d.groundH) / 1e6;
  const typicalWidthMm = BUILDING_TYPICAL_WIDTH_M * d.mmPerMeter;
  if (scale > BUILDING_MAX_SCALE || typicalWidthMm < BUILDING_MIN_TYPICAL_WIDTH_MM) {
    return {
      ok: false,
      scale,
      areaKm2,
      reason: `Massstab zu klein: ca. 1:${Math.round(scale).toLocaleString('de-CH')}. Gebäude werden bis etwa 1:${BUILDING_MAX_SCALE.toLocaleString('de-CH')} freigeschaltet.`
    };
  }
  if (areaKm2 > BUILDING_MAX_AREA_KM2) {
    return {
      ok: false,
      scale,
      areaKm2,
      reason: `Fläche zu gross (${areaKm2.toFixed(1)} km²). Für Gebäude maximal ${BUILDING_MAX_AREA_KM2} km² wählen.`
    };
  }
  return {
    ok: true,
    scale,
    areaKm2,
    typicalWidthMm,
    reason: `Geeignet: ca. 1:${Math.round(scale).toLocaleString('de-CH')} · typische 8-m-Gebäudebreite ≈ ${typicalWidthMm.toFixed(2)} mm.`
  };
}
export function updateBuildingEligibility(d = null) {
  if (!els.includeBuildings || !els.buildingEligibility) return;
  const e = buildingEligibility(d);
  els.includeBuildings.disabled = !e.ok;
  if (!e.ok && els.includeBuildings.checked) els.includeBuildings.checked = false;
  els.buildingEligibility.textContent = e.reason;
  els.buildingEligibility.className = `building-hint ${e.ok ? 'ok' : 'warn'}`;
}
