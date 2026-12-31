// Zeichen für Ansitzeinrichtungen: Stecknadel mit Hochsitz, die Spitze steht auf dem Standort.
// Zwei Farben (Morgen, Abend) teilen die Nadel in linke und rechte Hälfte.
export const FORM = 'M32 78C29 70 22 62.2 13.5 55.5A30 30 0 1 1 50.5 55.5C42 62.2 35 70 32 78Z';
const BILD = '<g fill="#fff"><path d="M15.5 19.5 47.5 12.5V17.5L15.5 24.5Z"/><path fill-rule="evenodd" d="M19.5 22 44.5 17V35H19.5ZM23.5 25.5V30.5H40.5V25.5Z"/><rect x="16.5" y="33.5" width="31" height="3.6" rx="1"/></g>'
  + '<g stroke="#fff" fill="none" stroke-linecap="round"><path stroke-width="3" d="M21.5 37 17.5 50M42.5 37 46.5 50"/><path stroke-width="2.4" d="M28.6 37 27.4 53M35.4 37 36.6 53M28.2 42H35.8M27.9 47.2H36.1"/></g>';
let nummer = 0;

export function nadel(links, rechts = links, { rand = '#fff', stark = false, gestrichelt = false, breite = 24 } = {}) {
  let fuellung = links, verlauf = '';
  if (links !== rechts) {
    const id = 'hs' + (++nummer);
    fuellung = `url(#${id})`;
    verlauf = `<defs><linearGradient id="${id}"><stop offset=".5" stop-color="${links}"/><stop offset=".5" stop-color="${rechts}"/></linearGradient></defs>`;
  }
  return `<svg viewBox="0 0 64 80" width="${breite}" height="${breite * 1.25}" overflow="visible" aria-hidden="true">${verlauf}`
    + `<path d="${FORM}" fill="${fuellung}" stroke="${rand}" stroke-width="${stark ? 8 : 4}" stroke-linejoin="round"${gestrichelt ? ' stroke-dasharray="11 7"' : ''}/>${BILD}</svg>`;
}

// Entfernungsringe um den heute belegten Sitz: morgens von 0 bis 12 Uhr, abends von 12 bis 24 Uhr
export function ringeSichtbar(datum, belegt, jetzt) {
  const pad = n => String(n).padStart(2, '0');
  if (datum !== `${jetzt.getFullYear()}-${pad(jetzt.getMonth() + 1)}-${pad(jetzt.getDate())}`) return false;
  return belegt.includes(jetzt.getHours() < 12 ? 'morgen' : 'abend');
}

export function entfernungsringe(L, ebene, lat, lng) {
  for (const r of [50, 100, 150, 200]) {
    // dezent gestrichelt: hell mit dunklem Saum, damit man sie auf jedem Luftbild erkennt
    const kreis = (farbe, dicke, deckung) => L.circle([lat, lng], { radius: r, color: farbe, weight: dicke, opacity: deckung, dashArray: '4 9', fill: false, interactive: false }).addTo(ebene);
    kreis('#14201a', 2.5, 0.35); kreis('#fff', 1, 0.95);
    L.marker([lat + r / 111320, lng], { interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'ringzahl', iconSize: [44, 14], iconAnchor: [22, 7], html: `${r} m` }) }).addTo(ebene);
  }
}

// Punkt in "meter" Abstand und Richtung "grad" (0 = Nord)
export function punkt(lat, lng, meter, grad) {
  const w = grad * Math.PI / 180;
  return [lat + meter * Math.cos(w) / 111320, lng + meter * Math.sin(w) / (111320 * Math.cos(lat * Math.PI / 180))];
}

// Zugfahne am belegten Sitz: Der Wind kommt aus "aus", die Witterung zieht in die Gegenrichtung
export function zugfahne(L, ebene, lat, lng, aus, beschriftet = true, fein = false) {
  const hin = (aus + 180) % 360, p = (m, ab = 0) => punkt(lat, lng, m, hin + ab);
  const fest = { interactive: false };
  L.polygon([[lat, lng], ...[-33, -22, -11, 0, 11, 22, 33].map(ab => p(200, ab))], { ...fest, stroke: false, fillColor: '#e03131', fillOpacity: 0.28 }).addTo(ebene);
  for (const ab of [-24, -8, 8, 24]) {
    L.polyline([p(30, ab * 0.3), p(110, ab), p(190, ab * 0.85)], { ...fest, color: '#fff', weight: fein ? 1.5 : 3, opacity: 0.95, className: 'zugstreifen' }).addTo(ebene);
  }
  L.polygon([p(232), p(198, -6), p(198, 6)], { ...fest, color: '#fff', weight: 1.5, fillColor: '#e03131', fillOpacity: 1 }).addTo(ebene);
  if (beschriftet) L.marker(p(125), { interactive: false, keyboard: false, icon: L.divIcon({ className: 'ringzahl', iconSize: [70, 14], iconAnchor: [35, 7], html: 'Witterung' }) }).addTo(ebene);
}
