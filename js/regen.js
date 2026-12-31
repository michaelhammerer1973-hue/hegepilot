// Regenradar über der Jagdkarte: 1 Stunde zurück bis 2 Stunden voraus, Daten des Deutschen Wetterdienstes.
// Geholt über Bright Sky (api.brightsky.dev): ein Abruf liefert alle Zeitschritte, danach läuft alles auf dem Gerät.
// Kein Schlüssel, keine Kosten. Gesendet wird nur der grob gerundete Ort des Reviers (Datenschutzerklärung Abschnitt 5).
import * as astro from './astro.js';

const L = window.L;
const DIENST = 'https://api.brightsky.dev/radar';
const QUELLE = 'Regen: © Deutscher Wetterdienst';
const UMKREIS = 70000, FEIN = 4;   // Meter je Richtung; Bildpunkte je Radarkilometer
const BILD = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 15a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6 1.4A3.4 3.4 0 0 1 17 15z"/><path d="M8 18l-1 3M12.5 18l-1 3M17 18l-1 3"/></svg>';

let s = null;   // läuft das Radar: { karte, ebene, kasten, vorher, ort, bilder, nr, spiel, takt }

export const regenAn = () => !!s;

/* ---------- Rechnen ---------- */
// Lage im Radargitter (polar-stereografisch, 1 km je Feld): Spalte und Zeile, ganze Zahlen = Mitte eines Feldes
const A = 6378137, B = 6356752.3142451802, E = Math.sqrt(1 - (B * B) / (A * A)), RAD = Math.PI / 180;
const tWert = phi => Math.tan(Math.PI / 4 - phi / 2) / Math.pow((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi)), E / 2);
const K = A * (Math.cos(60 * RAD) / Math.sqrt(1 - (E * Math.sin(60 * RAD)) ** 2)) / tWert(60 * RAD);
export function gitter(lat, lng) {
  const rho = K * tWert(lat * RAD), w = (lng - 10) * RAD;
  return { spalte: (543196.83521776402 + rho * Math.sin(w)) / 1000, zeile: -(3622588.8619310018 - rho * Math.cos(w)) / 1000 };
}

// Werte sind 0,01 mm in 5 Minuten: [ab Wert, Farbe]
const STUFEN = [[1, [150, 210, 255, 150]], [4, [70, 160, 245, 180]], [10, [25, 100, 215, 200]], [20, [40, 170, 80, 210]],
  [40, [250, 210, 40, 220]], [80, [240, 120, 30, 225]], [160, [220, 40, 40, 230]], [320, [170, 40, 170, 235]]];
export function farbe(v) {
  let f = null;
  for (const [ab, c] of STUFEN) if (v >= ab) f = c;
  return f;
}
// Das Bild mit der Zeit, die jetzt am nächsten liegt
export function naechstes(zeiten, jetzt) {
  let n = 0;
  zeiten.forEach((z, i) => { if (Math.abs(z - jetzt) < Math.abs(zeiten[n] - jetzt)) n = i; });
  return n;
}
export function abstandText(zeit, jetzt) {
  const min = Math.round((zeit - jetzt) / 300000) * 5;
  return !min ? 'jetzt' : min < 0 ? `vor ${-min} Min.` : `Vorhersage in ${min} Min.`;
}
export function adresse(ort, jetzt) {
  const iso = t => new Date(t).toISOString().slice(0, 16) + 'Z';
  return `${DIENST}?lat=${ort[0].toFixed(1)}&lon=${ort[1].toFixed(1)}&distance=${UMKREIS}&date=${iso(jetzt - 3600000)}&last_date=${iso(jetzt + 7200000)}`;
}

