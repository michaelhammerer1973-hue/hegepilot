// Jagduhr: schmale Leiste in der Jagd-Ansicht und die große Uhr mit Sonne, Mond und Nachtzeit.
import * as astro from './astro.js';
import * as wetter from './wetter.js';
import { heuteFrei } from './jagdzeiten.js';
import { eintragFuer, veraltet } from './wind.js';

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
const knopf = (text, klick, klasse = '') => { const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text); b.addEventListener('click', klick); return b; };
const prozent = m => Math.round(m.anteil * 100) + ' %';
const lang = datum => new Date(datum + 'T12:00:00Z').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
const zeitpunkt = d => `${d.toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit' })}, ${astro.uhrzeit(d)} Uhr`;

// Mondsymbol: heller Teil rechts bei zunehmendem, links bei abnehmendem Mond
export function mondBild(m, groesse = 18) {
  const r = 10, x = Math.abs(Math.cos(m.grad * Math.PI / 180)) * r, zunehmend = m.grad < 180;
  const aussen = zunehmend ? 1 : 0, innen = (m.anteil > 0.5) === zunehmend ? 1 : 0;
  return svg('svg', { viewBox: '-11 -11 22 22', width: groesse, height: groesse, class: 'mondbild', 'aria-hidden': 'true' },
    svg('circle', { r, fill: '#3d4650' }),
    svg('path', { d: `M0 ${-r} A${r} ${r} 0 0 ${aussen} 0 ${r} A${x} ${r} 0 0 ${innen} 0 ${-r} Z`, fill: '#f8f0c6' }),
    svg('circle', { r, fill: 'none', stroke: '#8a929b', 'stroke-width': 1 }));
}

/* ---------- Leiste ---------- */
// „datum“ ist der in der App gewählte Tag, „waehle“ stellt ihn überall um
export function leiste(ziel, ort, revierId, datum, waehle) {
  if (!ziel || !ort || !globalThis.Astronomy) return;
  const jetzt = new Date(), anderer = datum !== astro.datumText(jetzt), s = astro.sonne(ort, datum);
  const m = astro.mond(anderer ? new Date(astro.tagesBeginn(datum).getTime() + 21 * 3600000) : jetzt);
  const b = el('button', { type: 'button', class: 'juhr-leiste', 'aria-label': 'Jagduhr öffnen' },
    el('b', {}, anderer ? `${datum.slice(8)}.${datum.slice(5, 7)}.` : 'Jagduhr'), el('span', {}, '☀↑ ' + astro.uhrzeit(s.auf)), el('span', {}, '☀↓ ' + astro.uhrzeit(s.unter)),
    el('span', { class: 'juhr-mond' }, mondBild(m, 16), prozent(m)), el('span', { class: 'juhr-pfeil' }, '›'));
  b.addEventListener('click', () => oeffnen(ort, revierId, datum, waehle));
  ziel.hidden = false;
  ziel.replaceChildren(b);
}

/* ---------- Große Uhr ---------- */
const FARBEN = { tag: '#ffd43b', daemmerung: '#ff922b', dunkel: '#5c7cba', nacht: '#1c2a4a', mond: '#ced4da' };
const winkel = h => (h / 24 * 360 + 180) * Math.PI / 180;   // 12 Uhr oben
const punkt = (r, h) => [r * Math.sin(winkel(h)), -r * Math.cos(winkel(h))];
function bogenPfad(r, von, bis) {
  if (bis - von <= 0.001) return '';
  const [x1, y1] = punkt(r, von), [x2, y2] = punkt(r, Math.min(bis, von + 23.999));
  return `M${x1} ${y1} A${r} ${r} 0 ${bis - von > 12 ? 1 : 0} 1 ${x2} ${y2}`;
}

// Fadenkreuz: Beginn und Ende des Büchsenlichts auf dem Ring
function fadenkreuz(x, y) {
  const strich = d => svg('path', { d, stroke: '#14201a', 'stroke-width': 1.6, fill: 'none' });
  return svg('g', { transform: `translate(${x} ${y})` }, svg('circle', { r: 7.5, fill: '#fff', stroke: '#14201a', 'stroke-width': 1.6 }),
    strich('M0 -10V-3M0 3V10M-10 0H-3M3 0H10'), svg('circle', { r: 1.3, fill: '#e03131' }));
}

