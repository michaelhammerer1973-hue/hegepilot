// Entfernung auf der Karte messen: Start antippen, Ziel antippen. Ein Tipp auf ein Zeichen (z. B. Hochsitz) nimmt dessen Standort.
// Rechnet nur auf dem Gerät. Solange gemessen wird, lösen Tipps auf der Karte nichts anderes aus.
const L = window.L;
const BILD = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l3 3M13 7l2 2"/></svg>';

let s = null;   // läuft die Messung: { karte, ebene, punkte, kasten, tipp, zoomVorher }

export const messenAn = () => !!s;
export const meterText = m => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km`);

function zeichne() {
  s.ebene.clearLayers();
  const [a, b] = s.punkte, punkt = p => L.circleMarker(p, { radius: 6, color: '#14201a', weight: 2, fillColor: '#f4c430', fillOpacity: 1, interactive: false }).addTo(s.ebene);
  if (b) {
    L.polyline([a, b], { color: '#14201a', weight: 6, opacity: 0.7, interactive: false }).addTo(s.ebene);
    L.polyline([a, b], { color: '#f4c430', weight: 3, dashArray: '8 8', interactive: false }).addTo(s.ebene);
    punkt(b);
  }
  if (a) punkt(a);
  s.kasten.textContent = !a ? 'Startpunkt antippen' : !b ? 'Endpunkt antippen' : meterText(s.karte.distance(a, b));
}

// Fängt den Tipp ab, bevor Karte oder Zeichen ihn bekommen
function tippen(ev) {
  const ziel = ev.target;
  if (!ziel.closest?.('.leaflet-pane') && ziel !== s.karte.getContainer()) return;   // Knöpfe auf der Karte bleiben bedienbar
  ev.stopPropagation(); ev.preventDefault();
  if (s.karte.dragging.moved()) return;   // nach dem Verschieben kein Punkt
  let ort = s.karte.mouseEventToLatLng(ev);
  const icon = ziel.closest?.('.leaflet-marker-icon');
  if (icon) s.karte.eachLayer(l => { if (l._icon === icon) ort = l.getLatLng(); });
  if (s.punkte.length === 2) s.punkte = [];
  s.punkte.push(ort);
  zeichne();
}

export function messenAus() {
  if (!s) return;
  s.karte.getContainer().removeEventListener('click', s.tipp, true);
  if (s.zoomVorher) s.karte.doubleClickZoom.enable();
  s.ebene.remove(); s.kasten.remove();
  s = null;
}

function an(karte) {
  const kasten = document.createElement('div');
  kasten.className = 'messleiste'; kasten.setAttribute('role', 'status');
  L.DomEvent.disableClickPropagation(kasten);
  karte.getContainer().append(kasten);
  s = { karte, kasten, ebene: L.layerGroup().addTo(karte), punkte: [], tipp: tippen, zoomVorher: karte.doubleClickZoom.enabled() };
  karte.doubleClickZoom.disable();   // zwei schnelle Tipps sollen messen, nicht zoomen
  karte.getContainer().addEventListener('click', s.tipp, true);
  zeichne();
}

export function messKnopf(karte, neuZeichnen) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn klein icon symbol messknopf';
  b.innerHTML = BILD; b.title = 'Entfernung messen'; b.setAttribute('aria-label', 'Entfernung messen');
  b.setAttribute('aria-pressed', String(messenAn()));
  b.addEventListener('click', () => { if (s) messenAus(); else an(karte); neuZeichnen(); });
  return b;
}
