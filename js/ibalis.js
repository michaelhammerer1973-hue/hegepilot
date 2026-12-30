// iBALIS-Import: Shape-Export (ZIP mit Feldstueck.shp/.dbf/.prj) im Browser lesen und je Bogen speichern.
// Die Datei verlässt das Gerät nicht; gespeichert werden nur FID, Nummer, Name, Fläche und Umriss.
import * as api from './api.js';
import { namenFelder, frage } from './dialog.js';
import { imBogen, bogenAn } from './jagd.js';

/* ---------- ZIP ---------- */
async function entpacken(puffer) {
  const v = new DataView(puffer), dateien = new Map();
  let ende = puffer.byteLength - 22;
  while (ende >= 0 && v.getUint32(ende, true) !== 0x06054b50) ende--;
  if (ende < 0) throw new Error('Das ist keine ZIP-Datei.');
  let o = v.getUint32(ende + 16, true);
  for (let i = 0; i < v.getUint16(ende + 10, true); i++) {
    const art = v.getUint16(o + 10, true), laenge = v.getUint32(o + 20, true), nameLen = v.getUint16(o + 28, true);
    const lokal = v.getUint32(o + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(puffer, o + 46, nameLen));
    const start = lokal + 30 + v.getUint16(lokal + 26, true) + v.getUint16(lokal + 28, true);
    dateien.set(name.split('/').pop().toLowerCase(), async () => {
      const roh = new Uint8Array(puffer, start, laenge);
      if (art === 0) return roh.slice().buffer;
      return new Response(new Blob([roh]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    });
    o += 46 + nameLen + v.getUint16(o + 30, true) + v.getUint16(o + 32, true);
  }
  return dateien;
}

/* ---------- DBF (Sachdaten) ---------- */
function leseDbf(puffer) {
  const v = new DataView(puffer), b = new Uint8Array(puffer), text = new TextDecoder('utf-8');
  const anzahl = v.getUint32(4, true), kopf = v.getUint16(8, true), satz = v.getUint16(10, true);
  const felder = [];
  for (let o = 32; b[o] !== 13; o += 32) felder.push({ name: text.decode(b.subarray(o, o + 11)).split('\0')[0], laenge: b[o + 16] });
  return Array.from({ length: anzahl }, (_, i) => {
    let o = kopf + i * satz + 1;
    const zeile = {};
    for (const f of felder) { zeile[f.name] = text.decode(b.subarray(o, o + f.laenge)).trim(); o += f.laenge; }
    return zeile;
  });
}

/* ---------- SHP (Umrisse) ---------- */
function leseShp(puffer) {
  const v = new DataView(puffer), formen = [];
  for (let o = 100; o < puffer.byteLength;) {
    const laenge = v.getInt32(o + 4) * 2, d = o + 8;
    o = d + laenge;
    const typ = v.getInt32(d, true);
    if (typ !== 5 && typ !== 15 && typ !== 25) { formen.push([]); continue; }
    const teile = v.getInt32(d + 36, true), punkte = v.getInt32(d + 40, true), xy = d + 44 + 4 * teile;
    const starts = Array.from({ length: teile }, (_, i) => v.getInt32(d + 44 + 4 * i, true));
    formen.push(starts.map((s, i) => Array.from({ length: (starts[i + 1] ?? punkte) - s },
      (_, k) => [v.getFloat64(xy + 16 * (s + k), true), v.getFloat64(xy + 16 * (s + k) + 8, true)])));
  }
  return formen;
}

/* ---------- Koordinaten: ETRS89 / UTM 32N -> Länge, Breite ---------- */
function laengeBreite([e, n]) {
  const a = 6378137, f = 1 / 298.257222101, k0 = 0.9996, e2 = f * (2 - f), ep = e2 / (1 - e2);
  const x = e - 500000, mu = n / k0 / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu);
  const s = Math.sin(p), N = a / Math.sqrt(1 - e2 * s * s), T = Math.tan(p) ** 2, C = ep * Math.cos(p) ** 2;
  const R = a * (1 - e2) / (1 - e2 * s * s) ** 1.5, D = x / (N * k0);
  const breite = p - (N * Math.tan(p) / R) * (D * D / 2 - (5 + 3 * T + 10 * C - 4 * C * C - 9 * ep) * D ** 4 / 24
    + (61 + 90 * T + 298 * C + 45 * T * T - 252 * ep - 3 * C * C) * D ** 6 / 720);
  const laenge = (D - (1 + 2 * T + C) * D ** 3 / 6 + (5 - 2 * C + 28 * T - 3 * C * C + 8 * ep + 24 * T * T) * D ** 5 / 120) / Math.cos(p);
  const grad = r => Math.round(r * 180 / Math.PI * 1e7) / 1e7;
  return [9 + grad(laenge), grad(breite)];
}

// Fläche mit Vorzeichen und Schwerpunkt eines Rings (relativ zum ersten Punkt, wegen der Rechengenauigkeit)
function ringWerte(ring) {
  const [x0, y0] = ring[0];
  let a = 0, x = 0, y = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const ax = ring[i][0] - x0, ay = ring[i][1] - y0, bx = ring[i + 1][0] - x0, by = ring[i + 1][1] - y0;
    const k = ax * by - bx * ay;
    a += k; x += (ax + bx) * k; y += (ay + by) * k;
  }
  return { flaeche: a / 2, mitte: a ? [x0 + x / (3 * a), y0 + y / (3 * a)] : [x0, y0] };
}

