// Blick vom Sitz: das Luftbild um einen Hochsitz, mit den Fingern so gedreht, wie man dort sitzt. Nur zum Ansehen.
// Die Karte ist ein großes Quadrat, das als Ganzes um den Sitz gedreht wird; dafür braucht es kein Zusatzmodul.
// Die Blickrichtung merkt sich das Gerät je Einrichtung.
import { nadel, punkt } from './hochsitz.js';
import { LAENDER, bundesland, nachbar, luftbild } from './karten.js';

const RICHTUNG = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'];
const HOEHE = 0.66;   // der Sitz steht im unteren Drittel, damit nach vorn viel zu sehen ist
const ABLAGE = id => `hegewerk.blick.${id}`;

export function sitzblick(sitz, andere = []) {
  const L = window.L;
  const baue = (tag, klasse, ...kinder) => { const k = document.createElement(tag); if (klasse) k.className = klasse; k.append(...kinder); return k; };
  const titel = baue('b', '', sitz.name), wohin = baue('span');
  const zu = baue('button', 'btn zux', '✕'); zu.type = 'button'; zu.title = 'Schließen'; zu.setAttribute('aria-label', 'Schließen');
  const nord = baue('button', 'btn sbnord'); nord.type = 'button'; nord.title = 'Norden nach oben'; nord.setAttribute('aria-label', 'Norden nach oben');
  nord.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 2 16 12H8z" fill="#ff6b6b"/><path d="M12 22 8 12h8z" fill="#fff"/></svg>';
  const platz = baue('div', 'sbkarte'), griff = baue('div', 'sbgriff');
  const quelle = baue('small', 'sbquelle', `© ${LAENDER[bundesland()].quelle}, © ${LAENDER[nachbar(bundesland())].quelle}`);
  const dlg = baue('dialog', 'sitzblick', platz, griff, baue('div', 'sbkopf', baue('div', '', titel, wohin), zu), nord, quelle);
  dlg.setAttribute('aria-label', `Blick von ${sitz.name}`);
  document.body.append(dlg);
  dlg.showModal();

  let dreh = 0, karte = null;
  try { dreh = Number(localStorage.getItem(ABLAGE(sitz.id))) || 0; } catch { /* egal */ }
  const ringe = [];

  // Die Karte dreht sich um "dreh" Grad; nach oben zeigt dann die Himmelsrichtung -dreh
  function zeige() {
    const blick = ((-dreh % 360) + 360) % 360;
    platz.style.transform = `rotate(${dreh}deg)`;
    dlg.style.setProperty('--dreh', `${dreh}deg`);
    wohin.textContent = `Blick nach ${RICHTUNG[Math.round(blick / 45) % 8]}`;
    nord.firstChild.style.transform = `rotate(${dreh}deg)`;
    for (const r of ringe) r.zahl.setLatLng(punkt(sitz.lat, sitz.lng, r.meter, blick));   // die Zahlen stehen immer vor dem Sitz
  }

  // Quadrat so groß, dass auch gedreht keine Ecke leer bleibt
  function groesse() {
    const b = dlg.clientWidth, h = dlg.clientHeight, x = b / 2, y = h * HOEHE;
    const r = Math.ceil(Math.hypot(Math.max(x, b - x), Math.max(y, h - y)));
    Object.assign(platz.style, { left: `${x - r}px`, top: `${y - r}px`, width: `${2 * r}px`, height: `${2 * r}px` });
    if (karte) karte.invalidateSize({ pan: false });
    if (karte) karte.setView([sitz.lat, sitz.lng], karte.getZoom(), { animate: false });
  }
  groesse();

  karte = L.map(platz, { dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false,
    zoomControl: false, attributionControl: false, zoomSnap: 0, minZoom: 15, maxZoom: 19 });
  karte.setView([sitz.lat, sitz.lng], 17);
  luftbild().addTo(karte);
  for (const meter of [50, 100, 150, 200]) {
    const kreis = (farbe, dicke, deckung) => L.circle([sitz.lat, sitz.lng], { radius: meter, color: farbe, weight: dicke, opacity: deckung, dashArray: '4 9', fill: false, interactive: false }).addTo(karte);
    kreis('#14201a', 2.5, 0.35); kreis('#fff', 1, 0.95);
    ringe.push({ meter, zahl: L.marker([sitz.lat, sitz.lng], { interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'sbzahl', iconSize: [52, 18], iconAnchor: [26, 9], html: `<span>${meter} m</span>` }) }).addTo(karte) });
  }
  // Der eigene Sitz und die Nachbarn; Zeichen und Namen bleiben aufrecht
  for (const e of [...andere.filter(a => a.id !== sitz.id), sitz]) {
    const m = L.marker([e.lat, e.lng], { interactive: false, keyboard: false, zIndexOffset: e.id === sitz.id ? 1000 : 0,
      icon: L.divIcon({ className: 'sbsitz', iconSize: [44, 44], iconAnchor: [22, 36],
        html: `<div>${nadel(e.id === sitz.id ? '#f08c00' : '#2f9e44')}<small></small></div>` }) }).addTo(karte);
    m.getElement().querySelector('small').textContent = e.id === sitz.id ? '' : e.name;
  }
  zeige();

  /* Zwei Finger drehen und vergrößern; ein Finger (oder die Maus) zieht die Karte um den Sitz herum */
  const finger = new Map();
  const winkel = (a, b) => Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
  const drehUm = grad => { dreh = (dreh + ((grad + 540) % 360) - 180) % 360; zeige(); };
  const zoomUm = stufen => karte.setZoom(Math.min(19, Math.max(15, karte.getZoom() + stufen)), { animate: false });
  const drehpunkt = () => { const r = dlg.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * HOEHE }; };
  griff.addEventListener('pointerdown', ev => { finger.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); griff.setPointerCapture?.(ev.pointerId); });
  griff.addEventListener('pointermove', ev => {
    const alt = finger.get(ev.pointerId);
    if (!alt) return;
    const neu = { x: ev.clientX, y: ev.clientY };
    if (finger.size === 1) { const m = drehpunkt(); drehUm(winkel(m, neu) - winkel(m, alt)); }
    else {
      const fest = [...finger].find(([id]) => id !== ev.pointerId)[1];
      drehUm(winkel(fest, neu) - winkel(fest, alt));
      const vorher = Math.hypot(alt.x - fest.x, alt.y - fest.y), jetzt = Math.hypot(neu.x - fest.x, neu.y - fest.y);
      if (vorher > 20 && jetzt > 20) zoomUm(Math.log2(jetzt / vorher));
    }
    finger.set(ev.pointerId, neu);
  });
  for (const art of ['pointerup', 'pointercancel']) griff.addEventListener(art, ev => finger.delete(ev.pointerId));
  griff.addEventListener('wheel', ev => { ev.preventDefault(); zoomUm(ev.deltaY < 0 ? 0.25 : -0.25); }, { passive: false });

  nord.addEventListener('click', () => { dreh = 0; zeige(); });
  zu.addEventListener('click', () => dlg.close());
  addEventListener('resize', groesse);
  dlg.addEventListener('close', () => {
    try { localStorage.setItem(ABLAGE(sitz.id), String(Math.round(dreh))); } catch { /* egal */ }
    removeEventListener('resize', groesse);
    karte.remove();
    dlg.remove();
  });
}
