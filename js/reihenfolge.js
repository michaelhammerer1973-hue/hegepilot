// Eigene Reihenfolge der Mitglieder-Kacheln: gemerkte Liste zuerst, Neue hängen hinten an
export function sortiere(personen, liste) {
  const platz = new Map((liste || []).map((id, i) => [id, i]));
  return [...personen].sort((a, b) => (platz.get(a.id) ?? platz.size) - (platz.get(b.id) ?? platz.size));
}

// Die Person um einen Platz nach oben (-1) oder unten (+1); liefert die neue Liste aller Kennungen
export function verschiebe(ids, id, richtung) {
  const neu = [...ids], i = neu.indexOf(id), j = i + richtung;
  if (i < 0 || j < 0 || j >= neu.length) return neu;
  [neu[i], neu[j]] = [neu[j], neu[i]];
  return neu;
}
