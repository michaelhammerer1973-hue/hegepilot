// HegePilot – Grundgerüst: Anmeldung, Revier laden, Karte mit Luftbild und Revierbögen.
import { erzeugeMeldungen } from './meldungen.js';
import { vorbereiten as captchaVorbereiten } from './captcha.js';
import { ausMail, vergessenKnopf, zeigeNeuesPasswort } from './passwort.js';
import { oeffneExport } from './drohne.js';
import { zeigeInfo } from './info.js';
import { erzeugeArbeit, arbeitAusLink } from './arbeit.js';
import { erzeugeTreffen } from './gaeste.js';
import { erzeugeScheine } from './scheine.js';
import { mondKnopf } from './darstellung.js';
import { willkommen } from './installieren.js';
import * as push from './push.js';
import * as jagdzeiten from './jagdzeiten.js';
import * as dank from './dank.js';
import * as recht from './recht.js';
import * as abr from './abrechnung.js';
import { uebergabeFragen } from './abrechnung.js';
import { kartenwahl, setzeLand } from './karten.js';
import * as api from './api.js';
import './neuversion.js';
import { erzeugeJagd } from './jagd.js';
import { importKasten } from './ibalis.js';
import { erzeugeKitz } from './kitz.js';
import { einsatzAusLink } from './teams.js';
import { erzeugeBericht } from './bericht.js';
import { erzeugeFeedback } from './feedback.js';
import { erzeugeStatistik } from './statistik.js';
import { erzeugeKasse } from './kasse.js';
import { erzeugeUvv } from './uvv.js';
import { erzeugeZeichner } from './zeichnen.js';
import { erzeugeFlaechen } from './flaechen.js';
import { erzeugeVerwaltung } from './verwalten.js';
import { codeAusLink, zeigeEinladung } from './einladung.js';
import { neuAusLink, zeigeNeuesRevier } from './neu.js';
import { erzeugeAssistent } from './assistent.js';
import { frage, hinweis, kartenhinweis, mitAuge, nachNachname } from './dialog.js';
mitAuge(document.querySelector('#passwort'));

const $ = s => document.querySelector(s);
const el = (tag, attrs = {}, ...kinder) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'style') e.style.cssText = v; else if (k === 'class') e.className = v; else e.setAttribute(k, v);
  }
  for (const c of kinder) if (c != null && c !== false) e.append(c);
  return e;
};

