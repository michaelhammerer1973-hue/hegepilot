// hege:werk – Grundgerüst: Anmeldung, Revier laden, Karte mit Luftbild und Revierbögen.
import * as api from './api.js';
import { erzeugeJagd } from './jagd.js';
import { importKasten } from './ibalis.js';

const $ = s => document.querySelector(s);
const el = (tag, attrs = {}, ...kinder) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'style') e.style.cssText = v; else if (k === 'class') e.className = v; else e.setAttribute(k, v);
  }
  for (const c of kinder) e.append(c);
  return e;
};

const pad = n => String(n).padStart(2, '0');
const heute = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const tagPlus = (s, n) => { const [a, b, t] = s.split('-').map(Number); const d = new Date(a, b - 1, t + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

const S = {
  datum: heute(),
  benutzer: null, reviere: [], revierId: null, ansicht: localStorage.getItem('hegewerk.ansicht') === 'jagd' ? 'jagd' : 'kitz',  // zuletzt benutzte Ansicht
  rollen: [], admins: [], boegen: [], teams: [], feldstuecke: [], landwirte: [],
};
let karte = null, kartenEbenen = null, passeKarteAn = true;

/* ---------- Anmeldung ---------- */
function zeigeAnmeldung() { $('#app').hidden = true; $('#anmeldung').hidden = false; $('#passwort').value = ''; }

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

$('#abmelden').addEventListener('click', () => { api.abmelden(); location.reload(); });

/* ---------- Daten laden ---------- */
const revier = () => S.reviere.find(r => r.id === S.revierId);
const meineRolle = bereich => S.rollen.find(r => r.revier_id === S.revierId && r.bereich === bereich);
const adminZeile = () => S.admins.find(a => a.revier_id === S.revierId);
const adminModus = () => !!(adminZeile() && adminZeile().admin_modus);
const bogenName = id => (S.boegen.find(b => b.id === id) || {}).name || '?';
// Bögen von links (Westen) nach rechts (Osten), so wie man die Karte liest
const bogenMitte = b => L.geoJSON(b.geometrie).getBounds().getCenter().lng;
const boegenGeordnet = () => [...S.boegen].sort((a, b) => {
  const x = bogenMitte(a), y = bogenMitte(b);
  return (isNaN(x) || isNaN(y)) ? a.name.localeCompare(b.name, 'de') : x - y;
});
const teamsVon = bogenId => S.teams.filter(t => t.bogen_id === bogenId).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
const teamName = id => (S.teams.find(t => t.id === id) || {}).name || '?';

async function ladeMeins() {
  const id = api.meineId();
  const [benutzer, reviere, rollen, admins] = await Promise.all([
    api.abfragen('benutzer', `id=eq.${id}&select=*`),
    api.abfragen('reviere', 'select=*&order=name'),
    api.abfragen('rollen', `benutzer_id=eq.${id}&select=*`),
    api.abfragen('revier_admins', `benutzer_id=eq.${id}&select=*`),
  ]);
  S.benutzer = benutzer[0] || { name: api.meineEmail() };
  S.reviere = reviere; S.rollen = rollen; S.admins = admins;
  if (!S.reviere.some(r => r.id === S.revierId)) {
    const gemerkt = Number(localStorage.getItem('hegewerk.revier'));
    S.revierId = (S.reviere.find(r => r.id === gemerkt) || S.reviere[0] || {}).id || null;
  }
}

async function ladeRevier() {
  if (!S.revierId) { S.boegen = S.teams = S.feldstuecke = S.landwirte = []; return; }
  const q = `revier_id=eq.${S.revierId}`;
  [S.boegen, S.teams, S.feldstuecke, S.landwirte] = await Promise.all([
    api.abfragen('boegen', `${q}&select=*&order=name`),
    api.abfragen('teams', `${q}&select=*&order=name`),
    api.abfragen('feldstuecke', `${q}&aktiv=eq.true&select=id,bogen_id,fid,nummer,name,ha,geometrie,landwirt_id`),
    api.abfragen('landwirte', `${q}&select=id,name&order=name`),
  ]);
}

/* ---------- Anzeige ---------- */
function verfuegbareAnsichten() {
  const admin = adminModus();
  return { kitz: admin || !!meineRolle('kitz'), jagd: admin || !!meineRolle('jagd') };
}

function rollenText() {
  const t = [];
  if (adminModus()) t.push('Admin-Modus (alle Rechte im Revier)');
  const k = meineRolle('kitz'), j = meineRolle('jagd');
  if (k) t.push('Kitzsuche: ' + (k.rolle === 'team' ? teamName(k.team_id) : 'Planer ' + bogenName(k.bogen_id)));
  if (j) t.push('Jagd: ' + (j.rolle === 'planer' ? 'Planer ' : 'Jäger ') + bogenName(j.bogen_id));
  return t;
}

function zeichneKopf() {
  document.body.classList.toggle('am', adminModus());
  document.body.classList.toggle('jagdansicht', S.ansicht === 'jagd');
  const r = S.reviere.length > 1;
  $('#revierwahl').hidden = !r;
  if (r) {
    const sel = $('#revier'); sel.replaceChildren();
    for (const x of S.reviere) sel.append(el('option', { value: x.id }, x.name));
    sel.value = S.revierId;
  }
  $('#adminwrap').hidden = !adminZeile();
  $('#adminmodus').checked = adminModus();
  $('#usrname').textContent = S.benutzer.name;
  $('#usrrevier').textContent = revier() ? revier().name : '';
  const rt = rollenText(); const ul = $('#usrrollen'); ul.replaceChildren();
  for (const x of rt.length ? rt : ['Noch keine Rolle']) ul.append(el('li', {}, x));

  const v = verfuegbareAnsichten();
  if (!v[S.ansicht]) S.ansicht = v.kitz ? 'kitz' : 'jagd';
  for (const t of document.querySelectorAll('.tab')) {
    t.disabled = !v[t.dataset.ansicht];
    t.setAttribute('aria-pressed', String(t.dataset.ansicht === S.ansicht));
    if (t.dataset.ansicht === S.ansicht) $('#navtitel').textContent = t.textContent;
  }
  // In der Jagd-Ansicht steht das Datum erst bei der Ansitzeinrichtung und über der Belegungstabelle
  $('#datumwahl').hidden = S.ansicht !== 'kitz';
  $('#datumlabel').textContent = 'Mähtag';
  $('#datum').value = S.datum;
}

function zeichneFeldstueck(f) {
  const landwirt = S.landwirte.find(l => l.id === f.landwirt_id);
  const info = el('div', {}, el('b', {}, `Fs. ${f.nummer} ${f.name}`), el('br'),
    `${Number(f.ha).toLocaleString('de-DE')} ha · Bogen ${bogenName(f.bogen_id)}${landwirt ? ' · ' + landwirt.name : ''}`);
  // noch nicht geplant = hell
  L.geoJSON(f.geometrie, { style: { color: '#fff', weight: 1.5, fillColor: '#fff', fillOpacity: 0.3 } }).bindPopup(info).addTo(kartenEbenen);
}

function zeichneKarte() {
  if (!karte) {
    karte = L.map('karte', { zoomControl: true, maxZoom: 20 }).setView([48.1, 10.16], 13);
    L.tileLayer.wms('https://geoservices.bayern.de/od/wms/dop/v1/dop20', {
      layers: 'by_dop20c', format: 'image/jpeg', version: '1.3.0', tileSize: 512, zoomOffset: -1,
      maxZoom: 20, attribution: 'Luftbild © Bayerische Vermessungsverwaltung (CC BY 4.0)',
    }).addTo(karte);
  }
  if (kartenEbenen) kartenEbenen.remove();
  kartenEbenen = L.featureGroup().addTo(karte);
  for (const b of boegenGeordnet()) {
    const layer = L.geoJSON(b.geometrie, { style: { color: b.farbe, weight: 4, fillOpacity: 0.03 } });
    // In der Jagd-Ansicht stehen die Bogennamen nur in der Legende, sonst verdecken sie die Einrichtungen
    if (S.ansicht !== 'jagd') layer.bindTooltip('Revierbogen ' + b.name, { permanent: true, direction: 'center', className: 'bogenlabel' });
    layer.addTo(kartenEbenen);
  }
  if (S.ansicht === 'kitz') for (const f of S.feldstuecke) zeichneFeldstueck(f);
  if (passeKarteAn) {
    const grenzen = kartenEbenen.getBounds();
    if (grenzen.isValid()) karte.fitBounds(grenzen, { padding: [20, 20] });
    passeKarteAn = false;
  }
  setTimeout(() => karte.invalidateSize(), 0);
  if (S.ansicht === 'jagd') jagd.zeichneKarte();
}

function zeichneLegende() {
  const l = $('#legende'); l.replaceChildren(); l.classList.remove('jagd');
  const punkt = (farbe, text) => el('span', {}, el('i', { class: 'sw', style: `background:${farbe}` }), text);
  // Eine Spalte je Bogen: links Westen, rechts Osten; unter dem Bogen seine Teams
  const bogenzeile = el('div', { class: 'bogenzeile' });
  for (const b of boegenGeordnet()) {
    // Der Bogenname steht nur am Tablet/PC in der Legende, am Handy reicht die Beschriftung auf der Karte
    const kopf = punkt(b.farbe, 'Revierbogen ' + b.name); kopf.classList.add('bogenname');
    const spalte = el('div', { class: 'gruppe bogen' }, kopf);
    if (S.ansicht === 'kitz') for (const t of teamsVon(b.id)) spalte.append(punkt(t.farbe, t.name));
    (S.ansicht === 'jagd' ? bogenzeile : l).append(spalte);
  }
  if (S.ansicht === 'jagd') { l.append(bogenzeile); jagd.legende(l); }
}

function zeichnePanel() {
  if (S.ansicht === 'jagd' && S.reviere.length) return jagd.zeichnePanel();
  const p = $('#panel'); p.replaceChildren();
  const rollen = rollenText();
  if (!S.reviere.length) {
    p.append(el('p', { class: 'leer' }, 'Dein Konto gehört noch zu keinem Revier. Bitte den Admin des Reviers, dich zuzuordnen.'));
    return;
  }
  p.append(el('div', { class: 'who' }, el('b', {}, S.benutzer.name),
    rollen.length ? 'Darf: ' + rollen.join(' · ') : 'Noch keine Rolle in diesem Revier.'));
  p.append(el('dl', { class: 'facts' },
    el('dt', {}, 'Revier'), el('dd', {}, revier().name),
    el('dt', {}, 'Bögen'), el('dd', {}, boegenGeordnet().map(b => b.name).join(', ') || '–'),
    el('dt', {}, 'Teams'), el('dd', {}, boegenGeordnet().flatMap(b => teamsVon(b.id)).map(t => t.name).join(', ') || '–'),
    el('dt', {}, 'Feldstücke'), el('dd', {}, String(S.feldstuecke.length))));
  if (!S.feldstuecke.length) p.append(el('p', { class: 'leer' }, 'Noch keine Feldstücke. Sie kommen mit dem iBALIS-Import.'));
  if (adminModus()) p.append(importFeld());
  else if (adminZeile()) p.append(el('p', { class: 'leer' }, 'iBALIS-Import: oben rechts den Admin-Modus einschalten.'));
}

// Das Import-Feld bleibt beim Neuzeichnen erhalten (gewählte Datei, Meldung)
let importElement = null, importRevier = null;
function importFeld() {
  if (importRevier !== S.revierId) {
    importRevier = S.revierId;
    importElement = importKasten({ el, S, fertig: async () => { await ladeRevier(); zeichneAlles(); } });
  }
  return importElement;
}

function zeichneListen() {
  const j = S.ansicht === 'jagd' && S.reviere.length > 0;
  $('#jagdbereich').hidden = !j;
  if (j) jagd.zeichneListen();
}

function zeichneAlles() { zeichneKopf(); zeichneKarte(); zeichneLegende(); zeichnePanel(); zeichneListen(); }

// Wechsel zwischen Kitzsuche und Jagd
async function wechsleAnsicht(neu) {
  if (neu === S.ansicht && karte) return;
  if (S.ansicht === 'jagd' && karte) jagd.deaktivieren();
  S.ansicht = neu;
  try { localStorage.setItem('hegewerk.ansicht', neu); } catch { /* egal */ }
  if (neu === 'jagd') { await jagd.laden(); if (karte) jagd.aktivieren(); }
  zeichneAlles();
}

function zeigeHinweis(text) { const h = $('#hinweis'); h.textContent = text || ''; h.hidden = !text; }

/* ---------- Bedienung ---------- */
for (const t of document.querySelectorAll('.tab')) t.addEventListener('click', () => {
  navToggle(false);
  wechsleAnsicht(t.dataset.ansicht);
});

$('#revier').addEventListener('change', async ev => {
  S.revierId = Number(ev.target.value); localStorage.setItem('hegewerk.revier', S.revierId);
  passeKarteAn = true;
  await ladeRevier(); if (S.ansicht === 'jagd') await jagd.laden(); zeichneAlles();
});

$('#adminmodus').addEventListener('change', async ev => {
  try {
    await api.aufrufen('admin_modus_setzen', { p_revier: S.revierId, p_an: ev.target.checked });
    S.admins = await api.abfragen('revier_admins', `benutzer_id=eq.${api.meineId()}&select=*`);
    zeigeHinweis('');
  } catch (e) { zeigeHinweis(e.message); }
  const v = verfuegbareAnsichten();
  if (!v[S.ansicht]) { await wechsleAnsicht(v.kitz ? 'kitz' : 'jagd'); return; }
  if (S.ansicht === 'jagd') await jagd.laden();
  zeichneAlles();
});

async function datumGeaendert(neu) {
  if (!neu) return;
  S.datum = neu;
  if (S.ansicht === 'jagd') await jagd.laden();
  zeichneAlles();
}
$('#tagzurueck').addEventListener('click', () => datumGeaendert(tagPlus(S.datum, -1)));
$('#tagvor').addEventListener('click', () => datumGeaendert(tagPlus(S.datum, 1)));
$('#datum').addEventListener('change', ev => datumGeaendert(ev.target.value));

// Burger-Menü (Ansichten)
const navToggle = auf => { $('#navbox').hidden = !auf; $('#navknopf').setAttribute('aria-expanded', String(auf)); };
$('#navknopf').addEventListener('click', () => navToggle($('#navbox').hidden));
document.addEventListener('click', ev => { if (!ev.target.closest('.navmenu')) navToggle(false); });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') navToggle(false); });

// Benutzermenü (Profil, Rollen, Abmelden)
const usrToggle = auf => { $('#usrbox').hidden = !auf; $('#usrknopf').setAttribute('aria-expanded', String(auf)); };
$('#usrknopf').addEventListener('click', ev => { ev.stopPropagation(); usrToggle($('#usrbox').hidden); });
document.addEventListener('click', ev => { if (!ev.target.closest('.usermenu')) usrToggle(false); });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') usrToggle(false); });

window.addEventListener('offline', () => zeigeHinweis('Kein Netz – Kitzsuche-Markierungen werden später übertragen.'));
window.addEventListener('online', () => zeigeHinweis(''));

const jagd = erzeugeJagd({
  S, el, karte: () => karte, meineRolle, adminModus, bogenName, boegenGeordnet, rollenText,
  hinweis: zeigeHinweis, neuZeichnen: zeichneAlles, datumSetzen: datumGeaendert,
});

// Handy: das untere Fenster ist nur da, solange die Karte im Bild ist
document.body.classList.add('karte-sichtbar');
new IntersectionObserver(es => document.body.classList.toggle('karte-sichtbar', es[0].isIntersecting), { threshold: 0.3 })
  .observe(document.querySelector('.kartenbox'));

/* ---------- Start ---------- */
async function start() {
  try {
    await ladeMeins(); await ladeRevier();
  } catch (e) {
    if (e.status === 401 || !api.eingeloggt()) { zeigeAnmeldung(); throw e; }
    zeigeHinweis(e.message);
  }
  $('#anmeldung').hidden = true; $('#app').hidden = false;
  passeKarteAn = true;
  zeichneAlles();
  if (S.ansicht === 'jagd') { await jagd.laden(); jagd.aktivieren(); zeichneAlles(); }
}

if (api.eingeloggt()) start().catch(() => {}); else zeigeAnmeldung();
