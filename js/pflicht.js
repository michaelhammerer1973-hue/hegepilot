// Pflichtfelder beim Abschuss. Ohne eigene Regel des Bogens ist das Gewicht bei Reh- und Rotwild Pflicht.
const STANDARD = ['Rehwild', 'Rotwild'];

export const gewichtPflicht = (regeln, bogen, wildart) => {
  const r = regeln.find(x => x.bogen_id === bogen && x.wildart === wildart);
  return r ? r.pflicht : STANDARD.includes(wildart);
};
