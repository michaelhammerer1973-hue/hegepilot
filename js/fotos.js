// Abschuss-Fotos (Pflicht nach den Regeln des Bogens, siehe foto_regeln). Das Foto wird am Handy verkleinert und
// im privaten Speicher abgelegt; sehen dürfen es nur der Erleger und der Admin seines Bogens.
import * as api from './api.js';

// Längste Seite höchstens 1600 Pixel, JPEG: ca. 200–400 KB
export async function verkleinere(datei, max = 1600) {
  let bild;
  try { bild = await createImageBitmap(datei, { imageOrientation: 'from-image' }); }
  catch { throw new Error('Das Foto konnte nicht gelesen werden. Bitte ein Bild (JPEG oder PNG) wählen.'); }
  const f = Math.min(1, max / Math.max(bild.width, bild.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bild.width * f); cv.height = Math.round(bild.height * f);
  cv.getContext('2d').drawImage(bild, 0, 0, cv.width, cv.height);
  return new Promise((ok, nein) => cv.toBlob(b => (b ? ok(b) : nein(new Error('Das Foto konnte nicht verarbeitet werden.'))), 'image/jpeg', 0.8));
}

// Verkleinern und hochladen; liefert den Pfad für abschuesse.foto_pfad
export async function fotoSpeichern(datei) {
  const blob = await verkleinere(datei);
  const pfad = `${api.meineId()}/${crypto.randomUUID()}.jpg`;
  await api.fotoHochladen(pfad, blob);
  return pfad;
}

let dialog = null;
export async function fotoZeigen(pfad, el, titel = 'Foto') {
  if (!dialog) { dialog = el('dialog', { class: 'feedback foto' }); document.body.append(dialog); }
  const zu = el('button', { class: 'btn zux', type: 'button', 'aria-label': 'Schließen', title: 'Schließen' }, '✕'); zu.addEventListener('click', () => dialog.close());
  const kopf = () => el('div', { class: 'vkopf' }, el('h2', {}, titel), zu);
  dialog.replaceChildren(kopf(), el('p', { class: 'meldung', role: 'status' }, 'Wird geladen …'));
  dialog.showModal();
  try {
    const url = URL.createObjectURL(await api.fotoLaden(pfad));
    dialog.replaceChildren(kopf(), el('img', { src: url, alt: titel, class: 'abschussfoto' }));
    dialog.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
  } catch (e) { dialog.replaceChildren(kopf(), el('p', { class: 'meldung' }, e.message)); }
}