const pad = n => String(n).padStart(2, '0');
const heute = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const tagPlus = (s, n) => { const [a, b, t] = s.split('-').map(Number); const d = new Date(a, b - 1, t + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

const S = {
  datum: heute(),
  benutzer: null, reviere: [], revierId: null, ansicht: localStorage.getItem('hegewerk.ansicht') === 'jagd' ? 'jagd' : 'kitz',  // zuletzt benutzte Ansicht
  rollen: [], aktiv: [], admins: [], boegen: [], teams: [], feldstuecke: [], landwirte: [],
};
let karte = null, kartenEbenen = null, passeKarteAn = true;
// Beim Öffnen der App steht die Karte wieder dort, wo sie zuletzt war (je Benutzer und Revier)
let kartenStand = false;
const KARTE_KEY = () => `hegepilot.karte.${api.meineId()}.${S.revierId}`;
const letzteKarte = () => { try { return JSON.parse(localStorage.getItem(KARTE_KEY())); } catch { return null; } };
function merkeKarte() {
  if (passeKarteAn || !api.eingeloggt() || !S.revierId || !karte.getSize().x) return;
  const m = karte.getCenter();
  try { localStorage.setItem(KARTE_KEY(), JSON.stringify([m.lat, m.lng, karte.getZoom()])); } catch { /* egal */ }
}

/* ---------- Anmeldung ---------- */
function zeigeAnmeldung() {
  $('#app').hidden = true; $('#anmeldung').hidden = false; $('#passwort').value = '';
  captchaVorbereiten();
  // „Neues Revier anlegen“ gibt es nur, wenn der Betreiber die Selbst-Anmeldung geöffnet hat
  api.anonym('selbstanmeldung_offen').then(an => { $('#neurevier').hidden = !an; }).catch(() => {});
}
$('#neurevier').addEventListener('click', () => zeigeNeuesRevier(el, starten));

$('#loginform').addEventListener('submit', async ev => {
  ev.preventDefault();
  const knopf = $('#loginknopf'), fehler = $('#loginfehler');
  fehler.hidden = true; knopf.disabled = true; knopf.textContent = 'Anmelden …';
  try {
    await api.anmelden($('#email').value.trim(), $('#passwort').value);
    await start();
  } catch (e) {
    fehler.textContent = e.message; fehler.hidden = false;
  } finally {
    knopf.disabled = false; knopf.textContent = 'Anmelden';
  }
});

$('#abmelden').addEventListener('click', async () => {
  const n = kitz.wartend();
  if (n && !await frage(`${n} Markierung${n > 1 ? 'en sind' : ' ist'} noch nicht übertragen. Sie ${n > 1 ? 'werden' : 'wird'} erst gesendet, wenn du dich wieder anmeldest. Trotzdem abmelden?`, 'Abmelden')) return;
  await push.ausschalten().catch(() => {});
  api.abmelden(); location.reload();
});

/* ---------- Daten laden ---------- */
const revier = () => S.reviere.find(r => r.id === S.revierId);
// Der Admin Revierbogen ist zugleich Planer seines Bogens: für alle Prüfungen in der App gilt er als „planer“
// Bei Rollen in zwei Bögen gilt der gewählte Bogen (wie in der Datenbank: sonst der erste)
const aktiverBogen = () => (S.aktiv.find(a => a.revier_id === S.revierId) || {}).bogen_id;
const meineBogenIds = () => [...new Set(S.rollen.filter(r => r.revier_id === S.revierId).map(r => r.bogen_id))].sort((a, b) => a - b);
// Ohne Auswahl im Kopf: Listen und Fenster zeigen alle eigenen Bögen; wo einer gelten muss, der zuletzt in
// „Revier verwalten“ gewählte, sonst der eigene als Admin Revierbogen
const BOGEN_KEY = () => `hegepilot.bogen.${S.revierId}`;
const jetzigerBogen = () => {
  const ids = meineBogenIds(), gemerkt = Number(localStorage.getItem(BOGEN_KEY()));
  return ids.includes(gemerkt) ? gemerkt : adminBogenIds()[0] || (ids.includes(aktiverBogen()) ? aktiverBogen() : ids[0]);
};
// Ist eine Fläche oder Einrichtung angetippt, gelten die Rechte ihres Bogens, sonst die des oben gewählten
let angetippt = () => null;
const geltenderBogen = () => { const b = angetippt(); return b && meineBogenIds().includes(b) ? b : jetzigerBogen(); };
const alsRolle = (r, bereich) => {
  if (r && r.rolle === 'bogenadmin') return { ...r, rolle: 'planer', bogenadmin: true };
  // Helfer der Kitzsuche dürfen dort alles wie ein Planer, nur keine Flächen verwalten (Auftraggeber)
  return r && bereich === 'kitz' && r.rolle === 'team' ? { ...r, rolle: 'planer', helfer: true } : r;
};
const meineRolle = bereich => {
  const gewaehlt = geltenderBogen();
  return alsRolle(S.rollen.filter(x => x.revier_id === S.revierId && x.bereich === bereich)
    .sort((a, b) => (b.bogen_id === gewaehlt) - (a.bogen_id === gewaehlt) || a.bogen_id - b.bogen_id)[0], bereich);
};
// Für Karte und Listen: die Rolle in genau diesem Bogen, und alle Bögen, in denen man im Bereich eine hat
const rolleIn = (bereich, bogen) => alsRolle(S.rollen.find(x => x.revier_id === S.revierId && x.bereich === bereich && x.bogen_id === bogen), bereich);
const bogenIds = bereich => [...new Set(S.rollen.filter(x => x.revier_id === S.revierId && x.bereich === bereich).map(x => x.bogen_id))].sort((a, b) => a - b);
const istBogenAdmin = bogen => (S.rollen.some(r => r.revier_id === S.revierId && r.rolle === 'bogenadmin' && r.bogen_id === bogen) ? bogen : null);
const bogenAdminVon = () => istBogenAdmin(geltenderBogen());
const adminBogenIds = () => meineBogenIds().filter(istBogenAdmin);
async function waehleBogen(id) {
  localStorage.setItem(BOGEN_KEY(), id);
  await api.aufrufen('bogen_waehlen', { p_revier: S.revierId, p_bogen: id }).catch(e => zeigeHinweis(e.message));
  await ansichtLaden(); zeichneAlles();
}
const adminZeile = () => S.admins.find(a => a.revier_id === S.revierId);
const adminModus = () => !!(adminZeile() && adminZeile().admin_modus);
const bogenName = id => (S.boegen.find(b => b.id === id) || {}).name || '?';
// Bögen von links (Westen) nach rechts (Osten), so wie man die Karte liest
const bogenMitte = b => { const g = L.geoJSON(b.geometrie).getBounds(); return g.isValid() ? g.getCenter().lng : NaN; };
const boegenGeordnet = () => [...S.boegen].sort((a, b) => {
  const x = bogenMitte(a), y = bogenMitte(b);
  return (isNaN(x) || isNaN(y)) ? a.name.localeCompare(b.name, 'de') : x - y;
});
const teamsVon = bogenId => S.teams.filter(t => t.bogen_id === bogenId).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
const teamName = id => (S.teams.find(t => t.id === id) || {}).name || '?';

async function ladeMeins() {
  const id = api.meineId();
  const [benutzer, reviere, rollen, admins, aktiv] = await Promise.all([
    api.abfragen('benutzer', `id=eq.${id}&select=*`),
    api.abfragen('reviere', 'select=*&order=name'),
    api.abfragen('rollen', `benutzer_id=eq.${id}&select=*`),
    api.abfragen('revier_admins', `benutzer_id=eq.${id}&select=*`),
    // Ohne das SQL-Skript 14 gibt es die Bogenwahl noch nicht
    api.abfragen('aktiver_bogen', `benutzer_id=eq.${id}&select=*`).catch(() => []),
  ]);
  S.benutzer = benutzer[0] || { name: api.meineEmail() };
  // Der Betreiber darf alle Reviernamen lesen; in der App zählen nur Reviere, in denen man selbst Mitglied ist
  S.reviere = reviere.filter(r => rollen.some(x => x.revier_id === r.id) || admins.some(x => x.revier_id === r.id)); S.rollen = rollen; S.admins = admins; S.aktiv = aktiv;
  if (!S.reviere.some(r => r.id === S.revierId)) {
    const gemerkt = Number(localStorage.getItem('hegewerk.revier'));
    S.revierId = (S.reviere.find(r => r.id === gemerkt) || S.reviere[0] || {}).id || null;
  }
}

async function ladeRevier() {
  setzeLand((S.reviere.find(r => r.id === S.revierId) || {}).bundesland);
  jagdzeiten.setzeRevier(S.revierId);
  if (!S.revierId) { S.boegen = S.teams = S.feldstuecke = S.landwirte = []; S.piloten = new Set(); return; }
  const q = `revier_id=eq.${S.revierId}`;
  // Alles gleichzeitig anfragen: jede zusätzliche Runde kostet beim Anmelden Zeit
  const [boegen, teams, feldstuecke, landwirte, piloten, stande, zugang] = await Promise.all([
    api.abfragen('boegen', `${q}&select=*&order=name`),
    api.abfragen('teams', `${q}&select=*&order=name`),
    // Ohne das SQL-Skript 09 gibt es die Spalten für die Sperre noch nicht
    api.abfragen('feldstuecke', `${q}&aktiv=eq.true&select=id,bogen_id,fid,nummer,name,ha,geometrie,landwirt_id,gesperrt,sperrgrund`)
      .catch(() => api.abfragen('feldstuecke', `${q}&aktiv=eq.true&select=id,bogen_id,fid,nummer,name,ha,geometrie,landwirt_id`)),
    api.abfragen('landwirte', `${q}&select=id,name,vorname,nachname,handy&order=name`),
    api.abfragen('drohnenpiloten', `${q}&select=benutzer_id`).catch(() => []),
    api.aufrufen('abrechnung_stand', { p_revier: S.revierId }).catch(() => []),
    api.aufrufen('zugang_stand', { p_revier: S.revierId }).catch(() => null),
    scheine.laden(),
  ]);
  [S.boegen, S.teams, S.feldstuecke, S.landwirte] = [boegen, teams, feldstuecke, landwirte];
  S.landwirte.sort(nachNachname);
  // Drohnenpiloten bekommen überall „(P)“ hinter den Namen
  S.piloten = new Set(piloten.map(z => z.benutzer_id));
  // Ohne Bestellung oder nach Kündigung sind Jagd und Kitzsuche gesperrt (die Datenbank setzt das durch)
  const stand = stande[0];
  S.abo = stand || null;
  S.zahlsperre = !!(stand && stand.zahlsperre);
  S.zugang = zugang && typeof zugang === 'object' && !Array.isArray(zugang) ? zugang : null;
  S.jagdGesperrt = S.zugang && S.zugang.jagd ? (S.zahlsperre ? 'zahlung' : S.zugang.ende) : null;
  S.kitzGesperrt = !!(S.zugang && S.zugang.kitz);
}

/* ---------- Anzeige ---------- */
function verfuegbareAnsichten(ohneSperre = false) {
  const admin = adminModus();
  if (S.jagdGesperrt && !ohneSperre) return { kitz: !S.kitzGesperrt && (admin || !!meineRolle('kitz')), jagd: false, kasse: false, uvv: false, jagdzeiten: false };
  return { kitz: admin || !!meineRolle('kitz'), jagd: admin || !!meineRolle('jagd'),
    // Die Kasse gehört zur Jagd: wer nur eine Kitzsuche-Rolle hat, sieht sie nicht (Admin Revierbogen immer)
    kasse: admin || S.rollen.some(r => r.revier_id === S.revierId && (r.bereich === 'jagd' || r.rolle === 'bogenadmin')),
    uvv: admin || !!meineRolle('jagd') || !!bogenAdminVon(),
    jagdzeiten: admin || !!meineRolle('jagd') || !!S.benutzer.ist_betreiber };
}

function rollenText() {
  const t = [];
  if (adminModus()) t.push('Revieradmin (alle Rechte im Revier)');
  else if (adminZeile()) t.push('Revieradmin (ausgeschaltet)');
  for (const k of bogenIds('kitz').map(b => rolleIn('kitz', b))) t.push('Kitzsuche: ' + (k.helfer ? (k.team_id ? teamName(k.team_id) : 'Team-Mitglied ' + bogenName(k.bogen_id)) : (k.bogenadmin ? 'Admin ' : 'Planer ') + bogenName(k.bogen_id)));
  for (const j of bogenIds('jagd').map(b => rolleIn('jagd', b))) t.push('Jagd: ' + (j.bogenadmin ? 'Admin ' : j.rolle === 'planer' ? 'Planer ' : 'Jäger ') + bogenName(j.bogen_id));
  return t;
}

function zeichneKopf() {
  document.body.classList.toggle('am', adminModus());
  document.body.classList.toggle('jzansicht', S.ansicht === 'jagdzeiten');
  document.body.classList.toggle('blatt', S.reviere.length > 0);
  const kitzan = S.ansicht === 'kitz' && S.reviere.length > 0;
  document.body.classList.toggle('kitzansicht', kitzan);
  if (!kitzan) document.body.classList.remove('bericht');
  // Revierwechsel für alle im Benutzermenü, sichtbar nur mit Mitgliedschaft in mehreren Revieren
  const r = S.reviere.length > 1;
  $('#revierwahl').hidden = !r;
  if (r) {
    const sel = $('#revier'); sel.replaceChildren();
    for (const x of S.reviere) sel.append(el('option', { value: x.id }, x.name));
    sel.value = S.revierId;
  }
  // Jagd-Planer finden hier das Anlegen von Einrichtungen
  $('#verwaltenknopf').hidden = !(adminModus() || adminBogenIds().length || (!S.jagdGesperrt && jagd.darfAnlegen()));
  scheine.knoepfe($('#begehungsknopf'), $('#jagdscheinknopf'));
  $('#betreiberlink').hidden = !S.benutzer.ist_betreiber;
  $('#adminwrap').hidden = !adminZeile();
  $('#statistikknopf').hidden = !(adminModus() || adminBogenIds().length);
  $('#adminmodus').checked = adminModus();
  $('#usrname').textContent = S.benutzer.name + (S.piloten && S.piloten.has(api.meineId()) ? ' (P)' : '');
  // Mit Auswahlfeld braucht es den Reviernamen nicht zweimal
  $('#usrrevier').textContent = S.reviere.length < 2 && revier() ? revier().name : '';
  const rt = rollenText(); const ul = $('#usrrollen'); ul.replaceChildren(); const abo = adminZeile() ? recht.aboText(S.abo, heute()) : ''; $('#usrabo').textContent = abo; $('#usrabo').hidden = !abo;
  for (const x of rt.length ? rt : ['Noch keine Rolle']) ul.append(el('li', {}, x));

  const v = verfuegbareAnsichten();
  if (!v[S.ansicht]) S.ansicht = v.kitz || !v.jagd ? 'kitz' : 'jagd';
  // Gesperrtes bleibt sichtbar, aber ausgegraut; ein Tipp erklärt warum
  const voll = verfuegbareAnsichten(true);
  for (const t of document.querySelectorAll('.tab[data-ansicht]')) {
    // Ohne Jagd-Rolle stehen die Jagdpunkte trotzdem ausgegraut im Menü (ohne Zugriff)
    const zu = !v[t.dataset.ansicht] && (voll[t.dataset.ansicht] || (t.dataset.ansicht !== 'kitz' && S.reviere.length > 0));
    t.disabled = !v[t.dataset.ansicht] && !zu;
    t.classList.toggle('gesperrt', zu);
    t.setAttribute('aria-disabled', String(zu));
  }
  $('#arbeitknopf').hidden = !S.reviere.length;
  $('#arbeitknopf').classList.toggle('gesperrt', !v.jagd);
  $('#jagdgruppe').hidden = !S.reviere.length;
  $('#jagdgruppe').classList.toggle('matt', !v.jagd);
  $('#reviergruppe').hidden = !S.reviere.length;
  $('#reviergruppe').classList.toggle('matt', !(v.jagd || v.kasse || v.uvv));
  zeigeMenue(jagd.menueStand());
  // In der Jagd-Ansicht steht das Datum erst bei der Ansitzeinrichtung und über der Belegungstabelle
  $('#datumwahl').hidden = S.ansicht !== 'kitz';
  $('#datum').value = S.datum;
}

// Menü: aktiven Punkt markieren; der Titel neben ☰ sagt, wo man ist
function zeigeMenue({ reiter, strecke, offen }) {
  for (const t of document.querySelectorAll('.tab[data-ansicht]')) {
    const k = t.dataset.jreiter;
    const name = t.dataset.ansicht;
    const an = S.fenster ? name === S.fenster : name === S.ansicht && (!k || k === reiter);
    t.setAttribute('aria-pressed', String(an));
    if (k === 'strecke') { t.hidden = !strecke; zaehler(t, offen); }
    if (an) $('#navtitel').textContent = k === 'strecke' ? 'Strecke' : t.textContent;
  }
  if (S.ansicht === 'jagd' && reiter === 'karte' && !S.fenster) $('#navtitel').textContent = 'Jagd';
  $('#jagdgruppe').toggleAttribute('data-aktiv', !S.fenster && (S.ansicht === 'jagd' || S.ansicht === 'jagdzeiten'));
  $('#reviergruppe').toggleAttribute('data-aktiv', !!S.fenster);
  const einsaetze = verfuegbareAnsichten().jagd ? arbeit.neu() : 0;
  zaehler($('#arbeitknopf'), einsaetze);
  const post = meldungen.neu();
  zaehler($('#meldknopf'), post);
  zaehler($('#jagdgruppe'), offen); zaehler($('#reviergruppe'), einsaetze); zaehler($('#navknopf'), offen + einsaetze + post);
  $('#meldknopf').hidden = !(S.rollen.some(r => r.revier_id === S.revierId) || adminZeile());
}
// Arbeitseinsätze auch außerhalb der Jagd holen, damit der rote Zähler stimmt
async function ladeEinsaetze() {
  if (!verfuegbareAnsichten().jagd) return;
  await ladeZeichen();
  zeigeMenue(jagd.menueStand());
}
// Runder Kreis mit Ziffer: hier wartet etwas auf eine Entscheidung
function zaehler(knopf, n) {
  let z = knopf.querySelector('.zahl');
  if (!n) { if (z) z.remove(); return; }
  if (!z) { z = el('span', { class: 'zahl' }); knopf.append(z); }
  z.textContent = String(n);
}
function gruppeOffen(name, auf) {
  $(`#${name}menue`).hidden = !auf;
  $(`#${name}gruppe`).setAttribute('aria-expanded', String(auf));
}

// Mitte des Reviers (für die Nachtzeit in den Jagdzeiten)
function reviermitte() {
  const g = L.featureGroup(S.boegen.filter(b => b.geometrie).map(b => L.geoJSON(b.geometrie))).getBounds();
  return g.isValid() ? g.getCenter() : null;
}

// Export der Flächen für die Drohne: Symbol oben rechts (unten verdeckt es am Handy das untere Fenster), nur Admin Revierbogen und Revieradmin
let exportKnopf = null;
function zeichneExportKnopf() {
  const zeigen = S.ansicht === 'kitz' && S.feldstuecke.length > 0 && !!(adminModus() || adminBogenIds().length);
  if (!zeigen) { if (exportKnopf) { exportKnopf.remove(); exportKnopf = null; } return; }
  if (exportKnopf) return;
  exportKnopf = L.control({ position: 'topright' });
  exportKnopf.onAdd = () => {
    const box = L.DomUtil.create('div', 'kexport');
    L.DomEvent.disableClickPropagation(box);
    const b = el('button', { class: 'btn', type: 'button', title: 'Flächen für die Drohne exportieren', 'aria-label': 'Flächen für die Drohne exportieren' });
    b.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7"/></svg>';
    b.addEventListener('click', exportieren);
    box.append(b);
    return box;
  };
  exportKnopf.addTo(karte);
}
function exportieren() {
  // Der Admin Revierbogen bekommt nur seine Bögen, der Revieradmin das ganze Revier
  const eigene = adminModus() ? null : adminBogenIds(), bogen = eigene && eigene.length === 1 ? eigene[0] : null;
  const meine = S.feldstuecke.filter(f => !eigene || eigene.includes(f.bogen_id));
  const wahl = meine.find(f => f.id === kitz.gewaehlt());
  const tag = new Date(S.datum + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
  oeffneExport(el, {
    datum: S.datum,
    landwirtName: id => (S.landwirte.find(l => l.id === id) || {}).name || '',
    gruppen: [
      ...(wahl ? [{ titel: 'Nur die angetippte Fläche', kurz: wahl.name || 'Flaeche', flaechen: [wahl] }] : []),
      { titel: `Geplante am ${tag}`, kurz: 'Plan', flaechen: meine.filter(f => kitz.plan().has(f.id)) },
      { titel: bogen ? `Alle in ${bogenName(bogen)}` : eigene ? 'Alle in deinen Bögen' : 'Alle im Revier', kurz: bogen ? bogenName(bogen) : 'Revier', flaechen: meine },
    ],
  });
}

function zeichneKarte() {
  if (!karte) {
    karte = L.map('karte', { zoomControl: true, maxZoom: 20 }).setView([48.1, 10.16], 13);
    karte.on('moveend', merkeKarte);
    kartenwahl(karte);
    karte.on('click', ev => {
      if (zeichner.aktiv()) return zeichner.punkt(ev.latlng);
      if (S.ansicht === 'kitz') kitz.kartenklick(ev);
    });
  }
  if (kartenEbenen) kartenEbenen.remove();
  kartenEbenen = L.featureGroup().addTo(karte);
  zeichneExportKnopf();
  for (const b of boegenGeordnet()) {
    const layer = L.geoJSON(b.geometrie, { style: { color: b.farbe, weight: 4, fillOpacity: 0.03 } });
    layer.addTo(kartenEbenen);
  }
  if (S.ansicht === 'kitz') {
    for (const f of S.feldstuecke) kitz.zeichneFeld(f, kartenEbenen);
    kitz.zeichneTreffpunkte(kartenEbenen);
  }
  if (passeKarteAn) {
    const grenzen = kartenEbenen.getBounds();
    if (grenzen.isValid()) {
      const da = kartenStand && letzteKarte();
      if (da) karte.setView([da[0], da[1]], da[2], { animate: false });
      else karte.fitBounds(grenzen, { padding: [20, 20] });
      kartenStand = false;
    }
    passeKarteAn = false;
  }
  setTimeout(() => karte.invalidateSize(), 0);
  if (S.ansicht === 'jagd') jagd.zeichneKarte();
  zeigeZeichen();
  zeichner.zeichneKarte();
}

// Amtliche Drohnen-Flugkarte (dipul) an der gewählten Fläche, sonst in der Kartenmitte; die Adresse erwartet erst Länge, dann Breite
$('#flugknopf').addEventListener('click', ev => {
  const ort = kitz.flugziel() || karte.getCenter();
  ev.currentTarget.href = `https://maptool-dipul.dfs.de/geozones@${ort.lng.toFixed(5)},${ort.lat.toFixed(5)}?zoom=15`;
});
// Die geöffnete Legende klappt bei jedem Tipp außerhalb wieder ein
document.addEventListener('pointerdown', ev => {
  for (const l of document.querySelectorAll('#legende, .jlegende')) if (l.open && !l.contains(ev.target)) l.open = false;
}, true);

function zeichneLegende() {
  const rahmen = $('#legende'), l = rahmen.querySelector('.legendeinhalt'); l.replaceChildren();
  // Die Jagd hat ihre eigene Legende unter den Schaltern „Ansitz“ und „Sonstiges“
  rahmen.hidden = S.ansicht === 'jagd';
  // Flugzeug unter der Legende: nur in der Kitzsuche und nur für Drohnenpiloten
  $('#flugknopf').hidden = !(S.ansicht === 'kitz' && S.piloten && S.piloten.has(api.meineId()));
  if (rahmen.hidden) return;
  const punkt = (farbe, text) => el('span', {}, el('i', { class: 'sw', style: `background:${farbe}` }), text);
  // Eine Spalte je Bogen: links Westen, rechts Osten; unter dem Bogen seine Teams
  const bogenzeile = el('div', { class: 'bogenzeile' });
  for (const b of boegenGeordnet()) {
    const kopf = punkt(b.farbe, S.boegen.length === 1 ? 'Reviergrenze' : b.name); kopf.classList.add('bogenname');
    const spalte = el('div', { class: 'gruppe bogen' }, kopf);
    if (S.ansicht === 'kitz') for (const t of teamsVon(b.id).length > 1 ? teamsVon(b.id) : []) { const z = punkt(t.farbe, t.name); z.classList.add('teamname'); spalte.append(z); }
    (S.ansicht === 'jagd' ? bogenzeile : l).append(spalte);
  }
  kitz.legende(l);
}

function zeichneBericht() { bericht.zeichne($('#kitzbereich')); }

function zeichnePanel() {
  $('#kleiste').replaceChildren();   // füllt nur die Kitzsuche wieder
  // Beim Zeichnen bzw. Setzen bleibt nur die Karte mit einer Knopfzeile
  document.body.classList.toggle('zeichnet', zeichner.aktiv());
  document.body.classList.remove('setzt');
  if (!zeichner.aktiv()) kartenhinweis(null);
  if (zeichner.aktiv()) { const z = $('#panel'); z.replaceChildren(); z.classList.remove('zu', 'setz', 'feld'); return zeichner.zeichnePanel(z); }
  if (S.ansicht === 'jagd' && S.reviere.length) return jagd.zeichnePanel();
  const p = $('#panel'), gescrollt = p.scrollTop;
  p.replaceChildren(); p.classList.remove('zu', 'setz', 'feld'); p.style.maxHeight = '';
  queueMicrotask(() => { p.scrollTop = gescrollt; });
  const rollen = rollenText();
  if (!S.reviere.length) {
    p.append(el('p', { class: 'leer' }, 'Dein Konto gehört noch zu keinem Revier. Bitte den Admin des Reviers, dich zuzuordnen.'));
    return;
  }
  if (S.kitzGesperrt) { p.append(el('p', {}, el('b', {}, 'Gesperrt.'), ' Der Revieradmin kann unter „Revier verwalten → Abrechnung“ bestellen.')); return; }
  kitz.zeichnePanel(p);
  const chef = adminModus() || bogenAdminVon();
  if (!S.boegen.length) p.append(el('p', { class: 'leer' }, 'Lege zuerst die Revierbögen an: Benutzer-Symbol oben rechts → Revier verwalten.'));
  else if (!S.feldstuecke.length) p.append(el('p', { class: 'leer' }, revier()?.bundesland === 'BW' ? 'Noch keine Feldstücke. Bitte einzeichnen.' : 'Noch keine Feldstücke. Sie kommen mit dem iBALIS-Import oder werden eingezeichnet.'));
  // Einzeichnen und iBALIS-Import stehen im Bereich „Flächen“, ohne gewählte Fläche
  const ziel = p.querySelector(':scope > .flaechentab');
  if (chef && S.boegen.length && ziel) {
    const neu = el('button', { class: 'btn', type: 'button' }, '✏ Fläche einzeichnen');
    neu.addEventListener('click', () => flaechen.neu());
    ziel.append(el('div', { class: 'tool' }, neu));
    ziel.append(revier()?.bundesland === 'BW' ? el('p', { class: 'leer' }, 'FIONA-Import (ZIP) folgt.') : importFeld());
  } else if (!chef && ziel && adminZeile()) p.append(el('p', { class: 'leer' }, 'Flächen pflegen: oben rechts „Revieradmin“ einschalten.'));
}

// Das Import-Feld bleibt beim Neuzeichnen erhalten (gewählte Datei, Meldung)
let importElement = null, importRevier = null;
function importFeld() {
  if (importRevier !== S.revierId) {
    importRevier = S.revierId;
    importElement = importKasten({ el, S, nurBogen: () => (adminModus() ? null : bogenAdminVon()), fertig: async () => { await ladeRevier(); zeichneAlles(); } });
  }
  return importElement;
}

function zeichneListen() {
  $('#jzbereich').hidden = S.ansicht !== 'jagdzeiten';
  if (S.ansicht === 'jagdzeiten') jagdzeiten.zeichne($('#jzbereich'), { ort: reviermitte(), pflege: adminModus(), zurueck: () => wechsleAnsicht('jagd') });
  else delete $('#jzbereich').dataset.bereit;
  zeichneAufgabe();
  const k = S.ansicht === 'kitz' && !S.kitzGesperrt && !!revier() && S.feldstuecke.length > 0;
  $('#kitzbereich').hidden = !k;
  if (k) {
    zeichneBericht();
    // Planer-Nummern kommen einmalig nach, dann die Nachrichten neu aufbauen
    bericht.ladeKontakte().then(neu => { if (neu && S.ansicht === 'kitz') zeichneBericht(); });
  }
}

// Belegung, Meine, Strecke, Kasse und UVV erscheinen als Fenster mit ✕ über der Karte (Auftraggeber)
function zeichneAufgabe() {
  const jagdda = S.ansicht === 'jagd' && S.reviere.length > 0;
  const reiter = jagdda ? jagd.menueStand().reiter : 'karte';
  const art = S.fenster || (reiter !== 'karte' ? reiter : null);
  const d = $('#aufgabe');
  $('#kassebereich').hidden = art !== 'kasse';
  if (art === 'kasse') kasse.zeichne($('#kassebereich'));
  $('#uvvbereich').hidden = art !== 'uvv';
  if (art === 'uvv') uvv.zeichne($('#uvvbereich'));
  $('#jagdbereich').hidden = !jagdda || !!S.fenster || !art;
  if (jagdda) jagd.zeichneListen();
  // Die Strecke bleibt gleich groß, sonst wandert das Fenster beim Filtern
  d.classList.toggle('voll', art === 'strecke');
  if (art && !d.open) { d.showModal(); d.scrollTop = 0; }
  else if (!art && d.open) d.close();
}
async function oeffneAufgabe(name) {
  if (verfuegbareAnsichten().jagd && S.ansicht !== 'jagd') await wechsleAnsicht('jagd');
  S.fenster = name; jagd.waehle('karte');
  await (name === 'kasse' ? kasse : uvv).laden().catch(e => zeigeHinweis(e.message));
  zeichneAlles();
}

// Aus der Nachricht „Abschuss gemeldet“ direkt in die Streckenliste
async function zeigeStrecke() {
  if (!verfuegbareAnsichten().jagd) return;
  S.fenster = null; jagd.waehle('strecke');
  if (S.ansicht !== 'jagd') await wechsleAnsicht('jagd'); else { await jagd.laden(); zeichneAlles(); }
}

function zeichneAlles() {
  zeichneKopf();
  if (S.ansicht !== 'jagdzeiten') { zeichneKarte(); zeichneLegende(); zeichnePanel(); }
  zeichneListen();
  assistent?.zeichne();
}

// Wechsel zwischen Kitzsuche und Jagd
async function wechsleAnsicht(neu) {
  if (neu === S.ansicht && karte) return;
  zeichner.ende();
  if (S.ansicht === 'jagd' && karte) jagd.deaktivieren();
  S.ansicht = neu; S.fenster = null;
  try { localStorage.setItem('hegewerk.ansicht', neu); } catch { /* egal */ }
  if (neu === 'jagd') { await Promise.all([jagd.laden(), ladeZeichen()]); if (karte) jagd.aktivieren(); }
  else if (neu === 'jagdzeiten') await jagdzeiten.laden().catch(e => zeigeHinweis(e.message));
  else await kitz.laden();
  zeichneAlles();
}

function zeigeHinweis(text) {
  // Ist ein Fenster offen, muss die Meldung dort stehen, sonst läge sie dahinter
  for (const h of [$('#hinweis'), $('#fhinweis')]) { h.textContent = text || ''; h.hidden = !text; }
}

/* ---------- Bedienung ---------- */
for (const t of document.querySelectorAll('.tab[data-ansicht]')) t.addEventListener('click', async () => {
  navToggle(false); zeigeHinweis('');
  const ziel = t.dataset.ansicht;
  if (ziel === 'kasse' || ziel === 'uvv') return oeffneAufgabe(ziel);
  S.fenster = null;
  if (!t.dataset.jreiter) return wechsleAnsicht(ziel);
  jagd.waehle(t.dataset.jreiter);
  if (S.ansicht !== 'jagd') await wechsleAnsicht('jagd'); else zeichneAlles();
  $('#aufgabe').scrollTop = 0;
});
// Erster Tipp auf „Jagd“ führt zur Jagdkarte; erst in der Jagd klappt ein weiterer Tipp die Unterpunkte auf
$('#jagdgruppe').addEventListener('click', async () => {
  if (verfuegbareAnsichten().jagd && S.ansicht !== 'jagd') {
    navToggle(false); zeigeHinweis(''); S.fenster = null; jagd.waehle('karte');
    return wechsleAnsicht('jagd');
  }
  gruppeOffen('jagd', $('#jagdmenue').hidden);
});
$('#reviergruppe').addEventListener('click', () => gruppeOffen('revier', $('#reviermenue').hidden));
$('#aufgabezu').addEventListener('click', () => $('#aufgabe').close());
$('#aufgabe').addEventListener('close', () => {
  if ($('#aufgabe').open || (!S.fenster && (S.ansicht !== 'jagd' || jagd.menueStand().reiter === 'karte'))) return;
  S.fenster = null; jagd.waehle('karte'); zeigeHinweis(''); zeichneAlles();
});

async function wechsleRevier(id) {
  zeichner.ende();
  S.revierId = id; localStorage.setItem('hegewerk.revier', S.revierId);
  passeKarteAn = true;
  await ladeRevier(); kitz.zuruecksetzen(); await ansichtLaden(); zeichneAlles();
}
$('#revier').addEventListener('change', ev => wechsleRevier(Number(ev.target.value)));

// Anderer Revierbogen: die Rechte wechseln mit, daher alles neu laden
$('#adminmodus').addEventListener('change', async ev => {
  zeichner.ende();
  try {
    await api.aufrufen('admin_modus_setzen', { p_revier: S.revierId, p_an: ev.target.checked });
    S.admins = await api.abfragen('revier_admins', `benutzer_id=eq.${api.meineId()}&select=*`);
    zeigeHinweis('');
  } catch (e) { zeigeHinweis(e.message); }
  const v = verfuegbareAnsichten();
  if (!v[S.ansicht] && (v.kitz || v.jagd)) { await wechsleAnsicht(v.kitz ? 'kitz' : 'jagd'); return; }
  await ansichtLaden();
  zeichneAlles();
});

async function datumGeaendert(neu) {
  if (!neu) return;
  S.datum = neu;
  await ansichtLaden();
  zeichneAlles();
}
$('#datum').addEventListener('change', ev => datumGeaendert(ev.target.value));

// Neuer Tag bei offener App: wer auf „heute“ stand, springt mit; ein selbst gewähltes Datum bleibt
let gemerkterTag = heute();
function tagPruefen() {
  const neu = heute();
  if (neu === gemerkterTag || document.hidden) return;
  const stand = S.datum === gemerkterTag;
  gemerkterTag = neu;
  if (stand && !$('#app').hidden && api.eingeloggt()) datumGeaendert(neu).catch(e => zeigeHinweis(e.message));
}
setInterval(tagPruefen, 60000);
document.addEventListener('visibilitychange', tagPruefen);

// Ausgegraute Punkte führen zur Erklärung statt zur Ansicht
$('.navmenu').addEventListener('click', ev => {
  if (!ev.target.closest('.gesperrt')) return;
  ev.stopPropagation(); navToggle(false);
  if (S.jagdGesperrt) zeigeGesperrt();
  else hinweis('Für die Jagd brauchst du eine Jagd-Rolle. Die vergibt dein Revieradmin.');
}, true);

// Burger-Menü (Ansichten)
const navToggle = auf => { if (auf) { gruppeOffen('jagd', !S.fenster && (S.ansicht === 'jagd' || S.ansicht === 'jagdzeiten')); gruppeOffen('revier', !!S.fenster); } $('#navbox').hidden = !auf; $('#navknopf').setAttribute('aria-expanded', String(auf)); };
$('#navknopf').addEventListener('click', () => navToggle($('#navbox').hidden));
document.addEventListener('click', ev => { if (!ev.target.closest('.navmenu')) navToggle(false); });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') navToggle(false); });

// Benutzermenü (Profil, Rollen, Abmelden)
const usrToggle = auf => { $('#usrbox').hidden = !auf; $('#usrknopf').setAttribute('aria-expanded', String(auf)); };
$('#usrknopf').addEventListener('click', ev => { ev.stopPropagation(); usrToggle($('#usrbox').hidden); });
document.addEventListener('click', ev => { if (!ev.target.closest('.usermenu')) usrToggle(false); });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') usrToggle(false); });

// Ohne Netz zeigt die App den zuletzt geladenen Stand; ändern lässt sich dann nichts
let standHinweis = false;
window.addEventListener('hp-stand', ev => {
  standHinweis = true;
  zeigeHinweis(`Kein Netz – Stand von ${new Date(ev.detail).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} Uhr. Kitzsuche und Abschüsse werden gemerkt, anderes geht erst mit Netz.`);
});
window.addEventListener('hp-netz', () => { if (standHinweis) { standHinweis = false; zeigeHinweis(''); } });
window.addEventListener('offline', () => zeigeHinweis('Kein Netz – du siehst den zuletzt geladenen Stand.'));
window.addEventListener('online', () => zeigeHinweis(''));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

const jagd = erzeugeJagd({ einrichtungWeiter: () => assistent?.weiterAus(2), menue: stand => zeigeMenue(stand),
  S, el, karte: () => karte, meineRolle, rolleIn, bogenIds, adminBogenIds, adminModus, bogenAdminVon, bogenName, boegenGeordnet, rollenText,
  hinweis: zeigeHinweis, neuZeichnen: zeichneAlles, datumSetzen: datumGeaendert, heute,
});

const zeichner = erzeugeZeichner({ el, karte: () => karte, neuZeichnen: () => zeichneAlles() });
const flaechen = erzeugeFlaechen({ S, el, zeichner, adminModus, adminBogenIds, fertig: async () => { await ladeRevier(); zeichneAlles(); } });
const scheine = erzeugeScheine({ S, el, adminModus, bogenAdminVon, bogenName, jetzigerBogen, heute });
const verwaltung = erzeugeVerwaltung({
  S, el, adminModus, bogenName, jetzigerBogen, revierName: () => (revier() || {}).name || '', zeichner, flaechen, scheine, waehleBogen,
  einrichtungen: {
    darf: () => !S.jagdGesperrt && jagd.darfAnlegen(),
    neu: async () => { if (S.ansicht !== 'jagd' || S.fenster) await wechsleAnsicht('jagd'); jagd.anlegen(); zeichneAlles(); },
    geloeschte: () => jagd.geloeschte(),
    zeigeWeg: async id => { if (S.ansicht !== 'jagd' || S.fenster) await wechsleAnsicht('jagd'); jagd.zeigeWeg(id); },
  },
  karteZeigen: () => { if (S.ansicht !== 'kitz') wechsleAnsicht('kitz'); },
  neuLaden: async (karteNeu) => { await ladeMeins(); await ladeRevier(); if (S.ansicht === 'jagd') await Promise.all([jagd.laden(), ladeZeichen()]); else await ladeEinsaetze(); if (karteNeu) passeKarteAn = true; zeichneAlles(); },
});
$('#verwaltenknopf').addEventListener('click', () => { usrToggle(false); verwaltung.oeffnen(); });
// Führt den neuen Revieradmin durch die Einrichtung (wird nach kitz und jagd angelegt)
let assistent = null;
const kitz = erzeugeKitz({
  S, el, heute, zeichner, datumSetzen: datumGeaendert, flaechen, karte: () => karte, ladeRevier, meineRolle, rolleIn, bogenIds, adminModus, bogenName, teamsVon, teamName, boegenMitTeams: () => bogenIds('kitz').concat(adminModus() ? S.boegen.map(b => b.id) : []).some(id => teamsVon(id).length > 1), hinweis: zeigeHinweis, neuZeichnen: zeichneAlles,
  uebersicht: () => bericht.uebersicht(),
});
assistent = erzeugeAssistent({ S, el, revier: () => S.reviere.find(r => r.id === S.revierId), verwaltung, zeichner, wechsleAnsicht, jagd, kitz, neuZeichnen: () => zeichneAlles() });
const feedback = erzeugeFeedback({ S, el, ansichtName: () => (S.ansicht === 'jagd' ? 'Jagd' : 'Kitzsuche') });
$('#feedbackknopf').addEventListener('click', () => { usrToggle(false); feedback.oeffnen(); });
const kasse = erzeugeKasse({ S, el, adminModus, adminBogenIds, bogenName });
const ansichtLaden = () => ({ jagd, jagdzeiten }[S.ansicht] || kitz).laden();
const uvv = erzeugeUvv({ S, el, adminModus, adminBogenIds, bogenIds, bogenName, heute, hinweis: zeigeHinweis, neuZeichnen: zeichneAlles });
const statistik = erzeugeStatistik({ S, el, adminModus, adminBogenIds, bogenName });
$('#infoknopf').addEventListener('click', () => { navToggle(false); zeigeInfo(el, { ...verfuegbareAnsichten(), meldungen: true, start: !!(adminZeile() || bogenAdminVon()) }, S.ansicht); });
$('#begehungsknopf').addEventListener('click', () => { usrToggle(false); scheine.oeffnen('begehung'); });
$('#jagdscheinknopf').addEventListener('click', () => { usrToggle(false); scheine.oeffnen('jagdschein'); });
$('#statistikknopf').addEventListener('click', () => { usrToggle(false); statistik.oeffnen(); });
const bericht = erzeugeBericht({ S, el, kitz, meineRolle, rolleIn, adminModus, bogenName, teamsVon });
const arbeit = erzeugeArbeit({ S, el, bogenName, bogenIds, heute, neuZeichnen: () => zeichneAlles(), zaehlerNeu: () => zeigeMenue(jagd.menueStand()) });
// Solange ein Fenster offen ist, zählt nicht, was darunter angetippt war
angetippt = () => (document.querySelector('dialog[open]:not(#aufgabe)') ? null
  : S.ansicht === 'jagd' ? jagd.gewaehlterBogen() : S.ansicht === 'kitz' ? kitz.gewaehlterBogen() : null);
const mehrere = () => meineBogenIds().length > 1;
api.setzeHandlungsBogen(() => (mehrere() ? geltenderBogen() : null), () => (mehrere() ? jetzigerBogen() : null));
// Zeichen auf der Jagdkarte neben den Einrichtungen: Arbeitseinsätze und Treffpunkte mit Jagdgästen
const treffen = erzeugeTreffen({ S, el });
const ladeZeichen = () => Promise.all([arbeit.ladeKarte(), treffen.laden()]);
const zeigeZeichen = () => { arbeit.zeigeKarte(karte, S.ansicht === 'jagd'); treffen.zeigeKarte(karte, S.ansicht === 'jagd'); };
document.addEventListener('treffen-neu', async () => { await treffen.laden(); if (karte) zeigeZeichen(); });
$('#arbeitknopf').addEventListener('click', () => { navToggle(false); arbeit.oeffnen(); });
// Meldungen: für alle mit einer Rolle im Revier, auch ohne Jagd oder Kitzsuche im selben Bogen
const meldungen = erzeugeMeldungen({ S, el, bogenName, adminModus, istBogenAdmin: id => !!istBogenAdmin(id), karte: () => karte,
  boegen: () => (adminModus() ? S.boegen.map(b => b.id) : meineBogenIds()),
  fensterZu: () => { const a = $('#aufgabe'); if (a.open) a.close(); },
  zaehlerNeu: () => zeigeMenue(jagd.menueStand()) });
$('#meldknopf').addEventListener('click', () => { navToggle(false); meldungen.oeffnen(); });
setInterval(() => { if (!document.hidden && !$('#app').hidden && api.eingeloggt()) meldungen.laden(); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !$('#app').hidden && api.eingeloggt()) meldungen.laden(); });

// Benachrichtigungen je Gerät ein- oder ausschalten
async function zeigePush() {
  const b = $('#pushknopf'), v = verfuegbareAnsichten();
  b.hidden = !(v.kitz || v.jagd) || !(push.moeglich() || push.erstInstallieren());
  const an = await push.an().catch(() => false);
  b.setAttribute('aria-pressed', String(an));
  b.title = an ? 'Benachrichtigungen sind an' : 'Benachrichtigungen sind aus';
}
$('#pushknopf').addEventListener('click', async () => {
  if (push.erstInstallieren()) return hinweis('Auf dem iPhone oder iPad zuerst die App installieren („App installieren“), dann hier einschalten.');
  try {
    const an = await push.an();
    push.merkeEntscheidung(api.meineId());
    if (an) await push.ausschalten(); else await push.einschalten();
    push.merkeWunsch(api.meineId(), !an);
    await zeigePush();
    if (an) await push.hinweisWennAus(api.meineId());
    else { await push.hinweisWennAus(api.meineId()); await hinweis('Benachrichtigungen eingeschaltet.'); }
  } catch (e) { await hinweis(e.message); zeigePush(); }
});
document.addEventListener('pushstand', zeigePush);
// Was andere planen oder zuteilen, erscheint nach wenigen Sekunden
setInterval(async () => {
  if (S.ansicht !== 'kitz' || zeichner.aktiv() || document.hidden || $('#app').hidden || !api.eingeloggt()) return;
  if (await kitz.laden()) zeichneAlles();
}, 10000);

// Handy: das untere Fenster ist nur da, solange die Karte im Bild ist
document.body.classList.add('karte-sichtbar');
new IntersectionObserver(es => document.body.classList.toggle('karte-sichtbar', es[0].isIntersecting), { threshold: 0.3 })
  .observe(document.querySelector('.kartenbox'));

// Handy: Wischt man auf dem unteren Fenster und dort ist nichts (mehr) zu scrollen, scrollt der Bereich
// dahinter. So kommt man zu Tagesübersicht und Nachrichten, ohne dass die Kopfzeile mitwandert.
let wischY = null;
$('#panel').addEventListener('touchstart', ev => { wischY = ev.touches.length === 1 ? ev.touches[0].clientY : null; }, { passive: true });
$('#panel').addEventListener('touchmove', ev => {
  const p = ev.currentTarget;
  if (wischY === null || getComputedStyle(p).position !== 'fixed') return;
  const y = ev.touches[0].clientY, weg = wischY - y;
  // Zugeklapptes Fenster: Hochwischen öffnet es, gescrollt wird erst im geöffneten
  if (p.classList.contains('zu')) {
    if (ev.cancelable) ev.preventDefault();
    if (weg > 12) { wischY = null; p.querySelector('.griff')?.click(); }
    return;
  }
  wischY = y;
  const amEnde = weg > 0 ? p.scrollTop + p.clientHeight >= p.scrollHeight - 1 : p.scrollTop <= 0;
  if (!amEnde) return;
  if (ev.cancelable) ev.preventDefault();
  // In der Kitzsuche bleibt die Karte dahinter stehen
  if (!document.body.classList.contains('kitzansicht')) $('#rollbereich').scrollTop += weg;
}, { passive: false });

// „Weitere Funktionen“ klappt unterhalb auf: am Handy gleich dorthin scrollen, sonst sieht es aus, als passiere nichts
$('#panel').addEventListener('click', ev => {
  const s = ev.target.closest('details.mehr > summary'), p = ev.currentTarget;
  if (!s || s.parentElement.open || getComputedStyle(p).position !== 'fixed') return;
  setTimeout(() => { p.scrollTop += s.getBoundingClientRect().top - p.getBoundingClientRect().top - 48; }, 50);
});

// Handy, Kitzsuche: Karte und Zoom-Angaben enden über dem zugeklappten Fenster
new ResizeObserver(() => {
  const p = $('#panel');
  // darunter schwebt die Leiste Mahd/Teams/Flächen
  if (p.classList.contains('zu')) document.documentElement.style.setProperty('--blatt', (p.offsetHeight ? p.offsetHeight + 102 : 94) + 'px');
}).observe($('#panel'));
new ResizeObserver(() => { if (karte) karte.invalidateSize(); }).observe($('#karte'));

// Zugeklappt öffnet ein Tipp irgendwo auf das Fenster (außer auf einen Knopf oder ein Feld)
$('#panel').addEventListener('click', ev => {
  const p = ev.currentTarget;
  if (p.classList.contains('zu') && !ev.target.closest('button,input,select,a,label,summary')) p.querySelector('.griff')?.click();
});

mondKnopf($('#mondknopf'));

/* ---------- Start ---------- */
// Hinweis beim Öffnen, wenn die Jagd nach einer Kündigung gesperrt ist
const monatDavor = d => { const x = new Date(d + 'T12:00:00Z'); x.setUTCMonth(x.getUTCMonth() - 1); return x.toISOString().slice(0, 10); };
function zeigeGesperrt() {
  const dlg = el('dialog', { class: 'feedback', 'aria-label': 'Jagd gesperrt' });
  dlg.addEventListener('close', () => dlg.remove());
  const zu = el('button', { class: 'btn zux', type: 'button', 'aria-label': 'Schließen' }, '✕');
  zu.addEventListener('click', () => dlg.close());
  if (document.querySelector('dialog.abgelaufen[open]')) return dlg.remove();
  dlg.classList.add('abgelaufen');
  const z = S.zugang || {}, tag = d => new Date(d + 'T12:00:00').toLocaleDateString('de-DE');
  const wecken = !S.zahlsperre && z.loesch_ab && heute() >= monatDavor(z.loesch_ab);
  const titel = S.zahlsperre ? 'Gesperrt' : wecken ? 'Abo wieder aufwecken?' : 'Abo ausgelaufen';
  const was = S.kitzGesperrt ? 'Jagd und Kitzsuche sind gesperrt.'
    : S.zahlsperre ? 'Jagd, Kasse und UVV sind gesperrt, die Kitzsuche läuft in der Mähzeit weiter.'
      : `Die Jagd ist gesperrt, die Kitzsuche läuft noch bis ${tag(z.bis)}.`;
  dlg.append(el('div', { class: 'vkopf' }, el('h3', {}, titel), zu),
    el('p', {}, (S.zahlsperre ? 'Eine Rechnung ist noch offen. ' : `${z.bestellt ? 'Die Bestellung wurde gekündigt und endete' : 'Das Probeabo endete ohne Bestellung'} am ${tag(z.ende)}. `) + was),
    ...(S.zahlsperre ? [] : [el('p', {}, el('b', {}, wecken ? `Andernfalls werden die Daten ab dem ${tag(z.loesch_ab)} gelöscht.`
      : `Vor dem ${tag(z.loesch_ab)} kann das Abo wieder aufgeweckt oder die Daten gesichert werden, ab dann werden sie gelöscht.`))]),
    el('p', { class: 'leer' }, S.zahlsperre ? 'Nach Zahlungseingang wird wieder freigeschaltet. Der Revieradmin kann die Daten weiterhin exportieren.'
      : 'Beides macht der Revieradmin unter „Revier verwalten → Abrechnung“.'));
  document.body.append(dlg);
  dlg.showModal();
}

// Erinnerung an den Betreiber: Rechnungen zu stellen oder Zahlungen überfällig
async function betreiberErinnern() {
  const [stellen, zahlungen, anfragen, alle] = await Promise.all(['rechnungen_offen', 'zahlungen_offen', 'einrichtung_anfragen_liste', 'reviere_uebersicht'].map(f => api.aufrufen(f).catch(() => [])));
  const proben = alle.filter(r => r.probe_verdacht_zu && !r.probe_geprueft_am && !r.kostenlos);
  const spaet = zahlungen.filter(z => z.faellig < heute()).length;
  if ((!stellen.length && !spaet && !anfragen.length && !proben.length) || document.querySelector('dialog.offenes')) return;
  const dlg = el('dialog', { class: 'feedback offenes', 'aria-label': 'Offen' });
  dlg.addEventListener('close', () => dlg.remove());
  const zu = el('button', { class: 'btn zux', type: 'button', 'aria-label': 'Schließen' }, '✕');
  zu.addEventListener('click', () => dlg.close());
  dlg.append(el('div', { class: 'vkopf' }, el('h3', {}, 'Offen'), zu),
    // Bitten um Einrichtung erscheinen bei jedem Öffnen, bis sie in der Verwaltung erledigt sind
    ...anfragen.map(a => el('p', {}, el('b', {}, 'Bitte um Einrichtung: '), `${a.revier} (${a.name})`)),
    ...proben.map(r => el('p', {}, el('b', {}, 'Probeabo prüfen: '), `${r.name}, gleiches Gebiet wie ${r.probe_verdacht_zu}`)),
    ...(stellen.length ? [el('p', {}, `${stellen.length === 1 ? 'Eine Rechnung ist' : `${stellen.length} Rechnungen sind`} zu erstellen: ${[...new Set(stellen.map(r => r.revier))].join(', ')}.`)] : []),
    ...(spaet ? [el('p', {}, `${spaet === 1 ? 'Eine Zahlung ist' : `${spaet} Zahlungen sind`} überfällig.`)] : []),
    el('div', { class: 'acts' }, el('a', { class: 'btn pri', href: 'verwaltung.html' }, 'Zur Verwaltung')));
  document.body.append(dlg);
  dlg.showModal();
}

// Daten holen und zeichnen. Beim ersten Durchgang kommen sie aus dem Gerät (sofort sichtbar), beim zweiten vom Server.
// Rückgabe false: nur Landwirt, die Seite wird gewechselt.
async function ladeStand(erster) {
  // Gleich mitfragen, nicht erst nach den Revierdaten: das spart eine Wartezeit beim Anmelden
  let landwirt = api.aufrufen('landwirt_reviere').catch(() => []);
  try {
    await ladeMeins(); await ladeRevier();
  } catch (e) {
    if (e.status === 401 || !api.eingeloggt()) { zeigeAnmeldung(); throw e; }
    zeigeHinweis(e.message);
  }
  // Ohne Revier nie dem gemerkten Stand trauen: Es kann gerade erst angelegt oder beigetreten worden sein
  if (erster && !S.reviere.length) {
    api.sofortAusSpeicher(false);
    await ladeMeins().then(ladeRevier).catch(() => {});
  }
  // Landwirt-Zugang (ohne SQL-Skript 15 gibt es ihn nicht). Wer nur Landwirt ist, bekommt seine eigene Ansicht.
  if (erster && !S.reviere.length) landwirt = api.aufrufen('landwirt_reviere').catch(() => []);
  const alsLandwirt = await landwirt;
  if (alsLandwirt.length && !S.reviere.length) { location.replace('landwirt.html'); return false; }
  // Eingeladen, aber noch nicht beigetreten (etwa die Seite nach der Bestätigungsmail geschlossen): noch einmal anbieten
  if (erster && !S.reviere.length && api.meineEinladung()) {
    const [offen] = await api.anonym('einladung_info', { p_code: api.meineEinladung() }).catch(() => []);
    if (offen) { zeigeEinladung(el, api.meineEinladung(), starten); return false; }
  }
  // Angemeldet, aber noch ohne Revier (etwa nach der Bestätigungsmail auf einem anderen Gerät)
  if (erster && !S.reviere.length && !S.benutzer.ist_betreiber && await api.anonym('selbstanmeldung_offen').catch(() => false)) {
    zeigeNeuesRevier(el, starten); return false;
  }
  $('#landwirtlink').hidden = !alsLandwirt.length;
  $('#anmeldung').hidden = true; $('#app').hidden = false;
  if (erster) {
    passeKarteAn = true;
    // Einladung zum Mähtag aus WhatsApp: Tag, Bogen und Kitzsuche einstellen
    const einsatz = einsatzAusLink();
    kartenStand = !einsatz;
    if (einsatz) {
      history.replaceState(null, '', location.pathname + location.search);
      S.datum = einsatz.datum; S.ansicht = 'kitz'; kitz.oeffne(einsatz.boxen ? 'mahd' : 'teams');
    }
  }
  zeichneAlles();
  if (S.ansicht === 'jagd') { await Promise.all([jagd.laden(), ladeZeichen()]); if (erster) jagd.aktivieren(); } else await Promise.all([ansichtLaden(), ladeEinsaetze()]);
  meldungen.laden();   // nebenher, der Start wartet nicht darauf
  zeichneAlles();
  return true;
}
async function start() {
  const vorher = api.speicherTreffer();
  api.sofortAusSpeicher(true);
  try { if (!await ladeStand(true)) return; } finally { api.sofortAusSpeicher(false); }
  // Kam etwas aus dem Gerät, jetzt mit dem Stand vom Server auffrischen
  if (api.speicherTreffer() !== vorher && !await ladeStand(false)) return;
  // Erst die Zustimmung, dann die Meldungen. Der Betreiber schließt keinen Vertrag mit sich selbst.
  await recht.pruefe(S.benutzer.ist_betreiber ? [] : S.admins.map(a => ({ id: a.revier_id, name: (S.reviere.find(r => r.id === a.revier_id) || {}).name || 'Revier' })));
  await willkommen(api.meineId());
  if (verfuegbareAnsichten().kitz || verfuegbareAnsichten().jagd) push.einmalFragen(api.meineId()).catch(() => {});
  pruefeAntraege();
  await uebergabeFragen(el);
  // Hinweis vor Kostenbeginn: nur an den Revieradmin, denn er bezahlt
  if (!S.benutzer.ist_betreiber && S.admins.some(a => a.revier_id === S.revierId)) {
    await recht.verlaengerungHinweis({ id: S.revierId }, S.zugang, heute());
    await recht.probeHinweis({ id: S.revierId, name: (S.reviere.find(r => r.id === S.revierId) || {}).name || 'Revier' });
    await recht.kostenhinweis({ id: S.revierId, name: (S.reviere.find(r => r.id === S.revierId) || {}).name || 'Revier' }, S.abo, heute());
  }
  if (S.benutzer.ist_betreiber) {
    betreiberErinnern();
    // Die installierte App bleibt oft offen: beim Zurückkehren erneut nachsehen
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && api.eingeloggt() && !document.querySelector('dialog[open]')) betreiberErinnern(); });
  }
  if (S.jagdGesperrt) zeigeGesperrt();
  else uvv.erinnern(() => oeffneAufgabe('uvv'));
  if (!S.jagdGesperrt) scheine.erinnern();
  await speicherMelden();
  push.auffrischen(api.meineId()).catch(() => {}).then(zeigePush)
    .then(() => (verfuegbareAnsichten().kitz || verfuegbareAnsichten().jagd) && push.hinweisWennAus(api.meineId())).catch(() => {});
  // Link aus der WhatsApp-Einladung zum Arbeitseinsatz
  const nachricht = await push.holeNachricht().catch(() => null);
  // Mit einer angetippten Nachricht zuerst diese zeigen, die Einsätze öffnet dann „Ansehen“
  if (arbeitAusLink()) { history.replaceState(null, '', location.pathname); if (!nachricht && verfuegbareAnsichten().jagd) arbeit.oeffnen(); }
  if (location.hash === '#meldungen') { history.replaceState(null, '', location.pathname); if (!nachricht) meldungen.oeffnen(); }
  if (location.hash === '#strecke') { history.replaceState(null, '', location.pathname); if (!nachricht) zeigeStrecke(); }
  if (location.hash === '#feedback') { history.replaceState(null, '', location.pathname); if (!nachricht) feedback.oeffnen(); }
  if (nachricht) push.zeigeNachricht(nachricht, nachrichtAnsehen);
  if (verfuegbareAnsichten().jagd) {
    jagdzeiten.meldeTermine();
    // Die installierte App bleibt oft offen: beim Zurückkehren erneut nachsehen
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && api.eingeloggt() && !document.querySelector('dialog[open]')) jagdzeiten.meldeTermine(); });
  }
  if (verfuegbareAnsichten().kitz) {
    const danke = () => dank.melde({ revierId: S.revierId, bogenId: jetzigerBogen(), bogenName: bogenName(jetzigerBogen()), heute: heute() });
    danke();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && api.eingeloggt() && !document.querySelector('dialog[open]')) danke(); });
  }
  if (adminModus()) jagdzeiten.erinnern(() => wechsleAnsicht('jagdzeiten'));
}

