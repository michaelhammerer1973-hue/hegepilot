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
import { tropfenIcon, ROT, GRUEN } from './zeichen.js';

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
const tagPlus = (s, n) => { const [a, b, t] = s.split('-').map(Number); return tagText(new Date(a, b - 1, t + n)); };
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
const FARBE = { frei: '#ffffff', warten: '#f4c430', 'mähbar': '#2f9e44', kitz: '#d62828', gesperrt: '#c92a2a', gemaeht: '#868e96' };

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

async function melde(f, an) {
  if (S.laeuft) return;
  S.laeuft = true; zeichne();
  let fehler = '';
  try { await api.aufrufen('landwirt_maehtag', { p_feldstueck: f.id, p_datum: S.datum, p_an: an }); if (an) push.ausgang(); }
  catch (e) { fehler = e.message; }
  S.laeuft = false;
  await aktualisiere(true);
  if (fehler) hinweis(fehler);
}

async function gemaeht(f, datum, an) {
  if (S.laeuft) return;
  if (an && !await frage(`Fs. ${f.nummer} ${f.name} ist fertig gemäht? Die Kitzsucher bekommen eine Nachricht.`, 'Gemäht')) return;
  S.laeuft = true; zeichne();
  let fehler = '';
  try { await api.aufrufen('landwirt_gemaeht', { p_feldstueck: f.id, p_datum: datum, p_gemaeht: an }); if (an) push.ausgang(3000); }
  catch (e) { fehler = e.message; }
  S.laeuft = false;
  await aktualisiere(true);
  if (fehler) hinweis(fehler);
}

function waehle(id) {
  S.sel = id; zeichne();
  const z = document.getElementById('feld' + id);
  if (z) z.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function zeichneKarte() {
  if (!karte) {
    karte = L.map('karte', { maxZoom: 20 }).setView([48.1, 10.16], 13);
    kartenwahl(karte);
  }
  if (ebene) ebene.remove();
  ebene = L.featureGroup().addTo(karte);
  for (const f of S.felder) {
    const { art } = stand(f), gewaehlt = S.sel === f.id;
    const flaeche = L.geoJSON(f.geometrie, { style: {
      color: gewaehlt ? '#14201a' : FARBE[art], weight: gewaehlt ? 4 : 2, fillColor: FARBE[art],
      fillOpacity: art === 'frei' ? 0.3 : art === 'gesperrt' ? 0.12 : 0.7, dashArray: art === 'gesperrt' ? '6 4' : null,
    } });
    flaeche.on('click', () => waehle(f.id));
    flaeche.addTo(ebene);
    const p = eintrag(f);
    if (p && p.kitze) {
      const icon = tropfenIcon(L, 'K', ROT);
      L.marker(flaeche.getBounds().getCenter(), { icon, interactive: false, keyboard: false }).addTo(ebene);
      for (const o of p.boxen) {
        const box = tropfenIcon(L, 'kitz', o.freigelassen_am ? GRUEN : ROT);
        L.marker([o.lat, o.lng], { icon: box, title: 'Kitzbox', interactive: false }).addTo(ebene);
      }
    }
  }
  if (passen && S.felder.length) { karte.fitBounds(ebene.getBounds(), { padding: [20, 20], maxZoom: 17 }); passen = false; }
  setTimeout(() => karte.invalidateSize(), 0);
}

const knopf = (text, fn, klasse = '') => {
  const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text);
  if (S.laeuft) b.disabled = true;
  b.addEventListener('click', fn);
  return b;
};
const zumTag = d => { S.datum = d; zeichne(); };

