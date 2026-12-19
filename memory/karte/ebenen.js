// Kartendarstellung wechseln, ohne die Quadrate zu verschieben.
// Fallback nur nach wiederholten Fehlern, nicht nach einzelnen fehlenden Kacheln.
function watchPreviewLayer(layer, name) {
  let errors = 0,
    loaded = false;
  layer.getSource().on('tileloadend', () => {
    loaded = true;
  });
  layer.getSource().on('tileloaderror', () => {
    if (layer !== baseLayer || loaded || ++errors < 3) return;
    const fallback = makeWmsPreviewLayer(name);
    fallback.getSource().on('tileloaderror', () => {
      if (fallback === baseLayer)
        status(
          'Die swisstopo-Karte konnte weder über WMTS noch WMS geladen werden. Prüfe die Internetverbindung.',
          'err'
        );
    });
    map.removeLayer(layer);
    map.getLayers().insertAt(0, fallback);
    baseLayer = fallback;
    status('Karten-Vorschau: Wechsel auf swisstopo-WMS nach WMTS-Ladefehler.', '');
  });
}
watchPreviewLayer(baseLayer, 'ch.swisstopo.pixelkarte-farbe');
$('previewLayer').addEventListener('change', () => {
  const name = $('previewLayer').value;
  map.removeLayer(baseLayer);
  baseLayer = makeWmtsLayer(name);
  map.getLayers().insertAt(0, baseLayer);
  watchPreviewLayer(baseLayer, name);
  status('Lade neue swisstopo-Kartenansicht …');
});
