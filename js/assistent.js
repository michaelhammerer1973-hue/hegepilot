// Einrichtungsassistent für ein neues Revier: vier Schritte, als kleine Karte über der App.
// Der Stand steht am Revier (reviere.einrichtung_schritt), so geht es beim nächsten Öffnen dort weiter.
import * as api from './api.js';
import { eingabe, hinweis } from './dialog.js';

export function erzeugeAssistent({ S, el, revier, verwaltung, zeichner, wechsleAnsicht, jagd, kitz , neuZeichnen}) {
  let klein = false;
  const knoten = el('div', { id: 'assistent', hidden: true, 'aria-label': 'Einrichtung' });
  document.querySelector('#app').append(knoten);

  const knopf = (text, fn, klasse = '') => {
    const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text);
    b.addEventListener('click', fn);
    return b;
  };
  // Jeder Bogen braucht eine Grenze (auch für die Prüfung eines wiederholten Probeabos)
  const gezeichnet = () => S.boegen.length > 0 && S.boegen.every(b => (b.geometrie?.features || []).length);
  const startSchluessel = r => 'hegewerk.start.' + r.id;
  const gewaehlt = r => { try { return !!localStorage.getItem(startSchluessel(r)); } catch { return true; } };
  const merke = r => { try { localStorage.setItem(startSchluessel(r), '1'); } catch { /* egal */ } };

  const bw = () => revier()?.bundesland === 'BW';

  const SCHRITTE = [
    { titel: 'Revier abstecken', fertig: gezeichnet,
      text: 'Übernimm deine Gemarkung als Vorschlag, zeichne die Grenze selbst oder lade eine KML-Datei. Aufteilen in Revierbögen kannst du, musst du aber nicht.',
      tun: () => [knopf('Grenze zeichnen oder laden', () => { klein = true; zeichne(); verwaltung.oeffnen('boegen'); }, 'pri')] },
    { titel: 'Jagdeinrichtungen', fertig: () => false,
      text: 'Setze Hochsitze, Kanzeln, Leitern, Fütterungen und Kirrungen: Art antippen, auf die Karte tippen, Namen eingeben.',
      tun: () => [knopf('Auf der Karte setzen', async () => { klein = true; await wechsleAnsicht('jagd'); jagd.anlegen(); zeichne(); }, 'pri')] },
    { titel: 'Flächen', fertig: () => S.feldstuecke.length > 0,
      // Der Flächen-Import richtet sich nach dem Bundesland des Reviers (iBALIS gibt es nur in Bayern)
      get text() { return `Wiesen für die Kitzsuche: ${bw() ? 'die Flächen selbst einzeichnen. Den Import aus FIONA (Baden-Württemberg) gibt es noch nicht' : 'den iBALIS-Export eines Landwirts importieren oder die Flächen selbst einzeichnen'}. Der Knopf öffnet unten den Bereich „Flächen“; dort findest du das auch später.`; },
      tun: () => [knopf(bw() ? 'Flächen einzeichnen' : 'Importieren oder einzeichnen', async () => { klein = true; await wechsleAnsicht('kitz'); kitz.oeffne('flaechen'); neuZeichnen(); zeichne(); }, 'pri')] },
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
    const nr = await eingabe('Einrichten und Schulung per Teams\n49 € einmalig', '', 'Anfragen',
      { typ: 'tel', beschriftung: 'Telefon (freiwillig)', zusatz: 'Name und E-Mail werden mitgeschickt.' });
    if (nr === null) return false;
    try {
      await api.aufrufen('einrichtung_anfragen_stellen', { p_revier: r.id, p_telefon: nr });
      api.funktion('push', { aktion: 'betreiber' }).catch(() => {});
      await hinweis('Danke! Wir melden uns bei dir, um einen Termin auszumachen.');
      return true;
    } catch (e) { await hinweis(e.message); return false; }
  }

  // Vor Schritt 1: selbst oder gemeinsam
  function startKarte(r) {
    knoten.className = 'start';
    const weg = (klasse, titel, zeilen, fn) => {
      const b = knopf('', fn, klasse);
      b.append(el('b', {}, titel), ...zeilen);
      return b;
    };
    knoten.replaceChildren(el('h2', {}, 'Wie möchtest du starten?'),
      weg('pri wegwahl', 'Selbst einrichten', [el('small', {}, '4 kurze Schritte, kostenlos')], () => { merke(r); zeichne(); }),
      weg('wegwahl gemeinsam', 'Gemeinsam einrichten', [el('small', {}, 'Zusammen einrichten, danach Schulung, per Teams'), el('small', {}, el('em', {}, '49 €'), ' einmalig')],
        async () => { if (await hilfe(r)) { merke(r); zeichne(); } }));
  }

  function zeichne() {
    const r = revier();
    const nr = r && S.admins.some(a => a.revier_id === r.id) ? r.einrichtung_schritt : null;
    knoten.hidden = !nr;
    if (!nr) return;
    const s = SCHRITTE[nr - 1];
    // Beim Zeichnen und Setzen auf der Karte ganz aus dem Weg
    if (zeichner.aktiv() || document.body.classList.contains('setzt')) { knoten.hidden = true; return; }
    if (nr === 1 && !gewaehlt(r) && !gezeichnet()) return startKarte(r);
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
        knopf(nr < 4 ? 'Weiter ›' : 'Fertig', () => (nr === 1 && !gezeichnet()
          ? hinweis(S.boegen.length > 1 ? 'Bitte zuerst für jeden Revierbogen die Grenze einzeichnen.' : 'Bitte zuerst die Reviergrenze einzeichnen.')
          : gehe(r, nr + 1)))),
      knopf('Lieber gemeinsam? Mit Schulung, 49 € per Teams', () => hilfe(r), 'textknopf'));
  }

  // Für die Knopfzeile beim Setzen: weiter zum nächsten Schritt, wenn der Assistent gerade dort steht
  function weiterAus(nr) {
    const r = revier();
    return r && r.einrichtung_schritt === nr ? () => gehe(r, nr + 1) : null;
  }

  return { zeichne, weiterAus };
}
