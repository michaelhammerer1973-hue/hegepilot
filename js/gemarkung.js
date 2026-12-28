// Amtliche Gemarkungsgrenzen als Vorschlag für die Reviergrenze.
// Bayern: aufbereitete Stücke vom eigenen Server (werkzeuge/gemarkungen.py), Baden-Württemberg: Abfrage beim Landesamt.
// Eine Gemarkung ist { i: Schlüssel, n: Name, g: Gemeinde, r: Ringe aus [lng, lat] }.

export const ZELLE_B = 0.1, ZELLE_L = 0.15;   // muss zu werkzeuge/gemarkungen.py passen
const BW = 'https://owsproxy.lgl-bw.de/owsproxy/wfs/WFS_LGL-BW_ALKIS_VGr_KatGr_E';
export const QUELLE = {
  BY: 'Gemarkungen: Bayer. Vermessungsverw. (CC BY 4.0), vereinfacht',
  BW: `Gemarkungen: LGL-BW (${new Date().getFullYear()}), www.lgl-bw.de, dl-de/by-2-0`,
};
const geholt = new Map();

async function hole(url) {
  if (!geholt.has(url)) {
    geholt.set(url, fetch(url).then(async r => {
      if (r.status === 404) return [];   // dort gibt es keine Gemarkung
      if (!r.ok) throw new Error('Grenzen nicht erreichbar.');
      return r.json();
    }).catch(e => { geholt.delete(url); throw e; }));
  }
  return geholt.get(url);
}

export function zellen(sued, west, nord, ost) {
  const liste = [];
  for (let b = Math.floor(sued / ZELLE_B); b <= Math.floor(nord / ZELLE_B); b++) {
    for (let l = Math.floor(west / ZELLE_L); l <= Math.floor(ost / ZELLE_L); l++) liste.push(`${b}_${l}`);
  }
  return liste;
}

export function ausWfs(daten) {
  return (daten.features || []).map(f => {
    const g = f.geometry, teile = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    return { i: String(f.properties.gemarkung_id), n: f.properties.gemarkung_name, g: f.properties.gemeinde_name,
      r: teile.flat().map(r => r.slice(0, -1)) };
  });
}

// Alle Gemarkungen, die den Ausschnitt berühren
export async function lade(land, sued, west, nord, ost) {
  if (land === 'BW') {
    const bbox = `${sued.toFixed(4)},${west.toFixed(4)},${nord.toFixed(4)},${ost.toFixed(4)},urn:ogc:def:crs:EPSG::4326`;
    const daten = await hole(`${BW}?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=nora:v_al_gemarkung&COUNT=80`
      + `&OUTPUTFORMAT=application/json&SRSNAME=urn:ogc:def:crs:EPSG::4326&BBOX=${bbox}`);
    return Array.isArray(daten) ? [] : ausWfs(daten);
  }
  const stuecke = await Promise.all(zellen(sued, west, nord, ost).slice(0, 12).map(z => hole(`daten/gmk/by/${z}.json`)));
  return stuecke.flat();
}

function imRing(lng, lat, r) {
  let innen = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > lat) !== (r[j][1] > lat) && lng < (r[j][0] - r[i][0]) * (lat - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) innen = !innen;
  }
  return innen;
}
export const enthaelt = (gmk, lat, lng) => gmk.r.filter(r => imRing(lng, lat, r)).length % 2 === 1;

const meter = lat => [111320 * Math.cos(lat * Math.PI / 180), 111320];
export function ringHektar(r) {
  const [mx, my] = meter(r[0][1]);
  let a = 0;
  r.forEach(([x, y], i) => {
    const [u, v] = r[(i + 1) % r.length];
    a += (x - r[0][0]) * mx * (v - r[0][1]) * my - (u - r[0][0]) * mx * (y - r[0][1]) * my;
  });
  return Math.abs(a) / 2 / 10000;
}

// Gewählte Gemarkungen zusammenfügen: Kanten, die zweimal vorkommen, liegen innen und fallen weg.
// Liefert die äußeren Ringe (größter zuerst) und die Zahl eingeschlossener Flächen. Splitter unter 0,5 ha zählen nicht.
export function vereinige(liste) {
  const punkt = p => p[0].toFixed(6) + ',' + p[1].toFixed(6);
  const orte = new Map(), kanten = new Map();
  for (const gmk of liste) {
    for (const r of gmk.r) {
      r.forEach((p, i) => {
        const a = punkt(p), b = punkt(r[(i + 1) % r.length]);
        if (a === b) return;
        orte.set(a, p);
        const k = a < b ? a + ';' + b : b + ';' + a;
        if (kanten.has(k)) kanten.delete(k); else kanten.set(k, [a, b]);
      });
    }
  }
  const nachbarn = new Map();
  const dazu = (a, b) => { if (!nachbarn.has(a)) nachbarn.set(a, []); nachbarn.get(a).push(b); };
  for (const [a, b] of kanten.values()) { dazu(a, b); dazu(b, a); }
  const ringe = [];
  for (const start of nachbarn.keys()) {
    while (nachbarn.get(start).length) {
      const ring = [start];
      let hier = start;
      for (;;) {
        const weiter = nachbarn.get(hier).pop();
        if (weiter === undefined) break;
        const zurueck = nachbarn.get(weiter);
        zurueck.splice(zurueck.indexOf(hier), 1);
        if (weiter === start) break;
        ring.push(weiter);
        hier = weiter;
      }
      if (ring.length >= 3) ringe.push(ring.map(k => orte.get(k)));
    }
  }
  const gross = ringe.filter(r => ringHektar(r) >= 0.5);
  const innen = r => gross.filter(a => a !== r && ringHektar(a) > ringHektar(r) && imRing(r[0][0], r[0][1], a)
    && imRing(r[1][0], r[1][1], a)).length % 2 === 1;
  const aussen = gross.filter(r => !innen(r)).sort((a, b) => ringHektar(b) - ringHektar(a));
  return { ringe: aussen, loecher: gross.length - aussen.length };
}

// So weit ausdünnen, dass man den Umriss noch von Hand anpassen kann (Douglas-Peucker)
export function vereinfache(ring, hoechstens = 250) {
  const [mx, my] = meter(ring[0][1]);
  const xy = ring.map(([x, y]) => [x * mx, y * my]);
  const fern = xy.reduce((b, p, i) => (Math.hypot(p[0] - xy[0][0], p[1] - xy[0][1]) > Math.hypot(xy[b][0] - xy[0][0], xy[b][1] - xy[0][1]) ? i : b), 0);
  for (let toleranz = 8; ; toleranz *= 1.4) {
    const bleibt = new Set([0, fern]);
    const offen = [[0, fern], [fern, xy.length]];
    while (offen.length) {
      const [a, b] = offen.pop(), p = xy[a], q = xy[b % xy.length];
      const dx = q[0] - p[0], dy = q[1] - p[1], l = dx * dx + dy * dy;
      let weit = toleranz, wo = 0;
      for (let i = a + 1; i < b; i++) {
        const t = l ? Math.max(0, Math.min(1, ((xy[i][0] - p[0]) * dx + (xy[i][1] - p[1]) * dy) / l)) : 0;
        const d = Math.hypot(xy[i][0] - p[0] - t * dx, xy[i][1] - p[1] - t * dy);
        if (d > weit) { weit = d; wo = i; }
      }
      if (wo) { bleibt.add(wo); offen.push([a, wo], [wo, b]); }
    }
    if (bleibt.size <= hoechstens) return [...bleibt].sort((a, b) => a - b).map(i => ring[i]);
  }
}
