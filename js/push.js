// Push-Nachrichten: je Gerät einmal erlauben; Planer lösen den Versand mit einem Knopf aus.
// Verschickt wird von der Serverfunktion "push" (supabase/functions/push), die Rechte prüft die Datenbank.
import * as api from './api.js';
import { frage, hinweis, waLink, mitTeilen } from './dialog.js';

export const moeglich = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
// iPhone und iPad können es nur in der installierten App
export const erstInstallieren = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !moeglich();

const roh = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
let schluessel = null;
const holeSchluessel = async () => (schluessel ||= (await api.funktion('push', { aktion: 'schluessel' })).schluessel);
const abo = async () => (await (await navigator.serviceWorker.ready).pushManager.getSubscription());
const melden = a => { const j = a.toJSON(); return api.aufrufen('push_anmelden', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }); };

export const an = async () => moeglich() && Notification.permission === 'granted' && !!(await abo());

// Die Wahl je Person und Gerät: Beim Abmelden wird das Gerät abgemeldet (sonst kämen dort fremde Nachrichten an),
// beim nächsten Anmelden schaltet es sich von selbst wieder ein, wenn die Glocke vorher an war
const wunschAblage = person => `hegepilot.pushwunsch.${person}`;
export const merkeWunsch = (person, an) => localStorage.setItem(wunschAblage(person), an ? '1' : '0');
// Ohne gemerkte Wahl (Anmeldungen von früher) zählt, dass diese Person schon gefragt wurde und das Gerät es erlaubt
const gewollt = person => {
  const w = localStorage.getItem(wunschAblage(person));
  return w === '1' || (w === null && !!localStorage.getItem(`hegepilot.pushgefragt.${person}`));
};

async function anschliessen() {
  const key = roh(await holeSchluessel());
  const reg = await navigator.serviceWorker.ready;
  await melden(await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
}

// Beim Start: vorhandenes Gerät der angemeldeten Person zuordnen, sonst bei gemerkter Wahl wieder anschließen
export async function auffrischen(person) {
  if (!moeglich()) return;
  const erlaubt = Notification.permission === 'granted';
  const a = await abo();
  if (a && erlaubt) { await melden(a); merkeWunsch(person, true); return; }
  await holeSchluessel();   // für die Glocke bereitlegen
  if (!erlaubt || !gewollt(person)) return;
  try { await anschliessen(); merkeWunsch(person, true); }
  catch {
    // Manche Geräte (iPhone) erlauben das nur nach einem Tipp: beim ersten Tipp nachholen
    const beimTipp = ev => {
      document.removeEventListener('click', beimTipp, true);
      if (ev.target.closest('#pushknopf, #abmelden')) return;
      anschliessen().then(() => { merkeWunsch(person, true); document.dispatchEvent(new Event('pushstand')); }).catch(() => {});
    };
    document.addEventListener('click', beimTipp, true);
  }
}

export async function einschalten() {
  if (await Notification.requestPermission() !== 'granted') {
    throw new Error('Benachrichtigungen sind blockiert. Bitte in den Einstellungen des Geräts für HegePilot erlauben.');
  }
  await anschliessen();
}

export async function ausschalten() {
  if (!moeglich()) return;
  const a = await abo();
  if (!a) return;
  await api.aufrufen('push_abmelden', { p_endpoint: a.endpoint }).catch(() => {});
  await a.unsubscribe();
}

// Mahd gemeldet oder gemäht: Die Datenbank hat die Nachricht vorgemerkt, hier wird nur der Versand angestoßen.
// Kurz gewartet, damit mehrere Flächen nacheinander eine Nachricht ergeben; spätestens der Lauf alle 15 Minuten holt sie.
let wartet = null;
const abschicken = () => {
  if (wartet === null) return;
  clearTimeout(wartet); wartet = null;
  api.funktion('push', { aktion: 'ausgang' }).catch(() => {});
};
export function ausgang(warten = 15000) {
  clearTimeout(wartet);
  wartet = setTimeout(abschicken, warten);
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) abschicken(); });

