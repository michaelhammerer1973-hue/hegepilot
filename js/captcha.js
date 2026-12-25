// „Bist du ein Mensch?“ mit Cloudflare Turnstile. Ohne Site-Key in config.js passiert nichts.
// Geprüft wird in Supabase (dort steht der geheime Schlüssel); hier wird nur das Einmal-Token geholt.
import { TURNSTILE_SITE_KEY } from '../config.js';

let laden = null;
function skript() {
  if (window.turnstile) return Promise.resolve();
  if (!laden) laden = new Promise((ok, nein) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.onload = ok;
    s.onerror = () => { laden = null; s.remove(); nein(new Error('Turnstile nicht erreichbar')); };
    document.head.append(s);
  });
  return laden;
}

// Jedes Token gilt nur einmal, daher je Anfrage eine neue Prüfung. Meist unsichtbar.
export async function captchaToken() {
  if (!TURNSTILE_SITE_KEY) return null;
  // Klappt das Widget nicht, geht die Anfrage ohne Token raus; ob das reicht, entscheidet Supabase
  try { await skript(); } catch { return null; }
  const platz = document.createElement('div');
  platz.className = 'captcha';
  // Sichtbar wird die Karte nur, wenn Cloudflare wirklich eine Eingabe verlangt
  const titel = Object.assign(document.createElement('p'), { textContent: 'Kurze Sicherheitsprüfung: Bitte das Kästchen antippen.' });
  const ziel = document.createElement('div');
  ziel.className = 'captchaziel';
  platz.append(titel, ziel);
  document.body.append(platz);
  let id;
  try {
    return await new Promise(ok => {
      const fehl = () => ok(null);
      setTimeout(fehl, 60000);
      id = window.turnstile.render(ziel, {
        'before-interactive-callback': () => platz.classList.add('aktiv'), 'after-interactive-callback': () => platz.classList.remove('aktiv'), sitekey: TURNSTILE_SITE_KEY, appearance: 'interaction-only', language: 'de',
        callback: ok, 'error-callback': () => { fehl(); return true; }, 'timeout-callback': fehl });
    });
  } finally {
    if (id !== undefined) window.turnstile.remove(id);
    platz.remove();
  }
}
