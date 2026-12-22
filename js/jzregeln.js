// Rechenregeln der Jagdzeiten, ohne Netz und ohne Oberfläche (mit Prüfwerten getestet).
// Zeiträume sind Tag und Monat ("MM-TT"), Anfangs- und Endtag zählen mit, auch über den Jahreswechsel.

export const gilt = (e, datum) => e.gueltig_ab <= datum && (!e.gueltig_bis || e.gueltig_bis >= datum);
export const jagdjahr = datum => Number(datum.slice(0, 4)) - (datum.slice(5) < '04-01' ? 1 : 0);
export const tagMonat = md => (md ? `${md.slice(3)}.${md.slice(0, 2)}.` : '');

const drin = (md, von, bis) => (von <= bis ? md >= von && md <= bis : md >= von || md <= bis);
const tage = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
// Nächstes Datum mit diesem Tag und Monat, frühestens am Stichtag (29.02. wird außerhalb von Schaltjahren zum 01.03.)
function naechstes(md, datum) {
  const jahr = Number(datum.slice(0, 4)) + (md < datum.slice(5) ? 1 : 0);
  return new Date(Date.UTC(jahr, Number(md.slice(0, 2)) - 1, Number(md.slice(3)), 12)).toISOString().slice(0, 10);
}

export const zeitraeume = e => [[e.von1, e.bis1], [e.von2, e.bis2]].filter(([v, b]) => v && b);
export const zeitraumText = e => (e.ganzjaehrig ? 'ganzjährig' : zeitraeume(e).map(([v, b]) => `${tagMonat(v)} bis ${tagMonat(b)}`).join(' und ') || 'kein fester Zeitraum');

// art: 'frei' | 'schon' | 'sonder'. Sonderregeln sind nie "frei".
export function status(e, datum) {
  const md = datum.slice(5), liste = zeitraeume(e);
  if (e.sonderregel && !liste.length) return { art: 'sonder', info: '' };
  if (e.ganzjaehrig) return { art: e.sonderregel ? 'sonder' : 'frei', info: 'ganzjährig' };
  const jetzt = liste.find(([v, b]) => drin(md, v, b));
  if (jetzt) {
    const rest = tage(datum, naechstes(jetzt[1], datum));
    return { art: e.sonderregel ? 'sonder' : 'frei', rest, info: rest === 0 ? 'nur noch heute' : `noch ${rest} ${rest === 1 ? 'Tag' : 'Tage'}` };
  }
  const beginn = liste.map(([v]) => naechstes(v, datum)).sort()[0];
  return { art: 'schon', beginn, info: 'ab ' + tagMonat(beginn.slice(5)) };
}

export const statusText = (s, e, nachtzeit) => (s.art === 'sonder' ? 'Sonderregel' : s.art === 'schon' ? 'Schonzeit'
  : nachtzeit && !e.nachts ? 'frei, aber nicht zur Nachtzeit' : 'frei');

// Prüfung: gelber Hinweis, wenn die letzte Prüfung älter als 12 Monate ist oder fehlt
export const pruefungAlt = (zuletzt, heute) => !zuletzt || zuletzt < (Number(heute.slice(0, 4)) - 1) + heute.slice(4);
// Jährliche Erinnerung an den Betreiber ab dem 15. März
export const erinnern = (zuletzt, heute) => heute.slice(5) >= '03-15' && (zuletzt || '2026-12-22') < heute.slice(0, 4) + '-03-15';
