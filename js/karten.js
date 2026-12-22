// Kartenhintergrund: Luftbild, Straßenkarte oder topografische Karte (alle: Bayerische Vermessungsverwaltung).
// Die Wahl merkt sich das Gerät.
const L = window.L;
const MERKEN = 'hegepilot.karte';
const QUELLE = ' © Bayerische Vermessungsverwaltung (CC BY 4.0)';
const wms = (dienst, layers, mehr) => L.tileLayer.wms('https://geoservices.bayern.de/od/wms/' + dienst, {
  layers, version: '1.3.0', tileSize: 512, zoomOffset: -1, crossOrigin: 'anonymous', maxZoom: 20, ...mehr,
});
const ARTEN = [
  { id: 'luft', name: 'Luftbild', ebene: () => wms('dop/v1/dop20', 'by_dop20c', { format: 'image/jpeg', attribution: 'Luftbild' + QUELLE }) },
  { id: 'strasse', name: 'Straßenkarte', ebene: () => L.tileLayer('https://wmtsod1.bayernwolke.de/wmts/by_webkarte/smerc/{z}/{x}/{y}',
    { crossOrigin: 'anonymous', maxZoom: 20, maxNativeZoom: 18, attribution: 'Karte' + QUELLE }) },
  { id: 'topo', name: 'Topografisch', ebene: () => wms('dtk/v1/dtk25', 'by_dtk25', { format: 'image/png', attribution: 'Karte' + QUELLE }) },
];
const ZEICHEN = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 21 8l-9 5-9-5z"/><path d="m3 13 9 5 9-5"/></svg>';

let steuerung = null;
// Die Jagd-Ansicht legt den Umschalter nach unten links, die Ecke oben links gehört dort dem Wind
export function kartenwahlOrt(position) { if (steuerung && steuerung.getPosition() !== position) steuerung.setPosition(position); }

export function kartenwahl(karte) {
  let ebene = null, aktiv = '';
  const box = L.DomUtil.create('div', 'kwahl');
  const knopf = L.DomUtil.create('button', 'kwahl-knopf', box);
  const liste = L.DomUtil.create('div', 'kwahl-liste', box);
  knopf.type = 'button'; knopf.title = 'Kartendarstellung'; knopf.setAttribute('aria-label', 'Kartendarstellung');
  knopf.innerHTML = ZEICHEN;
  const offen = o => { liste.hidden = !o; knopf.setAttribute('aria-expanded', String(o)); };

  function waehle(id) {
    const art = ARTEN.find(a => a.id === id) || ARTEN[0];
    if (art.id !== aktiv) {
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
  const control = L.control({ position: 'topleft' });
  control.onAdd = () => box;
  control.addTo(karte);
  if (!steuerung) steuerung = control;
  offen(false);
  waehle(localStorage.getItem(MERKEN));
}
