/** Anfasser für Verschiebung und Drehung des Kartenausschnitts verwalten. */
import { appState, map, els, drawnItems } from '../basis/kontext.mjs';
import { lv95FromLonLat, lonLatFromLv95 } from '../koordinaten/projektion.mjs';
import { updateSelectionUI } from './masse.mjs';
import { normalizeAngleDeg, getSelectionState } from './geometrie.mjs';
import { selectionCornersWorld, localGroundToWorld } from '../koordinaten/modell.mjs';

export function ensureSelectionHandles() {
  const moveIcon = L.divIcon({
    className: 'relief-handle-wrap',
    html: '<div class="relief-handle move-handle" title="Ausschnitt verschieben">↕</div>',
    iconSize: [28, 28],
    iconAnchor: [14, 14]
  });
  const rotateIcon = L.divIcon({
    className: 'relief-handle-wrap',
    html: '<div class="relief-handle rotate-handle" title="Ausschnitt drehen">↻</div>',
    iconSize: [28, 28],
    iconAnchor: [14, 14]
  });
  if (!appState.centerHandle) {
    appState.centerHandle = L.marker([0, 0], {
      draggable: true,
      icon: moveIcon,
      keyboard: false,
      zIndexOffset: 1200
    }).addTo(map);
    appState.centerHandle.on('drag', (e) => {
      if (!appState.rawSelection) return;
      const ll = e.target.getLatLng();
      const [x, y] = lv95FromLonLat(ll.lng, ll.lat);
      appState.rawSelection.centerX = x;
      appState.rawSelection.centerY = y;
      updateSelectionUI();
    });
  }
  if (!appState.rotateHandle) {
    appState.rotateHandle = L.marker([0, 0], {
      draggable: true,
      icon: rotateIcon,
      keyboard: false,
      zIndexOffset: 1200
    }).addTo(map);
    appState.rotateHandle.on('drag', (e) => {
      if (!appState.rawSelection) return;
      const ll = e.target.getLatLng();
      const [x, y] = lv95FromLonLat(ll.lng, ll.lat);
      const dx = x - appState.rawSelection.centerX,
        dy = y - appState.rawSelection.centerY;
      if (Math.hypot(dx, dy) < 1) return;
      const angle = normalizeAngleDeg((Math.atan2(dy, dx) * 180) / Math.PI - 90);
      els.rotationDeg.value = angle.toFixed(1);
      updateSelectionUI();
    });
  }
  if (!appState.rotateGuide)
    appState.rotateGuide = L.polyline([], {
      color: '#b82025',
      weight: 1.5,
      dashArray: '5,5',
      interactive: false
    }).addTo(map);
}
export function hideSelectionHandles() {
  for (const layer of [appState.centerHandle, appState.rotateHandle, appState.rotateGuide])
    if (layer && map.hasLayer(layer)) map.removeLayer(layer);
  appState.centerHandle = null;
  appState.rotateHandle = null;
  appState.rotateGuide = null;
}
export function refreshSelectionOverlay() {
  if (!appState.rawSelection) return;
  appState.selectionState = getSelectionState();
  const state = {
    ...appState.selectionState,
    angleRad: (appState.selectionState.angleDeg * Math.PI) / 180
  };
  const corners = selectionCornersWorld(state);
  const latlngs = corners.map((p) => {
    const ll = lonLatFromLv95(p.x, p.y);
    return [ll[1], ll[0]];
  });
  appState.selectedBounds = L.latLngBounds(latlngs);
  if (appState.selectedLayer) drawnItems.removeLayer(appState.selectedLayer);
  appState.selectedLayer = L.polygon(latlngs, {
    color: '#b82025',
    weight: 2,
    fillOpacity: 0.08
  }).addTo(drawnItems);
  ensureSelectionHandles();
  const centerLL = lonLatFromLv95(state.centerX, state.centerY);
  appState.centerHandle.setLatLng([centerLL[1], centerLL[0]]);
  const handleOffset = Math.max(state.groundH * 0.65, 40);
  const rp = localGroundToWorld(state, 0, handleOffset);
  const rll = lonLatFromLv95(rp.x, rp.y);
  appState.rotateHandle.setLatLng([rll[1], rll[0]]);
  appState.rotateGuide.setLatLngs([
    [centerLL[1], centerLL[0]],
    [rll[1], rll[0]]
  ]);
}
