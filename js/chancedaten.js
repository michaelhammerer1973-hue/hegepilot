// Holt die Vorgeschichte für die Kitz-Statistik (beim ersten Antippen, dann 5 Minuten gemerkt)
import * as api from './api.js';
import { auswertung, blitz } from './chance.js';

export function erzeugeChance(c) {
  const { S } = c;
  let daten = null, stand = '', um = 0, laeuft = false;
  // Revier, Benutzer und Admin-Schalter bestimmen, was man sehen darf
  const fuer = () => `${S.revierId}|${api.meineId()}|${c.adminModus()}`;

  async function alle(tabelle, query) {
    const aus = [];
    for (let seite = 0; ; seite++) {
      const z = await api.abfragen(tabelle, `${query}&limit=1000&offset=${seite * 1000}`);
      aus.push(...z);
      if (z.length < 1000) return aus;
    }
  }
  async function laden() {
    const r = S.revierId, schluessel = fuer();
    laeuft = true;
    try {
      const [absuchen, funde, frueher] = await Promise.all([
        alle('maehplan', `revier_id=eq.${r}&select=id,feldstueck_id,datum,abgesucht_am&order=id`),
        api.jeBogen(c.bogenIds('kitz'), () => alle('kitzfunde', `revier_id=eq.${r}&select=maehplan_id,anzahl&order=maehplan_id`), z => z.maehplan_id),
        // Entfernte Flächen zählen mit ihrer Vorgeschichte weiter
        api.abfragen('feldstuecke', `revier_id=eq.${r}&aktiv=eq.false&select=id,bogen_id,geometrie`),
      ]);
      daten = { absuchen, kitze: new Map(funde.map(z => [z.maehplan_id, z.anzahl])), frueher };
      stand = schluessel; um = Date.now(); laeuft = false;
      c.neuZeichnen();
    } catch { daten = null; stand = schluessel; um = Date.now(); laeuft = false; }   // ohne Netz bleibt die Zeile weg
  }

  // Nur für Flächen in Bögen, deren Kitzfunde man sieht; sonst sähe jede Wiese dort „ohne Fund“ aus
  return function fuerFeld(feld) {
    const sieht = b => c.adminModus() || c.bogenIds('kitz').includes(b);
    if (!sieht(feld.bogen_id)) return null;
    if (!laeuft && (stand !== fuer() || Date.now() - um > 300000)) laden();
    if (!daten || stand !== fuer()) return null;
    const felder = [...S.feldstuecke, ...daten.frueher].filter(f => sieht(f.bogen_id));
    return blitz(auswertung(feld, felder, daten.absuchen, daten.kitze, S.datum));
  };
}
