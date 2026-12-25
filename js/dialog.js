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
function fenster({ text, ja, nein, feld, wert, ohne }) {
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
    reihe.append(ok);
    form.append(bau('p', 'fragetext', text), ...(feld ? [feld] : []), reihe);
    form.addEventListener('submit', ev => { ev.preventDefault(); d.close('ja'); });
    d.append(form);
    d.addEventListener('close', () => { const antwort = d.returnValue === 'ja' ? wert() : ohne; d.remove(); fertig(antwort); });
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
export const bogenTitel = (boegen, name) => (boegen.length === 1 ? 'Gesamtrevier' : `Revierbogen ${name}`);

// Vor- und Nachname als zwei Felder; bei Betrieben reicht der Nachname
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
