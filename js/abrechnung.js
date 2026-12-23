// Preise, Sammellauf-Dateien und der Datenexport eines Reviers.
// Wer was darf und welche Monate zählen, entscheidet die Datenbank (supabase/30_abrechnung.sql).
import * as api from './api.js';
import { zip } from './drohne.js';

export const CENT_JE_MONAT = 50;
export const PREISSTAND = '2026-12-23';
export const PREISTEXT = 'Je Nutzer mit Jagdrolle 0,50 € im Monat (6 € im Jahr). Die ersten 6 Monate eines Reviers sind kostenlos, Kitzsuche und Landwirte immer. Abrechnung jährlich zum 31.12.';

export const euro = cent => (cent / 100).toFixed(2).replace('.', ',');
const datum = s => (s ? new Date(s).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' }) : '');

// Zeilen (je Revier und Person) zu einer Rechnung je Revier zusammenfassen
export function sammeln(zeilen) {
  const reviere = new Map();
  for (const z of zeilen) {
    const r = reviere.get(z.revier_id) || { ...z, nutzerliste: [], monate: 0, cent: 0 };
    r.nutzerliste.push({ name: z.nutzer, monate: z.monate });
    r.monate += z.monate; r.cent = r.monate * CENT_JE_MONAT;
    reviere.set(z.revier_id, r);
  }
  return [...reviere.values()];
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

export const rechnungsliste = (liste, jahr) => csv([
  ['Jahr', 'Revier', 'Rechnung an', 'Straße', 'PLZ', 'Ort', 'E-Mail', 'Bestellt am', 'Jagd-Nutzer', 'Nutzermonate', 'Preis je Monat', 'Betrag in Euro'],
  ...liste.map(r => [jahr, r.revier, r.rechnung_name || 'FEHLT (nicht bestellt)', r.strasse, r.plz, r.ort, r.email, datum(r.bestellt_am),
    r.nutzerliste.length, r.monate, euro(CENT_JE_MONAT), euro(r.cent)]),
]);
export const einzelnachweis = (liste, jahr) => csv([
  ['Jahr', 'Revier', 'Nutzer', 'Monate', 'Betrag in Euro'],
  ...liste.flatMap(r => r.nutzerliste.map(n => [jahr, r.revier, n.name, n.monate, euro(n.monate * CENT_JE_MONAT)])),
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
  'buchungen', 'buchung_antraege', 'foto_regeln', 'feedback'];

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
