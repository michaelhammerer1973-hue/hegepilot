// Eigene Fenster für Rückfragen, Hinweise und kurze Eingaben, statt der Fenster des Betriebssystems.
// Alle liefern ein Versprechen: await frage(…), await hinweis(…), await eingabe(…).
const HEIKEL = /^(Löschen|Entfernen|Archivieren|Sperren|Kündigen|Ablehnen|Austragen|Lösen)/;

function bau(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text !== undefined) e.textContent = text;
  return e;
}

// wert() liefert das Ergebnis bei Bestätigung; bei ✕ oder Esc gilt "ohne".
// Unter dem Text: ✕ (abbrechen) links, die Aktion rechts – kein zweiter Knopf für dasselbe.
function fenster({ text, ja, nein, zweit, feld, wert, ohne }) {
  return new Promise(fertig => {
    const d = bau('dialog', 'feedback frage');
    const form = bau('form');
    const knopf = (beschriftung, klasse, fn) => {
      const b = bau('button', klasse, beschriftung);
      b.type = 'button'; b.addEventListener('click', fn);
      return b;
    };
    // Speichern und Löschen auch hier als Diskette und Mülltonne
    const zeichen = ja === 'Speichern' ? ' speichern' : ja === 'Löschen' ? ' loeschen' : '';
    const ok = bau('button', 'btn ' + (HEIKEL.test(ja) ? 'gefahr' : 'pri') + zeichen, ja);
    if (zeichen) ok.title = ja;
    ok.type = 'submit';
    const reihe = bau('div', 'acts');
    const ab = nein ? knopf('✕', 'btn zux', () => d.close()) : null;
    if (ab) { ab.setAttribute('aria-label', nein); ab.title = nein; reihe.append(ab); }
    // Selten eine dritte Wahl zwischen ✕ und Aktion, z. B. „Ohne Speichern schließen“; liefert 'zweit'
    if (zweit) reihe.append(knopf(zweit, 'btn klein zweit', () => d.close('zweit')));
    reihe.append(ok);
    form.append(bau('p', 'fragetext', text), ...(feld ? [feld] : []), reihe);
    form.addEventListener('submit', ev => { ev.preventDefault(); d.close('ja'); });
    d.append(form);
    d.addEventListener('close', () => { const antwort = d.returnValue === 'ja' ? wert() : d.returnValue === 'zweit' ? 'zweit' : ohne; d.remove(); fertig(antwort); });
    document.body.append(d);
    d.showModal();
    (feld ? feld.querySelector('input') || feld : ab && HEIKEL.test(ja) ? ab : ok).focus();
  });
}

export const frage = (text, ja = 'Ja', mehr = {}) => fenster({ text, ja, nein: 'Abbrechen', wert: () => true, ohne: false, ...mehr });
// Hinweise haben nur „OK“
export const hinweis = text => fenster({ text, ja: 'OK', wert: () => true, ohne: true });
export function eingabe(text, vorgabe = '', ja = 'Speichern', mehr = {}) {
  const i = bau('input');
  i.type = mehr.typ || 'text'; i.value = vorgabe; i.maxLength = 500; i.setAttribute('aria-label', mehr.beschriftung || text);
  let feld = i;
  if (mehr.beschriftung) {
    feld = bau('label', 'feld', mehr.beschriftung);
    feld.append(i);
    if (mehr.zusatz) feld.append(bau('small', 'leer', mehr.zusatz));
  }
  return fenster({ text, ja, nein: 'Abbrechen', feld, wert: () => i.value, ohne: null });
}

// Passwortfeld mit Auge zum Anzeigen. Liefert [Hülle zum Einhängen, Eingabefeld].
const AUGE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="durch" d="M4 4l16 16"/></svg>';
export function passwortFeld(attr = {}) {
  const i = bau('input');
  for (const [k, v] of Object.entries({ type: 'password', autocomplete: 'new-password', required: '', minlength: '10', ...attr })) i.setAttribute(k, v);
  return [mitAuge(i), i];
}

// Auge an ein Passwortfeld hängen; ein schon eingebautes Feld bleibt an seiner Stelle
export function mitAuge(i) {
  const auge = bau('button', 'auge');
  auge.type = 'button'; auge.innerHTML = AUGE;
  const stelle = offen => {
    i.type = offen ? 'text' : 'password';
    auge.setAttribute('aria-pressed', String(offen)); auge.title = offen ? 'Passwort verbergen' : 'Passwort anzeigen'; auge.setAttribute('aria-label', auge.title);
  };
  auge.addEventListener('click', () => stelle(i.type === 'password'));
  stelle(false);
  const huelle = bau('span', 'passfeld');
  if (i.parentNode) i.replaceWith(huelle);
  huelle.append(i, auge);
  // Nach dem Abschicken oder Leeren wieder verdeckt
  i.form?.addEventListener('submit', () => stelle(false));
  return huelle;
}