// Shape-Ringe: außen im Uhrzeigersinn (Fläche negativ), Löcher gegenläufig
function geometrie(ringe) {
  const werte = ringe.map(r => ({ r, ...ringWerte(r) }));
  const aussen = werte.filter(w => w.flaeche <= 0).sort((a, b) => a.flaeche - b.flaeche);
  const polygone = aussen.map(w => [w.r]);
  const als = r => ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [r] } }] });
  for (const loch of werte.filter(w => w.flaeche > 0)) {
    const i = aussen.findIndex(w => imBogen(als(w.r), loch.r[0][0], loch.r[0][1]));
    if (i >= 0) polygone[i].push(loch.r);
  }
  const wgs = polygone.map(p => p.map(r => r.map(laengeBreite)));
  return {
    geo: wgs.length === 1 ? { type: 'Polygon', coordinates: wgs[0] } : { type: 'MultiPolygon', coordinates: wgs },
    mitte: laengeBreite(aussen[0].mitte),   // Schwerpunkt der größten Teilfläche entscheidet über den Bogen
  };
}

export async function leseIbalis(puffer, boegen) {
  const dateien = await entpacken(puffer);
  const datei = n => { const d = dateien.get(n); if (!d) throw new Error(`In der ZIP-Datei fehlt ${n}. Bitte den Shape-Export aus iBALIS verwenden.`); return d(); };
  const prj = new TextDecoder().decode(await datei('feldstueck.prj'));
  if (!/UTM[ _]zone[ _]32N/i.test(prj)) throw new Error('Unerwartetes Koordinatensystem (erwartet ETRS89 / UTM 32N).');
  const zeilen = leseDbf(await datei('feldstueck.dbf')), formen = leseShp(await datei('feldstueck.shp'));
  const drin = [], draussen = [];
  zeilen.forEach((z, i) => {
    if (!formen[i] || !formen[i].length) return;
    if (!z.FID || !z.FSNr) throw new Error('Die Datei enthält kein FID oder keine Feldstücksnummer.');
    const { geo, mitte } = geometrie(formen[i]);
    const bogen = bogenAn(boegen, mitte[0], mitte[1]);
    const f = { fid: z.FID, nummer: z.FSNr, name: z.Name || '', ha: Math.round(Number(z.LFlaeche || 0) * 100) / 100, geometrie: geo };
    if (bogen) drin.push({ ...f, bogen_id: bogen.id }); else draussen.push(f);
  });
  return { drin, draussen };
}

