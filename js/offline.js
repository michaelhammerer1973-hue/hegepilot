// Markieren ohne Netz: „Übernommen“, „Abgesucht“, „Kitzfund“, „Gemäht“ und Kitzbox-Standorte werden zuerst auf dem
// Gerät gemerkt und der Reihe nach übertragen. Ob etwas erlaubt ist, entscheidet immer die Datenbank.
const SCHLUESSEL = 'hegewerk.warteschlange';

// Kein Netz, Zeitüberschreitung oder Störung beim Server: später noch einmal. Alles andere ist eine Ablehnung.
export const spaeterNochmal = e => !!(e && (e.offline || e.status === 401 || e.status === 408 || e.status === 429 || e.status >= 500));

export function erzeugeWarteschlange({ speicher, benutzer, senden, jetzt = () => Date.now() }) {
  let laeuft = null;
  const lesen = () => {
    try { const d = JSON.parse(speicher.getItem(SCHLUESSEL) || 'null'); if (d && Array.isArray(d.eintraege)) return d; } catch { /* unlesbar: neu beginnen */ }
    return { nr: 0, eintraege: [], fehler: [] };
  };
  const schreiben = d => speicher.setItem(SCHLUESSEL, JSON.stringify(d));
  const meine = d => d.eintraege.filter(e => e.benutzer === benutzer());

  function dazu(neu) {
    const d = lesen();
    // Mehrmals an der Anzahl der Kitze gedreht: es zählt nur der letzte Wert
    const gleiche = meine(d).filter(e => e.plan === neu.plan).pop();
    if (neu.art === 'kitz' && neu.wert > 0 && gleiche && gleiche.art === 'kitz' && gleiche.wert > 0 && !gleiche.gesendet) gleiche.wert = neu.wert;
    else d.eintraege.push({ ...neu, id: ++d.nr, benutzer: benutzer(), zeit: new Date(jetzt()).toISOString() });
    schreiben(d);
  }

  const offen = () => meine(lesen()).filter(e => !e.gesendet);
  const fehler = () => (lesen().fehler || []).filter(f => f.benutzer === benutzer());
  const fehlerGelesen = () => { const d = lesen(); d.fehler = (d.fehler || []).filter(f => f.benutzer !== benutzer()); schreiben(d); };

  // Überträgt der Reihe nach. Läuft schon eine Übertragung, wird auf sie gewartet.
  function uebertragen() {
    if (laeuft) return laeuft;
    laeuft = (async () => {
      let geaendert = false;
      for (;;) {
        const e = offen()[0];
        if (!e) break;
        let grund = null;
        try { await senden(e); } catch (x) { if (spaeterNochmal(x)) break; grund = x.message; }
        const d = lesen(), i = d.eintraege.findIndex(x => x.id === e.id);
        if (i >= 0) {
          // Gesendetes bleibt sichtbar, bis der Stand wieder frisch vom Server geladen ist
          if (grund === null && JSON.stringify(d.eintraege[i].wert) === JSON.stringify(e.wert)) d.eintraege[i].gesendet = jetzt();
          else if (grund !== null) { d.eintraege.splice(i, 1); (d.fehler ||= []).push({ benutzer: e.benutzer, text: `${e.text}: ${grund}` }); }
        }
        schreiben(d); geaendert = true;
      }
      return geaendert;
    })().finally(() => { laeuft = null; });
    return laeuft;
  }

  // Einen noch nicht übertragenen Eintrag zurücknehmen
  const verwerfen = id => { const d = lesen(); d.eintraege = d.eintraege.filter(e => e.id !== id || e.benutzer !== benutzer()); schreiben(d); };

  // Nach einem frischen Laden: was vor dessen Beginn gesendet war, steht jetzt im Serverstand
  function aufraeumen(ladeBeginn) {
    const d = lesen(), vorher = d.eintraege.length;
    d.eintraege = d.eintraege.filter(e => !(e.gesendet && e.gesendet <= ladeBeginn));
    if (d.eintraege.length !== vorher) schreiben(d);
  }

  // Gemerktes über den geladenen Stand legen (plan: Fläche → Planzeile, kitze: Plan → Anzahl, orte: Plan → Liste)
  function anwenden(stand, revier, datum) {
    const { plan, kitze, orte } = stand;
    for (const e of meine(lesen())) {
      if (e.revier !== revier || e.datum !== datum) continue;
      const alt = plan.get(e.feld);
      if (!alt || alt.id !== e.plan) continue;   // inzwischen aus der Planung genommen
      const p = { ...alt };
      const absuchen = () => { if (!p.abgesucht_am) { p.abgesucht_am = e.zeit; if (e.team) p.team_id = e.team; } };
      if (e.art === 'uebernehmen') p.team_id = e.wert;
      else if (e.art === 'abgesucht') { if (e.wert) absuchen(); else { p.abgesucht_am = null; kitze.delete(p.id); orte.delete(p.id); } }
      else if (e.art === 'gemaeht') p.gemaeht_am = e.wert ? e.zeit : null;
      else if (e.art === 'kitz') { if (e.wert > 0) { absuchen(); kitze.set(p.id, e.wert); } else { kitze.delete(p.id); orte.delete(p.id); } }
      else if (e.art === 'ort') {
        const liste = orte.get(p.id) || [];
        const da = liste.some(o => o.lat === e.wert.lat && o.lng === e.wert.lng);
        if (!da) orte.set(p.id, [...liste, { id: 1e12 + e.id, maehplan_id: p.id, lat: e.wert.lat, lng: e.wert.lng, name: 'von dir', erstellt_am: e.zeit, gespeichert_von: e.benutzer, wartet: !e.gesendet }]);
      }
      if (!e.gesendet) p.wartet = true;
      plan.set(e.feld, p);
    }
  }

  return { dazu, offen, fehler, fehlerGelesen, uebertragen, verwerfen, aufraeumen, anwenden };
}
