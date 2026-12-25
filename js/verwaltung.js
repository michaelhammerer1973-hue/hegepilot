// Verwaltungsseite der Gesamt-App: nur für den Betreiber. Reviere anlegen und ihre Admins einladen.
// Revierdaten sind hier nicht sichtbar.
import * as api from './api.js';
import './darstellung.js';
import { linkKasten } from './einladung.js';
import { handyNummer } from './flaechen.js';
import * as abr from './abrechnung.js';
import { frage } from './dialog.js';

const el = (tag, attrs = {}, ...kinder) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else e.setAttribute(k, v); }
  for (const c of kinder) e.append(c);
  return e;
};
const inhalt = document.querySelector('#inhalt');
const melde = t => { document.querySelector('#meldung').textContent = t; };
let link = null, offen = null;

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

const tag = s => new Date(s.length === 10 ? s + 'T12:00:00' : s).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' });

// Seit wann und wie viele (nur Anzahlen; die Spalten gibt es ab SQL 45)
function aboZeilen(r) {
  if (!('jagd' in r)) return [];
  const beginnt = new Date(r.pflichtig_ab + 'T12:00:00');
  const stand = r.kostenlos ? `Probeabo seit ${tag(r.angelegt_am)}`
    : beginnt > new Date() ? `Kostenlos seit ${tag(r.angelegt_am)}, berechnet ab ${tag(r.pflichtig_ab)}`
    : r.bestellt ? `Abo läuft seit ${tag(r.pflichtig_ab)}` : `Kostenpflichtig seit ${tag(r.pflichtig_ab)}`;
  const p = abr.paket(r.paket);
  const jagd = `Jagd-Nutzer: ${r.jagd}${p && p.nutzer !== Infinity ? ' von ' + p.nutzer : ''}${r.jagd_eingeladen ? `, ${r.jagd_eingeladen} eingeladen` : ''}`;
  return [el('div', {}, stand),
    ...(r.kostenlos ? [] : [el('p', { class: 'leer' }, r.bestellt ? `Bestellt am ${tag(r.bestellt_am)}${p ? ' · Paket ' + p.name : ''}` : 'Noch nicht bestellt.')]),
    el('div', {}, jagd),
    el('p', { class: 'leer' }, `Nur Kitzsuche: ${r.nur_kitz} · Landwirte: ${r.landwirte}`)];
}

function frei(r) {
  if (!('kostenlos' in r)) return '';
  const box = el('input', { type: 'checkbox' });
  box.checked = r.kostenlos;
  box.addEventListener('change', async () => {
    try { await api.aufrufen('revier_kostenlos_setzen', { p_revier: r.id, p_an: box.checked }); melde('Gespeichert.'); }
    catch (e) { melde(e.message); }
    await zeichne();
  });
  return el('div', {}, el('label', { class: 'haken' }, box, ' Probeabo kostenlos (keine Rechnung)'),
    ...('jagd' in r || r.kostenlos ? [] : [el('p', { class: 'leer' }, `${r.pflichtig_ab ? 'Berechnet ab ' + tag(r.pflichtig_ab) + '. ' : ''}${r.bestellt ? 'Bestellt.' : 'Noch nicht bestellt.'}`)]),
    ...('zahlsperre' in r && !r.kostenlos ? [sperre(r)] : []),
    ...(r.hinweis_gelesen ? [el('p', { class: 'leer' }, 'Kostenhinweis gelesen: ' + r.hinweis_gelesen)] : []));
}

function sperre(r) {
  const box = el('input', { type: 'checkbox' });
  box.checked = r.zahlsperre;
  box.addEventListener('change', async () => {
    if (box.checked && !await frage(`Jagd, Kasse, UVV und Nachweise für „${r.name}“ wegen Zahlungsverzugs sperren?`, 'Sperren')) { box.checked = false; return; }
    try { await api.aufrufen('revier_sperren', { p_revier: r.id, p_an: box.checked }); melde('Gespeichert.'); } catch (e) { melde(e.message); }
    await zeichne();
  });
  return el('label', { class: 'haken' }, box, ' Gesperrt wegen Zahlungsverzugs');
}

// Geschrieben, aber noch nicht bezahlt
function zahlungsTeil(liste) {
  if (!liste || !liste.length) return '';
  const tag = t => new Date(t + 'T12:00:00').toLocaleDateString('de-DE'), heute = new Date().toLocaleDateString('sv-SE');
  const teil = el('div', {}, el('h2', {}, 'Offene Zahlungen'));
  for (const z of liste) {
    const da = el('button', { class: 'btn', type: 'button' }, 'Zahlung eingegangen');
    da.addEventListener('click', async () => {
      try { await api.aufrufen('zahlung_erhalten', { p_id: z.id }); melde('Gespeichert.'); } catch (e) { melde(e.message); }
      await zeichne();
    });
    teil.append(el('div', { class: 'msg' }, el('b', {}, `${z.revier} · ${abr.euro(z.cent)} €`),
      el('p', { class: z.faellig < heute ? 'fehler' : 'leer' }, `${z.rechnung_name || ''}, Rechnung vom ${tag(z.erstellt_am)}, ${z.faellig < heute ? 'überfällig seit' : 'fällig bis'} ${tag(z.faellig)}`),
      el('div', { class: 'acts' }, da)));
  }
  return teil;
}

