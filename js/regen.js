// Regenradar des Deutschen Wetterdienstes als Schicht über der Jagdkarte: 1 Stunde zurück bis 2 Stunden voraus.
// Das Gerät lädt die Bilder direkt beim Wetterdienst (Datenschutzerklärung Abschnitt 5). Kein Schlüssel, keine Kosten.
import * as astro from './astro.js';

const L = window.L;
const DIENST = 'https://maps.dwd.de/geoserver/dwd/Niederschlagsradar/wms';
const QUELLE = 'Regen: © Deutscher Wetterdienst';
const SCHRITT = 5 * 60000;
const BILD = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 15a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6 1.4A3.4 3.4 0 0 1 17 15z"/><path d="M8 18l-1 3M12.5 18l-1 3M17 18l-1 3"/></svg>';

let s = null;   // läuft das Radar: { karte, ebene, kasten, vorher, zeit, von, bis, spiel, nr }

export const regenAn = () => !!s;

// Ende der Vorhersage aus der Antwort des Dienstes ('…/2026-12-31T14:35:00.000Z/PT5M')
export function vorhersageEnde(xml) {
  const m = /<Dimension name="time"[^>]*>[^<]*?\/([0-9T:.-]+Z)\/PT5M/.exec(xml);
  return m ? Date.parse(m[1]) : null;
}
// Wählbarer Bereich in 5-Minuten-Schritten rund um jetzt
export function spanne(jetzt, ende) {
  const mitte = Math.floor(jetzt / SCHRITT) * SCHRITT;
  return { mitte, von: mitte - 12 * SCHRITT, bis: Math.max(mitte, Math.min(mitte + 24 * SCHRITT, ende || mitte + 18 * SCHRITT)) };
}
export function abstandText(zeit, jetzt) {
  const min = Math.round((zeit - jetzt) / SCHRITT) * 5;
  return !min ? 'jetzt' : min < 0 ? `vor ${-min} Min.` : `Vorhersage in ${min} Min.`;
}

function bildAdresse(grenzen, breite, hoehe) {
  const a = L.CRS.EPSG3857.project(grenzen.getSouthWest()), b = L.CRS.EPSG3857.project(grenzen.getNorthEast());
  return `${DIENST}?service=WMS&version=1.1.1&request=GetMap&layers=Niederschlagsradar&styles=&format=image/png&transparent=true&srs=EPSG:3857`
    + `&bbox=${[a.x, a.y, b.x, b.y].map(Math.round).join(',')}&width=${breite}&height=${hoehe}&time=${new Date(s.zeit).toISOString()}`;
}

// Erst laden, dann tauschen: so flackert nichts, während der Regler läuft
function male() {
  if (!s) return;
  const lauf = s, nr = ++lauf.nr, k = lauf.karte;
  const grenzen = k.getBounds().pad(0.2), g = k.getSize(), mal = Math.min(1, 1024 / (Math.max(g.x, g.y) * 1.4));
  const adresse = bildAdresse(grenzen, Math.round(g.x * 1.4 * mal), Math.round(g.y * 1.4 * mal));
  lauf.text.textContent = `${astro.uhrzeit(new Date(lauf.zeit))} Uhr · ${abstandText(lauf.zeit, Date.now())}`;
  const bild = new Image();
  bild.onload = () => {
    if (s !== lauf || nr !== lauf.nr) return;
    lauf.status.textContent = 'Farbig = Niederschlag, ohne Farbe = trocken';
    if (lauf.ebene) { lauf.ebene.setUrl(adresse); lauf.ebene.setBounds(grenzen); }
    else lauf.ebene = L.imageOverlay(adresse, grenzen, { opacity: 0.65, interactive: false }).addTo(k);
  };
  bild.onerror = () => {
    if (s !== lauf || nr !== lauf.nr) return;
    lauf.status.textContent = 'Regenradar gerade nicht erreichbar.';
    lauf.ebene?.remove(); lauf.ebene = null;
  };
  bild.src = adresse;
}

function halt() {
  if (!s?.spiel) return;
  clearInterval(s.spiel); s.spiel = null;
  s.play.textContent = '▶'; s.play.setAttribute('aria-label', 'Verlauf abspielen');
}

export function regenAus() {
  if (!s) return;
  halt();
  const { karte, ebene, kasten, vorher } = s;
  karte.off('moveend', male);
  karte.attributionControl?.removeAttribution(QUELLE);
  ebene?.remove(); kasten.remove();
  s = null;
  karte.setView(vorher.mitte, vorher.zoom, { animate: false });
}

function an(karte, ort) {
  const knoten = (tag, klasse) => { const e = document.createElement(tag); e.className = klasse; return e; };
  const kasten = knoten('div', 'regenleiste'), text = knoten('b', ''), status = knoten('small', ''), play = knoten('button', 'btn klein icon'), regler = document.createElement('input');
  play.type = 'button'; play.textContent = '▶'; play.setAttribute('aria-label', 'Verlauf abspielen');
  regler.type = 'range'; regler.step = SCHRITT; regler.setAttribute('aria-label', 'Zeit im Regenradar');
  const zeile = knoten('div', 'regenzeile'); zeile.append(play, regler);
  kasten.append(text, zeile, status);
  L.DomEvent.disableClickPropagation(kasten); L.DomEvent.disableScrollPropagation(kasten);
  karte.getContainer().append(kasten);
  s = { karte, kasten, text, status, play, ebene: null, spiel: null, nr: 0, vorher: { mitte: karte.getCenter(), zoom: karte.getZoom() } };
  const stelle = ende => {
    const r = spanne(Date.now(), ende);
    s.zeit = s.zeit == null ? r.mitte : Math.min(r.bis, Math.max(r.von, s.zeit));
    s.von = r.von; s.bis = r.bis;
    regler.min = r.von; regler.max = r.bis; regler.value = s.zeit;
  };
  stelle(null);
  regler.addEventListener('input', () => { halt(); s.zeit = Number(regler.value); male(); });
  play.addEventListener('click', () => {
    if (s.spiel) return halt();
    play.textContent = '⏸'; play.setAttribute('aria-label', 'Anhalten');
    s.spiel = setInterval(() => { s.zeit = s.zeit + 2 * SCHRITT > s.bis ? s.von : s.zeit + 2 * SCHRITT; regler.value = s.zeit; male(); }, 900);
  });
  karte.attributionControl?.addAttribution(QUELLE);
  // Weit genug hinaus, damit man den Regen kommen sieht
  karte.setView(ort || karte.getCenter(), 10, { animate: false });
  karte.on('moveend', male);
  male();
  const lauf = s;
  fetch(`${DIENST}?service=WMS&version=1.3.0&request=GetCapabilities`).then(a => a.text()).then(xml => {
    if (s === lauf) stelle(vorhersageEnde(xml));
  }).catch(() => {});
}

export function regenKnopf(karte, ort, neuZeichnen) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn klein icon symbol regenknopf';
  b.innerHTML = BILD; b.title = 'Regenradar'; b.setAttribute('aria-label', 'Regenradar');
  b.setAttribute('aria-pressed', String(regenAn()));
  b.addEventListener('click', () => { if (s) regenAus(); else an(karte, ort); neuZeichnen(); });
  return b;
}
