// Windfahne: ein Symbol für das ganze Revier oben auf der Karte (nur Jagd), Antippen zeigt die nächsten Stunden.
import * as wetter from './wetter.js';
import * as astro from './astro.js';
import { fiedern, windText, richtung, kmh, eintragFuer, veraltet } from './wind.js';

const L = window.L;
const el = (tag, attrs = {}, ...kinder) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else e.setAttribute(k, v); }
  for (const c of kinder) e.append(c);
  return e;
};
const svg = (tag, attrs = {}, ...kinder) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  for (const c of kinder) e.append(c);
  return e;
};
const uhr = z => astro.uhrzeit(new Date(z));
const tagUhr = z => `${new Date(z).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short' })} ${uhr(z)}`;

// Grundstellung Nord: Stab nach oben, Fiedern am oberen Ende nach rechts, dann um die Windrichtung gedreht
export function fahne(e, groesse = 56) {
  const f = fiedern(e.ms);
  const g = svg('g', f.still ? {} : { transform: `rotate(${e.richtung})` });
  if (!f.still) {
    const teile = [svg('line', { x1: 0, y1: -6, x2: 0, y2: -30 })];
    let y = -30;
    for (let i = 0; i < f.dreiecke; i++, y += 7) teile.push(svg('path', { d: `M0 ${y} L13 ${y - 2} L0 ${y + 5} Z`, class: 'voll' }));
    for (let i = 0; i < f.ganze; i++, y += 5) teile.push(svg('line', { x1: 0, y1: y, x2: 13, y2: y - 5 }));
    // Eine einzelne halbe Fieder sitzt etwas unterhalb des Endes
    if (f.halbe) { if (!f.ganze && !f.dreiecke) y += 5; teile.push(svg('line', { x1: 0, y1: y, x2: 7, y2: y - 2.7 })); }
    g.append(...teile);
  }
  g.append(svg('circle', { r: f.still ? 8 : 6 }));
  return svg('svg', { viewBox: '-36 -36 72 72', width: groesse, height: groesse, class: 'fahne', 'aria-hidden': 'true' }, g);
}

let beiNeu = null;
let control = null, box = null, karteJetzt = null, ortJetzt = null, revierJetzt = null, daten = null, fehler = '', versucht = 0;
const QUELLTEXT = `Wetterdaten: <a href="${wetter.QUELLE.link}" target="_blank" rel="noopener">MET Norway, CC BY 4.0</a>`;

function male() {
  if (!box) return;
  const jetzt = Date.now(), e = daten && eintragFuer(daten.reihe, jetzt), alt = daten && veraltet(daten.abgerufen, jetzt);
  box.classList.toggle('alt', !!alt || !e);
  if (!e) {
    box.replaceChildren(el('b', {}, 'Wind'), el('small', {}, daten ? 'veraltet' : fehler ? 'nicht verfügbar' : 'lädt …'));
    return;
  }
  const still = fiedern(e.ms).still;
  box.replaceChildren(fahne(e, 34), el('b', {}, still ? 'windstill' : richtung(e.richtung)),
    ...(still ? [] : [el('b', {}, `${kmh(e.ms)} km/h`)]), ...(alt ? [el('small', {}, 'veraltet')] : []));
}

async function hole() {
  if (Date.now() - versucht < 10 * 60000) return;
  versucht = Date.now();
  const fuer = revierJetzt;
  try {
    const neu = await wetter.laden(fuer);
    if (fuer === revierJetzt) { daten = neu; fehler = ''; beiNeu?.(); }
  } catch (e) {
    fehler = e.message;
  }
  male();
}

// Letzter bekannter Stand, z. B. für die Zugfahne am belegten Sitz
export const stand = () => daten;

