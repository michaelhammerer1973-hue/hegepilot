// Ansicht für Landwirte: nur die eigenen Flächen mit Stand, und Mähtage melden.
// Die Datenbank liefert nichts anderes und prüft jede Meldung.
import { kartenwahl } from './karten.js';
import * as api from './api.js';
import * as recht from './recht.js';
import * as push from './push.js';
import { frage } from './dialog.js';
import './darstellung.js';
import { willkommen } from './installieren.js';
import { ortLink } from './kitz.js';
import { tropfen, tropfenIcon, ROT, GRUEN } from './zeichen.js';

const $ = s => document.querySelector(s);
const el = (tag, attrs = {}, ...kinder) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else e.setAttribute(k, v); }
  for (const c of kinder) e.append(c);
  return e;
};
const pad = n => String(n).padStart(2, '0');
const tagText = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const heute = () => tagText(new Date());
const kurz = s => { const [a, b, t] = s.split('-').map(Number); return new Date(a, b - 1, t).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }); };
const zahl = v => Number(v).toLocaleString('de-DE', { maximumFractionDigits: 2 });

const S = { datum: heute(), reviere: [], revierId: null, felder: [], plan: [], sel: null, stand: '', laeuft: false };
let karte = null, ebene = null, passen = true;

const hinweis = t => { $('#hinweis').textContent = t || ''; $('#hinweis').hidden = !t; };
const eintrag = (f, datum = S.datum) => S.plan.find(p => p.feldstueck_id === f.id && p.datum === datum);

// Stand einer Fläche am gewählten Tag: Klasse für die Farbe und Text
function stand(f) {
  const p = eintrag(f);
  if (f.gesperrt) return { art: 'gesperrt', text: `Gesperrt, wird nicht gemäht${f.sperrgrund ? ': ' + f.sperrgrund : ''}` };
  if (!p) return { art: 'frei', text: 'Nicht zum Mähen gemeldet' };
  if (p.gemaeht_am) return { art: 'gemaeht', text: p.kitze && p.boxen.some(o => !o.freigelassen_am) ? 'Gemäht – danke! Wir lassen jetzt die Kitze frei.' : 'Gemäht – danke!' };
  if (p.kitze) return { art: 'kitz', text: `Kitz gefunden (${p.kitze}) – bitte zuerst mähen und danach „Fertig gemäht“ antippen, damit wir das Kitz wieder freilassen können` };
  if (p.abgesucht) return { art: 'mähbar', text: 'Abgesucht, mähbar' };
  return { art: 'warten', text: 'Noch nicht abgesucht – bitte noch nicht mähen' };
}
const GELB = '#f4c430', GRUENFELD = '#2f9e44';
const FARBE = { frei: '#ffffff', warten: GELB, 'mähbar': GRUENFELD, kitz: '#d62828', gesperrt: '#c92a2a', gemaeht: GRUENFELD };

// Schraffur wie bei den Kitzsuchern: eine Richtung = abgesucht, gekreuzt = gemäht
function schraffur(farbe, gekreuzt = false) {
  const id = (gekreuzt ? 'kreuz-' : 'schraff-') + farbe.replace(/[^a-z0-9]/gi, '');
  if (!document.getElementById(id)) {
    const ns = 'http://www.w3.org/2000/svg';
    const neu = (tag, werte) => { const e = document.createElementNS(ns, tag); for (const [a, v] of Object.entries(werte)) e.setAttribute(a, v); return e; };
    const svg = neu('svg', { width: 0, height: 0, style: 'position:absolute', 'aria-hidden': 'true' });
    const muster = neu('pattern', { id, patternUnits: 'userSpaceOnUse', width: 9, height: 9, patternTransform: 'rotate(45)' });
    muster.append(neu('rect', { width: 9, height: 9, fill: farbe }), neu('rect', { width: 4, height: 9, fill: '#fff' }));
    if (gekreuzt) muster.append(neu('rect', { width: 9, height: 2.5, fill: '#14201a' }));
    svg.append(muster); document.body.append(svg);
  }
  return `url(#${id})`;
}