// Offene Rechnungen: fällig zu Beginn eines Vertragsjahres oder als Differenz nach einem Paketwechsel
function abrechnungsTeil(liste) {
  const teil = el('div', {}, el('h2', {}, 'Offene Rechnungen'));
  if (!liste) { teil.append(el('p', { class: 'leer' }, 'Die Pakete sind noch nicht eingerichtet (SQL 35).')); return teil; }
  if (!liste.length) { teil.append(el('p', { class: 'leer' }, 'Zurzeit ist nichts in Rechnung zu stellen.')); return teil; }
  const tag = t => new Date(t + 'T12:00:00').toLocaleDateString('de-DE');
  for (const r of liste) {
    const fertig = el('button', { class: 'btn', type: 'button' }, 'Als berechnet abhaken');
    fertig.addEventListener('click', async () => {
      if (!await frage(`Rechnung über ${abr.euro(r.cent)} € an ${r.rechnung_name} als geschrieben abhaken?`, 'Abhaken')) return;
      try { await api.aufrufen('rechnung_buchen', { p_revier: r.revier_id, p_jahr_ab: r.jahr_ab }); melde('Gespeichert.'); }
      catch (e) { melde(e.message); }
      await zeichne();
    });
    teil.append(el('div', { class: 'msg' }, el('b', {}, r.revier),
      el('div', {}, `${abr.paket(r.paket).name} · ${tag(r.jahr_ab)} bis ${tag(r.jahr_bis)} · ${abr.euro(r.cent)} €${r.nachberechnung ? ' (Differenz)' : ''}`),
      el('p', { class: 'leer' }, `${r.rechnung_name}, ${r.strasse}, ${r.plz} ${r.ort}, ${r.email}`), el('div', { class: 'acts' }, fertig)));
  }
  const csv = el('button', { class: 'btn pri', type: 'button' }, 'Rechnungsliste (CSV)');
  csv.addEventListener('click', () => abr.speichern(`HegePilot_Rechnungen_${new Date().toISOString().slice(0, 10)}.csv`, abr.rechnungsliste(liste)));
  teil.append(el('div', { class: 'acts' }, csv));
  return teil;
}

// Kündigungen: die ohne Anmeldung eingegangenen einem Revier zuordnen; Bestätigung per E-Mail vorbereitet
function kuendigungsTeil(liste, reviere) {
  if (!liste.length) return '';
  const zeit = t => new Date(t).toLocaleString('de-DE'), tag = t => new Date(t + 'T12:00:00').toLocaleDateString('de-DE');
  const tun = async (fn, p) => { try { await api.aufrufen(fn, p); melde('Gespeichert.'); } catch (e) { melde(e.message); } await zeichne(); };
  const teil = el('div', {}, el('h2', {}, 'Kündigungen'));
  for (const k of liste) {
    const karte = el('div', { class: 'msg' }, el('b', {}, `${k.revier} · ${k.name}`),
      el('p', { class: 'leer' }, `Eingegangen ${zeit(k.eingegangen_am)}, ${k.email}${k.art === 'ausserordentlich' ? ', außerordentlich' : ''}${k.grund ? ': ' + k.grund : ''}`),
      el('div', {}, k.gilt_zum ? `Gilt zum ${tag(k.gilt_zum)}${k.aufgehoben_am ? ' (durch neue Bestellung aufgehoben)' : ''}` : 'Noch nicht zugeordnet.'));
    const acts = el('div', { class: 'acts' });
    if (!k.gilt_zum) {
      const wahl = el('select', { 'aria-label': 'Revier' }, ...reviere.map(r => el('option', { value: r.id }, r.name)));
      const ja = el('button', { class: 'btn pri', type: 'button' }, 'Annehmen'), nein = el('button', { class: 'btn loeschen', type: 'button', title: 'Verwerfen' }, 'Verwerfen');
      ja.addEventListener('click', () => tun('kuendigung_annehmen', { p_id: k.id, p_revier: Number(wahl.value) }));
      nein.addEventListener('click', async () => { if (await frage('Diese Meldung löschen? Nur bei Unsinn oder Doppelungen.', 'Löschen')) tun('kuendigung_verwerfen', { p_id: k.id }); });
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
  const rechnungen = await api.aufrufen('rechnungen_offen').catch(() => null);
  const zahlungen = await api.aufrufen('zahlungen_offen').catch(() => null);
  inhalt.replaceChildren();
  if (link) inhalt.append(linkKasten(el, link));
  for (const r of reviere) {
    const knopf = el('button', { class: offen === r.id ? 'btn zux' : 'btn', type: 'button' }, offen === r.id ? '✕' : r.admins ? 'Weiteren Revier-Admin einladen' : 'Revier-Admin einladen');
    if (offen === r.id) knopf.setAttribute('aria-label', 'Abbrechen');
    knopf.addEventListener('click', () => { offen = offen === r.id ? null : r.id; zeichne(); });
    inhalt.append(el('div', { class: 'msg' }, el('b', {}, r.name),
      el('div', {}, r.admins ? `Admin: ${r.admins}` : 'Noch kein Admin'),
      ...(r.offen ? [el('p', { class: 'leer' }, `${r.offen} Einladung(en) noch offen`)] : []),
      ...aboZeilen(r), frei(r), el('div', { class: 'acts' }, knopf), ...(offen === r.id ? [einladen(r)] : [])));
  }
  const name = el('input', { type: 'text', maxlength: 60, required: '', 'aria-label': 'Name des neuen Reviers', placeholder: 'z. B. GJR Musterdorf' });
  const form = el('form', { class: 'vzeile' }, name, el('button', { class: 'btn pri', type: 'submit' }, 'Anlegen'));
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    try { await api.aufrufen('revier_anlegen', { p_name: name.value.trim() }); melde('Revier angelegt. Jetzt den Admin einladen.'); await zeichne(); }
    catch (e) { melde(e.message); }
  });
  inhalt.append(el('h2', {}, 'Neues Revier'), form, abrechnungsTeil(rechnungen), zahlungsTeil(zahlungen), kuendigungsTeil(kuendigungen, reviere));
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
