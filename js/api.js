// Datenzugriff von HegePilot. Alles, was mit Supabase zu tun hat, steht in dieser Datei.
// Gesprochen wird nur die Standard-Schnittstelle (GoTrue-Anmeldung und PostgREST). Beides lässt sich
// auch auf einem eigenen Server (z. B. Hetzner) betreiben; dann ändert sich nur config.js.
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../config.js';
import { captchaToken } from './captcha.js';

const SESSION_KEY = 'hegewerk.session';
let session = null;
try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { session = null; }

export class ApiError extends Error {
  constructor(message, status = 0, offline = false, code = '') { super(message); this.status = status; this.offline = offline; this.code = code; }
}

const saveSession = s => {
  session = s;
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY);
};
const fromToken = t => ({
  access_token: t.access_token,
  refresh_token: t.refresh_token,
  expires_at: t.expires_at || Math.floor(Date.now() / 1000) + (t.expires_in || 3600),
  // „einladung“: beim Registrieren am Konto gemerkt, damit sie die E-Mail-Bestätigung überlebt
  user: { id: t.user.id, email: t.user.email, einladung: t.user.user_metadata?.einladung || null },
});

async function call(method, path, { body, auth = true, zusatz = {}, zeit = 0 } = {}) {
  const headers = { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json', ...zusatz };
  if (auth && session) headers.Authorization = 'Bearer ' + session.access_token;
  // Bei schwachem Empfang hängt eine Anfrage sonst minutenlang; nach "zeit" gilt sie als „kein Netz“
  const abbruch = zeit ? new AbortController() : null, uhr = abbruch && setTimeout(() => abbruch.abort(), zeit);
  let res, text;
  try {
    res = await fetch(SUPABASE_URL + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: abbruch ? abbruch.signal : undefined });
    text = await res.text();
  } catch {
    throw new ApiError('Keine Verbindung zum Server.', 0, true);
  } finally {
    if (uhr) clearTimeout(uhr);
  }
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) {
    let msg = (data && (data.message || data.msg || data.error_description || data.error)) || 'Fehler ' + res.status;
    // Ablehnungen der Datenbank selbst kommen auf Englisch
    if (/permission denied|row-level security/i.test(msg)) msg = 'Dafür hast du keine Berechtigung.';
    throw new ApiError(msg, res.status, false, (data && data.code) || '');
  }
  return data;
}

