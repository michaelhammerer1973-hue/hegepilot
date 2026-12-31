// Preise, Rechnungsliste und der Datenexport eines Reviers.
// Wer was darf und welche Monate zählen, entscheidet die Datenbank (supabase/30_abrechnung.sql).
import * as api from './api.js';
import * as recht from './recht.js';
import { zip } from './drohne.js';
import { frage } from './dialog.js';

export const PAKETE = [
  { id: 'klein', name: 'Small', umfang: 'bis 2 Jagd-Nutzer', nutzer: 2, cent: 1990, text: 'Für kleine Reviere. Zugleich die Schutzgebühr für Server und Aktualisierungen.' },
  { id: 'mittel', name: 'Medium', umfang: 'bis 6 Jagd-Nutzer', nutzer: 6, cent: 3990, text: 'Für die Jagdrunde mit mehreren Begehungsscheinen.' },
  { id: 'gross', name: 'Unlimited', umfang: 'unbegrenzt Jagd-Nutzer', nutzer: Infinity, cent: 4990, text: 'Für große Reviere und Jagdgemeinschaften.' },
];
export const PREISSTAND = '2026-12-24';
export const PREISTEXT = 'Jahrespreis je Revier, im Voraus. In jedem Paket sind Kitz-Helfer und Landwirte unbegrenzt dabei. Die ersten 6 Monate eines Reviers sind kostenlos.';
export const paket = id => PAKETE.find(p => p.id === id) || null;
// Fotospeicher: 500 MB je Revier sind dabei, jede Erweiterung um 500 MB kostet 5 € im Jahr (supabase/55_speicher.sql)
export const ZUSATZ = { mb: 500, cent: 500 };
export const mb = bytes => Math.round(bytes / 1048576);
export const fastVoll = s => !!s && s.bytes >= s.grenze * 0.9;
// Kleinstes Paket, in das so viele Jagd-Nutzer passen
export const passendesPaket = anzahl => PAKETE.find(p => anzahl <= p.nutzer).id;
export const euro = cent => (cent / 100).toFixed(2).replace('.', ',');
export const paketText = id => { const p = paket(id); return p ? `${p.name} · ${p.umfang} · ${euro(p.cent)} € im Jahr` : ''; };
const datum = s => (s ? new Date(s).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' }) : '');

// Differenz eines größeren Pakets ab dem laufenden Monat bis zum Ende des Vertragsjahres (wie in der Datenbank)
export function anteil(alt, neu, heute, vertragBis) {
  const [j1, m1] = heute.split('-').map(Number), [j2, m2] = vertragBis.split('-').map(Number);
  const monate = Math.min(12, (j2 - j1) * 12 + m2 - m1 + 1);
  return Math.round((paket(neu).cent - paket(alt).cent) * monate / 12);
}

// Für Excel: Semikolon, alles in Anführungszeichen; Formelzeichen am Anfang werden entschärft
export function csv(zeilen) {
  const feld = w => {
    let t = w === null || w === undefined ? '' : typeof w === 'object' ? JSON.stringify(w) : String(w);
    if (/^[=+\-@\t\r]/.test(t) && !/^-?\d+([.,]\d+)?$/.test(t)) t = "'" + t;
    return `"${t.replace(/"/g, '""')}"`;
  };
  return '\ufeff' + zeilen.map(z => z.map(feld).join(';')).join('\r\n') + '\r\n';
}

export const rechnungsliste = offen => csv([
  ['Revier', 'Rechnung an', 'Straße', 'PLZ', 'Ort', 'E-Mail', 'Zeitraum von', 'bis', 'Paket', 'Art', 'Betrag in Euro', 'Zusatzspeicher'],
  ...offen.map(r => [r.revier, r.rechnung_name, r.strasse, r.plz, r.ort, r.email, datum(r.jahr_ab), datum(r.jahr_bis),
    paket(r.paket).name, r.nachberechnung ? 'Nachberechnung' : 'Jahresbetrag', euro(r.cent), r.speicher ? `${r.speicher} x ${ZUSATZ.mb} MB` : '']),
]);

export function speichern(name, inhalt) {
  const blob = inhalt instanceof Blob ? inhalt : new Blob([inhalt], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- Datenexport eines Reviers (Vertrag zur Auftragsverarbeitung) ---------- */
const TABELLEN = ['boegen', 'teams', 'feldstuecke', 'landwirte', 'maehplan', 'kitzfunde', 'kitz_standorte', 'team_termine', 'zusagen',
  'einrichtungsarten', 'einrichtungen', 'abschuesse', 'abschuss_antraege', 'uvv_checks', 'uvv_maengel', 'uvv_pruefungen',
  'buchungen', 'buchung_antraege', 'foto_regeln', 'gewicht_regeln', 'arbeitseinsaetze', 'arbeitszusagen', 'arbeit_aufgaben',
  'jagdzeiten', 'jagdzeiten_pruefungen', 'meldungen', 'gast_zugaenge', 'gast_plan', 'abschussplaene'];

async function alle(tabelle, query) {
  const aus = [];
  for (let seite = 0; ; seite++) {
    const z = await api.abfragen(tabelle, `${query}&limit=1000&offset=${seite * 1000}`);
    aus.push(...z);
    if (z.length < 1000) return aus;
  }
}
const alsTabelle = zeilen => {
  const spalten = [...new Set(zeilen.flatMap(z => Object.keys(z)))];
  return csv([spalten, ...zeilen.map(z => spalten.map(s => z[s]))]);
};

// Lädt, was der Revieradmin sehen darf (persönliche Beobachtungen und Fotos gehören nicht dazu)
export async function revierExport(revierId, revierName) {
  const dateien = [], fehlt = [];
  const dazu = async (name, holen) => {
    try { const z = await holen(); if (z.length) dateien.push({ name: name + '.csv', text: alsTabelle(z) }); return z; }
    catch { fehlt.push(name); return []; }
  };
  for (const t of TABELLEN) {
    const zeilen = await dazu(t, () => alle(t, `revier_id=eq.${revierId}&select=*`));
    if (t === 'einrichtungen' && zeilen.length) await dazu('belegungen', () => alle('belegungen', `einrichtung_id=in.(${zeilen.map(e => e.id).join(',')})&select=*`));
  }
  await dazu('mitglieder', () => api.aufrufen('mitglieder', { p_revier: revierId }));
  dateien.push({ name: 'LIESMICH.txt', text: `HegePilot-Export: ${revierName}\r\nErstellt am ${datum(new Date())}\r\nTabellen als CSV (Semikolon, UTF-8). Fotos sind nicht enthalten.\r\n${fehlt.length ? 'Nicht abrufbar: ' + fehlt.join(', ') + '\r\n' : ''}` });
  speichern(`HegePilot_${revierName.replace(/[^A-Za-z0-9ÄÖÜäöüß-]+/g, '_')}.zip`, zip(dateien));
  return fehlt;
}

// Abschussfotos eines Jagdjahres (1.4.–31.3.) als ZIP
export const jagdjahrText = j => `${j}/${String(j + 1).slice(2)}`;
export async function fotoExport(revierId, jahr, revierName) {
  const liste = await api.aufrufen('fotos_liste', { p_revier: revierId, p_jahr: jahr });
  const sauber = t => String(t || '').replace(/[^A-Za-z0-9ÄÖÜäöüß-]+/g, '_');
  const dateien = [];
  for (const [i, f] of liste.entries()) {
    const blob = await api.fotoLaden(f.pfad);
    dateien.push({ name: `${f.datum}_${sauber(f.wildart)}${f.geschlecht ? '_' + sauber(f.geschlecht) : ''}_${sauber(f.erleger)}_${i + 1}.jpg`, daten: new Uint8Array(await blob.arrayBuffer()) });
  }
  if (!dateien.length) throw new Error('In diesem Jagdjahr gibt es keine Fotos.');
  speichern(`HegePilot_Fotos_${sauber(revierName)}_${jahr}.zip`, zip(dateien));
}
// Entfernt die vorgemerkten Dateien; gibt zurück, wie viele nicht weggingen (die holt der nächste Aufruf nach)
export async function fotoLoeschen(revierId, jahr) {
  const pfade = await api.aufrufen('fotos_loeschen', { p_revier: revierId, p_jahr: jahr });
  let rest = 0;
  for (const p of pfade) if (!await api.dateiEntfernen('abschussfotos', p)) rest++;
  return rest;
}

/* ---------- Übergabe: Fenster beim Empfänger. Erst seine Annahme macht sie gültig ---------- */
export async function uebergabeFragen(el) {
  const offen = (await api.aufrufen('uebergaben_offen').catch(() => [])).filter(u => u.an_mich);
  const u = offen[0];
  if (!u || document.querySelector('dialog.uebergabe[open]')) return;
  return new Promise(fertig => {
    const dlg = el('dialog', { class: 'feedback zustimmung uebergabe', 'aria-label': 'Vertrag übernehmen' });
    dlg.addEventListener('close', () => { dlg.remove(); fertig(); });
    const zu = el('button', { class: 'btn zux', type: 'button', 'aria-label': 'Später' }, '✕');
    zu.addEventListener('click', () => dlg.close());
    const fehler = el('p', { class: 'fehler', role: 'alert' }); fehler.hidden = true;
    const feld = (text, input) => el('label', {}, el('span', {}, text), input);
    const eingabe = (auto, typ = 'text', max = 120) => el('input', { type: typ, required: '', maxlength: max, autocomplete: auto });
    const f = u.kostenlos ? {} : { name: eingabe('name'), strasse: eingabe('street-address'), plz: eingabe('postal-code', 'text', 10), ort: eingabe('address-level2'), email: eingabe('email', 'email', 160) };
    if (f.email) f.email.value = api.meineEmail() || '';
    const ok = el('input', { type: 'checkbox' }); ok.required = true;
    // Gibt es noch kein Paket, wählt der Nachfolger eines
    const wahl = u.kostenlos || u.paket ? null : el('select', {}, ...PAKETE.map(p => el('option', { value: p.id }, paketText(p.id))));
    const paketZeile = u.kostenlos ? [] : u.paket
      ? [el('p', {}, el('b', {}, `Paket: ${paketText(u.paket)}`), u.vertrag_bis ? ` · laufendes Vertragsjahr bis ${datum(u.vertrag_bis)}. Die Jahresrechnung wird nicht aufgeteilt.` : '')]
      : [feld('Paket', wahl)];
    const ablehnen = el('button', { class: 'btn', type: 'button' }, 'Ablehnen');
    const annehmen = el('button', { class: 'btn pri', type: 'submit' }, u.kostenlos ? 'Übernehmen' : 'Zahlungspflichtig übernehmen');
    const form = el('form', { class: 'tool' },
      ...(u.kostenlos ? [] : [el('p', {}, PREISTEXT), ...paketZeile, feld('Rechnung an (Name oder Verein)', f.name), feld('Straße und Hausnummer', f.strasse), feld('PLZ', f.plz), feld('Ort', f.ort), feld('E-Mail für die Rechnung', f.email)]),
      el('label', { class: 'zustimm' }, ok, el('span', {}, 'Ich stimme den ', recht.link('nutzung', 'Nutzungsbedingungen'), ' und dem ', recht.link('avv', 'Vertrag zur Auftragsverarbeitung'), ' zu und habe die ', recht.link('widerruf', 'Widerrufsbelehrung'), ' gelesen.')),
      fehler, el('div', { class: 'acts' }, annehmen, ablehnen));
    const tun = async aufgabe => {
      annehmen.disabled = ablehnen.disabled = true; fehler.hidden = true;
      try { await aufgabe(); location.reload(); } catch (e) { fehler.textContent = e.message; fehler.hidden = false; annehmen.disabled = ablehnen.disabled = false; }
    };
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      tun(async () => {
        await api.aufrufen('uebergabe_annehmen', { p_id: u.id, p: { ...Object.fromEntries(Object.entries(f).map(([k, i]) => [k, i.value.trim()])), preisstand: PREISSTAND, paket: wahl ? wahl.value : u.paket } });
        await recht.zustimmen('avv', u.revier_id).catch(() => {});  // sonst fragt die App beim nächsten Öffnen
      });
    });
    ablehnen.addEventListener('click', async () => { if (await frage('Die Übernahme ablehnen?', 'Ablehnen')) tun(() => api.aufrufen('uebergabe_ablehnen', { p_id: u.id })); });
    dlg.append(el('div', { class: 'vkopf' }, el('h3', {}, `${u.revier}: Vertrag übernehmen`), zu),
      el('p', {}, `${u.von_name} möchte den Vertrag auf dich übertragen. Du wirst Revieradmin${u.abgeben ? ` und ersetzt ${u.von_name}` : ''}.`), form);
    document.body.append(dlg);
    dlg.showModal();
  });
}
