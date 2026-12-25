// Flächenkarte als Bild für den Landwirt: Luftbild mit seinen Flächen, Kitz-Flächen rot, Kitzbox-Standorte.
// Das Bild wird im Handy gezeichnet und über „Teilen“ (z. B. an WhatsApp) weitergegeben.
import { LAENDER, bundesland, nachbar } from './karten.js';
const B = 1080, H = 1350, KOPF = 130, FUSS = 190;
const R = 6378137;
const merc = (lng, lat) => [R * lng * Math.PI / 180, R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))];

const ringe = g => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates
  : g.type === 'Feature' ? ringe(g.geometry) : g.type === 'FeatureCollection' ? g.features.flatMap(f => ringe(f)) : []);

// Ausschnitt: alle Kitz-Flächen (ohne Kitz-Fläche alle Flächen) mit Rand, im Seitenverhältnis des Kartenfelds
function ausschnitt(flaechen, seite) {
  const wichtig = flaechen.filter(x => x.art === 'kitz');
  const punkte = (wichtig.length ? wichtig : flaechen).flatMap(x => ringe(x.f.geometrie).flatMap(p => p[0].map(([a, b]) => merc(a, b))));
  const xs = punkte.map(p => p[0]), ys = punkte.map(p => p[1]);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
  let w = Math.max((Math.max(...xs) - Math.min(...xs)) * 1.35, 450), h = Math.max((Math.max(...ys) - Math.min(...ys)) * 1.35, 450 * seite);
  if (h / w > seite) w = h / seite; else h = w * seite;
  return [mx - w / 2, my - h / 2, mx + w / 2, my + h / 2];
}

const ladeBild = url => new Promise((ok, fehler) => {
  const img = new Image(); img.crossOrigin = 'anonymous';
  img.onload = () => ok(img); img.onerror = () => fehler(new Error('Das Luftbild konnte nicht geladen werden.'));
  img.src = url;
});

const FARBEN = { kitz: '#e03131', fertig: '#2f9e44', offen: '#ffffff' };

// flaechen: [{ f, art: 'kitz'|'fertig'|'offen' }], orte: [{ lat, lng }]
export async function zeichneFlaechenkarte({ titel, unter, flaechen, orte }) {
  const hoehe = H - KOPF - FUSS;
  const [x0, y0, x1, y1] = ausschnitt(flaechen, hoehe / B);
  const cv = document.createElement('canvas'); cv.width = B; cv.height = H;
  const g = cv.getContext('2d');
  const eigen = LAENDER[bundesland()], neben = LAENDER[nachbar(bundesland())];
  const bildVon = (l, format, mehr = {}) => ladeBild(`${l.wms}?${new URLSearchParams({ SERVICE: 'WMS', REQUEST: 'GetMap', VERSION: '1.3.0',
    LAYERS: l.ebene, STYLES: '', CRS: 'EPSG:3857', BBOX: [x0, y0, x1, y1].join(','), WIDTH: B, HEIGHT: hoehe, FORMAT: format, ...mehr })}`);
  g.drawImage(await bildVon(eigen, 'image/jpeg'), 0, KOPF, B, hoehe);
  // Nachbarland darüber (an der Grenze); fällt es aus, bleibt die Karte trotzdem brauchbar
  const daneben = await bildVon(neben, 'image/png', { TRANSPARENT: 'TRUE' }).catch(() => null);
  if (daneben) g.drawImage(daneben, 0, KOPF, B, hoehe);

  const px = ([x, y]) => [(x - x0) / (x1 - x0) * B, KOPF + (y1 - y) / (y1 - y0) * hoehe];
  g.save(); g.beginPath(); g.rect(0, KOPF, B, hoehe); g.clip();
  g.lineJoin = 'round';
  // Kitz-Flächen zuletzt, damit sie oben liegen
  const reihe = { offen: 0, fertig: 1, kitz: 2 };
  for (const { f, art } of [...flaechen].sort((a, b) => reihe[a.art] - reihe[b.art])) {
    const teile = ringe(f.geometrie);
    g.beginPath();
    for (const teil of teile) for (const ring of teil) { ring.forEach(([a, b], i) => { const p = px(merc(a, b)); if (i) g.lineTo(...p); else g.moveTo(...p); }); g.closePath(); }
    g.fillStyle = FARBEN[art]; g.globalAlpha = art === 'kitz' ? 0.45 : art === 'fertig' ? 0.3 : 0.15; g.fill('evenodd');
    g.globalAlpha = 1; g.strokeStyle = FARBEN[art]; g.lineWidth = art === 'kitz' ? 8 : 4; g.setLineDash(art === 'offen' ? [14, 10] : []); g.stroke(); g.setLineDash([]);
    if (art !== 'kitz') continue;
    const alle = teile[0][0].map(([a, b]) => px(merc(a, b)));
    const cx = (Math.min(...alle.map(p => p[0])) + Math.max(...alle.map(p => p[0]))) / 2;
    const cy = (Math.min(...alle.map(p => p[1])) + Math.max(...alle.map(p => p[1]))) / 2;
    g.font = 'bold 34px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 7; g.strokeStyle = '#000b'; g.fillStyle = '#fff';
    // Nur „KITZ“, keine Feldstücksnummern; auch bei angeschnittenen Flächen ganz im Bild halten
    const halb = g.measureText('KITZ').width / 2 + 10;
    const tx = Math.min(Math.max(cx, halb), B - halb), ty = Math.min(Math.max(cy, KOPF + 26), H - FUSS - 26);
    g.strokeText('KITZ', tx, ty); g.fillText('KITZ', tx, ty);
  }
  g.font = '56px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
  for (const o of orte) g.fillText('📍', ...px(merc(o.lng, o.lat)));
  g.restore();

  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillStyle = '#1d3a2a'; g.fillRect(0, 0, B, KOPF); g.fillRect(0, H - FUSS, B, FUSS);
  g.fillStyle = '#fff'; g.font = 'bold 44px system-ui, sans-serif'; g.fillText(titel, 32, 62, B - 64);
  g.font = '30px system-ui, sans-serif'; g.fillText(unter, 32, 108, B - 64);
  const legende = [['kitz', 'Kitz gefunden – bitte zuerst mähen'], ['fertig', 'abgesucht, mähbar'], ['offen', 'noch nicht abgesucht']];
  legende.filter(([art]) => flaechen.some(x => x.art === art)).forEach(([art, text], i) => {
    const y = H - FUSS + 24 + i * 44;
    g.fillStyle = FARBEN[art]; g.fillRect(32, y, 34, 30);
    g.fillStyle = '#fff'; g.font = '30px system-ui, sans-serif'; g.fillText(text + (art === 'kitz' && orte.length ? '  (📍 Kitzbox)' : ''), 84, y + 26, B - 120);
  });
  g.fillStyle = '#cfe3d4'; g.font = '22px system-ui, sans-serif';
  g.fillText(`Luftbild © ${eigen.quelle}${daneben ? ' · ' + neben.quelle : ''} · HegePilot`, 32, H - 18, B - 64);
  return new Promise((ok, fehler) => cv.toBlob(b => (b ? ok(b) : fehler(new Error('Die Karte konnte nicht erzeugt werden.'))), 'image/jpeg', 0.86));
}

