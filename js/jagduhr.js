// Jagduhr: kleine runde Uhr auf der Jagdkarte und die große Uhr mit Sonne, Mond und Nachtzeit.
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

/* ---------- Kleine runde Uhr auf der Karte ---------- */
// Zu: nur der Kreis mit Zeiger und Mond. Angetippt: Zeiten links, rechts und unten; der Kreis öffnet dann die große Uhr.
let offen = false, gezeigt = null, lauscht = false;

const zielBild = () => svg('svg', { viewBox: '-11 -11 22 22', width: 18, height: 18, class: 'juhr-ziel', 'aria-hidden': 'true' },
  svg('circle', { r: 7, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8 }),
  svg('path', { d: 'M0 -10V-3M0 3V10M-10 0H-3M3 0H10', stroke: 'currentColor', 'stroke-width': 1.8, fill: 'none' }),
  svg('circle', { r: 1.6, fill: '#e03131' }));

// Mondsichel mit der Prozentzahl darin
function sichelMitZahl(m, radius) {
  const x = Math.abs(Math.cos(m.grad * Math.PI / 180)) * radius, zunehmend = m.grad < 180;
  const aussen = zunehmend ? 1 : 0, innen = (m.anteil > 0.5) === zunehmend ? 1 : 0;
  const zahl = svg('text', { y: radius * 0.24, 'text-anchor': 'middle', 'font-size': radius * 0.64, 'font-weight': 700,
    fill: '#14201a', stroke: '#fff', 'stroke-width': radius * 0.14, 'paint-order': 'stroke' });
  zahl.textContent = prozent(m);
  return svg('g', { class: 'juhr-sichel' }, svg('circle', { r: radius, fill: '#3d4650' }),
    svg('path', { d: `M0 ${-radius} A${radius} ${radius} 0 0 ${aussen} 0 ${radius} A${x} ${radius} 0 0 ${innen} 0 ${-radius} Z`, fill: '#f8f0c6' }), zahl);
}

const MONDSTUFE = [null, { farbe: '#adb5bd', anteil: 0.45 }, { farbe: '#f2c94c', anteil: 0.75 }, { farbe: '#f76707', anteil: 1 }];

function kleinerRing(ort, datum, m, jetzt) {
  const beginn = astro.tagesBeginn(datum), heute = astro.datumText(jetzt) === datum;
  const h = d => { const [st, mi] = astro.uhrzeit(d).split(':').map(Number); return st + mi / 60; };
  const uhrStunde = x => (x >= 23 && h(new Date(beginn.getTime() + x * 3600000)) < 1 ? 24 : h(new Date(beginn.getTime() + x * 3600000)));
  const s = astro.sonne(ort, datum), d = astro.daemmerung(ort, datum);
  const abends = astro.nachtzeit(ort, datum), morgens = astro.nachtzeit(ort, astro.plusTage(datum, -1));
  const teil = (von, bis, farbe, r = 27, breite = 9) => svg('path', { d: bogenPfad(r, von, bis), fill: 'none', stroke: farbe, 'stroke-width': breite });
  const bild = svg('svg', { viewBox: '-38 -38 76 76', width: 76, height: 76, 'aria-hidden': 'true' },
    svg('circle', { r: 37.5, fill: '#fff' }),
    teil(0, 24, FARBEN.dunkel),
    teil(h(d.beginn), h(s.auf), FARBEN.daemmerung), teil(h(s.unter), h(d.ende), FARBEN.daemmerung),
    teil(h(s.auf), h(s.unter), FARBEN.tag),
    teil(0, h(morgens.bis), FARBEN.nacht), teil(h(abends.ab), 24, FARBEN.nacht));
  for (const [von, bis, stufe] of astro.mondStufen(ort, datum))
    bild.append(teil(uhrStunde(von), uhrStunde(bis), MONDSTUFE[stufe].farbe, 34, 5 * MONDSTUFE[stufe].anteil));
  bild.append(sichelMitZahl(m, 22));
  if (heute) {
    const [x1, y1] = punkt(22, h(jetzt)), [x2, y2] = punkt(36, h(jetzt));
    bild.append(svg('line', { x1, y1, x2, y2, stroke: '#e03131', 'stroke-width': 3.5, 'stroke-linecap': 'round' }));
  }
  return bild;
}

