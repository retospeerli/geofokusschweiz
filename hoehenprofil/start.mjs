/**
 * Gemeinsame Kartenfläche, eigener Einstieg für das Arbeitsblatt.
 * Das Formular wird aus derselben HTML-Datei wie die Karten-App gelesen.
 * Wir übernehmen nur das Hauptfenster. Die Skripte startet diese Seite einmal.
 */
const placeholder = document.querySelector('#profilStart');
try {
  const response = await fetch(new URL('../karte/index.html', import.meta.url));
  if (!response.ok) throw Error('Kartenvorlage fehlt.');
  const template = new DOMParser().parseFromString(await response.text(), 'text/html');
  const main = template.querySelector('main.shell');
  if (!main) throw Error('Kein Kartenfenster gefunden.');

  // Die Karte bleibt frei verschiebbar, bis «Schnittlinie zeichnen» aktiv ist.
  main.querySelector('.workspace-head h1').textContent = 'Höhenprofil';
  main.querySelector('.workspace-head p').textContent =
    'Wähle den Ort und klicke dann auf «Schnittlinie zeichnen». Setze zuerst A, danach B.';
  const panels = main.querySelector('.settings');
  const profile = panels.querySelector('#profiles');
  panels.prepend(profile);
  for (const item of panels.querySelectorAll('details')) item.open = item === profile;
  profile.querySelector('h2').textContent = 'Arbeitsblatt';
  panels.querySelector('#ausschnitt .step').textContent = '1';
  panels.querySelector('#format .step').textContent = '2';
  placeholder.replaceWith(main);
  await import('../karte/app.js');
} catch (error) {
  const message = 'Der Profilbereich konnte nicht starten. ' + error.message;
  if (placeholder.isConnected) placeholder.textContent = message;
  else document.querySelector('#messages').textContent = message;
}
