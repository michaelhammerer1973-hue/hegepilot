// Umrisse auf der Karte zeichnen: Ecken antippen, ziehen zum Verschieben. Wird für Feldstücke und Bogengrenzen benutzt.
// Punkte sind [lat, lng]; gespeichert wird als GeoJSON [lng, lat].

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

export function erzeugeZeichner({ el, karte, neuZeichnen }) {
  let Z = null, ebene = null;

  // ziel: { titel, punkte?, formular(punkte, ende, zurueck) -> Element }
  function starte(ziel) {
    Z = { ziel, punkte: [...(ziel.punkte || [])], form: null };
    karte().doubleClickZoom.disable();
    neuZeichnen();
  }
  function ende() {
    if (!Z) return;
    Z = null;
    if (ebene) { ebene.remove(); ebene = null; }
    karte().doubleClickZoom.enable();
    neuZeichnen();
  }
  function punkt(latlng) {
    if (!Z || Z.form) return;
    Z.punkte.push([latlng.lat, latlng.lng]);
    neuZeichnen();
  }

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
      m.on('drag', () => { const w = m.getLatLng(); Z.punkte[i] = [w.lat, w.lng]; umriss(); });
      m.on('dragend', neuZeichnen);
    });
  }

  const knopf = (text, fn, klasse = '') => {
    const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text);
    b.addEventListener('click', fn);
    return b;
  };
  const abbruch = klick => { const b = knopf('✕', klick, 'zux abbruch'); b.title = 'Abbrechen'; b.setAttribute('aria-label', 'Abbrechen'); return b; };

  function zeichnePanel(p) {
    const griff = el('button', { class: 'griff', type: 'button', 'aria-label': 'Bedienfeld auf- oder zuklappen' });
    griff.addEventListener('click', () => p.classList.toggle('zu'));
    p.append(griff, el('div', { class: 'leiste zeile planmodus' }, el('b', {}, Z.ziel.titel), abbruch(ende)));
    if (Z.form) return p.append(Z.form);
    const n = Z.punkte.length;
    p.append(el('p', { class: 'leer' }, n < 3
      ? `Tippe die Ecken nacheinander auf der Karte an (${n} von mindestens 3).`
      : `${n} Ecken, ${hektar(Z.punkte).toLocaleString('de-DE', { maximumFractionDigits: 2 })} ha. Ecken lassen sich ziehen.`));
    const zurueck = knopf('Letzte Ecke zurück', () => { Z.punkte.pop(); neuZeichnen(); });
    const weiter = knopf('Weiter', () => {
      Z.form = Z.ziel.formular(Z.punkte, ende, () => { Z.form = null; neuZeichnen(); });
      neuZeichnen();
    }, 'pri');
    zurueck.disabled = !n; weiter.disabled = n < 3;
    p.append(el('div', { class: 'acts zwei' }, zurueck, weiter));
  }

  return { starte, ende, punkt, aktiv: () => !!Z, zeichneKarte, zeichnePanel };
}
