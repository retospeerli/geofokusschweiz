/** Dokument aufbauen, Quellen angeben und Dateinamen erzeugen. */
import { appState } from '../../basis/kontext.mjs';
import { routeCredit } from '../../zeichnen/projekt.mjs';
import { format, cfg } from '../../einstellungen/formular.mjs';

export function freshPdf(l) {
  const jsPDF = globalThis.jspdf?.jsPDF;
  if (!jsPDF) throw new Error('jsPDF nicht geladen. CDN/Internet prüfen.');
  const pdf = new jsPDF({
    unit: 'mm',
    format: [l.w, l.h],
    orientation: l.w > l.h ? 'landscape' : 'portrait',
    compress: true,
    precision: 16
  });
  pdf.setProperties({
    title: 'Schweizer Kartengenerator',
    subject: `Schweizer Karte, Massstab 1:${l.scale}`,
    creator: 'Schweizer Kartengenerator · © swisstopo Daten'
  });
  return pdf;
}
export function addAttribution(pdf, l) {
  const txt = appState.drawing.routes.length
    ? `© swisstopo · © ${routeCredit()} · 1:${format(l.scale)}`
    : `© swisstopo · 1:${format(l.scale)}`;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  const tw = pdf.getTextWidth(txt);
  const x = l.w - 2 - tw;
  pdf.setFillColor(255, 255, 255);
  pdf.rect(x - 1.5, l.h - 5.5, tw + 3, 4.6, 'F');
  pdf.setTextColor(35, 42, 50);
  pdf.text(txt, l.w - 3, l.h - 2.4, {
    align: 'right'
  });
}
export function saveBlob(data, name, mime) {
  const blob =
    data instanceof Blob
      ? data
      : new Blob([data], {
          type: mime
        });
  const u = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = u;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 20000);
}
export function fileStem() {
  const c = cfg();
  const size =
    c.paper === 'Benutzerdefiniert'
      ? `Benutzerdefiniert_${c.customWidth}x${c.customHeight}mm`
      : `${c.paper}_${c.orientation}`;
  return `CH_${size}_1-${c.scale}_${Math.round(c.e)}-${Math.round(c.n)}`;
}