export function zeige(karte, revierId, ort, neuGeladen = null) {
  beiNeu = neuGeladen;
  if (revierId !== revierJetzt) { revierJetzt = revierId; daten = wetter.letzter(revierId); fehler = ''; versucht = 0; }
  ortJetzt = ort; karteJetzt = karte;
  if (!control) {
    box = el('button', { type: 'button', class: 'windbox', 'aria-label': 'Wind, Vorhersage öffnen' });
    box.addEventListener('click', uebersicht);
    L.DomEvent.disableClickPropagation(box);
    control = L.control({ position: 'topleft' });
    control.onAdd = () => box;
    control.addTo(karte);
    const ansitz = box.parentNode.querySelector('.kschalter');   // oben links unter „Ansitz“
    ansitz ? ansitz.after(box) : box.parentNode.prepend(box);
    // Der Quellennachweis des Wetterdienstes steht im Fenster, das beim Antippen der Fahne aufgeht (Zeile unten bleibt kurz)
  }
  male();
  hole();
}

export function weg() {
  if (!control) return;
  control.remove(); control = null; box = null;
}

function uebersicht() {
  const dlg = el('dialog', { class: 'feedback winduebersicht', 'aria-label': 'Wind in den nächsten Stunden' });
  dlg.addEventListener('close', () => dlg.remove());
  const zu = el('button', { type: 'button', class: 'btn zux', 'aria-label': 'Schließen' }, '✕');
  zu.addEventListener('click', () => dlg.close());
  dlg.append(el('div', { class: 'windkopf' }, el('h3', {}, 'Wind'), zu));

  const jetzt = Date.now();
  const zeile = (titel, e) => {
    if (!e) return el('li', {}, el('b', {}, titel), el('span', { class: 'leer' }, 'keine Vorhersage'));
    const mehr = [e.boe != null ? `Böen ${kmh(e.boe)} km/h` : '', e.wolken != null ? `Wolken ${Math.round(e.wolken)} %` : '',
      e.schritt > 1 ? `nur grob (${e.schritt}-Stunden-Schritte)` : ''].filter(Boolean).join(' · ');
    return el('li', {}, el('b', {}, titel), fahne(e, 40), el('span', {}, windText(e), el('small', {}, mehr)));
  };
  if (!daten) dlg.append(el('p', { class: 'leer' }, fehler || 'Noch keine Wetterdaten geladen.'));
  else {
    if (veraltet(daten.abgerufen, jetzt)) dlg.append(el('p', { class: 'meldung' }, `Veraltet: Stand ${tagUhr(daten.abgerufen)} Uhr.`));
    // Nächster Sonnenuntergang und Sonnenaufgang
    const heute = astro.datumText(new Date()), sonnen = [];
    for (const tag of [heute, astro.plusTage(heute, 1)]) {
      const s = astro.sonne(ortJetzt, tag);
      if (s.auf) sonnen.push(['Sonnenaufgang', s.auf]);
      if (s.unter) sonnen.push(['Sonnenuntergang', s.unter]);
    }
    const naechste = ['Sonnenuntergang', 'Sonnenaufgang'].map(n => sonnen.find(([name, z]) => name === n && z > jetzt)).filter(Boolean)
      .sort((a, b) => a[1] - b[1]);
    dlg.append(el('ul', { class: 'windliste' }, ...naechste.map(([name, z]) => zeile(`${name} ${uhr(z)}`, eintragFuer(daten.reihe, +z)))));
    dlg.append(el('h4', {}, 'Nächste Stunden'), el('ul', { class: 'windliste' },
      ...daten.reihe.filter(e => Date.parse(e.z) > jetzt - 1800000).slice(0, 12).map(e => zeile(tagUhr(e.z), eintragFuer(daten.reihe, Date.parse(e.z))))));
    dlg.append(el('p', { class: 'leer' }, `Stand ${tagUhr(daten.abgerufen)} Uhr.`));
  }
  const quelle = el('p', { class: 'leer' });
  quelle.innerHTML = QUELLTEXT + '. Werte umgerechnet (km/h) und gerundet.';
  dlg.append(el('p', { class: 'windhinweis' }, 'Vorhersage mit grobem Raster. Waldränder, Senken und Thermik sind nicht berücksichtigt. Wind vor Ort prüfen.'), quelle);
  document.body.append(dlg);
  dlg.showModal();
}

