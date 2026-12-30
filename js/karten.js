import { hinweis } from './dialog.js';
// Kartenhintergrund: Luftbild, Straßenkarte oder topografische Karte. Die Wahl merkt sich das Gerät.
// An der Landesgrenze wird das Luftbild des Nachbarlandes darübergelegt (außerhalb seines Landes ist es durchsichtig),
// damit es keine weißen Flächen gibt. Die Straßenkarte (basemap.de) gilt bundesweit.
const L = window.L;
const MERKEN = 'hegepilot.karte';
export const LAENDER = {
  BY: { name: 'Bayern', wms: 'https://geoservices.bayern.de/od/wms/dop/v1/dop20', ebene: 'by_dop20c', grenzen: [[47.2, 8.9], [50.6, 13.9]],
    quelle: 'Bayer. Vermessungsverw. (CC BY 4.0)' },
  BW: { name: 'Baden-Württemberg', wms: 'https://owsproxy.lgl-bw.de/owsproxy/ows/WMS_LGL-BW_ATKIS_DOP_20_C', ebene: 'IMAGES_DOP_20_RGB', grenzen: [[47.4, 7.2], [50.0, 10.7]],
    quelle: 'LGL, www.lgl-bw.de (dl-de/by-2.0)' },
};
let land = 'BY';
const karten = [];   // damit ein Wechsel des Bundeslandes alle Karten neu zeichnet
export const bundesland = () => land;
export const nachbar = l => (l === 'BY' ? 'BW' : 'BY');
export function setzeLand(neu) {
  const l = LAENDER[neu] ? neu : 'BY';
  if (l === land) return;
  land = l;
  karten.forEach(zeichne => zeichne());
}

const optionen = { version: '1.3.0', tileSize: 512, zoomOffset: -1, crossOrigin: 'anonymous', maxZoom: 20 };
export function luftbild() {
  const eigen = LAENDER[land], neben = LAENDER[nachbar(land)];
  const haupt = L.tileLayer.wms(eigen.wms, { ...optionen, layers: eigen.ebene, format: 'image/jpeg', zIndex: 1, attribution: '© ' + eigen.quelle });
  const rand = L.tileLayer.wms(neben.wms, { ...optionen, layers: neben.ebene, format: 'image/png', transparent: true, zIndex: 2,
    bounds: L.latLngBounds(neben.grenzen), attribution: '© ' + neben.quelle });
  // Das Nachbarland kommt erst, wenn das eigene Luftbild steht: so bremst es den Aufbau nicht
  const gruppe = L.layerGroup([haupt]);
  const dazu = () => { clearTimeout(uhr); gruppe.addLayer(rand); };
  const uhr = setTimeout(dazu, 5000);
  haupt.once('load', dazu);
  return gruppe;
}
const ARTEN = [
  { id: 'luft', name: 'Luftbild', ebene: luftbild },
  { id: 'strasse', name: 'Straßenkarte', ebene: () => L.tileLayer('https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_farbe/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png',
    { crossOrigin: 'anonymous', maxZoom: 20, maxNativeZoom: 18, attribution: `Karte © basemap.de / BKG (${new Date().getFullYear()}) CC BY 4.0` }) },
  // Topografisch gibt es vorerst nur aus Bayern
  { id: 'topo', name: 'Topografisch', nur: 'BY', ebene: () => L.tileLayer.wms('https://geoservices.bayern.de/od/wms/dtk/v1/dtk25',
    { ...optionen, layers: 'by_dtk25', format: 'image/png', attribution: 'Karte © ' + LAENDER.BY.quelle }) },
];
const ZEICHEN = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 21 8l-9 5-9-5z"/><path d="m3 13 9 5 9-5"/></svg>';

