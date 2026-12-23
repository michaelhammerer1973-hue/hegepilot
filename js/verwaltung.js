// Verwaltungsseite der Gesamt-App: nur für den Betreiber. Reviere anlegen und ihre Admins einladen.
// Revierdaten sind hier nicht sichtbar.
import * as api from './api.js';
import './darstellung.js';
import { linkKasten } from './einladung.js';
import { handyNummer } from './flaechen.js';
import * as abr from './abrechnung.js';

const el = (tag, attrs = {}, ...kinder) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else e.setAttribute(k, v); }
  for (const c of kinder) e.append(c);
  return e;
};
const inhalt = document.querySelector('#inhalt');
const melde = t => { document.querySelector('#meldung').textContent = t; };
let link = null, offen = null, jahr = new Date().getFullYear() - (new Date().getMonth() === 0 ? 1 : 0), lauf = null;

function einladen(revier) {
  const name = el('input', { type: 'text', maxlength: 80, required: '' }), handy = el('input', { type: 'tel', placeholder: 'z. B. 0151 2345678' });
  const form = el('form', { class: 'tool' }, el('label', { class: 'feld' }, 'Name', name), el('label', { class: 'feld' }, 'Handynummer (freiwillig, für WhatsApp)', handy),
    el('button', { class: 'btn pri', type: 'submit' }, 'Einladungslink erstellen'));
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    try {
      const nr = handyNummer(handy.value), wer = name.value.trim();
      const code = await api.aufrufen('einladung_anlegen', { p_revier: revier.id, p_name: wer, p_revier_admin: true });
      link = { code, name: wer, revier: revier.name, handy: nr, admin: true }; offen = null; melde('');
      await zeichne();
    } catch (e) { melde(e.message); }
  });
  return form;
}

function frei(r) {
  if (!('kostenlos' in r)) return '';
  const box = el('input', { type: 'checkbox' });
  box.checked = r.kostenlos;
  box.addEventListener('change', async () => {
    try { await api.aufrufen('revier_kostenlos_setzen', { p_revier: r.id, p_an: box.checked }); lauf = null; melde('Gespeichert.'); }
    catch (e) { melde(e.message); }
    await zeichne();
  });
  return el('div', {}, el('label', { class: 'haken' }, box, ' Probeabo kostenlos (keine Rechnung)'),
    el('p', { class: 'leer' }, r.kostenlos ? '' : `${r.pflichtig_ab ? 'Berechnet ab ' + new Date(r.pflichtig_ab + 'T12:00:00').toLocaleDateString('de-DE') + '. ' : ''}${r.bestellt ? 'Bestellt.' : 'Noch nicht bestellt.'}`),
    ...(r.hinweis_gelesen ? [el('p', { class: 'leer' }, 'Kostenhinweis gelesen: ' + r.hinweis_gelesen)] : []));
}

// Sammellauf: alle zahlenden Reviere eines Jahres auf einmal
function abrechnungsTeil() {
  const wahl = el('select', { 'aria-label': 'Abrechnungsjahr' });
  for (let j = new Date().getFullYear(); j >= 2026; j--) wahl.append(el('option', { value: j }, String(j)));
  wahl.value = jahr;
  wahl.addEventListener('change', () => { jahr = Number(wahl.value); lauf = null; zeichne(); });
  const los = el('button', { class: 'btn pri', type: 'button' }, 'Sammellauf erstellen');
  los.addEventListener('click', async () => {
    try { lauf = abr.sammeln(await api.aufrufen('abrechnung', { p_jahr: jahr })); melde(''); } catch (e) { melde(e.message); }
    await zeichne();
  });
  const teil = el('div', {}, el('h2', {}, 'Abrechnung'), el('div', { class: 'vzeile' }, wahl, los));
  if (jahr >= new Date().getFullYear()) teil.append(el('p', { class: 'leer' }, 'Das Jahr läuft noch: Stand bis heute, nicht abrechnen.'));
  if (!lauf) return teil;
  if (!lauf.length) { teil.append(el('p', { class: 'leer' }, `Für ${jahr} ist nichts abzurechnen.`)); return teil; }
  for (const r of lauf) teil.append(el('div', { class: 'msg' }, el('b', {}, r.revier),
    el('div', {}, `${r.nutzerliste.length} Jagd-Nutzer · ${r.monate} Monate · ${abr.euro(r.cent)} €`),
    el('p', { class: 'leer' }, r.rechnung_name ? `${r.rechnung_name}, ${r.strasse}, ${r.plz} ${r.ort}, ${r.email}` : 'Noch nicht bestellt, keine Anschrift.')));
  const liste = el('button', { class: 'btn', type: 'button' }, 'Rechnungsliste (CSV)');
  liste.addEventListener('click', () => abr.speichern(`HegePilot_Rechnungen_${jahr}.csv`, abr.rechnungsliste(lauf, jahr)));
  const einzeln = el('button', { class: 'btn', type: 'button' }, 'Einzelnachweis (CSV)');
  einzeln.addEventListener('click', () => abr.speichern(`HegePilot_Nutzer_${jahr}.csv`, abr.einzelnachweis(lauf, jahr)));
  teil.append(el('div', { class: 'acts' }, liste, einzeln));
  return teil;
}

