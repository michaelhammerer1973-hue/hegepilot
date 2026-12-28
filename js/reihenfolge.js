// Eigene Reihenfolge der Mitglieder-Kacheln: gemerkte Liste zuerst, Neue hängen hinten an
export function sortiere(personen, liste) {
  const platz = new Map((liste || []).map((id, i) => [id, i]));
  return [...personen].sort((a, b) => (platz.get(a.id) ?? platz.size) - (platz.get(b.id) ?? platz.size));
}