export function kartenwahl(karte) {
  let ebene = null, aktiv = '';
  // Quellennachweis ist Pflicht (CC BY, dl-de/by); der Hinweis auf Leaflet ist es nicht
  if (karte.attributionControl) karte.attributionControl.setPrefix(false);
  const box = L.DomUtil.create('div', 'kwahl');
  const knopf = L.DomUtil.create('button', 'kwahl-knopf', box);
  const liste = L.DomUtil.create('div', 'kwahl-liste', box);
  knopf.type = 'button'; knopf.title = 'Kartendarstellung'; knopf.setAttribute('aria-label', 'Kartendarstellung');
  knopf.innerHTML = ZEICHEN;
  const offen = o => { liste.hidden = !o; knopf.setAttribute('aria-expanded', String(o)); };

  function waehle(id, neu = false) {
    const art = ARTEN.find(a => a.id === id && (!a.nur || a.nur === land)) || ARTEN[0];
    for (const b of liste.children) b.hidden = ARTEN.some(a => a.id === b.dataset.id && a.nur && a.nur !== land);
    if (neu || art.id !== aktiv) {
      if (ebene) ebene.remove();
      ebene = art.ebene().addTo(karte);
      aktiv = art.id;
    }
    for (const b of liste.children) b.setAttribute('aria-pressed', String(b.dataset.id === aktiv));
  }
  for (const a of ARTEN) {
    const b = L.DomUtil.create('button', '', liste);
    b.type = 'button'; b.dataset.id = a.id; b.textContent = a.name;
    b.addEventListener('click', () => { waehle(a.id); localStorage.setItem(MERKEN, aktiv); offen(false); });
  }
  knopf.addEventListener('click', () => offen(liste.hidden));
  karte.on('click', () => offen(false));
  L.DomEvent.disableClickPropagation(box);
  const control = L.control({ position: 'bottomleft' });   // in allen Ansichten unten links (Auftraggeber)
  control.onAdd = () => box;
  control.addTo(karte);
  // Der Umschalter steht immer über der Quellenzeile; die ist je nach Ansicht ein bis drei Zeilen hoch
  const quellen = karte.attributionControl && karte.attributionControl.getContainer();
  if (quellen && window.ResizeObserver) {
    const abstand = () => {
      const breit = quellen.offsetWidth > karte.getContainer().clientWidth - 120;   // mittig: reicht sie bis unter die Knöpfe?
      box.style.marginBottom = breit ? `${quellen.offsetHeight + 8}px` : '';
    };
    const beobachter = new ResizeObserver(abstand);
    beobachter.observe(quellen); beobachter.observe(karte.getContainer());
  }
  offen(false);
  waehle(localStorage.getItem(MERKEN));
  karten.push(() => waehle(localStorage.getItem(MERKEN), true));
  standortanzeige(karte);
}

// Eigene Position als blauer Punkt mit Genauigkeitskreis. Sie bleibt auf dem Gerät und wird nirgends gespeichert.
function standortanzeige(karte) {
  if (!navigator.geolocation) return;
  for (const [name, hoehe] of [['genauigkeit', 390], ['standort', 640]]) {
    const ebene = karte.createPane(name);
    ebene.style.zIndex = hoehe; ebene.style.pointerEvents = 'none';
  }
  let punkt = null, kreis = null, lauf = null, ort = null, hin = false, abgelehnt = false;
  const zeigen = p => {
    ort = [p.coords.latitude, p.coords.longitude];
    if (!punkt) {
      kreis = L.circle(ort, { pane: 'genauigkeit', interactive: false, color: '#1a73e8', weight: 1, fillOpacity: 0.12 }).addTo(karte);
      punkt = L.marker(ort, { pane: 'standort', interactive: false, keyboard: false, icon: L.divIcon({ className: 'ichpunkt', iconSize: [18, 18] }) }).addTo(karte);
    }
    punkt.setLatLng(ort); kreis.setLatLng(ort).setRadius(Math.min(p.coords.accuracy || 0, 2000));
    if (hin) { hin = false; springen(); }
  };
  const springen = () => karte.setView(ort, Math.max(karte.getZoom(), 16));
  const fehler = e => {
    if (e.code !== 1) return;   // ohne Empfang läuft die Suche weiter
    abgelehnt = true; stoppen();
    if (hin) { hin = false; hinweis('Der Standort ist gesperrt. Bitte in den Einstellungen des Geräts für HegePilot erlauben.'); }
  };
  const starten = () => { if (lauf === null) lauf = navigator.geolocation.watchPosition(zeigen, fehler, { enableHighAccuracy: true, maximumAge: 5000 }); };
  const stoppen = () => { if (lauf !== null) navigator.geolocation.clearWatch(lauf); lauf = null; };
  // Im Hintergrund kein GPS: schont den Akku
  document.addEventListener('visibilitychange', () => { if (document.hidden) stoppen(); else if (!abgelehnt) starten(); });

  const knopf = L.DomUtil.create('button', 'ichknopf');
  knopf.type = 'button'; knopf.title = 'Zu meinem Standort'; knopf.setAttribute('aria-label', 'Zu meinem Standort');
  L.DomEvent.disableClickPropagation(knopf);
  knopf.addEventListener('click', () => { if (ort) return springen(); hin = true; abgelehnt = false; stoppen(); starten(); });
  const control = L.control({ position: 'bottomleft' });   // steht über dem Kartenumschalter
  control.onAdd = () => knopf;
  control.addTo(karte);
  starten();
}