function ring(ort, datum) {
  const beginn = astro.tagesBeginn(datum);
  // Stunden auf der Uhr: nach der Ortszeit, damit die Umstellungstage stimmen
  const h = d => { const [st, mi] = astro.uhrzeit(d).split(':').map(Number); return st + mi / 60; };
  const s = astro.sonne(ort, datum), d = astro.daemmerung(ort, datum);
  const abends = astro.nachtzeit(ort, datum), morgens = astro.nachtzeit(ort, astro.plusTage(datum, -1));
  const teil = (von, bis, farbe, r = 80, breite = 26) => svg('path', { d: bogenPfad(r, von, bis), fill: 'none', stroke: farbe, 'stroke-width': breite });
  const bild = svg('svg', { viewBox: '-110 -110 220 220', class: 'juhr-ring', role: 'img', 'aria-label': 'Tagesverlauf mit Sonne, Mond und Nachtzeit' },
    teil(0, 24, FARBEN.dunkel),
    teil(h(d.beginn), h(s.auf), FARBEN.daemmerung), teil(h(s.unter), h(d.ende), FARBEN.daemmerung),
    teil(h(s.auf), h(s.unter), FARBEN.tag),
    teil(0, h(morgens.bis), FARBEN.nacht), teil(h(abends.ab), 24, FARBEN.nacht));
  for (const [von, bis] of astro.mondOben(ort, datum)) {
    const zeit = x => h(new Date(beginn.getTime() + x * 3600000));
    bild.append(teil(von <= 0 ? 0 : zeit(von), bis >= 23 && zeit(bis) < 1 ? 24 : zeit(bis), FARBEN.mond, 60, 6));
  }
  for (let i = 0; i < 24; i++) {
    const [x1, y1] = punkt(93, i), [x2, y2] = punkt(i % 6 ? 96 : 99, i);
    bild.append(svg('line', { x1, y1, x2, y2, stroke: 'currentColor', 'stroke-width': i % 6 ? 0.8 : 1.6 }));
  }
  for (const i of [0, 6, 12, 18]) { const [x, y] = punkt(105, i), t = svg('text', { x, y: y + 3.5, 'text-anchor': 'middle', 'font-size': 10, fill: 'currentColor' }); t.textContent = i; bild.append(t); }
  for (const t of [d.beginn, d.ende]) if (t) bild.append(fadenkreuz(...punkt(80, h(t))));
  const zeiger = svg('g', { class: 'juhr-zeiger' }), mitte = svg('text', { y: 6, 'text-anchor': 'middle', 'font-size': 19, 'font-weight': 700, fill: 'currentColor' });
  bild.append(zeiger, mitte);
  const stellen = () => {
    const jetzt = new Date();
    zeiger.replaceChildren(); mitte.textContent = '';
    if (astro.datumText(jetzt) !== datum) return;
    const [x1, y1] = punkt(36, h(jetzt)), [x2, y2] = punkt(94, h(jetzt));
    zeiger.append(svg('line', { x1, y1, x2, y2, stroke: '#e03131', 'stroke-width': 3.5, 'stroke-linecap': 'round' }));
    mitte.textContent = astro.uhrzeit(jetzt);
  };
  stellen();
  return { bild, stellen };
}