// Beim ersten Öffnen einmal je Person und Gerät: Es erscheint nur die Abfrage des Geräts, kein eigenes Fenster davor
// (Auftraggeber: keine Doppelung). Die Browser erlauben sie nur nach einem Tipp, daher beim ersten Tipp in der App.
// Wer die Glocke selbst benutzt hat, wird nicht mehr gefragt
export const merkeEntscheidung = person => localStorage.setItem(`hegepilot.pushgefragt.${person}`, '1');

export async function einmalFragen(person) {
  const ablage = `hegepilot.pushgefragt.${person}`;
  if (!moeglich() || localStorage.getItem(ablage) || Notification.permission === 'denied' || await an()) return;
  await holeSchluessel();   // vorab, damit nach dem Erlauben sofort angemeldet werden kann
  const beimTipp = ev => {
    if (ev.target.closest('#pushknopf')) return;   // die Glocke schaltet selbst
    document.removeEventListener('click', beimTipp, true);
    // Gemerkt wird erst eine Entscheidung; wer die Abfrage nur wegtippt, wird beim nächsten Öffnen wieder gefragt
    const merken = () => { if (Notification.permission !== 'default') localStorage.setItem(ablage, '1'); };
    einschalten().then(() => { merkeWunsch(person, true); }).then(() => document.dispatchEvent(new Event('pushstand'))).catch(() => {}).finally(() => { merken(); hinweisWennAus(person).catch(() => {}); });
  };
  document.addEventListener('click', beimTipp, true);
}

// Hinweis „Du bekommst keine Push-Nachrichten“: einmal je Ausschalten, „Gelesen“ merkt sich das Gerät.
// Vor der ersten Entscheidung nicht, da fragt erst das Gerät selbst
const hinweisAblage = person => `hegepilot.pushhinweis.${person}`;
export async function hinweisWennAus(person) {
  if (!moeglich()) return;
  if (await an()) return localStorage.removeItem(hinweisAblage(person));
  const wunsch = localStorage.getItem(wunschAblage(person));
  if (Notification.permission !== 'denied') {
    if (wunsch === '1' && Notification.permission === 'granted') return;   // schaltet sich gleich selbst wieder ein
    if (wunsch === null && !localStorage.getItem(`hegepilot.pushgefragt.${person}`)) return;
  }
  if (localStorage.getItem(hinweisAblage(person)) || document.querySelector('dialog.pushaus')) return;
  const fenster = frage('Du bekommst keine Push-Nachrichten.\n\nTeam und Planer können dich nicht benachrichtigen.\n\nEinschalten: Glocke im Benutzermenü.', 'Gelesen', { nein: '' });
  document.querySelector('dialog.frage:last-of-type')?.classList.add('pushaus');
  if (await fenster) localStorage.setItem(hinweisAblage(person), '1');
}

// Angetippte Nachricht: der Service Worker hat sie auf dem Gerät hinterlegt. Einmal abholen, dann ist sie weg.
export async function holeNachricht() {
  if (!('caches' in window)) return null;
  const speicher = await caches.open('hegepilot-nachricht');
  const da = await speicher.match('nachricht');
  if (!da) return null;
  await speicher.delete('nachricht');
  return da.json().catch(() => null);
}

// Als Fenster zeigen, das stehen bleibt, bis man es schließt; „Ansehen“ führt an die passende Stelle
export async function zeigeNachricht(n, ansehen) {
  const ziel = new URL(n.url || './', location.href).hash;
  const text = `${n.titel}\n\n${n.text}`;
  if (!ziel) return hinweis(text);
  if (await frage(text, 'Ansehen', { nein: 'Schließen' })) ansehen(ziel);
}

