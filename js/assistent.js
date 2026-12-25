// Einrichtungsassistent für ein neues Revier: vier Schritte, als kleine Karte über der App.
// Der Stand steht am Revier (reviere.einrichtung_schritt), so geht es beim nächsten Öffnen dort weiter.
import * as api from './api.js';
import { eingabe, hinweis } from './dialog.js';

export function erzeugeAssistent({ S, el, revier, verwaltung, zeichner, wechsleAnsicht, jagd, kitz }) {
  let klein = false;
  const knoten = el('div', { id: 'assistent', hidden: true, 'aria-label': 'Einrichtung' });
  document.querySelector('#app').append(knoten);

  const knopf = (text, fn, klasse = '') => {
    const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text);
    b.addEventListener('click', fn);
    return b;
  };
  const gezeichnet = () => S.boegen.some(b => (b.geometrie?.features || []).length);

  const SCHRITTE = [
    { titel: 'Revier abstecken', fertig: gezeichnet,
      text: 'Zeichne die Grenze deines Reviers oder lade eine KML-Datei. Es kann ein Gesamtrevier bleiben, oder du legst mehrere Revierbögen an.',
      tun: () => [knopf('Grenze zeichnen oder laden', () => { klein = true; zeichne(); verwaltung.oeffnen('boegen'); }, 'pri')] },
    { titel: 'Jagdeinrichtungen', fertig: () => false,
      text: 'Setze Hochsitze, Kanzeln, Leitern, Fütterungen und Kirrungen auf die Karte: Stelle antippen, Art wählen, speichern.',
      tun: () => [knopf('Auf der Karte setzen', async () => { klein = true; await wechsleAnsicht('jagd'); jagd.anlegen(); zeichne(); }, 'pri')] },
    { titel: 'Flächen', fertig: () => S.feldstuecke.length > 0,
      text: 'Wiesen für die Kitzsuche: den iBALIS-Export eines Landwirts importieren (nur Bayern) oder die Flächen selbst einzeichnen. Das geht auch später.',
      tun: () => [knopf('Importieren oder einzeichnen', async () => { klein = true; await wechsleAnsicht('kitz'); kitz.oeffne('flaechen'); zeichne(); }, 'pri')] },
    { titel: 'Mitglieder einladen', fertig: () => false,
      text: 'Lade Jäger, Planer und Kitz-Helfer mit ihrer Rolle ein. Jeder bekommt einen Link per WhatsApp.',
      tun: () => [knopf('Einladen', () => { klein = true; zeichne(); verwaltung.oeffnen('einladen'); }, 'pri')] },
  ];

  async function gehe(r, schritt) {
    try {
      await api.aufrufen('einrichtung_setzen', { p_revier: r.id, p_schritt: schritt });
      r.einrichtung_schritt = schritt > 4 ? null : schritt;
      klein = false; zeichne();
    } catch (e) { await hinweis(e.message); }
  }

  async function hilfe(r) {
    const nr = await eingabe('Gemeinsam einrichten per Teams, einmalig 49 €. Dein Name, deine E-Mail und die Telefonnummer (freiwillig) gehen an den Betreiber.', '', 'Anfragen');
    if (nr === null) return;
    try {
      await api.aufrufen('einrichtung_anfragen_stellen', { p_revier: r.id, p_telefon: nr });
      api.funktion('push', { aktion: 'betreiber' }).catch(() => {});
      await hinweis('Danke! Wir melden uns bei dir, um einen Termin auszumachen.');
    } catch (e) { await hinweis(e.message); }
  }

  function zeichne() {
    const r = revier();
    const nr = r && S.admins.some(a => a.revier_id === r.id) ? r.einrichtung_schritt : null;
    knoten.hidden = !nr;
    if (!nr) return;
    const s = SCHRITTE[nr - 1];
    // Beim Zeichnen auf der Karte ganz aus dem Weg
    if (zeichner.aktiv()) { knoten.hidden = true; return; }
    if (klein) {
      knoten.className = 'klein';
      return knoten.replaceChildren(knopf(`Einrichtung ${nr}/4${s.fertig() ? ' ✓' : ''} ▸`, () => { klein = false; zeichne(); }, 'pri klein'));
    }
    knoten.className = '';
    const zu = knopf('✕', () => { klein = true; zeichne(); }, 'zux');
    zu.setAttribute('aria-label', 'Einrichtung zuklappen'); zu.title = 'Zuklappen';
    knoten.replaceChildren(
      el('div', { class: 'akopf' }, el('b', {}, `${nr}/4 ${s.titel}${s.fertig() ? ' ✓' : ''}`), zu),
      el('p', {}, s.text),
      el('div', { class: 'acts' }, ...s.tun()),
      el('div', { class: 'acts' }, ...(nr > 1 ? [knopf('‹ Zurück', () => gehe(r, nr - 1))] : []),
        knopf(nr < 4 ? 'Weiter ›' : 'Fertig', () => gehe(r, nr + 1))),
      knopf('Lieber gemeinsam einrichten? 49 €', () => hilfe(r), 'textknopf'));
  }

  return { zeichne };
}