// Kündigungen: die ohne Anmeldung eingegangenen einem Revier zuordnen; Bestätigung per E-Mail vorbereitet
function kuendigungsTeil(liste, reviere) {
  if (!liste.length) return '';
  const zeit = t => new Date(t).toLocaleString('de-DE'), tag = t => new Date(t + 'T12:00:00').toLocaleDateString('de-DE');
  const tun = async (fn, p) => { try { await api.aufrufen(fn, p); lauf = null; melde('Gespeichert.'); } catch (e) { melde(e.message); } await zeichne(); };
  const teil = el('div', {}, el('h2', {}, 'Kündigungen'));
  for (const k of liste) {
    const karte = el('div', { class: 'msg' }, el('b', {}, `${k.revier} · ${k.name}`),
      el('p', { class: 'leer' }, `Eingegangen ${zeit(k.eingegangen_am)}, ${k.email}${k.art === 'ausserordentlich' ? ', außerordentlich' : ''}${k.grund ? ': ' + k.grund : ''}`),
      el('div', {}, k.gilt_zum ? `Gilt zum ${tag(k.gilt_zum)}${k.aufgehoben_am ? ' (durch neue Bestellung aufgehoben)' : ''}` : 'Noch nicht zugeordnet.'));
    const acts = el('div', { class: 'acts' });
    if (!k.gilt_zum) {
      const wahl = el('select', { 'aria-label': 'Revier' }, ...reviere.map(r => el('option', { value: r.id }, r.name)));
      const ja = el('button', { class: 'btn pri', type: 'button' }, 'Annehmen'), nein = el('button', { class: 'btn', type: 'button' }, 'Verwerfen');
      ja.addEventListener('click', () => tun('kuendigung_annehmen', { p_id: k.id, p_revier: Number(wahl.value) }));
      nein.addEventListener('click', () => { if (confirm('Diese Meldung löschen? Nur bei Unsinn oder Doppelungen.')) tun('kuendigung_verwerfen', { p_id: k.id }); });
      acts.append(wahl, ja, nein);
    } else {
      const text = `Hallo ${k.name},\n\ndeine Kündigung von HegePilot für das Revier „${k.revier}“ ist am ${zeit(k.eingegangen_am)} eingegangen und gilt zum ${tag(k.gilt_zum)}.\n\nViele Grüße\nMichael Hammerer`;
      acts.append(el('a', { class: 'btn', href: `mailto:${k.email}?subject=${encodeURIComponent('Bestätigung deiner Kündigung')}&body=${encodeURIComponent(text)}` }, 'Bestätigung per E-Mail'));
    }
    karte.append(acts);
    teil.append(karte);
  }
  return teil;
}

async function zeichne() {
  const kuendigungen = await api.aufrufen('kuendigungen_liste').catch(() => []);
  const reviere = await api.aufrufen('reviere_uebersicht');
  inhalt.replaceChildren();
  if (link) inhalt.append(linkKasten(el, link));
  for (const r of reviere) {
    const knopf = el('button', { class: 'btn', type: 'button' }, offen === r.id ? 'Abbrechen' : r.admins ? 'Weiteren Revier-Admin einladen' : 'Revier-Admin einladen');
    knopf.addEventListener('click', () => { offen = offen === r.id ? null : r.id; zeichne(); });
    inhalt.append(el('div', { class: 'msg' }, el('b', {}, r.name),
      el('div', {}, r.admins ? `Admin: ${r.admins}` : 'Noch kein Admin'),
      ...(r.offen ? [el('p', { class: 'leer' }, `${r.offen} Einladung(en) noch offen`)] : []),
      frei(r), el('div', { class: 'acts' }, knopf), ...(offen === r.id ? [einladen(r)] : [])));
  }
  const name = el('input', { type: 'text', maxlength: 60, required: '', 'aria-label': 'Name des neuen Reviers', placeholder: 'z. B. GJR Musterdorf' });
  const form = el('form', { class: 'vzeile' }, name, el('button', { class: 'btn pri', type: 'submit' }, 'Anlegen'));
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    try { await api.aufrufen('revier_anlegen', { p_name: name.value.trim() }); melde('Revier angelegt. Jetzt den Admin einladen.'); await zeichne(); }
    catch (e) { melde(e.message); }
  });
  inhalt.append(el('h2', {}, 'Neues Revier'), form, abrechnungsTeil(), kuendigungsTeil(kuendigungen, reviere));
}

async function start() {
  if (!api.eingeloggt()) return melde('Bitte zuerst in der App anmelden, dann diese Seite neu laden.');
  try {
    const [ich] = await api.abfragen('benutzer', `id=eq.${api.meineId()}&select=ist_betreiber`);
    if (!ich || !ich.ist_betreiber) return melde('Diese Seite ist nur für den Betreiber von HegePilot.');
    await zeichne();
  } catch (e) { melde(e.message); }
}
start();