// Knopf „Benachrichtigen“ für Planer (mit Rückfrage, damit nichts versehentlich rausgeht)
export function sendeKnopf(el, wen, parameter, danach) {
  const b = el('button', { class: 'btn sendezeichen', type: 'button', title: 'Benachrichtigen', 'aria-label': 'Benachrichtigen' });
  b.addEventListener('click', async () => {
    if (!await frage(`Jetzt eine Benachrichtigung an ${wen} senden?`, 'Senden')) return;
    b.disabled = true;
    try {
      const r = await api.funktion('push', { aktion: 'senden', ...parameter });
      if (r.personen && danach) danach();
      await hinweis(r.personen ? `Gesendet an ${r.personen} ${r.personen === 1 ? 'Person' : 'Personen'}.` : 'Noch niemand hier hat Benachrichtigungen eingeschaltet.');
    } catch (e) { await hinweis(e.message); }
    b.disabled = false;
  });
  return b;
}

// Schon eingeladen? Das grüne Häkchen kommt aus der Datenbank, damit alle Planer dasselbe sehen
let marken = [], markenRevier = null, markenZeit = 0;
async function ladeMarken(revier) {
  if (markenRevier === revier && Date.now() - markenZeit < 30000) return;
  if (markenRevier !== revier) marken = [];
  markenRevier = revier; markenZeit = Date.now();
  try { const z = await api.aufrufen('einladung_marken_stand', { p_revier: revier }); if (Array.isArray(z)) marken = z; }
  catch { /* ohne Netz oder ohne SQL 43: ohne Häkchen */ }
}
function haken(knopf, schluessel, kanal) {
  const m = marken.find(x => x.schluessel === schluessel && x.kanal === kanal);
  if (!m) return;
  const wann = new Date(m.zeit).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
  knopf.classList.add('erledigt');
  knopf.title = `Schon eingeladen am ${wann}`;
  knopf.setAttribute('aria-label', `${knopf.dataset.name} – schon eingeladen am ${wann}`);
}

// Eine Zeile für beides: „Einladen“, daneben WhatsApp und die Glocke (spart Platz).
// Bei WhatsApp steht das Wort: nachgezeichnete Logos verbieten die Markenrichtlinien von Meta.
export function einladenZeile(el, titel, text, wen, parameter, datum = parameter.datum) {
  const { art, revier_id, bogen_id, einsatz_id } = parameter;
  const schluessel = `${art === 'arbeit' ? `arbeit:${einsatz_id}` : `kitz:${bogen_id}`}:${datum}`;
  const wa = el('a', { class: 'btn wazeichen', href: waLink('', text), target: '_blank', rel: 'noopener', title: 'Per WhatsApp einladen', 'aria-label': `${titel} per WhatsApp` }, 'WhatsApp');
  const zeichne = () => { haken(wa, schluessel, 'whatsapp'); haken(glocke, schluessel, 'push'); };
  // WhatsApp meldet nichts zurück: gemerkt wird das Antippen
  const merken = async kanal => {
    marken = [...marken.filter(x => x.schluessel !== schluessel || x.kanal !== kanal), { schluessel, kanal, zeit: new Date().toISOString() }];
    zeichne();
    try {
      await api.aufrufen('einladung_merken', { p_art: art, p_revier: revier_id, p_kanal: kanal, p_bogen: bogen_id || null,
        p_datum: art === 'kitz' ? datum : null, p_einsatz: einsatz_id || null });
    } catch { marken = marken.filter(x => x.schluessel !== schluessel || x.kanal !== kanal); markenZeit = 0; }
  };
  const glocke = sendeKnopf(el, wen, parameter, () => merken('push'));
  wa.dataset.name = `${titel} per WhatsApp`; glocke.dataset.name = 'Benachrichtigen';
  mitTeilen(wa, text, () => merken('whatsapp'));
  zeichne();
  ladeMarken(revier_id).then(zeichne);
  return el('div', { class: 'einladen' }, el('b', {}, titel), wa, glocke);
}
