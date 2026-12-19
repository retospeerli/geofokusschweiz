// Bilder und Koordinatenliste gemeinsam als ZIP speichern.
$('generateBtn').onclick = async () => {
  if (!state.selections.length) {
    status('Keine Ausschnitte definiert.', 'err');
    return;
  }
  const selected = state.selections.map(s => ({center: [...s.center]}));
  const btn = $('generateBtn');
  btn.disabled = true;
  try {
    const groundSize = Number($('groundSize').value) || 500;
    const px = Number($('outputPx').value) || 709;
    if (!Number.isInteger(px) || px < 128 || px > 4096)
      throw new Error('Die Ausgabe muss zwischen 128 und 4096 px liegen.');
    const mapLayer = $('mapLayout').value;
    const zip = new JSZip();
    const meta = {
      generatedAt: new Date().toISOString(),
      groundSquareMeters: groundSize,
      printSquareMm: Number($('printSizeMm').value) || 60,
      dpi: Number($('dpi').value) || 300,
      outputPx: px,
      mapLayoutLayer: mapLayer,
      previewLayer: $('previewLayer').value,
      selectionCount: selected.length,
      selections: []
    };

    for (let i = 0; i < selected.length; i++) {
      const sel = selected[i];
      const bbox = bboxForSelection(sel.center, groundSize);
      const mapUrl = buildWmsUrl(mapLayer, bbox, px);
      const airUrl = buildWmsUrl('ch.swisstopo.swissimage-product', bbox, px);
      status(`Erzeuge Bild ${i + 1} von ${selected.length} …`);
      const [mapBlob, airBlob] = await Promise.all([fetchAsBlob(mapUrl), fetchAsBlob(airUrl)]);
      const idx = String(i + 1).padStart(2, '0');
      zip.file(`map_${idx}.jpg`, mapBlob);
      zip.file(`air_${idx}.jpg`, airBlob);
      meta.selections.push({
        index: i + 1,
        center: sel.center,
        bbox,
        mapFile: `map_${idx}.jpg`,
        airFile: `air_${idx}.jpg`
      });
    }
    status("Erzeuge Übersichtskarte und Lösungsblätter …");
    meta.solution = await addSolution(zip, meta);
    zip.file('manifest.json', JSON.stringify(meta, null, 2));
    const blob = await zip.generateAsync({ type: 'blob' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'memorykarten_ch.zip';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    status(
      `Fertig. ${selected.length * 2} Kartenbilder, Übersicht, Lösungsblätter und manifest.json wurden als ZIP heruntergeladen.`,
      'ok'
    );
  } catch (err) {
    console.error(err);
    status(`Fehler beim Export: ${err.message}`, 'err');
  } finally {
    btn.disabled = false;
  }
};

updateOutputPxFromPrint();
refreshSelectionGraphics();
