// Selbst-Anmeldung: Konto anlegen, E-Mail bestätigen, dann das eigene Revier (supabase/58_selbstanmeldung.sql).
import * as api from './api.js';
import * as recht from './recht.js';
import * as abr from './abrechnung.js';
import { passwortFeld } from './dialog.js';

export const neuAusLink = () => new URLSearchParams(location.search).has('neu');

export async function zeigeNeuesRevier(el, fertig) {
  const main = document.querySelector('#anmeldung'), login = document.querySelector('#loginform');
  document.querySelector('#app').hidden = true; main.hidden = false; login.hidden = true;
  main.querySelector('.neubox')?.remove();
  const box = el('div', { class: 'login-box neubox' });
  main.append(box);
  const logo = () => el('img', { class: 'neulogo', src: 'icons/logo-kopf.png?v=4', width: '911', height: '192', alt: 'HegePilot' });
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
  // Werbung mit dem Preis je Jäger; bei Unlimited ist die Annahme (10 Jäger) immer mit genannt
  const JE_JAEGER = { small: { bis: 'bis 2 Jäger', teiler: 2, wofuer: 'Auch für reine Kitzrettung: deckt Server und Updates' }, medium: { bis: 'bis 6 Jäger', teiler: 6 },
    unlimited: { bis: 'unbegrenzte Anzahl Jäger', teiler: 10, beispiel: 'Beispiel für 10 Jäger' } };
  const preise = () => el('div', { class: 'neupreise' }, el('p', { class: 'neufrei' }, '6 Monate kostenlos'),
    el('p', { class: 'neugratis' }, 'Kitz-Helfer und Landwirte:', el('br'), el('b', {}, 'unbegrenzt, 0\u00a0€'), el('br'), 'in allen Paketen'),
    el('div', { class: 'neupakete' }, ...abr.PAKETE.map(p => {
      const j = JE_JAEGER[p.name.toLowerCase()];
      return el('div', { class: p.name === 'Unlimited' ? 'beste' : '' },
        el('span', {}, el('b', {}, p.name), el('small', {}, j.bis), el('small', {}, `${abr.euro(p.cent)}\u00a0€ pro Jahr`), j.wofuer ? el('small', { class: 'wofuer' }, j.wofuer) : ''),
        el('span', { class: 'jejaeger' }, j.beispiel ? el('small', {}, j.beispiel) : '', el('strong', {}, `${abr.euro(Math.round(p.cent / j.teiler))}\u00a0€`), el('small', {}, 'je Jäger')));
    })),
    el('p', { class: 'neuhinweis' }, el('b', {}, 'Abrechnung: Paketpreis pro Jahr.')),
    el('p', { class: 'neuhinweis' }, el('b', {}, 'Du musst jetzt noch kein Paket wählen.')));

  if (!api.eingeloggt()) {
    const email = el('input', { type: 'email', autocomplete: 'username', required: '', placeholder: 'E-Mail', 'aria-label': 'E-Mail' });
    const [passBox, pass] = passwortFeld({ placeholder: 'Passwort', 'aria-label': 'Passwort' });
    const [wdhBox, wdh] = passwortFeld({ placeholder: 'Passwort wiederholen', 'aria-label': 'Passwort wiederholen' });
    const neu = el('button', { class: 'btn pri', type: 'submit' }, 'Konto anlegen');
    const habe = el('button', { class: 'btn textknopf wechsel', type: 'button' }, 'Schon registriert? ', el('b', {}, 'Anmelden'));
    const form = el('form', { class: 'einlform' }, email, passBox, el('p', { class: 'leer klein' }, api.PASSWORTREGEL), wdhBox, fehler, neu, habe,
      el('p', { class: 'leer klein' }, 'Wie wir mit deinen Daten umgehen, steht in der ', recht.link('datenschutz', 'Datenschutzerklärung'), '.'));
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      if (pass.value !== wdh.value) return zeige('Die beiden Passwörter sind verschieden.');
      ausfuehren(neu, async () => {
        if (await api.registrieren(email.value.trim(), pass.value, null, '?neu=1')) return zeigeNeuesRevier(el, fertig);
        box.replaceChildren(logo(), el('p', {}, el('b', {}, 'Fast geschafft: Bitte bestätige deine E-Mail-Adresse.')),
          el('p', {}, `Wir haben an ${email.value.trim()} eine E-Mail mit einem Link geschickt. Tippe darauf, dann geht es hier weiter.`),
          el('p', { class: 'leer' }, 'Nichts angekommen? Sieh im Spam-Ordner nach. Hattest du schon ein Konto, kommt keine E-Mail: Dann einfach anmelden.'), zurueck, recht.linkZeile());
      });
    });
    // Zur eigenen Anmeldeseite; wer dort ohne Revier ankommt, landet von selbst wieder beim Anlegen
    habe.addEventListener('click', () => { history.replaceState(null, '', location.pathname); location.reload(); });
    box.replaceChildren(logo(), preise(), el('h2', {}, 'Neues Revier anlegen'), form, recht.linkZeile());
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
