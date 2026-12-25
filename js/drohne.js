// Flächen als KML für die Drohne: je Fläche eine Datei mit genau einem Umriss (so liest DJI Pilot sie ein),
// mehrere zusammen als ZIP. Nur Umriss und Bezeichnung, keine Telefonnummern.
const xml = s => String(s).replace(/[&<>"]/g, z => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[z]));
const UMLAUTE = { ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss' };
// Dateinamen ohne Umlaute und Sonderzeichen, damit jede Fernsteuerung sie anzeigt
export const sauber = s => String(s || '').replace(/[äöüÄÖÜß]/g, z => UMLAUTE[z]).normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);

// Äußere Ringe aus beliebigem GeoJSON (Löcher entfallen)
export function ringe(g) {
  if (!g) return [];
  if (g.type === 'FeatureCollection') return g.features.flatMap(ringe);
  if (g.type === 'Feature') return ringe(g.geometry);
  if (g.type === 'Polygon') return [g.coordinates[0]];
  if (g.type === 'MultiPolygon') return g.coordinates.map(p => p[0]);
  return [];
}

export function kml(name, ring) {
  const p = ring.map(([lng, lat]) => [lng, lat]);
  if (p.length && (p[0][0] !== p[p.length - 1][0] || p[0][1] !== p[p.length - 1][1])) p.push(p[0]);
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
<name>${xml(name)}</name>
<Placemark>
<name>${xml(name)}</name>
<Polygon><outerBoundaryIs><LinearRing><coordinates>
${p.map(([lng, lat]) => `${lng.toFixed(7)},${lat.toFixed(7)},0`).join('\n')}
</coordinates></LinearRing></outerBoundaryIs></Polygon>
</Placemark>
</Document>
</kml>
`;
}

// Dateiliste: Landwirt_Fs<Nr>_<Name>.kml, gleiche Namen werden nummeriert
export function dateien(flaechen, landwirtName) {
  const benutzt = new Set(), aus = [];
  for (const f of flaechen) {
    const teile = ringe(f.geometrie).filter(r => r.length >= 3);
    teile.forEach((ring, i) => {
      const wer = landwirtName(f.landwirt_id);
      const basis = [sauber(wer), f.nummer ? 'Fs' + sauber(f.nummer) : '', sauber(f.name), teile.length > 1 ? 'Teil' + (i + 1) : ''].filter(Boolean).join('_') || 'Flaeche';
      let datei = basis, n = 2;
      while (benutzt.has(datei.toLowerCase())) datei = `${basis}_${n++}`;
      benutzt.add(datei.toLowerCase());
      aus.push({ name: datei + '.kml', text: kml([f.nummer ? 'Fs. ' + f.nummer : '', f.name, wer].filter(Boolean).join(' '), ring) });
    });
  }
  return aus;
}

// ZIP ohne Verdichtung (KML-Dateien sind klein), ohne zusätzliche Bibliothek
const TABELLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = TABELLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const kopf = werte => { const b = new DataView(new ArrayBuffer(werte.reduce((s, w) => s + w[0], 0))); let o = 0; for (const [l, w] of werte) { if (l === 2) b.setUint16(o, w, true); else b.setUint32(o, w, true); o += l; } return new Uint8Array(b.buffer); };

export function zip(liste, wann = new Date()) {
  const zeit = (wann.getHours() << 11) | (wann.getMinutes() << 5) | (wann.getSeconds() >> 1);
  const tag = ((wann.getFullYear() - 1980) << 9) | ((wann.getMonth() + 1) << 5) | wann.getDate();
  const teile = [], verzeichnis = []; let ort = 0;
  for (const d of liste) {
    const name = new TextEncoder().encode(d.name), inhalt = d.daten || new TextEncoder().encode(d.text);
    const gemeinsam = [[2, 20], [2, 0x800], [2, 0], [2, zeit], [2, tag], [4, crc(inhalt)], [4, inhalt.length], [4, inhalt.length], [2, name.length], [2, 0]];
    const lokal = kopf([[4, 0x04034b50], ...gemeinsam]);
    teile.push(lokal, name, inhalt);
    verzeichnis.push(kopf([[4, 0x02014b50], [2, 20], ...gemeinsam, [2, 0], [2, 0], [2, 0], [4, 0], [4, ort]]), name);
    ort += lokal.length + name.length + inhalt.length;
  }
  const lang = verzeichnis.reduce((s, b) => s + b.length, 0);
  return new Blob([...teile, ...verzeichnis, kopf([[4, 0x06054b50], [2, 0], [2, 0], [2, liste.length], [2, liste.length], [4, lang], [4, ort], [2, 0]])], { type: 'application/zip' });
}

/* ---------- Fenster ---------- */
export function oeffneExport(el, { gruppen, landwirtName, datum }) {
  const dlg = el('dialog', { class: 'feedback', 'aria-label': 'Flächen für die Drohne' });
  dlg.addEventListener('close', () => dlg.remove());
  const knopf = (text, klick, klasse = '') => { const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text); b.addEventListener('click', klick); return b; };
  const status = el('p', { class: 'leer', role: 'status' });
  const laden = (blob, name) => {
    const a = el('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    status.textContent = `Heruntergeladen: ${name}`;
  };
  dlg.append(el('div', { class: 'windkopf' }, el('h3', {}, 'Flächen für die Drohne'), knopf('✕', () => dlg.close(), 'zux')));
  for (const g of gruppen) {
    const liste = dateien(g.flaechen, landwirtName);
    const b = knopf(`${g.titel} (${g.flaechen.length})`, () => {
      if (liste.length === 1) laden(new Blob([liste[0].text], { type: 'application/vnd.google-earth.kml+xml' }), liste[0].name);
      else laden(zip(liste), `Drohne_${sauber(g.kurz)}_${datum}.zip`);
    }, 'breit');
    b.disabled = !liste.length;
    dlg.append(b);
  }
  dlg.append(status, el('p', { class: 'leer' }, 'Je Fläche eine KML-Datei. ZIP vor dem Übertragen auf die SD-Karte entpacken, die Dateien gehören in die oberste Ebene.'));
  document.body.append(dlg);
  dlg.showModal();
}
