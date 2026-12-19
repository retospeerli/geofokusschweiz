/** Bildnachweise erstellen und die gewählte Kategorie als Druckbogen und ZIP ausgeben. */
import { selected, appState } from '../basis/kontext.mjs';
import { csvRecords, categoryItems } from '../signaturen-memory-core.mjs';
import { status, updateCounts, filename } from '../anzeige/elemente.mjs';
import { getDimensions, photoJpg, symbolJpg, dataUrlToBytes } from '../bilder/aufbereitung.mjs';
import { makeMemoryPdf, makeMemoryZip } from '../signaturen-memory-export.mjs';

export function makeCredits(itemsFor, photos) {
  const records = itemsFor.map((item) => {
    const p = selected.get(item.slug) || {};
    return {
      index: item.index,
      category: item.category,
      label: item.label,
      author: p.author || '',
      license: p.license || '',
      licenseUrl: p.licenseUrl || '',
      sourcePage: p.sourcePage || '',
      sourceUrl: p.sourceUrl || '',
      note: p.note || ''
    };
  });
  return {
    records,
    csv: csvRecords(records)
  };
}
export async function exportSet(key) {
  const subset = categoryItems(appState.items, key);
  const missing = subset.filter((i) => !selected.has(i.slug));
  if (missing.length) {
    status(`Für diese Kategorie fehlen ${missing.length} Fotos. Bitte zuerst auswählen.`, true);
    return;
  }
  appState.busy = true;
  updateCounts();
  try {
    const { mm, dpi, pixels } = getDimensions();
    const entries = [],
      cardList = [],
      symbolCards = [],
      photoCards = [];
    const selections = [];
    for (let j = 0; j < subset.length; j++) {
      const item = subset[j];
      const p = selected.get(item.slug);
      status(`Memory-JPG wird aufbereitet: ${j + 1}/${subset.length} – ${item.label}`);
      const [photo, symbol] = await Promise.all([photoJpg(item, pixels), symbolJpg(item, pixels)]);
      const base = filename(item);
      entries.push({
        name: 'fotos/' + base + '.jpg',
        data: dataUrlToBytes(photo)
      });
      entries.push({
        name: 'kartenzeichen/' + base + '.jpg',
        data: dataUrlToBytes(symbol)
      });
      const orig = await fetch('./assets/memory_signaturen_set/' + item.symbol_file);
      if (orig.ok)
        entries.push({
          name: 'kartenzeichen/svg/' + base + '.svg',
          data: await orig.text()
        });
      // Repository ready directory: put these paths into repository root after download.
      entries.push({
        name: 'assets/memory_signaturen_fotos/' + base + '.jpg',
        data: dataUrlToBytes(photo)
      });
      selections.push({
        slug: item.slug,
        file: base + '.jpg',
        author: p.author || '',
        license: p.license || '',
        licenseUrl: p.licenseUrl || '',
        sourcePage: p.sourcePage || '',
        sourceUrl: p.sourceUrl || '',
        note: p.note || ''
      });
      const symCard = {
          bytes: dataUrlToBytes(symbol),
          width: pixels,
          height: pixels
        },
        photoCard = {
          bytes: dataUrlToBytes(photo),
          width: pixels,
          height: pixels
        };
      symbolCards.push(symCard);
      photoCards.push(photoCard);
      cardList.push(symCard, photoCard);
    }
    const credits = makeCredits(subset);
    entries.push({
      name: 'QUELLEN_UND_LIZENZEN.csv',
      data: credits.csv
    });
    entries.push({
      name: 'QUELLEN_UND_LIZENZEN.json',
      data: JSON.stringify(credits.records, null, 2)
    });
    entries.push({
      name: 'assets/memory_signaturen_fotos/manifest.json',
      data: JSON.stringify(
        {
          version: '1.3',
          items: selections
        },
        null,
        2
      )
    });
    entries.push({
      name: 'README_DRUCK.txt',
      data: [
        'Memorykartengenerator CH - Memory-Set ' + key,
        '',
        'Anleitung: PDF-Dateien in A4 bei 100 % / tatsächlicher Grösse drucken.',
        '',
        'memory_vorderseiten.pdf: Symbole und Fotos abwechselnd, insgesamt ' +
          cardList.length +
          ' Karten.',
        'memory_rueckseiten.pdf: identische neutrale Rückseiten für alle Karten.',
        'memory_nur_symbole.pdf: nur die Kartensignaturen.',
        'memory_nur_fotos.pdf: nur echte Fotos.',
        '',
        'Druckquadrat ' + mm + ' mm, Rasterbilder ' + pixels + ' Pixel (' + dpi + ' dpi).',
        'Bei Duplexdruck Probedruck machen, da Druckerränder abweichen können.',
        'Die SVG-Kartensymbole stammen aus einem schematischen Lernset und sind keine amtlichen swisstopo-Zeichen.',
        'Die JPEG-Fotos sind echte Fotografien aus Wikimedia Commons oder vom Benutzer selbst bereitgestellt.',
        'Quellen/Lizenzen siehe QUELLEN_UND_LIZENZEN.csv. Urheberrechtsbedingungen einhalten.',
        'Für den lokalen GitHub-Fotoordner: assets/memory_signaturen_fotos/ ins Repository kopieren.'
      ].join('\n')
    });
    status('Erstelle druckfertige A4-PDFs …');
    const files = [
      ['druck/memory_vorderseiten.pdf', makeMemoryPdf(cardList, mm)],
      [
        'druck/memory_rueckseiten.pdf',
        makeMemoryPdf(cardList, mm, {
          back: true
        })
      ],
      ['druck/memory_nur_symbole.pdf', makeMemoryPdf(symbolCards, mm)],
      ['druck/memory_nur_fotos.pdf', makeMemoryPdf(photoCards, mm)]
    ];
    for (const [name, data] of files)
      entries.push({
        name,
        data
      });
    entries.push({
      name: 'manifest.json',
      data: JSON.stringify(
        {
          version: '1.3',
          category: key,
          mm,
          dpi,
          pixels,
          count: subset.length,
          entries: subset.map((i) => ({
            slug: i.slug,
            index: i.index,
            category: i.category,
            label: i.label
          }))
        },
        null,
        2
      )
    });
    const zipped = await makeMemoryZip(entries);
    const url = URL.createObjectURL(
        new Blob([zipped], {
          type: 'application/zip'
        })
      ),
      a = document.createElement('a');
    a.href = url;
    a.download = 'memory_signaturen_' + key + '_v1.3.zip';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    status(
      `Fertig: ${subset.length} Paare (${cardList.length} Karten), JPGs, 4 PDFs, vollständige Fotolizenzen und GitHub-Fotoordner im ZIP.`
    );
  } catch (e) {
    console.error(e);
    status('Export fehlgeschlagen: ' + e.message, true);
  } finally {
    appState.busy = false;
    updateCounts();
  }
}
