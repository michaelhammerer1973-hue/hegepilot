// Jagdzeiten Bayern: Liste, Hinweis mit Bestätigung, „Heute frei“ und Pflege durch den Revieradmin.
// Gelesen wird die Liste aus der Datenbank (ohne Netz der zuletzt geladene Stand); ändern darf nur der Revieradmin.
import * as api from './api.js';
import * as astro from './astro.js';
import * as R from './jzregeln.js';
import { frage } from './dialog.js';
import { bundesland, LAENDER } from './karten.js';

const QUELLEN = { BY: 'https://www.gesetze-bayern.de/Content/Document/BayAVJG-19',
  BW: 'https://www.wildtierportal-bw.de/de/p/jagd-und-jagdrecht-in-bw/jagdzeiten-1166.html' };
const quelle = () => QUELLEN[bundesland()];
// Gemeinsame Ausgangsliste je Bundesland; was der Revieradmin ändert, gilt nur für sein Revier
let revier = null;
export function setzeRevier(id) { revier = id; }
const imLand = e => (e.land || 'BY') === bundesland() && (!e.revier_id || e.revier_id === revier);
const meine = () => {
  const ersetzt = new Set(J.eintraege.filter(e => e.revier_id === revier && e.ersetzt && e.gueltig_ab <= heute()).map(e => e.ersetzt));
  return J.eintraege.filter(e => imLand(e) && !ersetzt.has(e.id));
};
const HINWEIS = 'Vor der Jagd selbst prüfen; maßgeblich sind allein die geltenden Rechtsvorschriften, behördliche Anordnungen und der Abschussplan. Änderungen trägt der Revieradmin nach. Der App-Betreiber übernimmt keine Verantwortung für die Jagdzeiten.';
const STANDARD = ['Rehwild', 'Schwarzwild', 'Fuchs', 'Dachs', 'Feldhase', 'Stockente'];
const datum = s => new Date(String(s).slice(0, 10) + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

const el = (tag, attrs = {}, ...kinder) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else e.setAttribute(k, v); }
  for (const c of kinder) e.append(c);
  return e;
};
const knopf = (text, klick, klasse = '') => { const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text); b.addEventListener('click', klick); return b; };
const abbruch = klick => { const b = knopf('✕', klick, 'zux abbruch'); b.title = 'Abbrechen'; b.setAttribute('aria-label', 'Abbrechen'); return b; };

const J = { eintraege: [], pruefungen: [], favoriten: STANDARD, geladen: false, suche: '', gruppe: '', meldung: '' };
const heute = () => astro.datumText(new Date());
const zuletzt = () => J.pruefungen.find(imLand) || null;

export async function laden() {
  const [eintraege, pruefungen, fav] = await Promise.all([
    api.abfragen('jagdzeiten', 'select=*&order=reihenfolge,id'),
    api.abfragen('jagdzeiten_pruefungen', 'select=*&order=erstellt_am.desc&limit=20'),
    api.abfragen('jagdzeiten_favoriten', `select=wildarten&benutzer_id=eq.${api.meineId()}`),
  ]);
  J.eintraege = eintraege; J.pruefungen = pruefungen; J.favoriten = fav.length ? fav[0].wildarten : STANDARD; J.geladen = true;
}

const aktuelle = () => meine().filter(e => R.gilt(e, heute()));
const nachts = ort => !!(ort && globalThis.Astronomy && astro.istNachtzeit(ort, new Date()));

function pruefZeile() {
  const p = zuletzt();
  return el('p', { class: 'leer' }, p ? `Zuletzt geprüft am ${datum(p.geprueft_am)} von ${p.name}. ` : 'Noch nicht geprüft. ',
    el('a', { href: quelle(), target: '_blank', rel: 'noopener' }, 'Amtliche Quelle'));
}
function altHinweis() {
  const p = zuletzt();
  return R.pruefungAlt(p && p.geprueft_am, heute()) ? el('p', { class: 'jz-gelb' }, p ? 'Die letzte Prüfung der Jagdzeiten ist älter als 12 Monate.' : 'Die Jagdzeiten wurden noch nicht geprüft.') : '';
}