// Vorschau mit „Teilen“: erst hier tippen, damit das Handy das Teilen-Menü öffnet
let dialog = null;
export async function karteZeigen(el, daten, dateiname) {
  if (!dialog) { dialog = el('dialog', { class: 'feedback foto' }); document.body.append(dialog); }
  const zu = el('button', { class: 'btn zux', type: 'button', 'aria-label': 'Schließen', title: 'Schließen' }, '✕'); zu.addEventListener('click', () => dialog.close());
  const kopf = () => el('div', { class: 'vkopf' }, el('h2', {}, 'Flächenkarte'), zu);
  dialog.replaceChildren(kopf(), el('p', { class: 'meldung', role: 'status' }, 'Karte wird erstellt …'));
  dialog.showModal();
  try {
    const blob = await zeichneFlaechenkarte(daten);
    const datei = new File([blob], dateiname, { type: 'image/jpeg' });
    const url = URL.createObjectURL(blob);
    dialog.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
    const acts = el('div', { class: 'acts' });
    const info = el('p', { class: 'leer' });
    if (navigator.canShare && navigator.canShare({ files: [datei] })) {
      const teilen = el('button', { class: 'btn wazeichen', type: 'button', 'aria-label': 'Bild an WhatsApp senden' }, 'WhatsApp');
      teilen.addEventListener('click', async () => { try { await navigator.share({ files: [datei] }); } catch { /* abgebrochen */ } });
      acts.append(teilen);
      info.textContent = 'Im Teilen-Menü WhatsApp und den Landwirt wählen.';
    } else info.textContent = 'Auf diesem Gerät bitte das Bild speichern und in WhatsApp als Foto anhängen.';
    acts.append(el('a', { class: 'btn speichern', href: url, download: dateiname, title: 'Bild speichern' }, 'Bild speichern'));
    dialog.replaceChildren(kopf(), el('img', { src: url, alt: 'Flächenkarte', class: 'abschussfoto' }), info, acts);
  } catch (e) { dialog.replaceChildren(kopf(), el('p', { class: 'meldung' }, e.message)); }
}