// Kurzer Hinweis, der oben auf der Karte schwebt; ohne Text verschwindet er
export function kartenhinweis(text) {
  let h = document.querySelector('#kartenhinweis');
  if (!text) { h?.remove(); return; }
  if (!h) {
    h = bau('div'); h.id = 'kartenhinweis'; h.setAttribute('role', 'status');
    document.querySelector('.kartenbox').append(h);
  }
  h.textContent = text;
}

// Solange es nur einen Bogen gibt, heißt er überall „Gesamtrevier“
export const bogenTitel = (boegen, name) => (boegen.length === 1 ? 'Gesamtrevier' : name);

// Vor- und Nachname als zwei Felder; bei Betrieben reicht der Nachname
// Landwirte nach Nachnamen ordnen (bei Betrieben steht alles im Nachnamen), dann nach Vornamen
export const nachNachname = (a, b) => (a.nachname || a.name).localeCompare(b.nachname || b.name, 'de') || (a.vorname || '').localeCompare(b.vorname || '', 'de');

export function namenFelder(start = {}, nachText = 'Nachname') {
  const paar = (text, wert, pflicht) => {
    const i = Object.assign(document.createElement('input'), { type: 'text', maxLength: 39, value: wert || '', required: pflicht, autocomplete: 'off' });
    const l = Object.assign(document.createElement('label'), { className: 'feld' });
    l.append(text, i);
    return [l, i];
  };
  const [lv, v] = paar('Vorname', start.vorname, false), [ln, n] = paar(nachText, start.nachname, true);
  const werte = () => ({ vorname: v.value.trim(), nachname: n.value.trim() });
  return { knoten: [lv, ln], werte, name: () => `${v.value.trim()} ${n.value.trim()}`.trim(), fehlt: () => !n.value.trim() };
}

// Die Prüfung des Browsers bei E-Mail-Feldern ebenfalls auf Deutsch
if (typeof document !== 'undefined') document.addEventListener('invalid', ev => {
  const f = ev.target;
  if (f.type === 'email' && f.validity.typeMismatch) f.setCustomValidity('Unzulässige E-Mail-Adresse');
}, true);
if (typeof document !== 'undefined') document.addEventListener('input', ev => { if (ev.target.type === 'email') ev.target.setCustomValidity(''); }, true);

// Der zuletzt selbst gewählte Revierbogen ist bei der nächsten Auswahl vorbelegt (merkt sich das Gerät je Revier)
const BOGEN = revier => `hegepilot.letzterbogen.${revier}`;
export const merkeBogen = (revier, id) => { if (id) localStorage.setItem(BOGEN(revier), id); };
export const vorgabeBogen = (revier, ids, sonst) => {
  const g = Number(localStorage.getItem(BOGEN(revier)));
  return ids.includes(g) ? g : ids.includes(sonst) ? sonst : ids[0];
};

// WhatsApp-Link mit fertigem Text. Bewusst nicht wa.me: dessen Weiterleitung macht aus 🦌 und 👋 ein "�".
export const waLink = (nr, text) => `https://api.whatsapp.com/send?${nr ? `phone=${nr}&` : ''}text=${encodeURIComponent(text)}`;

// Knopf ohne festen Empfänger: öffnet am Handy die Auswahl aller Messenger; wo es die nicht gibt, bleibt es beim WhatsApp-Link
export function mitTeilen(a, text, danach = () => {}) {
  a.addEventListener('click', async ev => {
    if (!navigator.share) return danach();
    ev.preventDefault();
    try { await navigator.share({ text }); danach(); } catch { /* abgebrochen */ }
  });
  if (navigator.share) { a.title = 'Nachricht senden'; a.setAttribute('aria-label', 'Nachricht senden'); }
  return a;
}
// Neben einem WhatsApp-Knopf mit Nummer: dieselbe Nachricht über einen anderen Messenger (nur wo das Gerät das anbietet)
export function teilenKnopf(text) {
  if (!navigator.share) return '';
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn'; b.textContent = 'Teilen';
  b.addEventListener('click', async () => { try { await navigator.share({ text }); } catch { /* abgebrochen */ } });
  return b;
}
