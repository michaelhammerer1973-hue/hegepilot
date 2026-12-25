// Selbst-Anmeldung: Konto anlegen, E-Mail bestätigen, dann das eigene Revier (supabase/58_selbstanmeldung.sql).
import * as api from './api.js';
import * as recht from './recht.js';
import * as abr from './abrechnung.js';

export const neuAusLink = () => new URLSearchParams(location.search).has('neu');

export async function zeigeNeuesRevier(el, fertig) {
  const main = document.querySelector('#anmeldung'), login = document.querySelector('#loginform');
  document.querySelector('#app').hidden = true; main.hidden = false; login.hidden = true;
  main.querySelector('.neubox')?.remove();
  const box = el('div', { class: 'login-box neubox' });
  main.append(box);
  const logo = () => el('img', { class: 'logo', src: 'icons/logo-login.png?v=4', width: '360', height: '288', alt: 'HegePilot' });
  const verlassen = () => { history.replaceState(null, '', location.pathname); box.remove(); login.hidden = false; };
  const zurueck = el('button', { class: 'btn', type: 'button' }, 'Zur Anmeldung');
  zurueck.addEventListener('click', () => { api.abmelden(); verlassen(); location.reload(); });

  let offen = false;
  try { offen = await api.anonym('selbstanmeldung_offen'); } catch { /* ohne Netz oder vor SQL 58 */ }
  // Der Betreiber darf zum Testen auch bei geschlossenem Schalter; die Datenbank prüft es selbst
  if (!offen && !api.eingeloggt()) { box.replaceChildren(logo(), el('p', { class: 'fehler' }, 'Neue Reviere können sich zurzeit nicht selbst anmelden.'), zurueck); return; }

  const fehler = el('p', { class: 'fehler', role: 'alert' }); fehler.hidden = true;
  const zeige = t => { fehler.textContent = t; fehler.hidden = false; };
  const ausfuehren = async (taste, fn) => {
    fehler.hidden = true; taste.disabled = true;
    try { await fn(); } catch (e) { zeige(e.message); taste.disabled = false; }
  };
  const preise = () => el('div', { class: 'preisbox' }, el('b', {}, '6 Monate kostenlos, danach je Revier und Jahr:'),
    el('ul', {}, ...abr.PAKETE.map(p => el('li', {}, `${p.name} (${p.umfang}): ${abr.euro(p.cent)}\u00a0€`))),
    el('p', { class: 'leer' }, 'Kitz-Helfer und Landwirte sind immer kostenlos. Jetzt wird nichts gebucht.'));

  if (!api.eingeloggt()) {
    const email = el('input', { type: 'email', autocomplete: 'username', required: '' });
    const pass = el('input', { type: 'password', autocomplete: 'new-password', required: '', minlength: '8' });
    const neu = el('button', { class: 'btn pri', type: 'submit' }, 'Konto anlegen');
    const habe = el('button', { class: 'btn', type: 'button' }, 'Ich habe schon ein Konto');
    const form = el('form', { class: 'einlform' }, el('label', {}, 'E-Mail', email), el('label', {}, 'Passwort (mindestens 8 Zeichen)', pass),
      el('p', { class: 'leer' }, 'Wie wir mit deinen Daten umgehen, steht in der ', recht.link('datenschutz', 'Datenschutzerklärung'), '.'), fehler, neu, habe);
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      ausfuehren(neu, async () => {
        if (await api.registrieren(email.value.trim(), pass.value, null, '?neu=1')) return zeigeNeuesRevier(el, fertig);
        box.replaceChildren(logo(), el('p', {}, el('b', {}, 'Fast geschafft: Bitte bestätige deine E-Mail-Adresse.')),
          el('p', {}, `Wir haben an ${email.value.trim()} eine E-Mail mit einem Link geschickt. Tippe darauf, dann geht es hier weiter.`),
          el('p', { class: 'leer' }, 'Nichts angekommen? Sieh im Spam-Ordner nach. Hattest du schon ein Konto, kommt keine E-Mail: Dann „Ich habe schon ein Konto“ wählen.'), zurueck, recht.linkZeile());
      });
    });
    habe.addEventListener('click', () => {
      if (!email.value.trim() || !pass.value) return zeige('Bitte E-Mail und Passwort deines Kontos eingeben.');
      ausfuehren(habe, async () => { await api.anmelden(email.value.trim(), pass.value); await zeigeNeuesRevier(el, fertig); });
    });
    box.replaceChildren(logo(), el('h2', {}, 'Neues Revier anlegen'), preise(), form, zurueck, recht.linkZeile());
    return;
  }

  const eingabe = attr => el('input', { type: 'text', maxlength: 60, ...attr });
  const vorname = eingabe({ autocomplete: 'given-name' }), nachname = eingabe({ autocomplete: 'family-name', required: '' });
  const revier = eingabe({ required: '', minlength: '3', placeholder: 'z. B. GJR Musterdorf' });
  const land = el('select', {}, el('option', { value: 'BY' }, 'Bayern'), el('option', { value: 'BW' }, 'Baden-Württemberg'));
  const nutzung = recht.haken('Ich akzeptiere die ', 'nutzung', 'Nutzungsbedingungen');
  const avv = recht.haken('Ich schließe den ', 'avv', 'Vertrag zur Auftragsverarbeitung', ' für mein Revier.');
  const los = el('button', { class: 'btn pri', type: 'submit' }, 'Revier anlegen');
  const form = el('form', { class: 'einlform' }, el('label', {}, 'Vorname', vorname), el('label', {}, 'Nachname', nachname),
    el('label', {}, 'Name des Reviers', revier), el('label', {}, 'Bundesland', land), nutzung.zeile, avv.zeile, fehler, los);
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    ausfuehren(los, async () => {
      const id = await api.aufrufen('revier_selbst_anlegen', { p_vorname: vorname.value.trim(), p_nachname: nachname.value.trim(), p_revier: revier.value.trim(), p_land: land.value });
      // Schlägt das Merken fehl, fragt die App beim Start noch einmal
      await recht.zustimmen('nutzung').catch(() => {});
      await recht.zustimmen('avv', id).catch(() => {});
      api.funktion('push', { aktion: 'betreiber' }).catch(() => {});
      localStorage.setItem('hegewerk.revier', String(id));
      verlassen(); await fertig();
    });
  });
  box.replaceChildren(logo(), el('h2', {}, 'Dein Revier'), el('p', { class: 'leer' }, `Angemeldet als ${api.meineEmail()}`), preise(), form, zurueck, recht.linkZeile());
}