// Der Fotospeicher wird eng: Der Revieradmin erfährt, dass eine Erweiterung Geld kostet
async function speicherMelden() {
  if (!S.admins.some(a => a.revier_id === S.revierId)) return;
  const s = (await api.aufrufen('speicher_stand', { p_revier: S.revierId }).catch(() => []))[0];
  if (!abr.fastVoll(s)) return;
  const name = (S.reviere.find(r => r.id === S.revierId) || {}).name || 'Revier';
  const kosten = s.kostenlos ? '' : ` Weitere ${abr.ZUSATZ.mb} MB kosten ${abr.euro(abr.ZUSATZ.cent)} € im Jahr.`;
  if (await frage(`Der Fotospeicher für „${name}“ ist zu ${Math.min(100, Math.round(s.bytes / s.grenze * 100))} % belegt.${kosten}`, 'Speicher ansehen')) verwaltung.oeffnen('abrechnung');
}
function nachrichtAnsehen(ziel) {
  if (ziel === '#feedback') return feedback.oeffnen();
  if (ziel === '#meldungen') return meldungen.oeffnen();
  if (ziel === '#strecke') return zeigeStrecke();
  if (arbeitAusLink(ziel)) { if (verfuegbareAnsichten().jagd) arbeit.oeffnen(); } else location.hash = ziel;
}
// Die App war schon offen: angetippte Nachricht sofort zeigen (auch beim Zurückkehren)
async function pruefeAntraege() {
  if ($('#app').hidden || !api.eingeloggt() || S.jagdGesperrt || !(adminModus() || bogenAdminVon())) return;
  await jagd.ladeAntraege();
  zeigeMenue(jagd.menueStand());
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pruefeAntraege(); });
async function pruefeNachricht() {
  if ($('#app').hidden || !api.eingeloggt()) return;
  const n = await push.holeNachricht().catch(() => null);
  if (n) push.zeigeNachricht(n, nachrichtAnsehen);
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', ev => { if (ev.data === 'nachricht') pruefeNachricht(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pruefeNachricht(); });

const starten = () => (api.eingeloggt() ? start().catch(() => {}) : zeigeAnmeldung());
vergessenKnopf(el);
const einladen = () => zeigeEinladung(el, codeAusLink(), starten);
// Nach dem Bestätigungslink ist man angemeldet; klappt das nicht, bleibt die Einladung mit „Schon registriert? Anmelden“
if (neuAusLink()) {
  api.sitzungAusLink().catch(() => {}).then(() => {
    history.replaceState(null, '', location.pathname + location.search);
    // Wer schon ein Revier hat, landet ganz normal in der App
    if (api.eingeloggt()) api.abfragen('revier_admins', `benutzer_id=eq.${api.meineId()}&select=revier_id`).catch(() => [])
      .then(x => { if (x.length) { history.replaceState(null, '', location.pathname); starten(); } else zeigeNeuesRevier(el, starten); });
    else zeigeNeuesRevier(el, starten);
  });
} else if (location.search.startsWith('?einladung=') && location.hash && codeAusLink()) {
  api.sitzungAusLink().catch(() => false).then(async bestaetigt => {
    history.replaceState(null, '', location.pathname + location.search);
    // Zugestimmt wurde schon beim Registrieren: ohne zweiten Klick beitreten. Sonst bleibt die Einladungsseite.
    if (bestaetigt) {
      try {
        await api.aufrufen('einladung_einloesen', { p_code: codeAusLink() });
        await recht.zustimmen('nutzung').catch(() => {});
        history.replaceState(null, '', location.pathname);
        return starten();
      } catch { /* die Einladungsseite zeigt den Grund */ }
    }
    einladen();
  });
} else {
  const mailLink = ausMail();
  if (mailLink) zeigeNeuesPasswort(el, mailLink, starten);
  else if (codeAusLink()) einladen(); else starten();
}
// Einladungslink, während die App schon offen ist
window.addEventListener('hashchange', () => { if (codeAusLink() || ausMail() || einsatzAusLink() || arbeitAusLink()) location.reload(); });
