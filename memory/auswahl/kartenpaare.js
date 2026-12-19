// Ein Klick definiert ein Quadrat für beide Bilder eines Kartenpaars.
function squareFeature(center, size, index) {
  const half = size / 2;
  const coords = [
    [
      [center[0] - half, center[1] - half],
      [center[0] + half, center[1] - half],
      [center[0] + half, center[1] + half],
      [center[0] - half, center[1] + half],
      [center[0] - half, center[1] - half]
    ]
  ];
  const f = new ol.Feature(new ol.geom.Polygon(coords));
  f.set('index', index);
  return f;
}

function refreshSelectionGraphics() {
  vectorSource.clear();
  const size = Number($('groundSize').value) || 500;
  state.selections.forEach((sel, i) => vectorSource.addFeature(squareFeature(sel.center, size, i + 1)));
  $('selectionCount').textContent = state.selections.length;
  $('selectionLimit').textContent = $('maxSelections').value;
  const list = $('selectionList');
  list.innerHTML = '';
  state.selections.forEach((sel, i) => {
    const div = document.createElement('div');
    div.className = 'item';
    div.innerHTML = `<div><strong>Ausschnitt ${i + 1}</strong><small>Zentrum ${Math.round(sel.center[0])} / ${Math.round(sel.center[1])}</small></div>`;
    const btn = document.createElement('button');
    btn.textContent = 'Entfernen';
    btn.onclick = () => {
      state.selections.splice(i, 1);
      refreshSelectionGraphics();
    };
    div.appendChild(btn);
    list.appendChild(div);
  });
}

map.on('singleclick', (evt) => {
  const max = Number($('maxSelections').value) || 20;
  if (state.selections.length >= max) {
    status(`Maximum von ${max} Ausschnitten erreicht.`, 'err');
    return;
  }
  state.selections.push({ center: evt.coordinate.slice() });
  refreshSelectionGraphics();
  status(`Ausschnitt ${state.selections.length} gesetzt.`, 'ok');
});

$('clearLast').onclick = () => {
  state.selections.pop();
  refreshSelectionGraphics();
  status('Letzten Ausschnitt gelöscht.');
};
$('clearAll').onclick = () => {
  state.selections = [];
  refreshSelectionGraphics();
  status('Alle Ausschnitte gelöscht.');
};
