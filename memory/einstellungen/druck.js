// Gemeinsame Auswahl und Umrechnung von Druckgrösse und Auflösung in Pixel.
// Auch bei blockierten CDN-Skripten nicht mehr stillschweigend eine leere Karte anzeigen.
window.addEventListener('error', (event) => {
  const message = String(event.message || '');
  if (
    /^(ol|proj4|JSZip) is not defined/.test(message) ||
    /Cannot read properties of undefined/.test(message)
  ) {
    const el = document.getElementById('status');
    el.className = 'status err';
    el.textContent =
      'Die Kartenbibliotheken konnten nicht gestartet werden. Bitte Internetverbindung und Browser-Konsole prüfen.';
  }
});
const LV95_DEF =
  '+proj=somerc +lat_0=46.95240555555556 +lon_0=7.439583333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs';
proj4.defs('EPSG:2056', LV95_DEF);
ol.proj.proj4.register(proj4);

const $ = (id) => document.getElementById(id);
const state = { selections: [] };
const status = (msg, cls = '') => {
  const el = $('status');
  el.className = 'status' + (cls ? ` ${cls}` : '');
  el.textContent = msg;
};
function updateOutputPxFromPrint() {
  const mm = Number($('printSizeMm').value) || 60;
  const dpi = Number($('dpi').value) || 300;
  $('outputPx').value = Math.max(128, Math.round((mm / 25.4) * dpi));
}
$('printSizeMm').addEventListener('change', updateOutputPxFromPrint);
$('dpi').addEventListener('change', updateOutputPxFromPrint);
