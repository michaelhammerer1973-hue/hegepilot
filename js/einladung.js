// Einladungen: Link bauen, per WhatsApp verschicken und beim Öffnen einlösen.
import { passwortFeld, frage } from './dialog.js';
import * as api from './api.js';
import * as recht from './recht.js';
import { eingabe } from './dialog.js';

const ROLLEN = { planer: 'Planer', team: 'Team-Mitglied', jaeger: 'Jäger', bogenadmin: 'Admin Revierbogen' };

// Kurz erklärt, was eine Rolle darf; erscheint beim Auswählen
export const ROLLENTEXT = {
  kitz_planer: 'Kitzsuche: Planer\n• Mähtage planen, Teams zuteilen, einladen\n• Absuchen, Kitzfunde, Nachrichten an Landwirte\n• Flächen sperren',
  kitz_team: 'Kitzsuche: Team-Mitglied\n• Wie ein Planer am Mähtag: einplanen, absuchen, Kitzfunde, Nachrichten\n• Keine Flächenverwaltung\n• Sieht nichts von der Jagd',
  jagd_planer: 'Jagd: Planer\n• Hochsitze anlegen, ändern, freigeben\n• Belegungen verwalten, Arbeitseinsätze anlegen\n• Alles, was ein Jäger darf',
  jagd_jaeger: 'Jagd: Jäger\n• Hochsitze belegen, Abschüsse melden\n• Sieht nur eigene Abschüsse\n• Kasse, Arbeitseinsätze, UVV ansehen',
  bogenadmin: 'Admin Revierbogen\n• Alle Rechte in diesem Bogen\n• Strecke, Anträge, UVV-Prüfung\n• Mitglieder, Rechte und Flächen verwalten',
};

export const einladungsLink = code => `${location.origin}${location.pathname.replace(/[^/]*$/, '')}#einladung=${code}`;
// #einladung=… aus der WhatsApp-Nachricht; ?einladung=… nach der Bestätigung der E-Mail
export const codeAusLink = () => (location.hash.match(/^#einladung=([0-9a-f]{32})$/) || location.search.match(/^\?einladung=([0-9a-f]{32})$/) || [])[1] || null;

// Der WhatsApp-Text je nach Empfänger: Revieradmin, Landwirt, Kitz-Helfer oder Jäger/Planer
export function einladungsText({ name, revier, link, admin, landwirt, kitz, jagd }) {
  const gilt = 'Der Link gilt 7 Tage und nur einmal.';
  if (admin) return `Weidmannsheil ${name}! 🦌\nschön, dass du dein Revier ${revier} mit HegePilot führen möchtest. Kitzrettung, Hochsitze, Strecke und Kasse hast du damit an einem Ort.\nÜber diesen Link legst du dein Passwort fest und kannst loslegen:\n${link}\nEr gilt 7 Tage und nur einmal. Bei Fragen melde dich einfach bei mir.\nViele Grüße`;
  if (landwirt) return `Grüß dich ${name},\ndamit wir beim Mähen gut zusammenarbeiten, kannst du in HegePilot deine Flächen sehen und uns Mähtage melden.\n${link}\n${gilt.replace('einmal.', 'einmal, für dich kostenlos.')} Danke für deine Unterstützung!`;
  if (kitz === 'team' && !jagd) return `Hallo ${name} 👋\nschön, dass du uns im Revier ${revier} bei der Kitzrettung hilfst! In HegePilot siehst du, wann es losgeht, und sagst mit einem Tipp zu.\n${link}\n${gilt} Die App ist für dich kostenlos. 🦌`;
  const was = [];
  if (jagd) was.push('Hochsitz belegen', 'Abschüsse melden');
  if (kitz) was.push(kitz === 'team' ? 'bei der Kitzrettung helfen' : 'die Kitzrettung planen');
  const liste = was.length > 1 ? `${was.slice(0, -1).join(', ')} und ${was.at(-1)}` : was[0] || 'dabei sein';
  return `${jagd ? `Weidmannsheil ${name}! 🦌` : `Hallo ${name} 👋`}\ndu bist eingeladen, im Revier ${revier} bei HegePilot mitzumachen: ${liste}.\nHier geht's los:\n${link}\n${gilt} Ich freue mich, dass du dabei bist!`;
}

// Kasten mit fertigem Link: per WhatsApp senden oder kopieren
export function linkKasten(el, daten) {
  const { code, name, handy } = daten;
  const link = einladungsLink(code);
  const text = einladungsText({ ...daten, link });
  const senden = el('a', { class: 'btn wazeichen', title: 'Per WhatsApp senden', 'aria-label': 'Per WhatsApp senden', href: `https://wa.me/${handy || ''}?text=${encodeURIComponent(text)}`, target: '_blank', rel: 'noopener' }, 'Per WhatsApp senden');
  const kopieren = el('button', { class: 'btn', type: 'button' }, 'Link kopieren');
  kopieren.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(link); kopieren.textContent = 'Kopiert ✓'; } catch { await eingabe('Link zum Kopieren:', link, 'OK'); }
  });
  return el('div', { class: 'msg' }, el('b', {}, `Einladung für ${name}`), el('p', { class: 'leer' }, 'Den Link jetzt verschicken, er wird nicht noch einmal angezeigt.'),
    el('div', { class: 'acts' }, senden, kopieren));
}

