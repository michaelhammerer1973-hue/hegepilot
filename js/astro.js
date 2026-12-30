// Sonne und Mond für das Revier, ohne Netz (Bibliothek astronomy-engine, als window.Astronomy geladen).
// Alle Tage sind Kalendertage in Deutschland (Europe/Berlin), auch bei der Zeitumstellung.
const A = () => globalThis.Astronomy;
const ZONE = 'Europe/Berlin';
const TEILE = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
const NACHT_ABSTAND = 90 * 60000;   // Art. 29 BayJG: 1,5 Stunden nach Sonnenuntergang bis 1,5 Stunden vor Sonnenaufgang

const teile = d => Object.fromEntries(TEILE.formatToParts(d).filter(t => t.type !== 'literal').map(t => [t.type, Number(t.value)]));
const versatz = d => { const t = teile(d); return Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second) - Math.floor(d.getTime() / 1000) * 1000; };

export const datumText = d => { const t = teile(d); return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`; };
export const plusTage = (datum, n) => new Date(Date.parse(datum + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

// Ansitzplanung: immer für heute, egal welches Datum gerade eingestellt ist. Die erste Wahl gilt ohne Tippen:
// bis 12 Uhr morgens und abends, danach abends und morgen früh.
export function planWahlen(jetzt = new Date()) {
  const heute = datumText(jetzt), abends = { slot: 'abend', titel: 'Abends', tag: heute };
  return teile(jetzt).hour % 24 < 12 ? [{ slot: 'morgen', titel: 'Morgens', tag: heute }, abends]
    : [abends, { slot: 'morgen', titel: 'Morgen früh', tag: plusTage(heute, 1) }];
}

// Mitternacht in Deutschland als Zeitpunkt
export function tagesBeginn(datum) {
  const utc = Date.parse(datum + 'T00:00:00Z');
  let z = new Date(utc - versatz(new Date(utc)));
  z = new Date(utc - versatz(z));
  return z;
}

// Uhrzeit auf die Minute gerundet, „18:00“
export const uhrzeit = d => {
  if (!d) return '–';
  const t = teile(new Date(Math.round(d.getTime() / 60000) * 60000));
  return `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;
};

const beobachter = ort => new (A().Observer)(ort.lat, ort.lng, 500);
const innerhalb = (treffer, ende) => (treffer && treffer.date < ende ? treffer.date : null);

function aufUnter(koerper, ort, datum) {
  const start = tagesBeginn(datum), ende = tagesBeginn(plusTage(datum, 1)), o = beobachter(ort);
  const suche = richtung => innerhalb(A().SearchRiseSet(koerper, o, richtung, start, 1.1), ende);
  return { auf: suche(+1), unter: suche(-1) };
}

export const sonne = (ort, datum) => aufUnter(A().Body.Sun, ort, datum);
export const mondAufUnter = (ort, datum) => aufUnter(A().Body.Moon, ort, datum);

// Liegt jetzt zwischen Sonnenuntergang und -aufgang? Dazu der Zeitpunkt, an dem das wechselt.
export function nachtPhase(ort, jetzt = new Date()) {
  const heute = datumText(jetzt), t = jetzt.getTime(), s = sonne(ort, heute);
  if (t < s.auf.getTime()) return { nacht: true, bis: s.auf.getTime() };
  if (t < s.unter.getTime()) return { nacht: false, bis: s.unter.getTime() };
  return { nacht: true, bis: sonne(ort, plusTage(heute, 1)).auf.getTime() };
}

// Bürgerliche Dämmerung (Sonne 6 Grad unter dem Horizont)
export function daemmerung(ort, datum) {
  const start = tagesBeginn(datum), ende = tagesBeginn(plusTage(datum, 1)), o = beobachter(ort);
  const suche = richtung => innerhalb(A().SearchAltitude(A().Body.Sun, o, richtung, start, 1.1, -6), ende);
  return { beginn: suche(+1), ende: suche(-1) };
}

// Jagdrechtliche Nachtzeit, die am Abend dieses Tages beginnt
export function nachtzeit(ort, datum) {
  const u = sonne(ort, datum).unter, a = sonne(ort, plusTage(datum, 1)).auf;
  return { ab: u && new Date(u.getTime() + NACHT_ABSTAND), bis: a && new Date(a.getTime() - NACHT_ABSTAND) };
}

