// Eigene Fenster für Rückfragen, Hinweise und kurze Eingaben, statt der Fenster des Betriebssystems.
// Alle liefern ein Versprechen: await frage(…), await hinweis(…), await eingabe(…).
const HEIKEL = /^(Löschen|Entfernen|Archivieren|Sperren|Kündigen|Ablehnen|Austragen|Lösen)/;

function bau(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text !== undefined) e.textContent = text;
  return e;
}

// wert() liefert das Ergebnis bei Bestätigung; bei ✕, Abbrechen oder Esc gilt "ohne"
function fenster({ text, ja, nein, feld, wert, ohne, ohneX }) {
  return new Promise(fertig => {
    const d = bau('dialog', 'feedback frage');
    const form = bau('form');
    const knopf = (beschriftung, klasse, fn) => {
      const b = bau('button', klasse, beschriftung);
      b.type = 'button'; b.addEventListener('click', fn);
      return b;
    };
    const zu = knopf('✕', 'btn zux', () => d.close());
    zu.setAttribute('aria-label', 'Schließen');
    const kopf = bau('div', 'vkopf');
    kopf.append(bau('p', 'fragetext', text), ...(ohneX ? [] : [zu]));
    // Speichern und Löschen auch hier als Diskette und Mülltonne
    const zeichen = ja === 'Speichern' ? ' speichern' : ja === 'Löschen' ? ' loeschen' : '';
    const ok = bau('button', 'btn ' + (HEIKEL.test(ja) ? 'gefahr' : 'pri') + zeichen, ja);
    if (zeichen) ok.title = ja;
    ok.type = 'submit';
    const reihe = bau('div', 'acts');
    const ab = nein ? knopf(nein, 'btn', () => d.close()) : null;
    if (ab) reihe.append(ab);
    reihe.append(ok);
    form.append(kopf, ...(feld ? [feld] : []), reihe);
    form.addEventListener('submit', ev => { ev.preventDefault(); d.close('ja'); });
    d.append(form);
    d.addEventListener('close', () => { const antwort = d.returnValue === 'ja' ? wert() : ohne; d.remove(); fertig(antwort); });
    document.body.append(d);
    d.showModal();
    (feld || (ab && HEIKEL.test(ja) ? ab : ok)).focus();
  });
}

export const frage = (text, ja = 'Ja', mehr = {}) => fenster({ text, ja, nein: 'Abbrechen', wert: () => true, ohne: false, ...mehr });
// Hinweise haben nur „OK“: ein ✕ daneben hätte keine eigene Funktion
export const hinweis = text => fenster({ text, ja: 'OK', wert: () => true, ohne: true, ohneX: true });
export function eingabe(text, vorgabe = '', ja = 'Speichern') {
  const feld = bau('input');
  feld.type = 'text'; feld.value = vorgabe; feld.maxLength = 500; feld.setAttribute('aria-label', text);
  return fenster({ text, ja, nein: 'Abbrechen', feld, wert: () => feld.value, ohne: null });
}
