// Kitz-Statistik im Umkreis einer Fläche: Wie oft wurde bei früheren Absuchen in der Nähe ein Kitz gefunden?
// Gerechnet wird nur mit dem, was die Datenbank dem Benutzer ohnehin zeigt (Kitzfunde nur im eigenen Bogen).
export const UMKREIS = 300;   // Meter von Rand zu Rand
export const MINDESTENS = 1;  // schon nach der ersten Absuche im Umkreis, der Wert schärft sich mit jeder Saison
export const HOCH = 30;       // nur darüber steht ein Blitz auf der Karte; niedrige Werte werden bewusst nicht markiert

// Alle Umrisse aus GeoJSON, egal ob Polygon, MultiPolygon, Feature oder FeatureCollection
export function ringe(g) {
  if (!g) return [];
  if (g.type === 'FeatureCollection') return g.features.flatMap(ringe);
  if (g.type === 'Feature') return ringe(g.geometry);
  if (g.type === 'Polygon') return g.coordinates.slice(0, 1);
  if (g.type === 'MultiPolygon') return g.coordinates.map(p => p[0]);
  return [];
}

const drin = ([x, y], ring) => ring.reduce((innen, [ax, ay], i) => {
  const [bx, by] = ring[(i + ring.length - 1) % ring.length];
  return (ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !innen : innen;
}, false);

function zurStrecke([x, y], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

// Kleinster Abstand zweier Flächen in Metern (0, wenn eine in der anderen liegt)
export function abstand(a, b) {
  const ra = ringe(a), rb = ringe(b);
  if (!ra.length || !rb.length) return Infinity;
  const [lng0, lat0] = ra[0][0], kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
  const meter = r => r.map(([lng, lat]) => [(lng - lng0) * kx, (lat - lat0) * ky]);
  let min = Infinity;
  for (const p of ra.map(meter)) for (const q of rb.map(meter)) {
    for (const [von, zu] of [[p, q], [q, p]]) for (const punkt of von) {
      if (drin(punkt, zu)) return 0;
      for (let i = 0; i < zu.length; i++) min = Math.min(min, zurStrecke(punkt, zu[i], zu[(i + 1) % zu.length]));
    }
  }
  return min;
}

// absuchen: Mähplan-Zeilen; kitze: Map Plan-Nr. → Anzahl. Gezählt wird nur, was vor dem gewählten Mähtag lag.
export function auswertung(feld, felder, absuchen, kitze, datum) {
  const nah = new Set(felder.filter(f => f.id === feld.id || abstand(feld.geometrie, f.geometrie) <= UMKREIS).map(f => f.id));
  const zaehlen = absuchen.filter(p => p.datum < datum && nah.has(p.feldstueck_id) && (p.abgesucht_am || kitze.has(p.id)));
  return { absuchen: zaehlen.length, mitFund: zaehlen.filter(p => kitze.has(p.id)).length, kitze: zaehlen.reduce((s, p) => s + (kitze.get(p.id) || 0), 0) };
}

// Blitz auf der Karte: nur bei genug Daten und über HOCH Prozent, sonst null
export function blitz(a) {
  if (a.absuchen < MINDESTENS) return null;
  const prozent = Math.round(a.mitFund / a.absuchen * 100);
  if (prozent <= HOCH) return null;
  return { prozent, text: `Wahrscheinlichkeit für einen Kitzfund: ${prozent}\u00a0%. Im Umkreis von ${UMKREIS} m wurde bei ${a.mitFund} von ${a.absuchen} ${a.absuchen === 1 ? 'Absuche' : 'Absuchen'} ein Kitz gefunden, im Schnitt ${(a.kitze / a.absuchen).toLocaleString('de-DE', { maximumFractionDigits: 1 })} je Absuche.` };
}
