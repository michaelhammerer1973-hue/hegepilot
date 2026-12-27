// Umrisse auf der Karte zeichnen: Ecken antippen, ziehen zum Verschieben, „+“ auf einer Kante setzt eine neue Ecke dazwischen. Wird für Feldstücke und Bogengrenzen benutzt.
// Punkte sind [lat, lng]; gespeichert wird als GeoJSON [lng, lat].

import { kartenhinweis } from './dialog.js';

// Fläche in Hektar (für Reviergrößen genau genug: ebene Näherung um die Breite des ersten Punkts)
export function hektar(punkte) {
  if (punkte.length < 3) return 0;
  const m = 111320, kos = Math.cos(punkte[0][0] * Math.PI / 180);
  const xy = punkte.map(([lat, lng]) => [(lng - punkte[0][1]) * m * kos, (lat - punkte[0][0]) * m]);
  let a = 0;
  xy.forEach(([x, y], i) => { const [u, v] = xy[(i + 1) % xy.length]; a += x * v - u * y; });
  return Math.abs(a) / 2 / 10000;
}

export function polygon(punkte) {
  const ring = punkte.map(([lat, lng]) => [Math.round(lng * 1e7) / 1e7, Math.round(lat * 1e7) / 1e7]);
  return { type: 'Polygon', coordinates: [[...ring, ring[0]]] };
}

// Ecken eines einfachen Umrisses (ein Ring), sonst null
export function ecken(geo) {
  const g = geo && (geo.type === 'FeatureCollection' ? geo.features.length === 1 && geo.features[0].geometry : geo);
  if (!g || g.type !== 'Polygon' || g.coordinates.length !== 1) return null;
  return g.coordinates[0].slice(0, -1).map(([lng, lat]) => [lat, lng]);
}