async function laden() {
  const [felder, plan] = await Promise.all([
    api.aufrufen('landwirt_flaechen', { p_revier: S.revierId }),
    api.aufrufen('landwirt_plan', { p_revier: S.revierId }),
  ]);
  const jetzt = JSON.stringify([felder, plan]), neu = jetzt !== S.stand;
  S.stand = jetzt; S.felder = felder; S.plan = plan;
  S.felder.sort((a, b) => a.nummer.localeCompare(b.nummer, 'de', { numeric: true }));
  return neu;
}

// Bei Funkloch bleibt der letzte Stand sichtbar, aber deutlich als veraltet gekennzeichnet
let zuletzt = null;
async function aktualisiere(immerZeichnen = false) {
  try {
    const neu = await laden();
    zuletzt = new Date(); hinweis('');
    if (neu || immerZeichnen) zeichne();
  } catch (e) {
    if (e.status === 401 || !api.eingeloggt()) return location.replace('./');
    hinweis(e.offline && zuletzt ? `Keine Verbindung – Stand von ${zuletzt.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr` : e.message);
    zeichne();
  }
}

// Melden, zurücknehmen, gemäht: danach schließt das Fenster, damit man die neue Farbe auf der Karte sieht
async function aktion(fn) {
  if (S.laeuft) return;
  S.laeuft = true; zeichne();
  let fehler = '';
  try { await fn(); S.sel = null; }
  catch (e) { fehler = e.message; }
  S.laeuft = false;
  await aktualisiere(true);
  if (fehler) hinweis(fehler);
}

const melde = (f, an) => aktion(async () => {
  await api.aufrufen('landwirt_maehtag', { p_feldstueck: f.id, p_datum: S.datum, p_an: an });
  if (an) push.ausgang();
});

async function gemaeht(f, datum, an) {
  if (an && !await frage(`Fs. ${f.nummer} ${f.name} ist fertig gemäht? Die Kitzsucher bekommen eine Nachricht.`, 'Gemäht')) return;
  aktion(async () => {
    await api.aufrufen('landwirt_gemaeht', { p_feldstueck: f.id, p_datum: datum, p_gemaeht: an });
    if (an) push.ausgang(3000);
  });
}

// Fläche antippen: Fenster von unten; am Handy rückt die Fläche in den freien oberen Teil
function waehle(f, mitte) {
  S.sel = f.id; zeichne();
  if (window.matchMedia('(max-width:880px)').matches) {
    const pt = karte.latLngToContainerPoint(mitte), h = karte.getSize().y;
    if (pt.y > h * 0.35) karte.panBy([0, pt.y - h * 0.25]);
  }
}
const schliessen = () => { if (S.sel !== null) { S.sel = null; zeichne(); } };

function zeichneKarte() {
  if (!karte) {
    karte = L.map('karte', { maxZoom: 20 }).setView([48.1, 10.16], 13);
    kartenwahl(karte);
    karte.on('click', schliessen);
  }
  if (ebene) ebene.remove();
  ebene = L.featureGroup().addTo(karte);
  for (const f of S.felder) {
    const { art } = stand(f), gewaehlt = S.sel === f.id;
    const stil = { color: gewaehlt ? '#14201a' : art === 'frei' ? '#fff' : FARBE[art], weight: gewaehlt ? 4 : 2.5, fillColor: FARBE[art], fillOpacity: 0.75 };
    if (art === 'frei') stil.fillOpacity = 0.3;
    if (art === 'gesperrt') Object.assign(stil, { fillColor: '#fff', fillOpacity: 0.12 });
    if (art === 'mähbar' || art === 'kitz') Object.assign(stil, { fillColor: schraffur(FARBE[art]), fillOpacity: 0.95 });
    if (art === 'gemaeht') Object.assign(stil, { fillColor: schraffur(FARBE[art], true), fillOpacity: 0.95 });
    const flaeche = L.geoJSON(f.geometrie, { style: stil });
    flaeche.on('click', ev => { L.DomEvent.stopPropagation(ev); waehle(f, flaeche.getBounds().getCenter()); });
    flaeche.addTo(ebene);
    const p = eintrag(f);
    if (p && p.kitze) {
      L.marker(flaeche.getBounds().getCenter(), { icon: tropfenIcon(L, 'K', ROT), interactive: false, keyboard: false }).addTo(ebene);
      for (const o of p.boxen) {
        L.marker([o.lat, o.lng], { icon: tropfenIcon(L, 'kitz', o.freigelassen_am ? GRUEN : ROT), title: `Kitzbox ${o.nr || ''}`, interactive: false }).addTo(ebene);
      }
    }
  }
  if (passen && S.felder.length) { karte.fitBounds(ebene.getBounds(), { padding: [30, 30], maxZoom: 17 }); passen = false; }
  setTimeout(() => karte.invalidateSize(), 0);
}

