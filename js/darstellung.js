// Hell/Dunkel: ohne Wahl folgt die App dem Gerät. Der Mond im Benutzermenü schaltet um, die Wahl wird im Gerät gemerkt.
const SCHLUESSEL = 'hegewerk.darstellung';

function anwenden(wert) {
  document.documentElement.style.colorScheme = wert === 'hell' ? 'light' : wert === 'dunkel' ? 'dark' : '';
}
const gemerkt = () => localStorage.getItem(SCHLUESSEL) || '';
anwenden(gemerkt());

export function mondKnopf(knopf) {
  if (!knopf) return;
  const geraet = window.matchMedia('(prefers-color-scheme: dark)');
  const dunkel = () => (gemerkt() ? gemerkt() === 'dunkel' : geraet.matches);
  const zeige = () => knopf.setAttribute('aria-pressed', String(dunkel()));
  knopf.addEventListener('click', () => {
    const neu = dunkel() ? 'hell' : 'dunkel';
    localStorage.setItem(SCHLUESSEL, neu);
    anwenden(neu);
    zeige();
  });
  geraet.addEventListener('change', zeige);
  zeige();
}
