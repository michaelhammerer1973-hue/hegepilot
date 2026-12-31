// Rechnen rund um den Wind, ohne Netz und ohne Oberfläche (mit Prüfwerten getestet).
export const kmh = ms => Math.round(ms * 3.6);
export const knoten = ms => ms * 1.944;
const RICHTUNGEN = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];
const stelle = grad => Math.round(((grad % 360) + 360) % 360 / 45) % 8;
export const richtung = grad => RICHTUNGEN[stelle(grad)];
// Für das kleine Zeichen auf der Karte
export const richtungKurz = grad => ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'][stelle(grad)];

// Fiedern wie auf der Wetterkarte: Dreieck 50, ganze 10, halbe 5 Knoten; unter 2,5 Knoten windstill
export function fiedern(ms) {
  const k = knoten(ms);
  if (k < 2.5) return { still: true, dreiecke: 0, ganze: 0, halbe: 0 };
  let rest = Math.round(k / 5) * 5;
  const dreiecke = Math.floor(rest / 50); rest -= dreiecke * 50;
  const ganze = Math.floor(rest / 10); rest -= ganze * 10;
  return { still: false, dreiecke, ganze, halbe: rest / 5 };
}

export const windText = e => (fiedern(e.ms).still ? 'fast windstill' : `Wind aus ${richtung(e.richtung)}, ${kmh(e.ms)} km/h`);

// Eintrag der Vorhersage, der einem Zeitpunkt am nächsten liegt; schritt = Abstand der Einträge in Stunden.
// Liegt nichts in der Nähe, kommt null zurück.
export function eintragFuer(reihe, zeit) {
  let beste = -1, abstand = Infinity;
  (reihe || []).forEach((e, i) => { const a = Math.abs(Date.parse(e.z) - zeit); if (a < abstand) { abstand = a; beste = i; } });
  if (beste < 0) return null;
  const a = reihe[Math.min(beste, reihe.length - 2)], b = reihe[Math.min(beste, reihe.length - 2) + 1];
  const schritt = a && b ? Math.round((Date.parse(b.z) - Date.parse(a.z)) / 3600000) : 1;
  return abstand <= Math.max(1, schritt / 2) * 3600000 ? { ...reihe[beste], schritt } : null;
}

export const VERALTET_NACH = 6 * 3600000;
export const veraltet = (abgerufen, jetzt = Date.now()) => jetzt - Date.parse(abgerufen) > VERALTET_NACH;

// Richtung, aus der der Wind für die Zugfahne am belegten Sitz kommt. null: keine brauchbare Vorhersage oder windstill
export function zugWind(daten, jetzt = Date.now()) {
  if (!daten || veraltet(daten.abgerufen, jetzt)) return null;
  const e = eintragFuer(daten.reihe, jetzt);
  return e && !fiedern(e.ms).still ? e.richtung : null;
}

// Ansitzplanung: Wind zu einer gewählten Zeit (Sonnenauf- oder -untergang). Mit "grund", wenn es nichts zu zeigen gibt
export function planWind(daten, zeit, jetzt = Date.now()) {
  if (!daten) return { grund: 'keine Wetterdaten' };
  if (veraltet(daten.abgerufen, jetzt)) return { grund: 'Wetterdaten veraltet' };
  const e = zeit != null && eintragFuer(daten.reihe, +zeit);
  if (!e) return { grund: 'keine Vorhersage für diese Zeit' };
  return fiedern(e.ms).still ? { grund: 'fast windstill' } : { richtung: e.richtung, ms: e.ms };
}