/* ---------- Bestätigung des Hinweises, einmal je Jagdjahr ---------- */
async function bestaetigt() {
  const jahr = R.jagdjahr(heute()), ablage = `hegepilot.jz.${api.meineId()}.${jahr}`;
  const gemerkt = localStorage.getItem(ablage);
  const speichern = async () => {
    try { await api.einfuegen('jagdzeiten_bestaetigungen', { benutzer_id: api.meineId(), jagdjahr: jahr }); }
    catch (e) { if (e.code !== '23505') return; }
    localStorage.setItem(ablage, 'gespeichert');
  };
  if (gemerkt) { if (gemerkt !== 'gespeichert') await speichern(); return true; }
  const da = await api.abfragen('jagdzeiten_bestaetigungen', `select=jagdjahr&benutzer_id=eq.${api.meineId()}&jagdjahr=eq.${jahr}`).catch(() => []);
  if (da.length) { localStorage.setItem(ablage, 'gespeichert'); return true; }
  return new Promise(fertig => {
    const dlg = el('dialog', { class: 'feedback jz-dialog', 'aria-label': 'Hinweis zu den Jagdzeiten' });
    let ok = false;
    dlg.addEventListener('close', () => { dlg.remove(); fertig(ok); });
    dlg.append(el('h3', {}, 'Alle Angaben ohne Gewähr'), el('p', {}, HINWEIS),
      el('div', { class: 'zeile' },
        knopf('Verstanden und bestätigt', () => { ok = true; localStorage.setItem(ablage, new Date().toISOString()); speichern(); dlg.close(); }, 'pri'),
        knopf('Zurück', () => dlg.close())));
    document.body.append(dlg);
    dlg.showModal();
  });
}

/* ---------- Seite ---------- */
export async function zeichne(bereich, { ort, pflege, zurueck }) {
  if (bereich.dataset.bereit !== '1') {
    bereich.dataset.bereit = '1';
    const suche = el('input', { type: 'search', placeholder: 'Wildart suchen', 'aria-label': 'Wildart suchen' });
    suche.addEventListener('input', () => { J.suche = suche.value; liste(bereich, ort, pflege); });
    bereich.replaceChildren(el('h2', {}, 'Jagdzeiten'), el('div', { class: 'jz-kopf' }),
      el('div', { class: 'jz-filter' }, suche, el('div', { class: 'jz-gruppen' })), el('div', { class: 'jz-liste' }));
  }
  bereich.querySelector('h2').textContent = `Jagdzeiten ${LAENDER[bundesland()].name}`;
  const kopf = bereich.querySelector('.jz-kopf');
  // Eine Zeile; antippen zeigt den ganzen Text, nochmal antippen klappt ihn ein
  const warnung = el('details', { class: 'jz-warnung jz-kurz' }, el('summary', {}, el('b', {}, 'Alle Angaben ohne Gewähr. '), HINWEIS));
  if (kopf.querySelector('.jz-kurz[open]')) warnung.open = true;
  kopf.replaceChildren(warnung, pruefZeile(), altHinweis(),
    J.meldung ? el('p', { class: 'meldung' }, J.meldung) : '');
  if (pflege) kopf.append(el('div', { class: 'zeile' },
    knopf('Jagdzeiten geprüft', () => aendern(bereich, ort, pflege, () => api.aufrufen('jagdzeiten_geprueft', { p_land: bundesland(), p_revier: revier }), 'Prüfung gespeichert.'), 'klein pri'),
    knopf('＋ Neuer Eintrag', () => formular(null, bereich, ort, pflege), 'klein')));
  const gruppen = bereich.querySelector('.jz-gruppen');
  gruppen.replaceChildren(...[['', 'Alle'], ['Haarwild', 'Haarwild'], ['Federwild', 'Federwild']].map(([wert, text]) => {
    const b = knopf(text, () => { J.gruppe = wert; zeichne(bereich, { ort, pflege, zurueck }); }, 'klein');
    b.setAttribute('aria-pressed', String(J.gruppe === wert));
    return b;
  }));
  liste(bereich, ort, pflege);
  if (!(await bestaetigt())) zurueck();
}

async function aendern(bereich, ort, pflege, tu, erfolg) {
  try { await tu(); J.meldung = erfolg; await laden(); }
  catch (e) { J.meldung = e.message; }
  zeichne(bereich, { ort, pflege, zurueck: () => {} });
}