function zeichnePanel() {
  const p = $('#panel'); p.replaceChildren();
  if (!S.felder.length) { p.append(el('p', { class: 'leer' }, 'Dir sind noch keine Flächen zugeordnet. Bitte sag dem Planer Bescheid.')); return; }
  // Alle kommenden Tage mit eigenen Flächen, zum schnellen Wechseln
  const tage = [...new Set(S.plan.filter(x => x.datum >= heute()).map(x => x.datum))].sort();
  if (tage.length) {
    p.append(el('div', {}, el('b', {}, 'Deine Mähtage'), el('div', { class: 'acts' },
      ...tage.map(d => knopf(kurz(d), () => zumTag(d), d === S.datum ? 'pri klein' : 'klein')))));
  }
  for (const f of S.felder) {
    const s = stand(f), e = eintrag(f);
    const kasten = el('div', { class: `msg lwfeld ${s.art}${S.sel === f.id ? ' gewaehlt' : ''}`, id: 'feld' + f.id },
      el('b', {}, `Fs. ${f.nummer} ${f.name} · ${zahl(f.ha)} ha`), el('p', {}, s.text));
    if (e && e.kitze && e.boxen.length) {
      kasten.append(el('div', { class: 'acts' }, ...e.boxen.map((o, i) =>
        el('a', { class: 'btn klein', href: ortLink(o), target: '_blank', rel: 'noopener' }, `📍 Kitzbox ${i + 1}`))));
    }
    if (!f.gesperrt && S.datum >= heute()) {
      if (!e) kasten.append(el('div', { class: 'acts' }, knopf(`Ich mähe am ${kurz(S.datum)}`, () => melde(f, true), 'pri')));
      else if (e.vom_landwirt && !e.fest) kasten.append(el('div', { class: 'acts' }, knopf('Doch nicht – Meldung zurücknehmen', () => melde(f, false), 'klein')));
    }
    // Gemäht: am gewählten Tag; heute auch noch für einen gerade vergangenen Mähtag
    const offen = S.datum <= heute() && e ? e
      : S.datum === heute() ? [...S.plan].reverse().find(x => x.feldstueck_id === f.id && x.datum < heute() && !x.gemaeht_am) : null;
    if (offen && !f.gesperrt) {
      if (!offen.gemaeht_am) kasten.append(el('div', { class: 'acts' }, knopf(offen.datum === S.datum ? 'Fertig gemäht' : `Fertig gemäht (${kurz(offen.datum)})`, () => gemaeht(f, offen.datum, true), 'pri')));
      else kasten.append(el('div', { class: 'acts' }, knopf('Doch nicht gemäht', () => gemaeht(f, offen.datum, false), 'klein')));
    }
    kasten.addEventListener('click', ev => {
      if (ev.target.closest('button,a')) return;
      S.sel = f.id; zeichne();
      karte.panTo(L.geoJSON(f.geometrie).getBounds().getCenter());
    });
    p.append(kasten);
  }
}

function zeichne() {
  $('#datum').value = S.datum;
  zeichneKarte();
  zeichnePanel();
}

async function start() {
  if (!api.eingeloggt()) return location.replace('./');
  let zeilen;
  try { zeilen = await api.aufrufen('landwirt_reviere'); }
  catch (e) { if (e.status === 401 || !api.eingeloggt()) return location.replace('./'); hinweis(e.message); return; }
  // Ohne Landwirt-Zugang gibt es hier nichts zu sehen
  if (!zeilen.length) { $('#panel').replaceChildren(el('p', { class: 'leer' }, 'Dein Konto hat keinen Zugang als Landwirt.'), el('a', { class: 'btn', href: './' }, 'Zur Revier-App')); return; }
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
$('#tagzurueck').addEventListener('click', () => zumTag(tagPlus(S.datum, -1)));
$('#tagvor').addEventListener('click', () => zumTag(tagPlus(S.datum, 1)));
$('#datum').addEventListener('change', ev => ev.target.value && zumTag(ev.target.value));
$('#abmelden').addEventListener('click', () => { api.abmelden(); location.replace('./'); });
const usrToggle = auf => { $('#usrbox').hidden = !auf; $('#usrknopf').setAttribute('aria-expanded', String(auf)); };
$('#usrknopf').addEventListener('click', ev => { ev.stopPropagation(); usrToggle($('#usrbox').hidden); });
document.addEventListener('click', ev => { if (!ev.target.closest('.usermenu')) usrToggle(false); });

setInterval(() => { if (S.revierId && !document.hidden && !S.laeuft) aktualisiere(); }, 20000);
document.addEventListener('visibilitychange', () => { if (S.revierId && !document.hidden) aktualisiere(); });

start();
