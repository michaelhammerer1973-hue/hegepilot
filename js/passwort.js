// „Passwort vergessen“: Link anfordern und nach dem Klick in der E-Mail ein neues Passwort setzen.
import * as api from './api.js';
import { passwortFeld } from './dialog.js';

// Kommt die Seite über den Link aus der E-Mail? Die Angaben stehen hinter dem # der Adresse.
export function ausMail(hash = location.hash) {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  if (p.get('type') === 'recovery' && p.get('access_token'))
    return { access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: Number(p.get('expires_in')) || 3600 };
  if (p.get('error') || p.get('error_code')) return { abgelaufen: true };
  return null;
}

// Knopf unter der Anmeldung
export function vergessenKnopf(el) {
  const form = document.querySelector('#loginform'), email = document.querySelector('#email');
  const meldung = el('p', { class: 'leer', role: 'status' });
  const knopf = el('button', { class: 'btn textknopf', type: 'button' }, 'Passwort vergessen?');
  knopf.addEventListener('click', async () => {
    const adresse = email.value.trim();
    if (!adresse || !email.checkValidity()) { meldung.textContent = 'Bitte zuerst oben deine E-Mail-Adresse eingeben.'; email.focus(); return; }
    knopf.disabled = true; meldung.textContent = 'Wird gesendet …';
    try {
      await api.passwortAnfordern(adresse);
      meldung.textContent = 'Falls es zu dieser Adresse ein Konto gibt, kommt gleich eine E-Mail mit einem Link. Bitte auch im Spam-Ordner nachsehen.';
    } catch (e) { meldung.textContent = e.message; knopf.disabled = false; }
  });
  form.querySelector('#neurevier').before(knopf, meldung);
}

// Seite für das neue Passwort (ersetzt solange die Anmeldung). fertig() startet die App.
export function zeigeNeuesPasswort(el, link, fertig) {
  const main = document.querySelector('#anmeldung'), login = document.querySelector('#loginform');
  document.querySelector('#app').hidden = true; main.hidden = false; login.hidden = true;
  // Die Zugangsdaten aus dem Link sofort aus der Adresszeile nehmen
  history.replaceState(null, '', location.pathname);
  const logo = el('img', { class: 'logo', src: 'icons/logo-login.png?v=4', width: '360', height: '288', alt: 'HegePilot' });
  const box = el('div', { class: 'login-box' });
  const zurAnmeldung = () => { box.remove(); login.hidden = false; };
  main.append(box);
  if (link.abgelaufen) {
    const zurueck = el('button', { class: 'btn', type: 'button' }, 'Zur Anmeldung');
    zurueck.addEventListener('click', zurAnmeldung);
    box.append(logo, el('p', { class: 'fehler' }, 'Der Link ist abgelaufen oder wurde schon benutzt. Bitte fordere einen neuen an.'), zurueck);
    return;
  }
  const [einsBox, eins] = passwortFeld(), [zweiBox, zwei] = passwortFeld();
  const fehler = el('p', { class: 'fehler', role: 'alert' }); fehler.hidden = true;
  const taste = el('button', { class: 'btn pri speichern', type: 'submit', title: 'Passwort speichern' }, 'Passwort speichern');
  const form = el('form', { class: 'einlform' }, el('label', {}, 'Neues Passwort', einsBox), el('p', { class: 'leer klein' }, api.PASSWORTREGEL), el('label', {}, 'Passwort wiederholen', zweiBox), fehler, taste);
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const zeige = t => { fehler.textContent = t; fehler.hidden = false; };
    if (eins.value !== zwei.value) return zeige('Die beiden Eingaben sind verschieden.');
    fehler.hidden = true; taste.disabled = true;
    try { await api.passwortSetzen(link, eins.value); zurAnmeldung(); await fertig(); }
    catch (e) { zeige(e.message); taste.disabled = false; }
  });
  box.append(logo, el('p', {}, el('b', {}, 'Neues Passwort vergeben')), form);
}