export function rolleText(e) {
  if (e.revier_admin) return 'Revieradmin';
  if (e.landwirt || e.landwirt_id) return 'Landwirt: Ansicht der eigenen Flächen';
  const t = [];
  if (e.kitz_rolle === 'bogenadmin' || e.jagd_rolle === 'bogenadmin') return ROLLEN.bogenadmin;
  if (e.kitz_rolle) t.push('Kitzsuche: ' + (e.kitz_rolle === 'team' ? e.team || 'Team-Mitglied' : ROLLEN[e.kitz_rolle]));
  if (e.jagd_rolle) t.push('Jagd: ' + ROLLEN[e.jagd_rolle]);
  return t.join(' · ');
}

// Seite für den Eingeladenen (ersetzt solange die Anmeldung). fertig() startet die App.
export async function zeigeEinladung(el, code, fertig) {
  const main = document.querySelector('#anmeldung'), login = document.querySelector('#loginform');
  document.querySelector('#app').hidden = true; main.hidden = false; login.hidden = true;
  const box = el('div', { class: 'login-box' });
  main.append(box);
  const logo = () => el('img', { class: 'logo', src: 'icons/logo-login.png?v=4', width: '360', height: '288', alt: 'HegePilot' });
  const verlassen = () => { history.replaceState(null, '', location.pathname); box.remove(); login.hidden = false; };
  const zurueck = el('button', { class: 'btn', type: 'button' }, 'Zur Anmeldung');
  zurueck.addEventListener('click', () => { verlassen(); location.reload(); });

  let info;
  try { [info] = await api.anonym('einladung_info', { p_code: code }); }
  catch (e) { box.replaceChildren(logo(), el('p', { class: 'fehler' }, e.message), zurueck); return; }
  if (!info) { box.replaceChildren(logo(), el('p', { class: 'fehler' }, 'Diese Einladung ist abgelaufen oder wurde schon benutzt. Bitte lass dir eine neue schicken.'), zurueck); return; }

  const fehler = el('p', { class: 'fehler', role: 'alert' }); fehler.hidden = true;
  const zeige = t => { fehler.textContent = t; fehler.hidden = false; };
  const kopf = [logo(), el('p', {}, el('b', {}, `Hallo ${info.name}, du bist eingeladen: ${info.revier}${info.bogen ? ', Revierbogen ' + info.bogen : ''}`)),
    el('p', { class: 'leer' }, rolleText(info))];
  const einloesen = async () => {
    await api.aufrufen('einladung_einloesen', { p_code: code });
    // Schlägt das Merken fehl, fragt die App beim Start noch einmal
    await recht.zustimmen('nutzung').catch(() => {});
    verlassen(); await fertig();
  };
  const ausfuehren = async (taste, fn) => {
    fehler.hidden = true; taste.disabled = true;
    try { await fn(); } catch (e) { zeige(e.message); taste.disabled = false; }
  };
  // Wer in diesem Revier schon Rechte hat, soll nicht aus Versehen die Einladung für jemand anderen einlösen.
  // Landwirt-Einladungen ändern keine Rechte.
  const einverstanden = async () => {
    if (info.landwirt) return true;
    const eigene = `benutzer_id=eq.${api.meineId()}&select=revier_id`;
    const [reviere, rollen, admins] = await Promise.all([api.abfragen('reviere', 'select=id,name'),
      api.abfragen('rollen', eigene), api.abfragen('revier_admins', eigene)]);
    const ids = reviere.filter(r => r.name === info.revier).map(r => r.id);
    if (![...rollen, ...admins].some(x => ids.includes(x.revier_id))) return true;
    return frage(`${api.meineEmail()} hat in ${info.revier} schon Rechte. Die Einladung für ${info.name} kann sie ändern.`, 'Trotzdem annehmen');
  };

  const { box: ok, zeile: okZeile } = recht.haken('Ich akzeptiere die ', 'nutzung', 'Nutzungsbedingungen');
  const datenschutz = el('p', { class: 'leer' }, 'Wie wir mit deinen Daten umgehen, steht in der ', recht.link('datenschutz', 'Datenschutzerklärung'), '.');
  const ohneHaken = () => (ok.checked ? false : (zeige('Bitte zuerst die Nutzungsbedingungen akzeptieren.'), true));

  if (api.eingeloggt()) {
    const ja = el('button', { class: 'btn pri', type: 'button' }, 'Einladung annehmen');
    ja.addEventListener('click', () => {
      if (ohneHaken()) return;
      ausfuehren(ja, async () => { if (await einverstanden()) await einloesen(); else ja.disabled = false; });
    });
    const anders = el('button', { class: 'btn', type: 'button' }, 'Mit anderem Konto');
    anders.addEventListener('click', () => { api.abmelden(); location.reload(); });
    box.replaceChildren(...kopf, el('p', { class: 'leer' }, `Angemeldet als ${api.meineEmail()}`), okZeile, datenschutz, fehler, ja, anders, recht.linkZeile());
    return;
  }
  const email = el('input', { type: 'email', autocomplete: 'username', required: '' });
  const wechsel = (frage, wort, fn) => {
    const b = el('button', { class: 'btn textknopf wechsel', type: 'button' }, frage + ' ', el('b', {}, wort));
    b.addEventListener('click', () => { fehler.hidden = true; fn(); });
    return b;
  };
  const registrieren = () => {
    const [passBox, pass] = passwortFeld();
    const [wdhBox, wdh] = passwortFeld();
    const neu = el('button', { class: 'btn pri', type: 'submit' }, 'Konto anlegen und beitreten');
    const form = el('form', { class: 'einlform' }, el('label', {}, 'E-Mail', email), el('label', {}, 'Passwort', passBox), el('p', { class: 'leer klein' }, api.PASSWORTREGEL),
      el('label', {}, 'Passwort wiederholen', wdhBox), okZeile, datenschutz, fehler, neu);
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      if (pass.value !== wdh.value) return zeige('Die beiden Passwörter sind verschieden.');
      if (ohneHaken()) return;
      ausfuehren(neu, async () => {
        try { if (await api.registrieren(email.value.trim(), pass.value, code)) return einloesen(); }
        catch (e) {
          if (!e.vorhanden) throw e;
          anmelden(); return zeige(e.message);   // gleich zur Anmeldung, die E-Mail bleibt eingetragen
        }
        // Erst die E-Mail bestätigen; ein schon vorhandenes Konto verrät Supabase dabei bewusst nicht
        box.replaceChildren(...kopf, el('p', {}, el('b', {}, 'Fast geschafft: Bitte bestätige deine E-Mail-Adresse.')),
          el('p', {}, `Wir haben an ${email.value.trim()} eine E-Mail mit einem Link geschickt. Tippe darauf, dann geht es hier weiter.`),
          el('p', { class: 'leer' }, 'Nichts angekommen? Sieh im Spam-Ordner nach.'), recht.linkZeile());
      });
    });
    box.replaceChildren(...kopf, form, wechsel('Schon registriert?', 'Anmelden', anmelden), recht.linkZeile());
  };
  const anmelden = () => {
    const [passBox, pass] = passwortFeld({ autocomplete: 'current-password', minlength: '1' });
    const los = el('button', { class: 'btn pri', type: 'submit' }, 'Anmelden und beitreten');
    const form = el('form', { class: 'einlform' }, el('label', {}, 'E-Mail', email), el('label', {}, 'Passwort', passBox), okZeile, datenschutz, fehler, los);
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      if (ohneHaken()) return;
      ausfuehren(los, async () => {
        await api.anmelden(email.value.trim(), pass.value);
        if (await einverstanden()) return einloesen();
        // Abgelehnt: wieder abmelden, damit sich die richtige Person anmelden kann
        api.abmelden(); pass.value = ''; los.disabled = false;
        zeige('Nicht beigetreten. Melde dich mit dem Konto an, für das die Einladung gedacht ist.');
      });
    });
    box.replaceChildren(...kopf, form, wechsel('Noch kein Konto?', 'Jetzt registrieren', registrieren), recht.linkZeile());
  };
  registrieren();
}