async function refresh() {
  if (!session) throw new ApiError('Nicht angemeldet.', 401);
  try {
    const t = await call('POST', '/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: session.refresh_token }, auth: false, zeit: 10000 });
    saveSession(fromToken(t));
  } catch (e) {
    if (!e.offline) { saveSession(null); vergissDaten(); }   // Sitzung abgelaufen oder widerrufen
    throw e;
  }
}

// Mit gültigem Token anfragen; bei abgelaufenem Token einmal erneuern.
async function authed(method, path, body, zusatz, zeit) {
  if (!session) throw new ApiError('Nicht angemeldet.', 401);
  if (session.expires_at * 1000 - Date.now() < 60000) {
    try { await refresh(); } catch (e) { if (!e.offline) throw e; }   // offline: mit altem Token versuchen
  }
  try {
    return await call(method, path, { body, zusatz, zeit });
  } catch (e) {
    if (e.status === 401 && !e.offline) { await refresh(); return call(method, path, { body, zusatz, zeit }); }
    throw e;
  }
}

// Anmeldung, neues Konto und Passwort-Link tragen das Turnstile-Token mit, falls eingeschaltet
async function mitPruefung(body) {
  const token = await captchaToken();
  return token ? { ...body, gotrue_meta_security: { captcha_token: token } } : body;
}
const pruefungFehlt = e => /captcha/i.test(e.message);
const PRUEFTEXT = 'Die Sicherheitsprüfung hat nicht geklappt. Bitte die App neu laden und noch einmal versuchen.';

export const eingeloggt = () => !!session;
export const meineId = () => session && session.user.id;
export const meineEmail = () => session && session.user.email;
export const meineEinladung = () => (session && session.user.einladung) || null;

// Supabase meldet falsche Adressen auf Englisch
const MAILTEXT = 'Bitte prüfe deine E-Mail-Adresse auf korrekte Schreibweise.';
// Das Eingabefeld lässt auch „name@web“ durch
const mailForm = a => /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(a);
// Versand abgelehnt: meist eine Adresse, die es nicht gibt, seltener eine Störung beim Versand
const versandFehler = e => /sending .*e-?mail/i.test(e.message);
const VERSANDTEXT = 'Die E-Mail konnte nicht zugestellt werden. ' + MAILTEXT + ' Stimmt sie, versuche es später noch einmal.';
const falscheMail = e => /e-?mail.*(invalid|validate|format)|(invalid|validate).*e-?mail/i.test(e.message);

export async function anmelden(email, passwort) {
  try {
    const t = await call('POST', '/auth/v1/token?grant_type=password', { body: await mitPruefung({ email, password: passwort }), auth: false });
    saveSession(fromToken(t));
  } catch (e) {
    if (pruefungFehlt(e)) throw new ApiError(PRUEFTEXT, e.status);
    if (/not confirmed/i.test(e.message)) throw new ApiError('Bitte bestätige zuerst deine E-Mail-Adresse über den Link in unserer E-Mail (auch im Spam-Ordner nachsehen).', e.status);
    if (e.status === 400 || e.status === 401) throw new ApiError('E-Mail oder Passwort stimmt nicht.', e.status);
    throw e;
  }
}

// Funktion ohne Anmeldung aufrufen (Einladung ansehen)
export const anonym = (funktion, parameter = {}) => call('POST', `/rest/v1/rpc/${funktion}`, { body: parameter, auth: false });

// Passwortregel (Auftraggeber, 26.12.2026): Länge vor Sonderzeichen. Länge, Buchstaben und Zahlen prüft auch Supabase
// (Authentication → Email), die offensichtlichen Muster nur die App.
export const PASSWORTREGEL = 'Mindestens 10 Zeichen mit Buchstaben und Zahlen. Tipp: drei Wörter und eine Zahl.';
const REIHEN = ['abcdefghijklmnopqrstuvwxyz', '01234567890', 'qwertzuiop', 'qwertyuiop', 'asdfghjkl', 'yxcvbnm'];
export function passwortMangel(passwort, email = '') {
  if (passwort.length < 10 || !/[a-z]/i.test(passwort) || !/[0-9]/.test(passwort)) return PASSWORTREGEL;
  const p = passwort.toLowerCase(), name = String(email).split('@')[0].toLowerCase();
  const reihe = REIHEN.flatMap(r => [r, [...r].reverse().join('')]).some(r => [...r].some((_, i) => i + 5 <= r.length && p.includes(r.slice(i, i + 5))));
  if (reihe || /(.)\1{4}/.test(p) || /passwor[dt]|hegepilot/.test(p) || (name.length >= 4 && p.includes(name))) {
    return 'Das Passwort ist zu leicht zu erraten. Bitte keine Reihen wie „12345“, keine Wiederholungen, nicht „Passwort“, „HegePilot“ oder deine E-Mail-Adresse.';
  }
  return '';
}
// Die Adresse steht im Schlüssel aus dem E-Mail-Link
const mailAus = token => { try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || ''; } catch { return ''; } };

// Neues Konto, nur über eine Einladung genutzt. Verlangt Supabase eine Bestätigung, kommt false zurück;
// der Link in der E-Mail führt dann wieder zu dieser Einladung.
const kontoVorhanden = () => Object.assign(new ApiError('Konto existiert bereits, bitte anmelden.'), { vorhanden: true });

export async function registrieren(email, passwort, code, anhang) {
  const ziel = location.origin + location.pathname.replace(/[^/]*$/, '') + (code ? `?einladung=${code}` : anhang || '');
  if (!mailForm(email)) throw new ApiError(MAILTEXT);
  const mangel = passwortMangel(passwort, email);
  if (mangel) throw new ApiError(mangel);
  let t;
  try {
    t = await call('POST', '/auth/v1/signup?redirect_to=' + encodeURIComponent(ziel), { body: await mitPruefung({ email, password: passwort, ...(code ? { data: { einladung: code } } : {}) }), auth: false });
  } catch (e) {
    if (e.offline) throw e;
    if (pruefungFehlt(e)) throw new ApiError(PRUEFTEXT, e.status);
    if (e.status === 429) throw new ApiError('Zu viele Anfragen. Bitte in einer Stunde noch einmal versuchen.', 429);
    if (falscheMail(e)) throw new ApiError(MAILTEXT, e.status);
    if (/already|registered/i.test(e.message)) throw kontoVorhanden();
    if (/signups? not allowed|disabled/i.test(e.message)) throw new ApiError('Neue Konten sind derzeit abgeschaltet. Bitte sag deinem Admin Bescheid.', e.status);
    if (/password/i.test(e.message)) throw new ApiError(PASSWORTREGEL, e.status);
    if (versandFehler(e)) throw new ApiError(VERSANDTEXT, e.status);
    throw new ApiError('Das hat nicht geklappt. ' + MAILTEXT + ' Stimmt sie, versuche es später noch einmal.', e.status);
  }
  // Bei vorhandenem Konto meldet Supabase scheinbar Erfolg, schickt aber keine E-Mail: erkennbar an der leeren Liste
  const konto = t && (t.user || t);
  if (konto && konto.identities && !konto.identities.length) throw kontoVorhanden();
  if (!t || !t.access_token) return false;
  saveSession(fromToken(t));
  return true;
}