function liste(bereich, ort, pflege) {
  const ziel = bereich.querySelector('.jz-liste'), tag = heute(), nacht = nachts(ort);
  const such = J.suche.trim().toLocaleLowerCase('de');
  const passend = aktuelle().filter(e => (!J.gruppe || e.gruppe === J.gruppe) && (!such || e.wildart.toLocaleLowerCase('de').includes(such)));
  const arten = [...new Set(passend.map(e => e.wildart))];
  const favorit = a => J.favoriten.includes(a);
  const karte = art => {
    const zeilen = passend.filter(e => e.wildart === art);
    const stern = knopf(favorit(art) ? '★' : '☆', async () => {
      J.favoriten = favorit(art) ? J.favoriten.filter(a => a !== art) : [...J.favoriten, art];
      liste(bereich, ort, pflege);
      await api.ersetzen('jagdzeiten_favoriten', 'benutzer_id', [{ benutzer_id: api.meineId(), wildarten: J.favoriten }]).catch(() => {});
    }, 'jz-stern');
    stern.setAttribute('aria-pressed', String(favorit(art)));
    stern.setAttribute('aria-label', (favorit(art) ? 'Aus den Favoriten nehmen: ' : 'Zu den Favoriten: ') + art);
    return el('div', { class: 'jz-art' }, el('div', { class: 'jz-titel' }, el('b', {}, art), stern),
      ...zeilen.map(e => {
        const s = R.status(e, tag), farbe = s.art === 'frei' ? (nacht && !e.nachts ? 'ruht' : 'frei') : s.art;
        const z = el('div', { class: 'jz-zeile' },
          el('span', { class: 'jz-klasse' }, e.klasse || 'alle'),
          el('span', { class: 'jz-status ' + farbe }, R.statusText(s, e, nacht)),
          el('span', { class: 'jz-info' }, [R.zeitraumText(e), s.info && s.info !== 'ganzjährig' ? s.info : ''].filter(Boolean).join(' · ')));
        if (e.hinweis) z.append(el('span', { class: 'jz-hinweis' + (e.sonderregel ? ' jz-gelb' : '') }, e.hinweis));
        if (pflege) z.append(knopf('Ändern', () => formular(e, bereich, ort, pflege), 'klein jz-aendern aendern'));
        return z;
      }));
  };
  const abschnitt = (titel, namen) => (namen.length ? [el('h3', {}, titel), el('div', { class: 'jz-gitter' }, ...namen.map(karte))] : []);
  const inhalt = !J.geladen ? [el('p', { class: 'leer' }, 'Die Jagdzeiten sind noch nicht geladen.')] : [
    ...abschnitt('Favoriten', arten.filter(favorit)),
    ...['Haarwild', 'Federwild'].flatMap(g => abschnitt(g, arten.filter(a => !favorit(a) && passend.some(e => e.wildart === a && e.gruppe === g)))),
  ];
  const ruht = nacht && passend.some(e => !e.nachts && R.status(e, tag).art === 'frei');
  ziel.replaceChildren(...(ruht ? [el('p', { class: 'jz-legende' }, el('span', { class: 'jz-status ruht' }, '☾ frei'), ' = nicht zur Nachtzeit')] : []), ...inhalt, el('p', { class: 'jz-unbekannt' }, 'Nicht aufgeführte Wildarten: nicht bejagen.'));
}

