// Gast-Zugang: nur Hochsitze ansehen und belegen, Abschuss melden, Jagdzeiten. Ohne Konto:
// Der Einladungslink wird mit der Handynummer an dieses Gerät gebunden; die Datenbank prüft jeden Aufruf.
import * as api from './api.js';
import { kartenwahl, setzeLand } from './karten.js';
import { nadel, ringeSichtbar, entfernungsringe, zugfahne } from './hochsitz.js';
import * as wetter from './wetter.js';
import { zugWind } from './wind.js';
import { rotfilter, rotKnopf } from './rotfilter.js';
import { kapselIcon } from './zeichen.js';
import { frage, hinweis as fenster } from './dialog.js';
import { verkleinere } from './fotos.js';
import { SCHALEN, HAARWILD, FEDERWILD, istSchalen, istTrophaee, geschlechtVon, jugendAlter } from './wildarten.js';
import { alterPflicht, gewichtPflicht, fotoPflicht } from './pflicht.js';
import { gilt, status, statusText, zeitraumText } from './jzregeln.js';
import './darstellung.js';
import './neuversion.js';

const $ = s => document.querySelector(s);
const el = (tag, attrs = {}, ...kinder) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else e.setAttribute(k, v); }
  for (const c of kinder) e.append(c);
  return e;
};
const knopf = (text, klick, klasse = '') => { const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text); b.addEventListener('click', klick); return b; };
const pad = n => String(n).padStart(2, '0');
const tagText = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const heute = () => tagText(new Date());
const datumText = s => new Date(s + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

const hinLink = z => `https://www.google.com/maps/dir/?api=1&destination=${z.lat},${z.lng}`;
const MERKEN = 'hegepilot.gast';
let gemerkt = null;
try { gemerkt = JSON.parse(localStorage.getItem(MERKEN) || 'null'); } catch { gemerkt = null; }
const codeAusLink = () => (location.hash.match(/^#g=([0-9a-f]{32})$/) || [])[1] || null;

const S = { datum: heute(), stand: null, roh: '', sitz: null, ansicht: null, werte: null, datei: null, laeuft: false };
let karte = null, marken = null, passen = true, gezeigt = '';

const meldung = t => { $('#hinweis').textContent = t || ''; $('#hinweis').hidden = !t; };
const abgelaufen = e => e.status === 401 || e.status === 403 || /abgelaufen oder wurde beendet/.test(e.message);

/* ---------- Zugang ---------- */
function seite(...inhalt) {
  $('#app').hidden = true; $('#eingang').hidden = false;
  $('#eingang').replaceChildren(el('div', { class: 'login-box' },
    el('img', { class: 'logo', src: 'icons/logo-login.png?v=4', width: '360', height: '288', alt: 'HegePilot' }), ...inhalt,
    el('p', { class: 'rechtlinks' }, el('a', { href: 'recht/impressum.html', target: '_blank', rel: 'noopener' }, 'Impressum'), ' · ',
      el('a', { href: 'recht/datenschutz.html', target: '_blank', rel: 'noopener' }, 'Datenschutz'))));
}
const UNGUELTIG = 'Dieser Link ist ungültig: Er ist abgelaufen, beendet oder wird schon auf einem anderen Gerät benutzt. Bitte lass dir einen neuen schicken.';

async function einladung(code) {
  let info;
  try { info = await api.anonym('gast_info', { p_code: code }); }
  catch (e) { return seite(el('p', { class: 'fehler' }, e.message), knopf('Noch einmal', () => location.reload(), 'pri')); }
  if (!info) return seite(el('p', { class: 'fehler' }, UNGUELTIG));
  const handy = el('input', { type: 'tel', autocomplete: 'tel', required: '' });
  const fehler = el('p', { class: 'fehler', role: 'alert', hidden: '' });
  const los = el('button', { class: 'btn pri', type: 'submit' }, 'Zugang aktivieren');
  const form = el('form', { class: 'einlform' }, el('label', {}, 'Deine Handynummer', handy), fehler, los);
  form.addEventListener('submit', async ev => {
    ev.preventDefault(); los.disabled = true; fehler.hidden = true;
    const zeige = t => { fehler.textContent = t; fehler.hidden = false; los.disabled = false; };
    const geraet = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '');
    try {
      const antwort = await api.anonym('gast_aktivieren', { p_code: code, p_handy: handy.value, p_geraet: geraet });
      if (antwort === 'handy') return zeige('Das ist nicht die Nummer, für die diese Einladung gilt.');
      if (antwort === 'gesperrt') return zeige('Zu viele falsche Versuche. Bitte lass dir einen neuen Link schicken.');
      if (antwort !== 'ok') return zeige(UNGUELTIG);
      gemerkt = { geraet, code };
      localStorage.setItem(MERKEN, JSON.stringify(gemerkt));
      await start();
    } catch (e) { zeige(e.message); }
  });
  seite(el('p', {}, el('b', {}, `Waidmannsheil ${info.vorname}! 🦌`)),
    el('p', {}, `Du bist als Jagdgast eingeladen: ${info.revier}, ${info.bogen}, ${datumText(info.von)} bis ${datumText(info.bis)}.`),
    el('p', { class: 'jz-gelb' }, 'Der Zugang gilt nur auf dem Gerät und in dem Browser, in dem du ihn jetzt aktivierst. Hast du den Link aus WhatsApp geöffnet, wähle vorher „In Safari öffnen“ bzw. „In Chrome öffnen“.'),
    form);
}

/* ---------- Karte ---------- */
const sitze = () => S.stand.sitze;
const FARBE = { frei: '#2f9e44', ich: '#f08c00', belegt: '#d62828', zu: '#868e96' };
const farbe = (s, slot) => (s.gesperrt ? FARBE.zu : FARBE[s[slot] || 'frei']);

let rotsteuer = null;
function zeichneKarte() {
  marken.clearLayers();
  const b = S.stand.bogen;
  if (b.geometrie) {
    const g = L.geoJSON(b.geometrie, { style: { color: b.farbe, weight: 4, fill: false }, interactive: false }).addTo(marken);
    if (passen) { karte.fitBounds(g.getBounds(), { padding: [20, 20] }); passen = false; }
  }
  // Rotfilter nach Sonnenuntergang, mit dem Knopf oben rechts auf der Karte
  const mitte = b.geometrie ? L.geoJSON(b.geometrie).getBounds().getCenter() : sitze()[0] || null;
  if (!rotsteuer && mitte) {
    rotsteuer = L.control({ position: 'topright' });
    rotsteuer.onAdd = () => { const d = L.DomUtil.create('div', 'kschalter'); L.DomEvent.disableClickPropagation(d); d.append(rotKnopf()); return d; };
    rotsteuer.addTo(karte);
  }
  rotfilter(mitte);
  const plan = S.stand.plan || [];
  // Liegen beide Treffpunkte übereinander, gibt es ein Zeichen mit beiden Uhrzeiten
  let punkte = plan.filter(x => x.lat != null);
  if (punkte.length === 2 && karte._loaded && karte.latLngToContainerPoint(punkte[0]).distanceTo(karte.latLngToContainerPoint(punkte[1])) < 80) {
    punkte = [{ ...punkte[0], uhrzeit: punkte.map(x => x.uhrzeit).filter(Boolean).join(' · '), ort: punkte.map(x => x.ort).filter(Boolean).join(' · ') }];
  }
  for (const t of punkte) {
    L.marker([t.lat, t.lng], { title: t.ort || 'Treffpunkt', icon: kapselIcon(L, 'leute', '#1f4fa3', t.uhrzeit) })
      .on('click', ev => { L.DomEvent.stopPropagation(ev); oeffne('tag'); }).addTo(marken);
  }
  // Entfernungsringe und Zugfahne am heute belegten Sitz
  const wind = zugWind(S.wind);
  if (karte.getZoom() >= 15) for (const s of sitze()) {
    if (!ringeSichtbar(S.datum, ['morgen', 'abend'].filter(slot => s[slot] === 'ich'), new Date())) continue;
    if (wind != null) zugfahne(L, marken, s.lat, s.lng, wind, karte.getZoom() >= 16);
    entfernungsringe(L, marken, s.lat, s.lng);
  }
  for (const s of sitze()) {
    const bild = nadel(farbe(s, 'morgen'), farbe(s, 'abend'), { stark: S.sitz === s.id, rand: S.sitz === s.id ? '#14201a' : '#fff' });
    L.marker([s.lat, s.lng], { title: s.name, icon: L.divIcon({ className: 'gastsitz', html: bild, iconSize: [44, 44], iconAnchor: [22, 37], tooltipAnchor: [0, 0] }) })
      .on('click', ev => { L.DomEvent.stopPropagation(ev); oeffne('sitz', s.id); })
      .bindTooltip(el('span', {}, s.name), { permanent: true, direction: 'bottom', className: 'gastname' }).addTo(marken);
  }
  if (passen && sitze().length) { karte.fitBounds(sitze().map(s => [s.lat, s.lng]), { padding: [40, 40], maxZoom: 16 }); passen = false; }
}

/* ---------- Unteres Fenster ---------- */
function oeffne(ansicht, sitz = null) {
  S.ansicht = ansicht; S.sitz = sitz;
  if (ansicht === 'abschuss') { S.werte = { datum: heute(), ansitz: new Date().getHours() < 12 ? 'morgen' : 'abend', einrichtung_id: sitz }; S.datei = null; }
  zeichneBlatt(); zeichneKarte();
}
const zu = () => { S.ansicht = null; S.sitz = null; zeichneBlatt(); zeichneKarte(); };
const kopf = titel => {
  const x = knopf('✕', zu, 'zux'); x.title = 'Schließen'; x.setAttribute('aria-label', 'Schließen');
  return el('div', { class: 'gastkopf' }, el('h3', {}, titel), x);
};

async function aktion(fn) {
  if (S.laeuft) return;
  S.laeuft = true;
  try { await fn(); } catch (e) { await fenster(e.message); }
  S.laeuft = false;
  await lade(true);
}

function sitzBlatt(p) {
  const s = sitze().find(x => x.id === S.sitz);
  if (!s) return zu();
  p.append(kopf(`${s.typ} ${s.name}`));
  if (s.gesperrt) p.append(el('p', { class: 'jz-gelb' }, 'Dieser Sitz ist gesperrt.'));
  const darf = S.datum >= S.stand.gast.von;
  for (const [slot, text] of [['morgen', 'morgens'], ['abend', 'abends']]) {
    const wer = s[slot], setze = an => aktion(() => api.anonym('gast_belegen', { p_geraet: gemerkt.geraet, p_einr: s.id, p_datum: S.datum, p_ansitz: slot, p_an: an }));
    const k = wer === 'ich' ? knopf('Aufheben', () => setze(false), 'klein')
      : wer || s.gesperrt || !darf ? '' : knopf('Belegen', () => setze(true), 'klein pri');
    p.append(el('div', { class: 'gastslot' }, el('b', {}, text), el('span', {}, wer === 'ich' ? 'belegt von dir' : wer ? 'belegt' : 'frei'), k));
  }
  const nav = el('a', { class: 'btn', target: '_blank', rel: 'noopener', href: hinLink(s) }, 'Navigieren');
  p.append(el('div', { class: 'zeile' }, knopf('Abschuss melden', () => oeffne('abschuss', s.id), 'pri'), nav));
}

// Mein Tag: Treffpunkt und Hochsitz, morgens und abends, jeweils mit Navigation
function tagBlatt(p) {
  p.append(kopf(datumText(S.datum)));
  const hin = ziel => el('a', { class: 'btn klein', target: '_blank', rel: 'noopener', href: hinLink(ziel) }, 'Navigieren');
  let etwas = false;
  for (const [slot, text] of [['morgen', 'Morgens'], ['abend', 'Abends']]) {
    const t = (S.stand.plan || []).find(x => x.ansitz === slot), s = sitze().find(x => x[slot] === 'ich');
    if (!t && !s) continue;
    etwas = true;
    p.append(el('h4', {}, text));
    if (t) p.append(el('div', { class: 'gastslot' }, el('b', {}, 'Treffpunkt'),
      el('span', {}, [t.uhrzeit && `${t.uhrzeit} Uhr`, t.ort].filter(Boolean).join(' · ') || 'auf der Karte'), t.lat != null ? hin(t) : ''));
    if (s) p.append(el('div', { class: 'gastslot' }, el('b', {}, 'Hochsitz'), el('span', {}, `${s.typ} ${s.name}`), hin(s)));
  }
  if (!etwas) p.append(el('p', { class: 'leer' }, 'Für diesen Tag ist noch nichts eingetragen.'));
}

function abschussBlatt(p) {
  const w = S.werte, g = S.stand.gast, bogen = S.stand.bogen.id;
  const form = el('form', { class: 'einlform', novalidate: '' });
  const fehler = el('p', { class: 'fehler', role: 'alert', hidden: '' });
  const feld = (name, node) => el('label', { class: 'feld' }, name, node);
  const wahl = (paare, wert, tun) => {
    const s = el('select', {}, ...paare.map(([v, t]) => el('option', { value: v }, t)));
    s.value = String(wert ?? ''); s.addEventListener('change', () => tun(s.value)); return s;
  };
  const eingabe = (name, attr, wandeln = v => v) => {
    const i = el('input', attr); i.value = w[name] ?? '';
    i.addEventListener('input', () => { w[name] = i.value === '' ? null : wandeln(i.value); }); return i;
  };
  const schalen = istSchalen(w.wildart);
  const gruppe = (name, liste) => el('optgroup', { label: name }, ...liste.map(a => el('option', { value: a }, a)));
  const art = el('select', {}, el('option', { value: '' }, 'bitte wählen'), gruppe('Häufig', ['Rehwild', 'Schwarzwild', 'Fuchs', 'Feldhase', 'Stockente']),
    gruppe('Schalenwild', Object.keys(SCHALEN)), gruppe('Haarwild', HAARWILD), gruppe('Federwild', FEDERWILD));
  art.value = w.wildart || '';
  art.addEventListener('change', () => { w.wildart = art.value || null; w.klasse = null; w.alter_jahre = null; zeichneBlatt(); });
  const teile = [feld('Wildart', art)];
  const trophaee = schalen && istTrophaee(w.klasse);
  const alterMuss = trophaee && geschlechtVon(w.wildart, w.klasse) === 'männlich' && alterPflicht(S.stand.regeln, bogen, w.wildart, w.klasse);
  const kgMuss = schalen && gewichtPflicht(S.stand.regeln, bogen, w.wildart, w.klasse);
  const fotoMuss = !!w.wildart && fotoPflicht(S.stand.regeln, S.stand.foto_regeln, bogen, w.wildart, w.klasse);
  if (schalen) {
    teile.push(feld('Klasse', wahl([['', 'bitte wählen'], ...SCHALEN[w.wildart].map(k => [k[0], k[0]])], w.klasse, v => { w.klasse = v || null; zeichneBlatt(); })));
    if (trophaee) teile.push(feld(`Alter in Jahren${alterMuss ? ' (Pflicht)' : ''}`, eingabe('alter_jahre', { type: 'number', min: 0, max: 20, inputmode: 'numeric' }, v => parseInt(v, 10))));
    teile.push(feld(`Gewicht aufgebrochen in kg${kgMuss ? ' (Pflicht)' : ''}`, eingabe('gewicht_kg', { type: 'number', min: 0, step: 0.5, inputmode: 'decimal' }, v => parseFloat(v))));
  } else if (w.wildart) teile.push(feld('Anzahl', eingabe('anzahl', { type: 'number', min: 1, max: 500, inputmode: 'numeric' }, v => parseInt(v, 10))));
  teile.push(feld('Datum', eingabe('datum', { type: 'date', min: g.von, max: heute() < g.bis ? heute() : g.bis })),
    feld('Hochsitz', wahl([['', 'ohne Hochsitz'], ...sitze().map(s => [s.id, `${s.typ} ${s.name}`])], w.einrichtung_id, v => { w.einrichtung_id = Number(v) || null; })),
    feld('Ansitz', wahl([['morgen', 'morgens'], ['abend', 'abends']], w.ansitz, v => { w.ansitz = v; })),
    feld('Bemerkung', eingabe('vermerk', { type: 'text', maxlength: 300 })));
  if (w.wildart) {
    const datei = el('input', { type: 'file', accept: 'image/*' });
    datei.addEventListener('change', () => { S.datei = datei.files[0]; });
    teile.push(feld(fotoMuss ? `Foto (Pflicht)${S.datei ? ' ✓' : ''}` : `Foto (freiwillig)${S.datei ? ' ✓' : ''}`, datei));
  }
  teile.push(fehler, el('button', { class: 'btn pri speichern', type: 'submit' }, 'Speichern'));
  form.append(...teile);
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const fehlt = !w.wildart ? 'Bitte die Wildart wählen.' : schalen && !w.klasse ? 'Bitte die Klasse wählen.' : !w.datum ? 'Bitte das Datum angeben.' : w.datum > heute() ? 'Das Datum liegt in der Zukunft.'
      : alterMuss && w.alter_jahre == null ? 'Bitte das Alter angeben.' : kgMuss && !(w.gewicht_kg > 0) ? 'Bitte das Gewicht angeben.'
        : fotoMuss && !S.datei ? 'Für diesen Abschuss ist ein Foto Pflicht.' : '';
    if (fehlt) { fehler.textContent = fehlt; fehler.hidden = false; return; }
    aktion(async () => {
      const werte = {
        einrichtung_id: w.einrichtung_id || null, datum: w.datum, ansitz: w.einrichtung_id ? w.ansitz : null, wildart: w.wildart,
        klasse: schalen ? w.klasse : null, geschlecht: schalen ? geschlechtVon(w.wildart, w.klasse) : null,
        alter_jahre: schalen ? (trophaee && w.alter_jahre != null ? w.alter_jahre : jugendAlter(w.klasse)) : null,
        gewicht_kg: schalen ? w.gewicht_kg ?? null : null, anzahl: schalen ? 1 : w.anzahl || 1, vermerk: w.vermerk || null,
      };
      if (S.datei) {
        werte.foto_pfad = `gast/${g.foto_schluessel}/${crypto.randomUUID()}.jpg`;
        await api.gastFoto(werte.foto_pfad, await verkleinere(S.datei));
      }
      await api.anonym('gast_abschuss', { p_geraet: gemerkt.geraet, p_werte: werte });
      api.anonymeFunktion('push', { aktion: 'ausgang' }).catch(() => {});   // Admin Revierbogen benachrichtigen
      S.ansicht = null; S.sitz = null;
      await fenster('Abschuss gemeldet. Waidmannsheil! 🦌');
    });
  });
  p.append(kopf('Abschuss melden'), form);
  const meine = S.stand.abschuesse;
  if (meine.length) p.append(el('p', { class: 'leer' }, 'Schon gemeldet: ' + meine.map(a => `${a.anzahl > 1 ? a.anzahl + ' × ' : ''}${a.wildart}${a.klasse ? ' ' + a.klasse : ''} (${datumText(a.datum)})`).join(', ')));
}

