// Pflichtfelder beim Abschuss: Alter, Gewicht und Foto, je Wildart oder genauer je Klasse.
// Es gilt die Regel der Klasse, sonst die der Wildart (klasse ''), sonst die Voreinstellung:
// Alter und Gewicht bei Reh- und Rotwild, beim Foto die früheren Regeln aus foto_regeln.
import { istSchalen, geschlechtVon } from './wildarten.js';

const STANDARD = ['Rehwild', 'Rotwild'];

function wert(regeln, bogen, wildart, klasse, spalte) {
  const finde = k => regeln.find(x => x.bogen_id === bogen && x.wildart === wildart && (x.klasse || '') === k);
  return (klasse ? finde(klasse)?.[spalte] : null) ?? finde('')?.[spalte] ?? null;
}

export const alterPflicht = (regeln, bogen, wildart, klasse) => wert(regeln, bogen, wildart, klasse, 'alter_pflicht') ?? STANDARD.includes(wildart);
export const gewichtPflicht = (regeln, bogen, wildart, klasse) => wert(regeln, bogen, wildart, klasse, 'pflicht') ?? STANDARD.includes(wildart);

export function fotoPflicht(regeln, fotoRegeln, bogen, wildart, klasse) {
  const eigen = wert(regeln, bogen, wildart, klasse, 'foto_pflicht');
  if (eigen != null) return eigen;
  const g = istSchalen(wildart) ? geschlechtVon(wildart, klasse) : null;
  return fotoRegeln.some(r => r.bogen_id === bogen && r.wildart === wildart && (r.geschlecht === g || (!g && !istSchalen(wildart))));
}