/* ---------- Bedienfeld für den Admin ---------- */
// nurBogen(): Bogen-Admin importiert nur für seinen Bogen (Rückgabe = Bogen-ID), der Admin Gesamt für alle (null)
// Wie viel der ersten Fläche liegt auf den anderen? Raster über die erste Fläche (GeoJSON-Geometrien).
// Nachbarn mit gemeinsamer Grenze kommen so auf nahezu 0. Liefert den Anteil und die beteiligten Flächen.
export function ueberdeckung(geo, andere) {
  const als = g => (g && g.type === 'FeatureCollection' ? g : { features: g ? [{ geometry: g }] : [] });
  const eigene = als(geo);
  const punkte = eigene.features.flatMap(f => (f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat()).flat());
  if (!punkte.length) return { anteil: 0, treffer: [] };
  const xs = punkte.map(p => p[0]), ys = punkte.map(p => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const flaechen = andere.map(f => ({ f, geo: als(f.geometrie), n: 0 }));
  let innen = 0, bedeckt = 0;
  for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) {
    const x = x0 + (x1 - x0) * (i + 0.5) / 40, y = y0 + (y1 - y0) * (j + 0.5) / 40;
    if (!imBogen(eigene, x, y)) continue;
    innen++;
    const da = flaechen.find(a => imBogen(a.geo, x, y));
    if (da) { bedeckt++; da.n++; }
  }
  return { anteil: innen ? bedeckt / innen : 0, treffer: flaechen.filter(a => a.n > innen * 0.1).sort((a, b) => b.n - a.n).map(a => a.f) };
}