function zeitenBlatt(p) {
  const land = S.stand.revier.bundesland, tag = heute(), alle = S.stand.jagdzeiten;
  const ersetzt = new Set(alle.filter(e => e.revier_id && e.ersetzt && e.gueltig_ab <= tag).map(e => e.ersetzt));
  const liste = alle.filter(e => (e.land || 'BY') === land && !ersetzt.has(e.id) && gilt(e, tag));
  p.append(kopf('Jagdzeiten'), el('p', { class: 'jz-gelb' }, 'Ohne Gewähr. Vor der Jagd selbst prüfen; maßgeblich sind die geltenden Vorschriften und die Vorgaben des Revierinhabers.'));
  for (const e of liste) {
    const s = status(e, tag);
    p.append(el('div', { class: 'jz-zeile' }, el('span', { class: 'jz-klasse' }, e.wildart + (e.klasse ? ' · ' + e.klasse : '')),
      el('span', { class: 'jz-status ' + s.art }, statusText(s, e, false)), el('span', { class: 'jz-info' }, zeitraumText(e))));
  }
}

function infoBlatt(p) {
  const g = S.stand.gast;
  p.append(kopf('Info'), el('p', {}, `${g.vorname} ${g.nachname} · Jagdgast bis ${datumText(g.bis)}`),
    el('p', {}, 'Nadel antippen: Sitz belegen, aufheben oder dorthin navigieren. Links steht die Farbe für morgens, rechts für abends: grün frei, orange von dir, rot belegt, grau gesperrt.'),
    el('p', {}, 'Den Tag wählst du oben links. Je Ansitz kannst du einen Sitz belegen. „Mein Tag“ zeigt Treffpunkt und Hochsitz.'),
    el('p', {}, 'Ist ein Sitz heute belegt, zeigt die Karte beim Heranzoomen Entfernungsringe und wohin deine Witterung zieht (Wettervorhersage): morgens bis 12 Uhr, abends ab 12 Uhr.'),
    el('p', {}, 'Stimmt an einer Meldung etwas nicht, sag dem Revierinhaber Bescheid.'),
    el('p', { class: 'leer' }, 'Der Zugang gilt nur in diesem Browser. Löschst du die Browserdaten oder wechselst das Handy, brauchst du einen neuen Link.'));
}