// Ragen zwei Bogengrenzen wirklich ineinander? Zeichenungenauigkeiten an der gemeinsamen Grenze zählen nicht:
// Erst ein Punkt, der in beiden liegt und von beiden Linien mehr als „tiefe“ Meter entfernt ist, gilt.
export function ueberlappt(geoA, geoB, tiefe = 25) {
  const teile = geo => (!geo ? [] : geo.type === 'FeatureCollection' ? geo.features.flatMap(f => teile(f.geometry))
    : geo.type === 'Feature' ? teile(geo.geometry) : geo.type === 'Polygon' ? [geo.coordinates]
    : geo.type === 'MultiPolygon' ? geo.coordinates : []);
  const roh = [teile(geoA), teile(geoB)];
  if (!roh[0].length || !roh[1].length) return false;
  const m = 111320, kos = Math.cos(roh[0][0][0][0][1] * Math.PI / 180);
  const [a, b] = roh.map(t => t.map(p => p.map(r => r.map(([lng, lat]) => [lng * m * kos, lat * m]))));
  const rahmen = t => {
    const x = t.flatMap(p => p[0].map(q => q[0])), y = t.flatMap(p => p[0].map(q => q[1]));
    return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
  };
  const [ra, rb] = [rahmen(a), rahmen(b)];
  const x1 = Math.max(ra[0], rb[0]), y1 = Math.max(ra[1], rb[1]), x2 = Math.min(ra[2], rb[2]), y2 = Math.min(ra[3], rb[3]);
  if (x2 <= x1 || y2 <= y1) return false;
  const imRing = (x, y, r) => {
    let innen = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) innen = !innen;
    }
    return innen;
  };
  const drin = (x, y, t) => t.some(p => imRing(x, y, p[0]) && !p.slice(1).some(loch => imRing(x, y, loch)));
  const nahAmRand = (x, y, t) => t.some(p => p.some(r => r.some(([u, v], i) => {
    const [s, w] = r[(i + 1) % r.length], dx = s - u, dy = w - v;
    const k = Math.max(0, Math.min(1, ((x - u) * dx + (y - v) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - u - k * dx, y - v - k * dy) <= tiefe;
  })));
  const schritt = Math.min(tiefe, Math.max(10, Math.sqrt((x2 - x1) * (y2 - y1) / 60000)));
  for (let x = x1 + schritt / 2; x < x2; x += schritt) {
    for (let y = y1 + schritt / 2; y < y2; y += schritt) {
      if (drin(x, y, a) && drin(x, y, b) && !nahAmRand(x, y, a) && !nahAmRand(x, y, b)) return true;
    }
  }
  return false;
}

export function erzeugeZeichner({ el, karte, neuZeichnen }) {
  let Z = null, ebene = null;

  // ziel: { titel, punkte?, formular(punkte, ende, zurueck) -> Element }
  function starte(ziel) {
    Z = { ziel, punkte: [...(ziel.punkte || [])], form: null, schritte: [] };
    karte().doubleClickZoom.disable();
    // Welche Kanten ein „+“ bekommen, hängt vom Zoom ab
    karte().on('zoomend', zeichneKarte);
    neuZeichnen();
  }
  function ende() {
    if (!Z) return;
    Z = null;
    karte().off('zoomend', zeichneKarte);
    if (ebene) { ebene.remove(); ebene = null; }
    karte().doubleClickZoom.enable();
    neuZeichnen();
  }
  function punkt(latlng) {
    if (!Z || Z.form) return;
    merke();
    Z.punkte.push([latlng.lat, latlng.lng]);
    neuZeichnen();
  }

  // Stand vor jeder Änderung, für „Zurück“
  const merke = () => Z.schritte.push([...Z.punkte]);

  function umriss() {
    ebene.eachLayer(l => { if (l instanceof L.Polyline) ebene.removeLayer(l); });
    const p = Z.punkte;
    if (p.length > 1) (p.length > 2 ? L.polygon : L.polyline)(p, { color: '#ff00c8', weight: 3, fillOpacity: 0.2, interactive: false }).addTo(ebene);
  }
  function zeichneKarte() {
    if (ebene) { ebene.remove(); ebene = null; }
    if (!Z) return;
    ebene = L.layerGroup().addTo(karte());
    umriss();
    if (Z.form) return;
    Z.punkte.forEach((p, i) => {
      const icon = L.divIcon({ className: 'eckpunkt', iconSize: [28, 28], iconAnchor: [14, 14], html: '<i></i>' });
      const m = L.marker(p, { icon, draggable: true, keyboard: false }).addTo(ebene);
      m.on('dragstart', merke);
      m.on('drag', () => { const w = m.getLatLng(); Z.punkte[i] = [w.lat, w.lng]; umriss(); });
      m.on('dragend', neuZeichnen);
    });
    zwischenpunkte();
  }

  // In der Mitte jeder Kante ein „+“: antippen oder gleich an die richtige Stelle ziehen
  function zwischenpunkte() {
    const p = Z.punkte, k = karte();
    if (p.length < 2) return;
    for (let i = 0; i < (p.length > 2 ? p.length : 1); i++) {
      const a = k.latLngToContainerPoint(p[i]), b = k.latLngToContainerPoint(p[(i + 1) % p.length]);
      if (a.distanceTo(b) < 60) continue;   // sonst liegen die Punkte übereinander; dann erst hineinzoomen
      const ort = k.containerPointToLatLng(a.add(b).divideBy(2));
      const icon = L.divIcon({ className: 'eckpunkt mitte', iconSize: [28, 28], iconAnchor: [14, 14], html: '<i>+</i>' });
      const m = L.marker(ort, { icon, draggable: true, keyboard: false, title: 'Ecke dazwischen setzen' }).addTo(ebene);
      const setze = () => { const w = m.getLatLng(); merke(); Z.punkte.splice(i + 1, 0, [w.lat, w.lng]); };
      m.on('click', () => { setze(); neuZeichnen(); });
      m.on('dragstart', setze);
      m.on('drag', () => { const w = m.getLatLng(); Z.punkte[i + 1] = [w.lat, w.lng]; umriss(); });
      m.on('dragend', neuZeichnen);
    }
  }

  const knopf = (text, fn, klasse = '') => {
    const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text);
    b.addEventListener('click', fn);
    return b;
  };
  const abbruch = klick => { const b = knopf('✕', klick, 'zux abbruch'); b.title = 'Abbrechen'; b.setAttribute('aria-label', 'Abbrechen'); return b; };

  function zeichnePanel(p) {
    const n = Z.punkte.length;
    const ha = n > 2 ? ` · ${hektar(Z.punkte).toLocaleString('de-DE', { maximumFractionDigits: 1 })} ha` : '';
    if (Z.form) {
      kartenhinweis(null);
      return p.append(el('div', { class: 'leiste zeile planmodus' }, el('b', {}, Z.ziel.titel), abbruch(ende)), Z.form);
    }
    kartenhinweis(n ? `${Z.ziel.titel}: ${n} ${n === 1 ? 'Ecke' : 'Ecken'}${ha}` : `${Z.ziel.titel}: Ecken antippen`);
    const zurueck = knopf('↶ Zurück', () => {
      if (Z.schritte.length) Z.punkte = Z.schritte.pop(); else Z.punkte.pop();
      neuZeichnen();
    });
    const weiter = knopf('Weiter', () => {
      Z.form = Z.ziel.formular(Z.punkte, ende, () => { Z.form = null; neuZeichnen(); });
      neuZeichnen();
    }, 'pri');
    zurueck.disabled = !n && !Z.schritte.length; weiter.disabled = n < 3;
    p.append(el('div', { class: 'zleiste' }, abbruch(ende), zurueck, weiter));
  }

  return { starte, ende, punkt, aktiv: () => !!Z, zeichneKarte, zeichnePanel };
}
