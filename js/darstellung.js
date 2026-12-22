// Hell/Dunkel: ohne Wahl folgt die App dem Gerät. Die Wahl wird im Gerät gemerkt.
const SCHLUESSEL = 'hegewerk.darstellung';

function anwenden(wert) {
  document.documentElement.style.colorScheme = wert === 'hell' ? 'light' : wert === 'dunkel' ? 'dark' : '';
}
const gemerkt = () => localStorage.getItem(SCHLUESSEL) || '';
anwenden(gemerkt());

export function darstellungWahl(auswahl) {
  if (!auswahl) return;
  auswahl.value = gemerkt();
  auswahl.addEventListener('change', () => {
    if (auswahl.value) localStorage.setItem(SCHLUESSEL, auswahl.value);
    else localStorage.removeItem(SCHLUESSEL);
    anwenden(auswahl.value);
  });
}
