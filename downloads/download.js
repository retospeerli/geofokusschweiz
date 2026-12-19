/**
 * Das vorbereitete Memory wird nur auf ausdrücklichen Klick geladen.
 * Die Aufteilung erlaubt den Upload über die GitHub-Weboberfläche.
 * Jede Teilantwort wird einzeln geprüft, damit eine Fehlerseite niemals
 * unbemerkt als Teil des Archivs beim Benutzer landet.
 */
(() => {
  const base = new URL('memory/', document.currentScript.src);
  const parts = [20000000, 20000000, 20000000, 20000000, 17463172];
  const filename = 'Memory_CH_Karten_v2.zip';

  async function loadArchive(signal, report) {
    const chunks = [];
    for (const [index, size] of parts.entries()) {
      const part = 'teil-' + String(index).padStart(2, '0') + '.bin';
      report('Lade Teil ' + (index + 1) + ' von ' + parts.length + ' …');
      const response = await fetch(new URL(part, base), { signal });
      if (!response.ok) throw Error('Teil ' + (index + 1) + ' fehlt.');
      const data = await response.blob();
      if (data.size !== size) throw Error('Teil ' + (index + 1) + ' ist unvollständig.');
      chunks.push(data);
    }
    return new Blob(chunks, { type: 'application/zip' });
  }

  class GeoDownload extends HTMLElement {
    connectedCallback() {
      if (this.shadowRoot) return;
      const box = this.attachShadow({ mode: 'open' });
      box.innerHTML = `
      <style>
        :host{display:block;margin:16px 0;color:#153c38;font:15px system-ui}
        section{border:1px solid #c5d8cf;background:#eaf2ec;border-radius:14px;padding:17px 22px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px}
        strong{font-size:17px;letter-spacing:-.3px}
        p{font-size:14px;color:#47615b;margin:4px 0 0}
        button{border:0;border-radius:9px;font:600 14px system-ui;padding:12px 17px;background:#16574e;color:white;cursor:pointer}
        button:hover{background:#113d37}
        :host([kompakt]){margin:0 0 14px}
        :host([kompakt]) section{padding:15px}
      </style>
      <section>
        <div><strong>Memory Schweiz · 123 Kartenpaare</strong>
        <p aria-live="polite">Kartensignaturen, Bildkarten und Quellen · ZIP · 97,5 MB</p></div>
        <button type="button">↓ Memory herunterladen</button>
      </section>`;
      const button = box.querySelector('button');
      const status = box.querySelector('p');
      const original = button.textContent;
      let controller;
      button.onclick = async () => {
        if (controller) {
          controller.abort();
          return;
        }
        controller = new AbortController();
        button.textContent = 'Abbrechen';
        try {
          const archive = await loadArchive(controller.signal, (text) => (status.textContent = text));
          controller.signal.throwIfAborted();
          const a = document.createElement('a');
          a.href = URL.createObjectURL(archive);
          a.download = filename;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 60000);
          status.textContent = 'Download gestartet · ' + filename;
        } catch (error) {
          status.textContent = controller.signal.aborted
            ? 'Download abgebrochen.'
            : 'Download fehlgeschlagen. ' + error.message + ' Bitte erneut versuchen.';
        } finally {
          controller = null;
          button.textContent = original;
        }
      };
    }
  }
  customElements.define('geo-download', GeoDownload);
})();