// „datum“ ist der in der App gewählte Tag, „waehle“ stellt ihn überall um
export function leiste(ziel, ort, revierId, datum, waehle) {
  if (!ziel || !ort || !globalThis.Astronomy) return;
  gezeigt = [ziel, ort, revierId, datum, waehle];
  if (!lauscht) {
    lauscht = true;
    // Ein Tipp daneben klappt sie wieder zu; der Zeiger wandert auch ohne Zutun weiter
    document.addEventListener('pointerdown', e => { if (offen && !gezeigt[0].contains(e.target)) { offen = false; leiste(...gezeigt); } }, true);
    setInterval(() => { if (!gezeigt[0].hidden) leiste(...gezeigt); }, 60000);
  }
  const jetzt = new Date(), anderer = datum !== astro.datumText(jetzt);
  const m = astro.mond(anderer ? new Date(astro.tagesBeginn(datum).getTime() + 21 * 3600000) : jetzt);
  const tag = `${datum.slice(8)}.${datum.slice(5, 7)}.`;
  const rund = el('button', { type: 'button', class: 'juhr-rund', 'aria-expanded': String(offen),
    'aria-label': `${offen ? 'Große Jagduhr öffnen' : 'Jagduhr'}, Mond ${prozent(m)}${anderer ? ', ' + tag : ''}` }, kleinerRing(ort, datum, m, jetzt));
  if (anderer) rund.append(el('span', { class: 'juhr-datum' }, tag));
  rund.addEventListener('click', () => {
    const gross = offen;
    offen = !offen;
    leiste(...gezeigt);
    if (gross) oeffnen(ort, revierId, datum, waehle);
  });
  ziel.hidden = false;
  const licht = astro.daemmerung(ort, datum);
  if (!offen) {
    // Büchsenlicht steht immer unter der Uhr
    const zeit = d => el('span', {}, zielBild(), astro.uhrzeit(d));
    const leisteUnten = el('button', { type: 'button', class: 'juhr-bl', title: 'Büchsenlicht (Richtwert)',
      'aria-label': `Büchsenlicht ${astro.uhrzeit(licht.beginn)} bis ${astro.uhrzeit(licht.ende)}, alle Zeiten zeigen` }, zeit(licht.beginn), zeit(licht.ende));
    leisteUnten.addEventListener('click', () => { offen = true; leiste(...gezeigt); });
    ziel.replaceChildren(el('div', { class: 'juhr-klein' }, rund, leisteUnten));
    return;
  }
  const s = astro.sonne(ort, datum), ma = astro.mondAufUnter(ort, datum);
  const keiner = d => (d ? astro.uhrzeit(d) : '–');
  const seite = (klasse, lichtZeit, wort, sonnenZeit) => el('div', { class: 'juhr-seite ' + klasse },
    el('span', { title: 'Büchsenlicht (Richtwert)' }, zielBild(), el('b', {}, astro.uhrzeit(lichtZeit))),
    el('span', {}, el('small', {}, wort), el('b', {}, astro.uhrzeit(sonnenZeit))));
  ziel.replaceChildren(el('div', { class: 'juhr-klein offen', role: 'group', 'aria-label': 'Jagduhr, Zeiten am ' + tag },
    seite('links', licht.beginn, '☀ auf', s.auf), rund, seite('rechts', licht.ende, '☀ unter', s.unter),
    el('div', { class: 'juhr-unten' }, el('span', {}, '☾ auf ' + keiner(ma.auf)), el('span', {}, 'unter ' + keiner(ma.unter)))));
}

/* ---------- Große Uhr ---------- */
const FARBEN = { tag: '#ffd43b', daemmerung: '#ff922b', dunkel: '#5c7cba', nacht: '#1c2a4a' };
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
  for (const [von, bis, stufe] of astro.mondStufen(ort, datum)) {
    const zeit = x => h(new Date(beginn.getTime() + x * 3600000));
    bild.append(teil(von <= 0 ? 0 : zeit(von), bis >= 23 && zeit(bis) < 1 ? 24 : zeit(bis), MONDSTUFE[stufe].farbe, 60, 10 * MONDSTUFE[stufe].anteil));
  }
  for (let i = 0; i < 24; i++) {
    const [x1, y1] = punkt(93, i), [x2, y2] = punkt(i % 6 ? 96 : 99, i);
    bild.append(svg('line', { x1, y1, x2, y2, stroke: 'currentColor', 'stroke-width': i % 6 ? 0.8 : 1.6 }));
  }
  for (const i of [0, 6, 12, 18]) { const [x, y] = punkt(105, i), t = svg('text', { x, y: y + 3.5, 'text-anchor': 'middle', 'font-size': 10, fill: 'currentColor' }); t.textContent = i; bild.append(t); }
  for (const t of [d.beginn, d.ende]) if (t) bild.append(fadenkreuz(...punkt(80, h(t))));
  // In der Mitte der Mond mit seiner Helligkeit, heute für jetzt, sonst für den Abend
  const zeiger = svg('g', { class: 'juhr-zeiger' });
  bild.append(sichelMitZahl(astro.mond(astro.datumText(new Date()) === datum ? new Date() : new Date(beginn.getTime() + 21 * 3600000)), 30), zeiger);
  const stellen = () => {
    const jetzt = new Date();
    zeiger.replaceChildren();
    if (astro.datumText(jetzt) !== datum) return;
    const [x1, y1] = punkt(36, h(jetzt)), [x2, y2] = punkt(94, h(jetzt));
    zeiger.append(svg('line', { x1, y1, x2, y2, stroke: '#e03131', 'stroke-width': 3.5, 'stroke-linecap': 'round' }));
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
      el('div', { class: 'juhr-legende' }, ...[[FARBEN.tag, 'Tag'], [FARBEN.daemmerung, 'Dämmerung'], [FARBEN.dunkel, 'Dunkel'], [FARBEN.nacht, 'Nachtzeit'],
        [MONDSTUFE[1].farbe, 'Mond schwach'], [MONDSTUFE[2].farbe, 'mittel'], [MONDSTUFE[3].farbe, 'am hellsten']]
        .map(([farbe, t]) => el('span', {}, el('i', { class: 'sw', style: 'background:' + farbe }), t))),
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
}
