// Wildarten und Klassen wie in der Streckenliste A (Schalenwild) und B (sonstige Wildarten), Bayern
const m = 'männlich', w = 'weiblich';
const HIRSCHE = ['Hirsch I', 'Hirsch IIa', 'Hirsch IIb', 'Hirsch III'].map(k => [k, m]);
const ROTTE = [...HIRSCHE, ['Alttier', w], ['Schmaltier', w], ['Kalb', null]];

// Liste A: je Wildart die Spalten; das Geschlecht ergibt sich aus der Klasse
export const SCHALEN = {
  Rehwild: [['Bock', m], ['Geiß/Schmalreh', w], ['Kitz', null]],
  Schwarzwild: [['Keiler', m], ['Bache', w], ['Überläufer ♂', m], ['Überläufer ♀', w], ['Frischling ♂', m], ['Frischling ♀', w]],
  Rotwild: ROTTE,
  Gamswild: [['Bock Ia', m], ['Bock Ib', m], ['Bock IIa', m], ['Bock IIb', m], ['Geiß', w], ['Jährling', null], ['Kitz', null]],
  Damwild: ROTTE,
  Sikawild: ROTTE,
  Muffelwild: [...['Widder Ia', 'Widder Ib', 'Widder IIa', 'Widder IIb'].map(k => [k, m]), ['Altschaf', w], ['Schmalschaf', w], ['Lamm', null]],
};

export const HAARWILD = ['Feldhase', 'Schneehase', 'Wildkaninchen', 'Murmeltier', 'Fuchs', 'Steinmarder', 'Baummarder', 'Fischotter', 'Iltis',
  'Hermelin', 'Mauswiesel', 'Dachs', 'Waschbär', 'Marderhund', 'Nutria', 'Luchs', 'Wildkatze', 'Biber'];
export const FEDERWILD = ['Auerwild', 'Birkwild', 'Rackelwild', 'Rebhuhn', 'Fasan', 'Ringeltaube', 'Türkentaube', 'Waldschnepfe', 'Blässhuhn',
  'Höckerschwan', 'Graureiher', 'Gänsesäger', 'Graugans', 'Saatgans', 'Kanadagans', 'Nilgans', 'Stockente', 'Krickente', 'Knäkente',
  'Tafelente', 'Reiherente', 'Lachmöwe', 'Silbermöwe', 'Mäusebussard', 'Habicht', 'Sperber', 'Falke', 'Elster', 'Eichelhäher',
  'Rabenkrähe', 'Kolkrabe'];

// Reihenfolge wie in der Streckenliste
export const ALLE = [...Object.keys(SCHALEN), ...HAARWILD, ...FEDERWILD];
// Zeilen unter „Pflichtfelder“
export const WILDARTEN = [...Object.keys(SCHALEN), 'Fuchs', 'Dachs', 'Feldhase', 'Stockente', 'Rabenkrähe', 'Biber'];
const START = ['Rehwild', 'Schwarzwild', 'Fuchs', 'Feldhase', 'Stockente'];

export const istSchalen = art => !!SCHALEN[art];
export const geschlechtVon = (art, klasse) => ((SCHALEN[art] || []).find(k => k[0] === klasse) || [])[1] || null;
// Trophäenträger: nur bei ihnen wird nach dem Alter gefragt; Pflicht höchstens beim männlichen Stück
export const istTrophaee = klasse => /^(Bock|Hirsch|Keiler|Widder|Geiß$)/.test(klasse || '');
export const jugendAlter = klasse => (/^(Kitz|Kalb|Lamm|Frischling)/.test(klasse || '') ? 0 : /^(Jährling|Schmal|Überläufer)/.test(klasse || '') ? 1 : null);

// Die häufigsten im Revierbogen zuerst, aufgefüllt mit der Startreihenfolge
export const haeufige = (zahlen, n = 5) => [...new Set([...[...zahlen].sort((a, b) => b.n - a.n).map(z => z.wildart), ...START])].slice(0, n);

// Volltextsuche: Treffer am Wortanfang zuerst, dann irgendwo im Namen
export function suche(text) {
  const t = text.trim().toLocaleLowerCase('de');
  if (!t) return ALLE;
  const klein = a => a.toLocaleLowerCase('de');
  return [...ALLE.filter(a => klein(a).startsWith(t)), ...ALLE.filter(a => !klein(a).startsWith(t) && klein(a).includes(t))];
}

// Für Einträge von früher ohne Klasse: nur vorschlagen, was eindeutig ist
export function klasseVorschlag({ wildart, geschlecht, alter_jahre: j }) {
  if (j == null) return null;
  const s = geschlecht === w;
  if (wildart === 'Rehwild') return j === 0 ? 'Kitz' : s ? 'Geiß/Schmalreh' : 'Bock';
  if (wildart === 'Schwarzwild') return j === 0 ? `Frischling ${s ? '♀' : '♂'}` : j === 1 ? `Überläufer ${s ? '♀' : '♂'}` : s ? 'Bache' : 'Keiler';
  if (wildart === 'Rotwild') return j === 0 ? 'Kalb' : s ? (j === 1 ? 'Schmaltier' : 'Alttier') : null;
  return null;
}

export const stueck = l => l.reduce((s, a) => s + (a.anzahl || 1), 0);
// „3 × Stockente“, „Rehwild, Bock“
export const abschussText = a => `${a.anzahl > 1 ? `${a.anzahl} × ` : ''}${a.wildart}${a.klasse || a.geschlecht ? `, ${a.klasse || a.geschlecht}` : ''}${a.fallwild ? ' (Fallwild)' : ''}`;
