// Kartenzeichen neben den Ansitzeinrichtungen: Tropfen (Kitzfund, Kitzbox) in der Form der
// Hochsitz-Nadel und Kapsel mit Uhrzeit (Treffpunkt, Arbeitseinsatz).
import { FORM } from './hochsitz.js';

export const ROT = '#e03131', GRUEN = '#2f9e44', ARBEIT = '#f08c00';

const SYMBOL = {
  kitz: '<path d="M8 10C4 10 2 7 3 4c3 0 5 2 6 5M16 10c4 0 6-3 5-6-3 0-5 2-6 5M7.5 11.5c0-2.5 2-3.5 4.5-3.5s4.5 1 4.5 3.5c0 4-2.5 9-4.5 9s-4.5-5-4.5-9z"/><path d="M10 13h.1M14 13h.1M11 18h2"/>',
  leute: '<circle cx="9" cy="8" r="3"/><path d="M3 19c0-4 3-6 6-6s6 2 6 6"/><circle cx="17" cy="9" r="2.3"/><path d="M17 14c3 0 4.5 2 4.5 5"/>',
  werk: '<path d="M12 8l4-4 5 5-3 3-2-2-1 1M15 11L5 21l-2-2 10-10"/>',
};
const linien = (art, farbe) => `<g fill="none" stroke="${farbe}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${SYMBOL[art]}</g>`;

// art: 'K' (Kitzfund) oder 'kitz' (Kitzbox). Die Spitze steht auf dem Standort.
export function tropfen(art, farbe = ROT, breite = 24) {
  const bild = art === 'K'
    ? `<text x="32" y="45" text-anchor="middle" font-family="system-ui,sans-serif" font-size="37" font-weight="900" fill="${farbe}">K</text>`
    : `<g transform="translate(15 15) scale(1.42)">${linien(art, farbe)}</g>`;
  return `<svg viewBox="0 0 64 80" width="${breite}" height="${breite * 1.25}" overflow="visible" aria-hidden="true">`
    + `<path d="${FORM}" fill="${farbe}" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><circle cx="32" cy="32" r="22" fill="#fff"/>${bild}</svg>`;
}

// Leaflet-Zeichen: Tippfläche 44 px, die Spitze sitzt auf dem Standort
export const tropfenIcon = (L, art, farbe) => L.divIcon({
  className: 'tzeichen', iconSize: [44, 44], iconAnchor: [22, 36], popupAnchor: [0, -28], html: tropfen(art, farbe),
});

// Auf hellen Teamfarben ist das Zeichen dunkel, sonst weiß
function kontrast(farbe) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(farbe || '');
  if (!m) return '#fff';
  const [r, g, b] = m.slice(1).map(x => parseInt(x, 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#14201a' : '#fff';
}

// art: 'leute' (Treffpunkt) oder 'werk' (Arbeitseinsatz). Ohne Uhrzeit bleibt nur der runde Kreis.
export function kapselIcon(L, art, farbe, zeit) {
  const uhr = /^\d{1,2}:\d{2}( · \d{1,2}:\d{2})?/.exec(zeit || '')?.[0] || '';   // auch zwei Zeiten
  return L.divIcon({
    className: 'kapselicon', iconSize: [0, 0], popupAnchor: [0, -32],
    html: `<span class="kapsel${uhr ? '' : ' ohne'}"><i style="background:${farbe}"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">${linien(art, kontrast(farbe))}</svg></i>${uhr ? `<b>${uhr}</b>` : ''}</span>`
      + `<span class="kapselpunkt" style="background:${farbe}"></span>`,
  });
}

// Siegel in der Flächenmitte: Haken = abgesucht (weißer Kreis), Doppelhaken = gemäht (Kreis in Teamfarbe).
// Helle Teamfarben werden für den Kontrast etwas abgedunkelt.
export const STROH = '#efe6c8';
const satt = farbe => `color-mix(in srgb,${farbe} 78%,#000)`;
export function siegel(art, farbe, groesse = 26) {
  const doppelt = art === 'gemaeht';
  return `<svg viewBox="0 0 28 28" width="${groesse}" height="${groesse}" aria-hidden="true">`
    + `<circle cx="14" cy="14" r="12.5" style="fill:${doppelt ? satt(farbe) : '#fff'};stroke:${doppelt ? '#fff' : satt(farbe)};stroke-width:2"/>`
    + `<path d="${doppelt ? 'M6.5 14.5l3.5 3.8 6.5-7.8M14.5 17l1.3 1.3 6.2-7.8' : 'M8.5 14.5l4 4 7-8.5'}" style="fill:none;stroke:${doppelt ? '#fff' : satt(farbe)};stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round"/></svg>`;
}
export const siegelIcon = (L, art, farbe) => L.divIcon({ className: 'siegel', iconSize: [26, 26], iconAnchor: [13, 13], html: siegel(art, farbe) });
// Auf jeder Zoomstufe sichtbar, herausgezoomt entsprechend kleiner
export function siegelZoom(karte) {
  if (karte.siegelZoom) return;
  karte.siegelZoom = () => karte.getContainer().style.setProperty('--siegel', Math.min(1, Math.max(.42, 1 - (16 - karte.getZoom()) * .15)));
  karte.on('zoomend', karte.siegelZoom);
  karte.whenReady(karte.siegelZoom);
}