const knopf = (text, fn, klasse = '') => {
  const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text);
  if (S.laeuft) b.disabled = true;
  b.addEventListener('click', fn);
  return b;
};
const zumTag = d => { S.datum = d; zeichne(); };

// Das Fenster von unten: nur für die angetippte Fläche
function zeichneBlatt() {
  const p = $('#blatt'); p.replaceChildren();
  const f = S.felder.find(x => x.id === S.sel);
  if (!S.felder.length) { p.hidden = false; p.append(el('p', { class: 'leer' }, 'Dir sind noch keine Flächen zugeordnet. Bitte sag dem Planer Bescheid.')); return; }
  p.hidden = !f;
  if (!f) return;
  const s = stand(f), e = eintrag(f);
  const zu = knopf('✕', schliessen, 'zux');
  zu.setAttribute('aria-label', 'Fläche schließen');
  p.append(el('div', { class: 'detailkopf' }, el('div', {}, el('h3', {}, `Fs. ${f.nummer} ${f.name}`), el('p', { class: 'kurzinfo' }, `${zahl(f.ha)} ha · ${kurz(S.datum)}`)), zu),
    el('p', { class: 'lwstand' }, s.text));
  if (!f.gesperrt && S.datum >= heute()) {
    if (!e) p.append(knopf(`Ich mähe am ${kurz(S.datum)}`, () => melde(f, true), 'pri'));
    else if (e.vom_landwirt && !e.fest) p.append(knopf('Meldung zurücknehmen', () => melde(f, false)));
  }
  // Gemäht: am gewählten Tag; heute auch noch für einen gerade vergangenen Mähtag
  const offen = S.datum <= heute() && e ? e
    : S.datum === heute() ? [...S.plan].reverse().find(x => x.feldstueck_id === f.id && x.datum < heute() && !x.gemaeht_am) : null;
  if (offen && !f.gesperrt) {
    if (!offen.gemaeht_am) p.append(knopf(offen.datum === S.datum ? 'Fertig gemäht' : `Fertig gemäht (${kurz(offen.datum)})`, () => gemaeht(f, offen.datum, true), 'pri'));
    else p.append(knopf('Doch nicht gemäht', () => gemaeht(f, offen.datum, false)));
  }
  if (e && e.kitze && e.boxen.length) {
    p.append(el('div', { class: 'acts' }, ...e.boxen.map((o, i) =>
      el('a', { class: 'btn klein', href: ortLink(o), target: '_blank', rel: 'noopener' }, `📍 Kitzbox ${o.nr || i + 1}`))));
  }
  // Weitere Tage, an denen diese Fläche zum Mähen steht
  const tage = S.plan.filter(x => x.feldstueck_id === f.id && x.datum >= heute() && x.datum !== S.datum).map(x => x.datum);
  if (tage.length) p.append(el('div', { class: 'acts' }, el('span', { class: 'leer' }, 'Auch gemeldet:'), ...tage.map(d => knopf(kurz(d), () => zumTag(d), 'klein'))));
}