// Rückkehr über den Bestätigungslink: die Angaben stehen hinter dem # der Adresse
export async function sitzungAusLink(hash = location.hash) {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  if (p.get('type') !== 'signup' || !p.get('access_token')) return false;
  const user = await call('GET', '/auth/v1/user', { auth: false, zusatz: { Authorization: 'Bearer ' + p.get('access_token') } });
  vergissDaten();
  saveSession(fromToken({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: Number(p.get('expires_in')) || 3600, user }));
  return true;
}

// Link zum Zurücksetzen per E-Mail; er führt zurück auf diese Seite
export async function passwortAnfordern(email) {
  if (!mailForm(email)) throw new ApiError(MAILTEXT);
  const ziel = location.origin + location.pathname.replace(/[^/]*$/, '');
  try {
    await call('POST', '/auth/v1/recover?redirect_to=' + encodeURIComponent(ziel), { body: await mitPruefung({ email }), auth: false });
  } catch (e) {
    if (e.offline) throw e;
    if (pruefungFehlt(e)) throw new ApiError(PRUEFTEXT, e.status);
    if (e.status === 429) throw new ApiError('Zu viele Anfragen. Bitte in einer Stunde noch einmal versuchen.', 429);
    if (falscheMail(e)) throw new ApiError(MAILTEXT, e.status);
    throw new ApiError('Die E-Mail konnte nicht gesendet werden. ' + MAILTEXT + ' Stimmt sie, sag deinem Admin Bescheid.', e.status);
  }
}

// Neues Passwort mit den Angaben aus dem E-Mail-Link; danach ist man angemeldet
export async function passwortSetzen(link, passwort) {
  const mangel = passwortMangel(passwort, mailAus(link.access_token));
  if (mangel) throw new ApiError(mangel);
  let user;
  try {
    user = await call('PUT', '/auth/v1/user', { body: { password: passwort }, auth: false, zusatz: { Authorization: 'Bearer ' + link.access_token } });
  } catch (e) {
    if (e.offline) throw e;
    if (e.status === 401 || e.status === 403) throw new ApiError('Der Link ist abgelaufen. Bitte fordere einen neuen an.', e.status);
    if (e.status === 422) throw new ApiError('Bitte wähle ein anderes Passwort. ' + PASSWORTREGEL, e.status);
    throw e;
  }
  vergissDaten();
  saveSession(fromToken({ ...link, user }));
}

export function abmelden() {
  const tok = session && session.access_token;
  saveSession(null);
  // Der gemerkte Stand bleibt beim Abmelden liegen (je Benutzer abgelegt): die nächste Anmeldung zeigt ihn sofort
  if (tok) fetch(SUPABASE_URL + '/auth/v1/logout', {
    method: 'POST', headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + tok },
  }).catch(() => {});
}

/* ---------- Zuletzt geladener Stand, für die Zeit ohne Netz ---------- */
const MERKER = 'hegepilot-daten';
// Funktionen, die nur lesen; ihre Antworten werden ebenfalls gemerkt
const NUR_LESEN = ['einsatz_stand', 'belegung_status', 'landwirt_reviere', 'landwirt_flaechen', 'landwirt_plan', 'planer_kontakte', 'uvv_faellig', 'abrechnung_stand', 'mitglieder', 'scheine_liste', 'arbeit_stand', 'zugang_stand', 'einladung_marken_stand', 'maehplan_wer', 'mitglied_namen', 'wildarten_haeufig'];
const kann = () => typeof caches !== 'undefined';
const vergissDaten = () => { if (kann()) caches.delete(MERKER).catch(() => {}); };

// Wie oft seit dem Start der gemerkte Stand statt des Servers geantwortet hat
let ausSpeicher = 0;
export const speicherTreffer = () => ausSpeicher;

// Beim Öffnen der App: zuerst den gemerkten Stand zeigen, ohne auf den Server zu warten; main.js frischt danach auf
let sofort = false;
export const sofortAusSpeicher = an => { sofort = an; };