const BLAETTER = { tag: tagBlatt, sitz: sitzBlatt, abschuss: abschussBlatt, zeiten: zeitenBlatt, info: infoBlatt };
function zeichneBlatt() {
  const p = $('#blatt'), oben = p.scrollTop;
  p.hidden = !S.ansicht; p.replaceChildren();
  if (!S.ansicht) return;
  BLAETTER[S.ansicht](p);
  p.scrollTop = oben;
}

/* ---------- Laden ---------- */
// Wind für die Zugfahne, höchstens alle 10 Minuten; ohne Vorhersage fehlt sie einfach
let windVersucht = 0;
async function holeWind() {
  if (Date.now() - windVersucht < 10 * 60000) return;
  windVersucht = Date.now();
  try { S.wind = await wetter.ladenGast(gemerkt.geraet); if (S.stand) zeichneKarte(); } catch { /* Karte bleibt ohne Zugfahne */ }
}
// Mittags und um Mitternacht wechseln die Ringe
const ringStunde = () => `${heute()} ${new Date().getHours() < 12}`;
let passtZurUhr = '';
async function lade(immer = false) {
  try {
    const stand = await api.anonym('gast_stand', { p_geraet: gemerkt.geraet, p_datum: S.datum });
    const roh = JSON.stringify(stand), neu = roh !== S.roh;
    S.stand = stand; S.roh = roh; S.datum = stand.datum; meldung('');
    const d = $('#datum'); d.min = stand.gast.von > heute() ? stand.gast.von : heute(); d.max = stand.gast.bis; d.value = S.datum;
    // Gibt es für den Tag einen Treffpunkt, öffnet sich „Mein Tag“ einmal von selbst
    if ((stand.plan || []).length && gezeigt !== S.datum) { gezeigt = S.datum; if (!S.ansicht) { S.ansicht = 'tag'; immer = true; } }
    if (neu || immer) { zeichneKarte(); if (immer || S.ansicht !== 'abschuss') zeichneBlatt(); }
    else if (passtZurUhr !== ringStunde()) zeichneKarte();
    passtZurUhr = ringStunde();
    holeWind();
    return true;
  } catch (e) {
    if (abgelaufen(e)) { beendet(); return false; }
    meldung(e.message);
    return !!S.stand;
  }
}
let uhr = null;
function beendet() {
  clearInterval(uhr); localStorage.removeItem(MERKEN); gemerkt = null;
  seite(el('p', {}, el('b', {}, 'Dein Gast-Zugang ist abgelaufen oder wurde beendet.')), el('p', {}, 'Waidmannsheil und danke für deinen Besuch!'));
}

