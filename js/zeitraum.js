// Zeiträume für die Streckenliste. Das Jagdjahr läuft vom 1.4. bis zum 31.3.
const tag = d => d.toISOString().slice(0, 10);
const zurueck = (heute, tage) => { const d = new Date(heute + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - tage); return tag(d); };

export const jagdjahrBeginn = heute => `${Number(heute.slice(0, 4)) - (heute.slice(5) < '04-01' ? 1 : 0)}-04-01`;

// „Letztes Jahr“ ist das vorige Jagdjahr, Woche und Monat zählen von heute zurück
export function schnellwahl(wahl, heute) {
  if (wahl === 'jahr') {
    const j = Number(jagdjahrBeginn(heute).slice(0, 4));
    return { von: `${j - 1}-04-01`, bis: `${j}-03-31` };
  }
  return { von: zurueck(heute, wahl === 'woche' ? 7 : 30), bis: heute };
}