async function gemerkt(schluessel, holen) {
  const adresse = 'https://merker.invalid/' + encodeURIComponent((session && session.user.id) + ' ' + schluessel);
  try {
    // Gibt es schon einen gemerkten Stand, wird auf den Server nur kurz gewartet
    const da = kann() ? await caches.open(MERKER).then(c => c.match(adresse)).catch(() => null) : null;
    if (sofort && da) { ausSpeicher++; return (await da.json()).daten; }
    const daten = await holen(da ? 8000 : 0);
    if (kann()) {
      // Bewusst ohne Warten: das Merken darf nichts bremsen
      caches.open(MERKER).then(c => c.put(adresse, new Response(JSON.stringify({ um: Date.now(), daten })))).catch(() => {});
      window.dispatchEvent(new CustomEvent('hp-netz'));
    }
    return daten;
  } catch (e) {
    if (!e.offline || !kann()) throw e;
    const treffer = await caches.open(MERKER).then(c => c.match(adresse)).catch(() => null);
    if (!treffer) throw e;
    const { um, daten } = await treffer.json();
    ausSpeicher++;
    window.dispatchEvent(new CustomEvent('hp-stand', { detail: um }));
    return daten;
  }
}

// Wer in mehreren Revierbögen Rechte hat: je Anfrage kann der Bogen genannt werden, für den sie gilt (SQL 66).
// Geschrieben wird für den Bogen des angetippten Objekts, gelesen nur dann, wenn es ausdrücklich verlangt ist.
let handlung = () => null, ansicht = () => null, ausdruecklich = null;
// schreib: Bogen des angetippten Objekts, sonst der für Listen; lese: der für Listen und Fenster
export const setzeHandlungsBogen = (schreib, lese) => { handlung = schreib; ansicht = lese; };
export function mitBogen(bogen, fn) {
  const vorher = ausdruecklich; ausdruecklich = bogen || null;
  try { return fn(); } finally { ausdruecklich = vorher; }   // gilt nur für das, was fn sofort anstößt
}
const kopf = bogen => (bogen ? { 'x-bogen': String(bogen) } : {});
// Nennt das Geschriebene selbst einen Bogen (p_bogen, bogen_id), gilt dieser
const schreibKopf = ziel => kopf(ausdruecklich || ziel || handlung());

// Für Abfragen in mehreren Seiten: der Bogen der ersten Seite gilt auch für die weiteren
export const genannterBogen = () => ausdruecklich;

// Aus jedem Bogen lesen und zusammenlegen. Bei nur einem Bogen bleibt alles wie gewohnt.
export async function jeBogen(boegen, lesen, schluessel, besser = alt => alt) {
  if (boegen.length < 2) return lesen();
  const listen = await Promise.all(boegen.map(b => mitBogen(b, lesen)));
  const alle = new Map();
  for (const z of listen.flat()) { const k = schluessel(z); alle.set(k, alle.has(k) ? besser(alle.get(k), z) : z); }
  return [...alle.values()];
}

// Lesen: abfragen('feldstuecke', 'revier_id=eq.1&select=*&order=nummer')
export const abfragen = (tabelle, query = '') => {
  const pfad = `/rest/v1/${tabelle}${query ? '?' + query : ''}`;
  const b = ausdruecklich || ansicht();
  return gemerkt(b ? `${pfad}#${b}` : pfad, zeit => authed('GET', pfad, undefined, kopf(b), zeit));
};

// Datenbankfunktion aufrufen (Planen, Absuchen, Belegen ...)
export const aufrufen = (funktion, parameter = {}, { zeit: hoechstens = 0 } = {}) => {
  const lesend = NUR_LESEN.includes(funktion), b = ausdruecklich || (lesend ? ansicht() : null);
  const zusatz = lesend ? kopf(b) : schreibKopf(parameter.p_bogen);
  const holen = (zeit = hoechstens) => authed('POST', `/rest/v1/rpc/${funktion}`, parameter, zusatz, zeit);
  return lesend ? gemerkt(funktion + JSON.stringify(parameter) + (b ? `#${b}` : ''), holen) : holen();
};

// Server-Funktion aufrufen (Edge Function, z. B. die Wettervorhersage)
export const funktion = (name, parameter = {}) => authed('POST', `/functions/v1/${name}`, parameter);
export const anonymeFunktion = (name, parameter = {}) => call('POST', `/functions/v1/${name}`, { body: parameter, auth: false });