export function istNachtzeit(ort, zeit) {
  const datum = datumText(zeit), s = sonne(ort, datum);
  return zeit >= new Date(s.unter.getTime() + NACHT_ABSTAND) || zeit <= new Date(s.auf.getTime() - NACHT_ABSTAND);
}

const PHASEN = ['Neumond', 'Zunehmende Sichel', 'Erstes Viertel', 'Zunehmender Mond', 'Vollmond', 'Abnehmender Mond', 'Letztes Viertel', 'Abnehmende Sichel'];
// Phase in Grad (0 Neumond, 180 Vollmond), beleuchteter Anteil 0 bis 1
export function mond(zeit) {
  const grad = A().MoonPhase(zeit), anteil = A().Illumination(A().Body.Moon, zeit).phase_fraction;
  // Die vier Hauptphasen nur rund einen Tag lang so nennen
  const haupt = [0, 90, 180, 270, 360].find(w => Math.abs(grad - w) <= 6.1);
  const nr = haupt !== undefined ? (haupt / 90 % 4) * 2 : Math.floor(grad / 90) * 2 + 1;
  return { grad, anteil, name: PHASEN[nr] };
}

export const naechsterVollmond = ab => A().SearchMoonPhase(180, ab, 40).date;
export const naechsterNeumond = ab => A().SearchMoonPhase(0, ab, 40).date;

// Abschnitte des Tages (in Stunden ab Mitternacht), in denen der Mond über dem Horizont steht
export function mondOben(ort, datum) {
  const start = tagesBeginn(datum), ende = tagesBeginn(plusTage(datum, 1)), o = beobachter(ort);
  const stunden = d => (d - start) / 3600000, gesamt = stunden(ende);
  const hoch = () => { const eq = A().Equator(A().Body.Moon, start, o, true, true); return A().Horizon(start, o, eq.ra, eq.dec, 'normal').altitude > -0.25; };
  const wechsel = [];
  for (const richtung of [+1, -1]) {
    let ab = start;
    for (let i = 0; i < 3; i++) {
      const t = A().SearchRiseSet(A().Body.Moon, o, richtung, ab, 1.1);
      if (!t || t.date >= ende) break;
      wechsel.push({ h: stunden(t.date), auf: richtung > 0 });
      ab = new Date(t.date.getTime() + 60000);
    }
  }
  wechsel.sort((x, y) => x.h - y.h);
  const teileListe = [];
  let von = (wechsel.length ? !wechsel[0].auf : hoch()) ? 0 : null;
  for (const w of wechsel) {
    if (w.auf) von = w.h;
    else if (von !== null) { teileListe.push([von, w.h]); von = null; }
  }
  if (von !== null) teileListe.push([von, gesamt]);
  return teileListe;
}

// Wie hell der Mond über den Tag leuchtet: Abschnitte [von, bis, Stufe] in Stunden ab Mitternacht.
// Stufe 1 schwach (steht tief, schmale Sichel oder die Sonne scheint), 2 mittel, 3 am hellsten.
// Maß ist der beleuchtete Anteil mal der Sinus der Höhe über dem Horizont; Wolken sind nicht berücksichtigt.
export function mondStufen(ort, datum) {
  const start = tagesBeginn(datum), o = beobachter(ort), gesamt = (tagesBeginn(plusTage(datum, 1)) - start) / 3600000;
  const hoehe = (koerper, zeit) => { const eq = A().Equator(koerper, zeit, o, true, true); return A().Horizon(zeit, o, eq.ra, eq.dec, 'normal').altitude; };
  const liste = [];
  for (let h = 0; h < gesamt; h += 0.25) {
    const zeit = new Date(start.getTime() + (h + 0.125) * 3600000), alt = hoehe(A().Body.Moon, zeit);
    if (alt <= -0.25) continue;
    const licht = hoehe(A().Body.Sun, zeit) > -0.8 ? 0 : mond(zeit).anteil * Math.sin(Math.max(0, alt) * Math.PI / 180);
    const stufe = licht >= 0.4 ? 3 : licht >= 0.15 ? 2 : 1, letzte = liste[liste.length - 1];
    if (letzte && letzte[2] === stufe && Math.abs(letzte[1] - h) < 0.01) letzte[1] = h + 0.25;
    else liste.push([h, h + 0.25, stufe]);
  }
  return liste;
}