export function importKasten({ el, S, fertig, nurBogen = () => null }) {
  const kasten = el('div', { class: 'tool' });
  const meldung = el('p', { class: 'meldung', role: 'status' });
  const vorschau = el('div', { class: 'setzblock' });
  const datei = el('input', { type: 'file', accept: '.zip' });
  const ha = liste => liste.reduce((s, f) => s + f.ha, 0).toLocaleString('de-DE', { maximumFractionDigits: 1 });

  datei.addEventListener('change', async () => {
    vorschau.replaceChildren(); meldung.textContent = '';
    if (!datei.files[0]) return;
    try {
      const e = await leseIbalis(await datei.files[0].arrayBuffer(), S.boegen), nur = nurBogen();
      if (nur) { const fremd = e.drin.filter(f => f.bogen_id !== nur); e.drin = e.drin.filter(f => f.bogen_id === nur); e.fremd = fremd; }
      zeigeVorschau(e);
    } catch (e) { meldung.textContent = e.message; }
  });

  function zeigeVorschau({ drin, draussen, fremd = [] }) {
    const zeilen = S.boegen.filter(b => !nurBogen() || b.id === nurBogen()).map(b => { const l = drin.filter(f => f.bogen_id === b.id); return `Bogen ${b.name}: ${l.length} Feldstücke, ${ha(l)} ha`; });
    if (fremd.length) zeilen.push(`Anderer Bogen (nicht dein Bogen, wird weggelassen): ${fremd.length} Feldstücke, ${ha(fremd)} ha`);
    zeilen.push(`Außerhalb (wird weggelassen): ${draussen.length} Feldstücke, ${ha(draussen)} ha`);
    for (const z of zeilen) vorschau.append(el('div', {}, z));
    if (!drin.length) return;

    const wahl = el('select', {}, el('option', { value: '' }, 'Neuer Landwirt …'));
    for (const l of S.landwirte) wahl.append(el('option', { value: l.id }, l.name));
    const name = namenFelder({}, 'Nachname oder Betrieb'), handy = el('input', { type: 'tel', placeholder: 'z. B. 0151 2345678' });
    const neu = el('div', { class: 'setzblock' },
      ...name.knoten, el('label', { class: 'feld' }, 'Handynummer (für WhatsApp, freiwillig)', handy));
    wahl.addEventListener('change', () => { neu.hidden = !!wahl.value; });
    const knopf = el('button', { class: 'btn pri', type: 'button' }, `${drin.length} Feldstücke importieren`);
    knopf.addEventListener('click', async () => {
      knopf.disabled = true; meldung.textContent = 'Wird gespeichert …';
      try {
        // Der Admin-Modus kann inzwischen auf einem anderen Gerät ausgeschaltet worden sein
        const [a] = nurBogen() ? [{ admin_modus: true }] : await api.abfragen('revier_admins', `benutzer_id=eq.${api.meineId()}&revier_id=eq.${S.revierId}&select=admin_modus`);
        if (!a || !a.admin_modus) throw new Error('„Revieradmin“ ist ausgeschaltet. Bitte oben rechts aus- und wieder einschalten, dann erneut importieren.');
        let landwirt = Number(wahl.value);
        if (!landwirt) {
          if (name.fehlt()) throw new Error('Bitte Nachname oder Betrieb des Landwirts eingeben.');
          // Nummer in die Form für wa.me bringen: 0151… -> 49151…
          const nr = handy.value.replace(/[^0-9+]/g, '').replace(/^\+|^00/, '').replace(/^0/, '49');
          if (handy.value.trim() && !/^[0-9]{6,15}$/.test(nr)) throw new Error('Die Handynummer ist nicht gültig.');
          const [l] = await api.einfuegen('landwirte', { revier_id: S.revierId, ...name.werte(), name: name.name(), handy: nr || null });
          landwirt = l.id; S.landwirte.push(l);
          wahl.append(el('option', { value: l.id }, l.name)); wahl.value = l.id; neu.hidden = true;
        }
        const neue = new Set(drin.map(f => f.fid));
        const gewechselt = S.feldstuecke.filter(f => neue.has(f.fid) && f.landwirt_id && f.landwirt_id !== landwirt).length;
        await api.ersetzen('feldstuecke', 'revier_id,fid',
          drin.map(f => ({ ...f, revier_id: S.revierId, landwirt_id: landwirt, aktiv: true })));
        // Flächen dieses Landwirts, die in der neuen Datei nicht mehr vorkommen, ausblenden
        const da = new Set(drin.map(f => f.fid));
        const alt = S.feldstuecke.filter(f => f.landwirt_id === landwirt && f.fid && !da.has(f.fid) && (!nurBogen() || f.bogen_id === nurBogen()));
        if (alt.length) await api.aendern('feldstuecke', `id=in.(${alt.map(f => f.id).join(',')})`, { aktiv: false });
        // Selbst gezeichnete Flächen, die jetzt (teilweise) auch aus iBALIS kommen: sonst stehen sie doppelt auf der Karte
        const doppelt = S.feldstuecke.filter(f => !f.fid && (!f.landwirt_id || f.landwirt_id === landwirt) && (!nurBogen() || f.bogen_id === nurBogen()))
          .map(f => ({ f, ...ueberdeckung(f.geometrie, drin) })).filter(d => d.anteil >= 0.3);
        vorschau.replaceChildren(); datei.value = '';
        meldung.textContent = `${drin.length} Feldstücke gespeichert.` + (gewechselt ? ` ${gewechselt} vom bisherigen Landwirt übernommen.` : '') + (alt.length ? ` ${alt.length} nicht mehr vorhandene ausgeblendet.` : '');
        await fertig();
        doppelt.forEach(zeigeDoppel);
      } catch (e) { meldung.textContent = e.message; knopf.disabled = false; }
    });
    vorschau.append(el('label', { class: 'feld' }, 'Landwirt', wahl), neu, knopf);
  }

  function zeigeDoppel({ f, anteil, treffer }) {
    const name = `Fs. ${f.nummer} ${f.name || ''}`.trim();
    const auf = treffer.map(t => `Fs. ${t.nummer} ${t.name}`.trim()).join(', ');
    const weg = el('button', { class: 'btn klein loeschen', type: 'button', title: 'Gezeichnete Fläche entfernen', 'aria-label': `Gezeichnete Fläche ${name} entfernen` }, 'Entfernen');
    const zeile = el('div', { class: 'msg doppelt' }, el('p', {}, `Doppelt? Deine gezeichnete Fläche „${name}“ liegt zu ${Math.round(anteil * 100)} % auf ${auf || 'den importierten Flächen'}.`), weg);
    weg.addEventListener('click', async () => {
      if (!await frage(`Gezeichnete Fläche „${name}“ entfernen? Die Fläche aus iBALIS bleibt.`, 'Entfernen')) return;
      try {
        const antwort = await api.mitBogen(f.bogen_id, () => api.aendern('feldstuecke', `id=eq.${f.id}`, { aktiv: false }));
        if (!antwort.length) throw new Error('Nicht entfernt. Ist „Revieradmin“ noch eingeschaltet?');
        zeile.remove();
        await fertig();
      } catch (e) { meldung.textContent = e.message; }
    });
    vorschau.append(zeile);
  }

  kasten.append(el('label', { class: 'feld' }, 'iBALIS-Datei importieren (ZIP)', datei), vorschau, meldung);
  return kasten;
}