// Schreiben. Antwort ist die Liste der betroffenen Zeilen (leer = nichts geändert, z. B. nicht erlaubt).
const ZEILEN = { Prefer: 'return=representation' };
export const einfuegen = (tabelle, zeile) => authed('POST', `/rest/v1/${tabelle}`, zeile, { ...ZEILEN, ...schreibKopf(zeile.bogen_id) });
// Anlegen oder, wenn die Zeile schon da ist (gleiche Werte in "schluessel"), überschreiben
export const ersetzen = (tabelle, schluessel, zeilen) => authed('POST', `/rest/v1/${tabelle}?on_conflict=${schluessel}`, zeilen,
  { Prefer: 'resolution=merge-duplicates,return=representation', ...schreibKopf() });
export const aendern = (tabelle, query, felder) => authed('PATCH', `/rest/v1/${tabelle}?${query}`, felder, { ...ZEILEN, ...schreibKopf() });
export const loeschen = (tabelle, query) => authed('DELETE', `/rest/v1/${tabelle}?${query}`, undefined, { ...ZEILEN, ...schreibKopf() });

// Scheine (privater Speicher): hochladen, kurz gültiger Link zum Ansehen, löschen
const speicher = async (methode, pfad, kopf = {}, body) => {
  let res;
  try { res = await fetch(`${SUPABASE_URL}/storage/v1/${pfad}`, { method: methode, headers: { ...(await speicherKopf()), ...kopf }, body }); }
  catch (e) { if (e instanceof ApiError) throw e; throw new ApiError('Keine Verbindung zum Server.', 0, true); }
  return res;
};
export async function dateiHochladen(bucket, pfad, blob) {
  const res = await speicher('POST', `object/${bucket}/${pfad}`, { 'Content-Type': blob.type }, blob);
  if (!res.ok) throw new ApiError('Die Datei konnte nicht gespeichert werden (' + res.status + ').', res.status);
}
export async function dateiLink(bucket, pfad) {
  const res = await speicher('POST', `object/sign/${bucket}/${pfad}`, { 'Content-Type': 'application/json' }, JSON.stringify({ expiresIn: 600 }));
  if (!res.ok) throw new ApiError('Die Datei konnte nicht geladen werden.', res.status);
  const { signedURL } = await res.json();
  return `${SUPABASE_URL}/storage/v1${signedURL}`;
}
export const dateiLoeschen = (bucket, pfad) => speicher('DELETE', `object/${bucket}/${pfad}`).catch(() => {});

// Fotos (privater Speicher "abschussfotos"). Pfad: <Benutzer-ID>/<Name>.jpg
async function speicherKopf() {
  if (!session) throw new ApiError('Nicht angemeldet.', 401);
  if (session.expires_at * 1000 - Date.now() < 60000) {
    try { await refresh(); } catch (e) { if (!e.offline) throw e; }
  }
  return { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + session.access_token };
}
export async function fotoHochladen(pfad, blob) {
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/storage/v1/object/abschussfotos/${pfad}`, { method: 'POST', headers: { ...(await speicherKopf()), 'Content-Type': 'image/jpeg' }, body: blob });
  } catch (e) { if (e instanceof ApiError) throw e; throw new ApiError('Keine Verbindung zum Server.', 0, true); }
  if (!res.ok) throw new ApiError('Das Foto konnte nicht gespeichert werden (' + res.status + ').', res.status);
}
export async function fotoLaden(pfad) {
  let res;
  try { res = await fetch(`${SUPABASE_URL}/storage/v1/object/authenticated/abschussfotos/${pfad}`, { headers: await speicherKopf() }); }
  catch (e) { if (e instanceof ApiError) throw e; throw new ApiError('Keine Verbindung zum Server.', 0, true); }
  if (!res.ok) throw new ApiError('Das Foto konnte nicht geladen werden.', res.status);
  return res.blob();
}
// Foto eines Jagdgasts (ohne Konto): in seinen eigenen Ordner, die Datenbank prüft das (SQL 80)
export async function gastFoto(pfad, blob) {
  let res;
  try { res = await fetch(`${SUPABASE_URL}/storage/v1/object/abschussfotos/${pfad}`, { method: 'POST', headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'image/jpeg' }, body: blob }); }
  catch { throw new ApiError('Keine Verbindung zum Server.', 0, true); }
  if (!res.ok) throw new ApiError('Das Foto konnte nicht gespeichert werden (' + res.status + ').', res.status);
}
// Für das Löschen eines Reviers: meldet, ob die Datei wirklich weg ist
export const dateiEntfernen = async (bucket, pfad) => {
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}/${pfad}`, { method: 'DELETE', headers: await speicherKopf() }).catch(() => null);
  return !!r && (r.ok || r.status === 404);
};
export const fotoLoeschen = pfad => speicherKopf().then(h => fetch(`${SUPABASE_URL}/storage/v1/object/abschussfotos/${pfad}`, { method: 'DELETE', headers: h })).catch(() => {});