async function entpacken(text) {
  const roh = Uint8Array.from(atob(text), z => z.charCodeAt(0));
  const strom = new Blob([roh]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Int16Array(await new Response(strom).arrayBuffer());
}

/* ---------- Bilder aus den Werten ---------- */
// Die Radarwerte werden auf die Karte umgerechnet (Mercator) und weich zwischen den Feldern gemittelt
async function bereite(antwort) {
  const [oben, links, unten, rechts] = antwort.bbox, breit = rechts - links + 1, hoch = unten - oben + 1;
  const ecken = antwort.geometry.coordinates;
  const grenzen = L.latLngBounds(ecken.map(([lng, lat]) => [lat, lng]));
  const nw = L.CRS.EPSG3857.project(grenzen.getNorthWest()), so = L.CRS.EPSG3857.project(grenzen.getSouthEast());
  const w = breit * FEIN, h = hoch * FEIN, ort = new Float32Array(w * h * 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = L.CRS.EPSG3857.unproject(L.point(nw.x + (so.x - nw.x) * (x + 0.5) / w, nw.y + (so.y - nw.y) * (y + 0.5) / h));
    const g = gitter(p.lat, p.lng);
    ort[(y * w + x) * 2] = g.spalte - links; ort[(y * w + x) * 2 + 1] = g.zeile - oben;
  }
  const flaeche = document.createElement('canvas'); flaeche.width = w; flaeche.height = h;
  const stift = flaeche.getContext('2d'), bilder = [];
  for (const satz of antwort.radar) {
    const werte = await entpacken(satz.precipitation_5), bild = stift.createImageData(w, h);
    const wert = (x, y) => (x < 0 || y < 0 || x >= breit || y >= hoch ? 0 : werte[y * breit + x]);
    for (let i = 0; i < w * h; i++) {
      const gx = ort[i * 2], gy = ort[i * 2 + 1], x = Math.floor(gx), y = Math.floor(gy), fx = gx - x, fy = gy - y;
      const v = wert(x, y) * (1 - fx) * (1 - fy) + wert(x + 1, y) * fx * (1 - fy) + wert(x, y + 1) * (1 - fx) * fy + wert(x + 1, y + 1) * fx * fy;
      const f = farbe(v);
      if (f) bild.data.set(f, i * 4);
    }
    stift.putImageData(bild, 0, 0);
    bilder.push({ zeit: Date.parse(satz.timestamp), url: flaeche.toDataURL() });
  }
  return { grenzen, bilder };
}

function male() {
  if (!s?.bilder.length) return;
  const b = s.bilder[s.nr];
  s.regler.value = s.nr;
  s.text.textContent = `${astro.uhrzeit(new Date(b.zeit))} Uhr · ${abstandText(b.zeit, Date.now())}`;
  if (s.ebene) s.ebene.setUrl(b.url);
  else s.ebene = L.imageOverlay(b.url, s.grenzen, { opacity: 0.75, interactive: false }).addTo(s.karte);
}

async function lade() {
  const lauf = s;
  try {
    const a = await fetch(adresse(lauf.ort, Date.now()), { signal: AbortSignal.timeout(20000) });
    if (!a.ok) throw new Error(a.status);
    const { grenzen, bilder } = await bereite(await a.json());
    if (s !== lauf) return;
    const vorher = lauf.bilder[lauf.nr]?.zeit;
    lauf.grenzen = grenzen; lauf.bilder = bilder;
    lauf.nr = naechstes(bilder.map(b => b.zeit), vorher ?? Date.now());
    lauf.regler.max = bilder.length - 1; lauf.regler.disabled = false; lauf.play.disabled = false;
    lauf.ebene?.setBounds(grenzen);
    lauf.status.textContent = 'Farbig = Niederschlag, ohne Farbe = trocken';
    male();
  } catch {
    if (s !== lauf || lauf.bilder.length) return;
    lauf.text.textContent = ''; lauf.status.textContent = 'Regenradar gerade nicht erreichbar.';
  }
}

function halt() {
  if (!s?.spiel) return;
  clearInterval(s.spiel); s.spiel = null;
  s.play.textContent = '▶'; s.play.setAttribute('aria-label', 'Verlauf abspielen');
}

export function regenAus() {
  if (!s) return;
  halt();
  clearInterval(s.takt);
  const { karte, ebene, kasten, vorher } = s;
  karte.attributionControl?.removeAttribution(QUELLE);
  ebene?.remove(); kasten.remove();
  s = null;
  karte.setView(vorher.mitte, vorher.zoom, { animate: false });
}

function an(karte, ort) {
  const knoten = (tag, klasse) => { const e = document.createElement(tag); e.className = klasse; return e; };
  const kasten = knoten('div', 'regenleiste'), text = knoten('b', ''), status = knoten('small', ''), play = knoten('button', 'btn klein icon'), regler = document.createElement('input');
  play.type = 'button'; play.textContent = '▶'; play.setAttribute('aria-label', 'Verlauf abspielen');
  regler.type = 'range'; regler.min = 0; regler.step = 1; regler.setAttribute('aria-label', 'Zeit im Regenradar');
  play.disabled = regler.disabled = true;
  text.textContent = 'Regenradar lädt …';
  const zeile = knoten('div', 'regenzeile'); zeile.append(play, regler);
  kasten.append(text, zeile, status);
  L.DomEvent.disableClickPropagation(kasten); L.DomEvent.disableScrollPropagation(kasten);
  karte.getContainer().append(kasten);
  const mitte = ort ? L.latLng(ort) : karte.getCenter();
  s = { karte, kasten, text, status, play, regler, ort: [mitte.lat, mitte.lng], bilder: [], nr: 0, ebene: null, spiel: null,
    vorher: { mitte: karte.getCenter(), zoom: karte.getZoom() }, takt: setInterval(lade, 300000) };
  regler.addEventListener('input', () => { halt(); s.nr = Number(regler.value); male(); });
  play.addEventListener('click', () => {
    if (s.spiel) return halt();
    play.textContent = '⏸'; play.setAttribute('aria-label', 'Anhalten');
    s.spiel = setInterval(() => { s.nr = (s.nr + 1) % s.bilder.length; male(); }, 250);
  });
  karte.attributionControl?.addAttribution(QUELLE);
  // Weit genug hinaus, damit man den Regen kommen sieht
  karte.setView(mitte, 10, { animate: false });
  lade();
}

export function regenKnopf(karte, ort, neuZeichnen) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn klein icon symbol regenknopf';
  b.innerHTML = BILD; b.title = 'Regenradar'; b.setAttribute('aria-label', 'Regenradar');
  b.setAttribute('aria-pressed', String(regenAn()));
  b.addEventListener('click', () => { if (s) regenAus(); else an(karte, ort); neuZeichnen(); });
  return b;
}
