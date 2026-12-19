/**
 * Einziger Ort für die Reihenfolge und die Ziele in der Kopfleiste.
 * Die Adresse wird relativ zu dieser Datei bestimmt. So bleiben auch
 * GitHub-Projektseiten unter /beliebiger-reponame/ voll navigierbar.
 */
(() => {
  const root = new URL('../', document.currentScript.src);
  const pages = [
    ['karte', 'Karte erstellen'],
    ['memory', 'Memory erstellen'],
    ['hoehenprofil', 'Höhenprofil'],
    ['relief', '3D-Relief']
  ];
  class GeoNav extends HTMLElement {
    connectedCallback() {
      if (this.shadowRoot) return;
      const here = this.getAttribute('bereich');
      const shadow = this.attachShadow({ mode: 'open' });
      const links = pages
        .map(
          ([folder, title]) =>
            `<a ${here === folder ? 'aria-current="page"' : ''} href="${new URL(folder + '/', root)}">${title}</a>`
        )
        .join('');
      shadow.innerHTML = `
        <style>
          :host{display:block;background:white;border-bottom:1px solid #d9e0dc;color:#143d39;
                font:15px system-ui,sans-serif}
          a{color:inherit;text-decoration:none}
          header,nav,.logo{display:flex;align-items:center}
          header{max-width:${here === 'start' ? '1140px' : '1540px'};padding:0 4%;margin:auto;min-height:71px;justify-content:space-between;gap:15px}
          .logo{font-weight:780;letter-spacing:-.8px;font-size:22px;gap:9px;white-space:nowrap}
          .logo span{font-weight:450}
          img{width:38px;height:38px}
          nav{align-self:stretch;gap:clamp(12px,2vw,34px)}
          nav a{display:flex;align-items:center;font-size:14px;font-weight:570;height:100%;box-sizing:border-box;border-bottom:3px solid transparent;padding-top:3px}
          nav a:hover,nav a[aria-current]{color:#a62c23;border-color:#dc4235}
          small{color:#55716d;font-size:13px}
          @media(max-width:870px){
            header{flex-wrap:wrap;gap:3px;padding-top:10px;min-height:53px}
            nav{width:100%;justify-content:space-between;display:grid;grid-template-columns:repeat(4,auto);gap:4px}
            nav a{padding:10px 0;font-size:clamp(10px,2.5vw,14px);line-height:1.35}
            .logo{font-size:19px}img{width:31px;height:31px}
          }
          @media(max-width:500px){small{display:none}}
        </style>
        <header><a class="logo" href="${root}" aria-label="GeoFokus Schweiz – Startseite">
          <img src="${new URL('gemeinsam/signet.svg', root)}" alt=""><div>GeoFokus <span>Schweiz</span></div>
        </a>${here === 'start' ? '<small>Reto Speerli</small>' : '<nav aria-label="Werkzeuge">' + links + '</nav>'}</header>`;
    }
  }
  customElements.define('geo-nav', GeoNav);
})();
