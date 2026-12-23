// „Als App installieren“: Android und PC installieren per Knopf. Apple erlaubt das nicht, dort steht der Weg als Hinweis.
const SCHLUESSEL = 'hegewerk.installhinweis';   // gesetzt = Leiste weggetippt
const laeuftAlsApp = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const apple = /iphone|ipad|ipod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
let angebot = null, leiste = null;

const neu = (tag, klasse, text) => { const e = document.createElement(tag); if (klasse) e.className = klasse; if (text) e.textContent = text; return e; };
const menueKnopf = () => document.querySelector('#installknopf');
const weg = () => { if (leiste) { leiste.remove(); leiste = null; } };

async function installieren() {
  if (!angebot) return;
  angebot.prompt();
  await angebot.userChoice;
  angebot = null;   // der Browser erlaubt jedes Angebot nur einmal
  weg();
  if (menueKnopf()) menueKnopf().hidden = true;
}

function zeigeLeiste() {
  weg();
  if (laeuftAlsApp() || (!angebot && !apple)) return;
  leiste = neu('div', 'installleiste');
  leiste.setAttribute('role', 'region');
  leiste.setAttribute('aria-label', 'App installieren');
  const bild = neu('img'); bild.src = 'icons/icon-192.png'; bild.alt = ''; bild.width = bild.height = 44;
  const text = neu('div', 'installtext');
  text.append(neu('b', '', 'App installieren'), neu('span', '', angebot
    ? 'Ein Tipp, ohne App-Store'
    : 'In Safari auf „Teilen“ tippen, dann „Zum Home-Bildschirm“'));
  const zu = neu('button', 'installzu zux', '✕');
  zu.type = 'button'; zu.setAttribute('aria-label', 'Hinweis schließen');
  zu.addEventListener('click', () => { localStorage.setItem(SCHLUESSEL, '1'); weg(); });
  leiste.append(bild, text);
  if (angebot) {
    const b = neu('button', 'btn pri', 'Installieren'); b.type = 'button';
    b.addEventListener('click', installieren);
    leiste.append(b);
  }
  leiste.append(zu);
  document.body.append(leiste);
}

window.addEventListener('beforeinstallprompt', ev => {
  ev.preventDefault();
  angebot = ev;
  if (menueKnopf()) menueKnopf().hidden = false;
  if (!localStorage.getItem(SCHLUESSEL)) zeigeLeiste();
});
window.addEventListener('appinstalled', () => { angebot = null; weg(); if (menueKnopf()) menueKnopf().hidden = true; });

// Dauerhafter Weg im Benutzermenü, auch nachdem die Leiste weggetippt wurde
if (menueKnopf()) {
  menueKnopf().hidden = laeuftAlsApp() || !apple;
  menueKnopf().addEventListener('click', () => (angebot ? installieren() : zeigeLeiste()));
}
if (apple && !localStorage.getItem(SCHLUESSEL)) zeigeLeiste();