export function oeffnen(ort, revierId, start, waehle) {
  let datum = start || astro.datumText(new Date()), monatOffen = false, uhr = null;
  const stelle = neu => { datum = neu; zeichne(); waehle?.(neu); };
  const dlg = el('dialog', { class: 'feedback juhr', 'aria-label': 'Jagduhr' }), inhalt = el('div', {});
  const takt = setInterval(() => uhr && uhr.stellen(), 20000);
  dlg.addEventListener('close', () => { clearInterval(takt); dlg.remove(); });

  function zeile(name, wert) { return [el('dt', {}, name), el('dd', {}, wert)]; }
  // Bewölkung aus der Wettervorhersage: zeigt, ob das Mondlicht ankommt
  function wolken(zeit) {
    const d = wetter.letzter(revierId), e = d && !veraltet(d.abgerufen) && eintragFuer(d.reihe, +zeit);
    return e && e.wolken != null ? `${Math.round(e.wolken)} % um ${astro.uhrzeit(new Date(e.z))} Uhr` : 'keine Vorhersage';
  }
  function monat() {
    const d = el('details', { class: 'juhr-monat' }, el('summary', {}, 'Monatsübersicht Mond'));
    d.open = monatOffen;
    d.addEventListener('toggle', () => { monatOffen = d.open; });
    const erster = datum.slice(0, 8) + '01', versatz = (new Date(erster + 'T12:00:00Z').getUTCDay() + 6) % 7;
    const gitter = el('div', { class: 'juhr-gitter' }, ...['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(t => el('b', {}, t)));
    for (let i = 0; i < versatz; i++) gitter.append(el('span', {}));
    for (let tag = erster; tag.slice(0, 7) === erster.slice(0, 7); tag = astro.plusTage(tag, 1)) {
      const abend = new Date(astro.tagesBeginn(tag).getTime() + 21 * 3600000), m = astro.mond(abend);
      const b = knopf('', () => stelle(tag), 'juhr-tag');
      b.title = `${lang(tag)}: ${m.name}, ${prozent(m)}`;
      b.setAttribute('aria-pressed', String(tag === datum));
      b.append(el('span', {}, String(Number(tag.slice(8)))), mondBild(m, 18));
      gitter.append(b);
    }
    d.append(gitter);
    return d;
  }

  function zeichne() {
    const s = astro.sonne(ort, datum), n = astro.nachtzeit(ort, datum), ma = astro.mondAufUnter(ort, datum);
    const heute = astro.datumText(new Date()) === datum;
    const stichzeit = heute ? new Date() : new Date(astro.tagesBeginn(datum).getTime() + 21 * 3600000);
    const m = astro.mond(stichzeit), keiner = d => (d ? astro.uhrzeit(d) : 'heute keiner');
    const feld = el('input', { type: 'date', value: datum, 'aria-label': 'Datum' });
    feld.addEventListener('change', () => { if (feld.value) stelle(feld.value); });
    uhr = ring(ort, datum);
    // Richtwert aus der bürgerlichen Dämmerung: ab dann kann man meist sehen und ansprechen
    const licht = astro.daemmerung(ort, datum);
    const liste = el('dl', { class: 'facts' },
      ...zeile('⌖ Büchsenlicht', `${astro.uhrzeit(licht.beginn)} bis ${astro.uhrzeit(licht.ende)}`),
      ...zeile('Sonnenaufgang', astro.uhrzeit(s.auf)), ...zeile('Sonnenuntergang', astro.uhrzeit(s.unter)),
      ...zeile('Nachtzeit', `ab ${astro.uhrzeit(n.ab)} bis ${astro.uhrzeit(n.bis)} am ${new Date(astro.plusTage(datum, 1) + 'T12:00:00Z').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}`),
      ...zeile('Mondaufgang', keiner(ma.auf)), ...zeile('Monduntergang', keiner(ma.unter)),
      ...zeile('Mond', `${m.name}, ${prozent(m)} hell`),
      ...zeile('Bewölkung', wolken(stichzeit)),
      ...zeile('Nächster Vollmond', zeitpunkt(astro.naechsterVollmond(stichzeit))),
      ...zeile('Nächster Neumond', zeitpunkt(astro.naechsterNeumond(stichzeit))));
    // Beim Öffnen ist das ✕ markiert, nicht das Datum
    const schliessen = knopf('✕', () => dlg.close(), 'zux');
    schliessen.setAttribute('aria-label', 'Schließen'); schliessen.setAttribute('autofocus', '');
    inhalt.replaceChildren(
      el('div', { class: 'juhr-kopf' }, knopf('‹', () => stelle(astro.plusTage(datum, -1)), 'klein icon'), feld,
        knopf('›', () => stelle(astro.plusTage(datum, 1)), 'klein icon'), schliessen),
      uhr.bild,
      el('div', { class: 'juhr-legende' }, ...[['tag', 'Tag'], ['daemmerung', 'Dämmerung'], ['dunkel', 'Dunkel'], ['nacht', 'Nachtzeit'], ['mond', 'Mond am Himmel']]
        .map(([k, t]) => el('span', {}, el('i', { class: 'sw', style: 'background:' + FARBEN[k] }), t))),
      liste, monat());
    // Die freien Wildarten gehören zum selben Tag
    const tag = datum;
    heuteFrei(ort, tag).then(box => { if (tag === datum) frei.replaceChildren(box); });
  }
  const frei = el('div', {});
  zeichne();
  dlg.append(inhalt, frei);
  document.body.append(dlg);
  dlg.showModal();
  dlg.querySelector('.zu-x').focus();
}