async function start() {
  $('#eingang').hidden = true; $('#app').hidden = false;
  if (!karte) {
    karte = L.map('karte', { zoomControl: false, maxZoom: 20 }).setView([48.1, 10.16], 13);
    marken = L.layerGroup().addTo(karte);
    kartenwahl(karte);
    // Namen der Sitze erst ab Zoom 14, weiter draußen würden sie sich überdecken
    karte.on('zoomend', () => { $('#karte').classList.toggle('mitnamen', karte.getZoom() >= 14); if (S.stand) zeichneKarte(); });
    $('#karte').classList.toggle('mitnamen', karte.getZoom() >= 14);
    karte.on('click', () => { if (S.ansicht && S.ansicht !== 'abschuss') zu(); });
    $('#datum').addEventListener('change', ev => { if (ev.target.value) { S.datum = ev.target.value; lade(true); } });
    $('#gtag').addEventListener('click', () => S.stand && oeffne('tag'));
    $('#gmelden').addEventListener('click', () => S.stand && oeffne('abschuss'));
    $('#gzeiten').addEventListener('click', () => S.stand && oeffne('zeiten'));
    $('#ginfo').addEventListener('click', () => S.stand && oeffne('info'));
  }
  let ok = false;
  try {
    const stand = await api.anonym('gast_stand', { p_geraet: gemerkt.geraet, p_datum: S.datum });
    setzeLand(stand.revier.bundesland);
    ok = await lade(true);
  } catch (e) {
    if (abgelaufen(e)) return beendet();
    meldung(e.message);
  }
  clearInterval(uhr);
  uhr = setInterval(() => { if (!document.hidden && !S.laeuft) lade(); }, 20000);
  return ok;
}

let gemerkterTag = heute();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !gemerkt || !karte) return;
  const neu = heute();
  if (neu !== gemerkterTag) { if (S.datum === gemerkterTag) S.datum = neu; gemerkterTag = neu; }
  lade();
});
window.addEventListener('hashchange', () => location.reload());

const code = codeAusLink();
if (gemerkt && (!code || code === gemerkt.code)) start();
else if (code) einladung(code);
else seite(el('p', {}, 'Hierher führt dein Einladungslink als Jagdgast. Bitte öffne die Nachricht, die du bekommen hast, und tippe den Link an.'));