function zeichneLegende() {
  const punkt = (farbe, text) => el('span', {}, el('i', { class: 'sw', style: `background:${farbe}` }), text);
  const zeichen = (art, farbe, text) => { const i = el('i', { class: 'tlegende' }); i.innerHTML = tropfen(art, farbe, 16); return el('span', {}, i, text); };
  const streifen = `repeating-linear-gradient(45deg,${GRUENFELD} 0 3px,#fff 3px 6px)`;
  $('#legende .legendeinhalt').replaceChildren(el('div', { class: 'gruppe' },
    punkt('#fff', 'nicht gemeldet'), punkt(GELB, 'zum Mähen gemeldet, noch nicht abgesucht'),
    punkt(streifen, 'schraffiert = abgesucht, mähbar'),
    punkt(`repeating-linear-gradient(-45deg,#14201a 0 1.5px,transparent 1.5px 5px),${streifen}`, 'gekreuzt = gemäht'),
    el('span', {}, el('i', { class: 'sw sperrzeichen' }), 'roter Rand = gesperrt, wird nicht gemäht'),
    zeichen('K', ROT, 'Kitz gefunden, zuerst mähen'), zeichen('kitz', ROT, 'Kitzbox'), zeichen('kitz', GRUEN, 'freigelassen')));
}

function zeichne() {
  $('#datum').value = S.datum;
  zeichneKarte();
  zeichneBlatt();
}

async function start() {
  if (!api.eingeloggt()) return location.replace('./');
  let zeilen;
  try { zeilen = await api.aufrufen('landwirt_reviere'); }
  catch (e) { if (e.status === 401 || !api.eingeloggt()) return location.replace('./'); hinweis(e.message); return; }
  // Ohne Landwirt-Zugang gibt es hier nichts zu sehen
  if (!zeilen.length) { $('#blatt').hidden = false; $('#blatt').replaceChildren(el('p', { class: 'leer' }, 'Dein Konto hat keinen Zugang als Landwirt.'), el('a', { class: 'btn', href: './' }, 'Zur Revier-App')); return; }
  S.reviere = [...new Map(zeilen.map(z => [z.revier_id, z.revier]))];
  S.revierId = S.reviere[0][0];
  $('#usrname').textContent = [...new Set(zeilen.map(z => z.landwirt))].join(', ');
  if (S.reviere.length > 1) {
    $('#revierwahl').hidden = false;
    $('#revier').replaceChildren(...S.reviere.map(([id, name]) => el('option', { value: id }, name)));
  }
  const rollen = await api.abfragen('reviere', 'select=id').catch(() => []);
  $('#applink').hidden = !rollen.length;
  await aktualisiere(true);
  await recht.pruefe();
  await willkommen(api.meineId(), false);
}

$('#revier').addEventListener('change', ev => { S.revierId = Number(ev.target.value); S.stand = ''; S.sel = null; passen = true; aktualisiere(true); });
$('#datum').addEventListener('change', ev => ev.target.value && zumTag(ev.target.value));
zeichneLegende();
// Die geöffnete Legende klappt bei jedem Tipp daneben wieder ein
document.addEventListener('click', ev => { if (!ev.target.closest('#legende')) $('#legende').open = false; }, true);
$('#abmelden').addEventListener('click', () => { api.abmelden(); location.replace('./'); });
const usrToggle = auf => { $('#usrbox').hidden = !auf; $('#usrknopf').setAttribute('aria-expanded', String(auf)); };
$('#usrknopf').addEventListener('click', ev => { ev.stopPropagation(); usrToggle($('#usrbox').hidden); });
document.addEventListener('click', ev => { if (!ev.target.closest('.usermenu')) usrToggle(false); });

setInterval(() => { if (S.revierId && !document.hidden && !S.laeuft) aktualisiere(); }, 20000);
document.addEventListener('visibilitychange', () => { if (S.revierId && !document.hidden) aktualisiere(); });

start();