/* ---------- Pflege (nur Revieradmin) ---------- */
const zuFeld = md => R.tagMonat(md);
const vonFeld = (text, name) => {
  const t = text.trim(); if (!t) return '';
  const m = t.match(/^(\d{1,2})\.(\d{1,2})\.?$/), d = m && Number(m[1]), mo = m && Number(m[2]);
  if (!m || mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(2028, mo, 0)).getUTCDate()) throw new Error(`„${name}“ bitte als Tag.Monat eingeben, z. B. 16.04.`);
  return `${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

function formular(e, bereich, ort, pflege) {
  const dlg = el('dialog', { class: 'feedback jz-dialog', 'aria-label': 'Jagdzeit pflegen' });
  dlg.addEventListener('close', () => dlg.remove());
  const felder = {};
  const feld = (name, text, wert, art = 'text') => {
    const i = art === 'textarea' ? el('textarea', { rows: 3 }) : el('input', { type: art });
    if (art === 'checkbox') i.checked = !!wert; else i.value = wert || '';
    felder[name] = i;
    return el('label', { class: art === 'checkbox' ? 'chk' : 'feld' }, ...(art === 'checkbox' ? [i, text] : [text, i]));
  };
  const gruppe = el('select', {}, ...['Haarwild', 'Federwild'].map(g => el('option', { value: g }, g)));
  gruppe.value = e ? e.gruppe : 'Haarwild';
  const fehler = el('p', { class: 'meldung', hidden: '' });
  const form = el('form', {}, el('h3', {}, e ? 'Jagdzeit ändern' : 'Neue Jagdzeit'),
    el('label', { class: 'feld' }, 'Gruppe', gruppe),
    feld('wildart', 'Wildart', e && e.wildart), feld('klasse', 'Klasse (leer = alle)', e && e.klasse),
    feld('von1', 'Zeitraum 1 von (Tag.Monat)', e && zuFeld(e.von1)), feld('bis1', 'bis', e && zuFeld(e.bis1)),
    feld('von2', 'Zeitraum 2 von (falls nötig)', e && zuFeld(e.von2)), feld('bis2', 'bis', e && zuFeld(e.bis2)),
    feld('ganzjaehrig', 'ganzjährig', e && e.ganzjaehrig, 'checkbox'), feld('nachts', 'nachts erlaubt', e && e.nachts, 'checkbox'),
    feld('sonderregel', 'Sonderregel (nie „frei“)', e && e.sonderregel, 'checkbox'),
    feld('hinweis', 'Hinweistext', e && e.hinweis, 'textarea'), feld('quelle', 'Quelle', (e && e.quelle) || quelle()),
    feld('gueltig_ab', 'gültig ab', heute(), 'date'), feld('gueltig_bis', 'gültig bis (leer = unbefristet)', e && e.gueltig_bis, 'date'),
    fehler,
    el('div', { class: 'zeile' }, abbruch(() => dlg.close()), el('button', { class: 'btn pri speichern', type: 'submit', title: 'Speichern' }, 'Speichern'),
      ...(e ? [knopf('Eintrag beenden', async () => { if (!await frage(`„${e.wildart}“ ab heute nicht mehr anzeigen?`, 'Entfernen')) return; dlg.close(); aendern(bereich, ort, pflege, () => api.aufrufen('jagdzeit_beenden', { p_id: e.id, p_revier: revier }), 'Eintrag beendet.'); }, 'gefahr')] : [])));
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    try {
      const w = n => felder[n].value.trim();
      const p = {
        revier_id: revier, land: bundesland(), gruppe: gruppe.value, wildart: w('wildart'), klasse: w('klasse'),
        von1: vonFeld(w('von1'), 'Zeitraum 1 von'), bis1: vonFeld(w('bis1'), 'bis'), von2: vonFeld(w('von2'), 'Zeitraum 2 von'), bis2: vonFeld(w('bis2'), 'bis'),
        ganzjaehrig: felder.ganzjaehrig.checked, nachts: felder.nachts.checked, sonderregel: felder.sonderregel.checked,
        hinweis: w('hinweis'), quelle: w('quelle'), gueltig_ab: w('gueltig_ab'), gueltig_bis: w('gueltig_bis'), reihenfolge: e ? e.reihenfolge : 1000,
      };
      if (p.wildart.length < 2) throw new Error('Bitte die Wildart angeben.');
      if (!p.von1 !== !p.bis1 || !p.von2 !== !p.bis2) throw new Error('Jeder Zeitraum braucht Anfang und Ende.');
      if (!p.ganzjaehrig && !p.sonderregel && !p.von1) throw new Error('Bitte einen Zeitraum, „ganzjährig“ oder „Sonderregel“ angeben.');
      dlg.close();
      aendern(bereich, ort, pflege, () => api.aufrufen('jagdzeit_speichern', { p_id: e ? e.id : null, p }), 'Gespeichert.');
    } catch (err) { fehler.textContent = err.message; fehler.hidden = false; }
  });
  dlg.append(form);
  document.body.append(dlg);
  dlg.showModal();
}

/* ---------- „Heute frei“ für die Jagduhr ---------- */
export async function heuteFrei(ort, datum = heute()) {
  const anderer = datum !== heute();
  const box = el('div', { class: 'jz-heute' }, el('h4', {}, anderer ? `Frei am ${datum.slice(8)}.${datum.slice(5, 7)}.${datum.slice(0, 4)}` : 'Heute frei'));
  try { await laden(); } catch { /* gemerkten Stand zeigen */ }
  if (!J.geladen) { box.append(el('p', { class: 'leer' }, 'Die Jagdzeiten sind noch nicht geladen.')); return box; }
  const tag = datum, nacht = !anderer && nachts(ort), gruppen = new Map();
  for (const e of aktuelle()) {
    if (R.status(e, tag).art !== 'frei') continue;
    const g = gruppen.get(e.wildart) || { klassen: [], ruht: false };
    if (e.klasse) g.klassen.push(e.klasse);
    if (nacht && !e.nachts) g.ruht = true;
    gruppen.set(e.wildart, g);
  }
  const namen = [...gruppen.keys()].sort((a, b) => J.favoriten.includes(b) - J.favoriten.includes(a));
  const punkte = liste => el('ul', {}, ...liste.map(n => el('li', {}, el('b', {}, n), gruppen.get(n).klassen.length ? ': ' + gruppen.get(n).klassen.join(', ') : '')));
  if (!nacht) box.append(punkte(namen));
  else box.append(el('p', { class: 'jz-wann' }, 'Auch jetzt zur Nachtzeit:'), punkte(namen.filter(n => !gruppen.get(n).ruht)),
    el('p', { class: 'jz-wann' }, 'Frei, aber nicht zur Nachtzeit:'), punkte(namen.filter(n => gruppen.get(n).ruht)));
  box.append(el('p', { class: 'jz-warnung' }, 'Alle Angaben ohne Gewähr. Vor der Jagd selbst prüfen.'), altHinweis());
  return box;
}

/* ---------- Jährliche Erinnerung an den Revieradmin (ab 15. März) ---------- */
export async function erinnern(oeffneSeite) {
  try { await laden(); } catch { return; }
  const p = zuletzt();
  if (!R.erinnern(p && p.geprueft_am, heute())) return;
  const dlg = el('dialog', { class: 'feedback', 'aria-label': 'Erinnerung Jagdzeiten' });
  dlg.addEventListener('close', () => dlg.remove());
  dlg.append(el('h3', {}, 'Jagdzeiten prüfen'), el('p', {}, 'Bitte vergleiche die Jagdzeiten mit der amtlichen Quelle und bestätige die Prüfung.'),
    el('div', { class: 'zeile' }, knopf('Zu den Jagdzeiten', () => { dlg.close(); oeffneSeite(); }, 'pri'), knopf('Später', () => dlg.close())));
  document.body.append(dlg);
  dlg.showModal();
}

/* ---------- Meldung beim Öffnen: Jagdzeit beginnt oder endet ---------- */
// „Gelesen“ merkt sich das Gerät je Termin; im nächsten Jahr ist es ein neuer Termin.
export async function meldeTermine() {
  try { await laden(); } catch { return; }
  const ablage = `hegepilot.jzgelesen.${api.meineId()}`;
  const gelesen = () => JSON.parse(localStorage.getItem(ablage) || '[]');
  const tag = heute(), schon = new Set(gelesen());
  const neu = R.meldungen(meine(), tag).filter(m => !schon.has(m.schluessel));
  if (!neu.length || document.querySelector('dialog.jz-meldung[open]')) return;
  const dlg = el('dialog', { class: 'feedback jz-meldung', 'aria-label': 'Jagdzeiten' });
  dlg.addEventListener('close', () => dlg.remove());
  // Bewusst ohne ✕: nur „Gelesen“ schließt
  dlg.addEventListener('cancel', e => e.preventDefault());
  dlg.append(el('h3', {}, 'Jagdzeiten'));
  const gruppen = new Map();
  for (const m of neu) {
    const titel = m.typ === 'beginn'
      ? `${m.datum > tag ? 'Frei ab' : 'Frei seit'} ${datum(m.datum)}`
      : `${m.datum >= tag ? 'Jagdzeit endet, letzter Tag' : 'Nicht mehr frei, letzter Tag war'} ${datum(m.datum)}`;
    if (!gruppen.has(titel)) gruppen.set(titel, new Map());
    const arten = gruppen.get(titel);
    if (!arten.has(m.wildart)) arten.set(m.wildart, []);
    if (m.klasse) arten.get(m.wildart).push(m.klasse);
  }
  for (const [titel, arten] of gruppen) dlg.append(el('h4', {}, titel),
    el('ul', {}, ...[...arten].map(([art, klassen]) => el('li', {}, el('b', {}, art), klassen.length ? ': ' + klassen.join(', ') : ''))));
  dlg.append(el('p', { class: 'leer' }, 'Alle Angaben ohne Gewähr.'),
    el('div', { class: 'zeile' }, knopf('Gelesen', () => {
      // Nur die letzten Einträge behalten, mehr als ein paar Jahre braucht es nicht
      localStorage.setItem(ablage, JSON.stringify([...new Set([...gelesen(), ...neu.map(m => m.schluessel)])].slice(-300)));
      dlg.close();
    }, 'pri')));
  document.body.append(dlg);
  dlg.showModal();
}
