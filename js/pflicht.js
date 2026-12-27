// Pflichtfelder beim Abschuss. Ohne eigene Regel des Bogens ist sind Gewicht und Alter bei Reh- und Rotwild Pflicht.
const STANDARD = ['Rehwild', 'Rotwild'];

export const alterPflicht = (regeln, bogen, wildart) => {
  const r = regeln.find(x => x.bogen_id === bogen && x.wildart === wildart);
  return r && r.alter_pflicht != null ? r.alter_pflicht : STANDARD.includes(wildart);
};

export const gewichtPflicht = (regeln, bogen, wildart) => {
  const r = regeln.find(x => x.bogen_id === bogen && x.wildart === wildart);
  return r ? r.pflicht : STANDARD.includes(wildart);
};
