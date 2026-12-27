// HegePilot – UVV: jede Ansitzeinrichtung einzeln prüfen, Mängel, Sperre, Nachweis je Jahr.
// Ändern darf nur der Admin des Revierbogens (die Datenbank setzt das durch), alle anderen sehen nur.
import * as api from './api.js';
import { frage, eingabe, bogenTitel } from './dialog.js';

const datum = s => new Date(String(s).length === 10 ? s + 'T12:00:00' : s).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const datum2 = d => d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const plus = (s, monate) => { const d = new Date(String(s).slice(0, 10) + 'T12:00:00'); d.setMonth(d.getMonth() + monate); return d; };
const ERGEBNIS = { ok: 'in Ordnung', reparieren: 'reparieren', gesperrt: 'gesperrt' };
// Kurzanleitung zur Jahresprüfung (Vorgabe Auftraggeber)
const ANLEITUNG = [
  ['Rütteln', 'Erst vom Boden, dann vom Sitz: Leiter, Holme, Streben, Geländer.'],
  ['Stechprobe', 'Tragende Hölzer und Verbindungen mit Messer, Schraubendreher oder spitzem Hammer. Fäule sitzt oft innen – Abklopfen reicht nicht.'],
  ['Sichtprüfung', 'Sprossen, Erdanker, Querriegel, Sitzbrett, Gewehrauflage, Boden, Wände, Dach, Haltegriff.'],
  ['Maße', 'Leiterneigung 65–75°, Sprossenabstand ca. 28 cm, Brustwehr 1 m, Knieleiste 50 cm, Fußleiste 5 cm.'],
  ['Ergebnis', 'In Ordnung: 👍 Geprüft. Reparieren: erst den Mangel eintragen, dann 👍. Unsicher: Sperren. Nicht mehr instand zu setzen: außer Betrieb nehmen.'],
];

export function erzeugeUvv({ S, el, adminModus, adminBogenIds, bogenIds, bogenName, heute, hinweis, neuZeichnen }) {
  const U = { einr: [], arten: [], maengel: [], checks: [], wahl: 0, meldung: '' };

  const knopf = (text, klick, klasse = '') => { const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text); b.addEventListener('click', klick); return b; };
  const darf = bogen => adminModus() || adminBogenIds().includes(bogen);
  const meineBoegen = () => [...new Set([...bogenIds('jagd'), ...adminBogenIds()])];
  // Der Revieradmin sieht alle Bögen, alle anderen nur den eigenen
  const sichtbareBoegen = () => (adminModus() ? S.boegen.filter(b => !U.wahl || b.id === U.wahl) : S.boegen.filter(b => meineBoegen().includes(b.id)));
  const ansitze = bogen => {
    const arten = new Set(U.arten.filter(a => a.kategorie === 'ansitz').map(a => a.name));
    return U.einr.filter(e => !e.geloescht && e.bogen_id === bogen && arten.has(e.typ))
      .sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  };
  const offen = e => U.maengel.filter(m => m.einrichtung_id === e.id && !m.behoben_am);
  const zustand = e => e.gesperrt ? 'GESPERRT' : offen(e).length ? `${offen(e).length} ${offen(e).length === 1 ? 'Mangel' : 'Mängel'}` : 'ohne Mängel';
  // Letzte Prüfung je Einrichtung; fällig 12 Monate danach, die erste 3 Monate nach dem Anlegen
  const checks = e => U.checks.filter(p => p.einrichtung_id === e.id);
  const faelligAm = e => {
    const p = checks(e)[0];
    if (p) return plus(p.geprueft_am, 12);
    const revier = (S.reviere.find(r => r.id === S.revierId) || {}).angelegt_am;
    return plus([revier, e.angelegt_am].filter(Boolean).sort().pop() || heute(), 3);
  };
  const istFaellig = e => faelligAm(e) <= new Date(heute() + 'T12:00:00');

  async function laden() {
    const q = `revier_id=eq.${S.revierId}`;
    try {
      [U.einr, U.arten, U.maengel, U.checks] = await Promise.all([
        api.jeBogen(meineBoegen(), () => api.abfragen('einrichtungen', `${q}&select=*`), x => x.id),
        api.abfragen('einrichtungsarten', `${q}&select=name,kategorie`),
        api.jeBogen(meineBoegen(), () => api.abfragen('uvv_maengel', `${q}&select=*&order=erfasst_am`), x => x.id),
        api.jeBogen(meineBoegen(), () => api.abfragen('uvv_checks', `${q}&select=*&order=geprueft_am.desc,id.desc`), x => x.id),
      ]);
      // Zusammengelegt stimmt die Reihenfolge nicht mehr
      U.maengel.sort((a, b) => String(a.erfasst_am).localeCompare(String(b.erfasst_am)));
      U.checks.sort((a, b) => String(b.geprueft_am).localeCompare(String(a.geprueft_am)) || b.id - a.id);
    } catch (e) { hinweis(e.message); }
  }

  async function aktion(fn, erfolg = '') {
    U.meldung = '';
    try { await fn(); U.meldung = erfolg; } catch (e) { U.meldung = e.message; }
    await laden(); neuZeichnen();
  }

  /* ---------- Liste und Protokoll drucken ---------- */
  function drucke(blaetter) {
    const d = el('div', { id: 'druck' });
    for (const b of blaetter) {
      d.append(el('section', {}, el('h2', {}, b.titel), el('p', {}, b.angabe),
        el('table', {}, el('thead', {}, el('tr', {}, ...b.kopf.map(t => el('th', {}, t)))),
          el('tbody', {}, ...b.zeilen.map(z => el('tr', {}, ...z.map(t => el('td', {}, t)))))),
        el('p', { class: 'unterschrift' }, 'Datum, Unterschrift: ______________________')));
    }
    document.querySelector('#druck')?.remove();
    document.body.append(d);
    window.print();
  }
  // Aktueller Stand: alle Einrichtungen mit ihrer letzten Prüfung
  const blattHeute = b => ({ titel: `UVV-Liste Ansitzeinrichtungen – ${bogenTitel(S.boegen, b.name)}`, angabe: `Stand ${datum(heute())}`,
    kopf: ['Einrichtung', 'Zuletzt geprüft', 'Durch', 'Nächste Prüfung', 'Stand', 'Mängel'],
    zeilen: ansitze(b.id).map(e => { const p = checks(e)[0]; return [`${e.typ} ${e.name}`, p ? datum(p.geprueft_am) : '–', p ? p.pruefer_name : '–', datum2(faelligAm(e)), zustand(e),
      [e.gesperrt && e.sperrgrund ? 'Sperrgrund: ' + e.sperrgrund : '', ...offen(e).map(m => m.text)].filter(Boolean).join('; ')]; }) });
  // Nachweis: alle dokumentierten Prüfungen eines Jahres
  const blattJahr = (b, jahr) => ({ titel: `UVV-Prüfprotokoll ${jahr} – ${bogenTitel(S.boegen, b.name)}`,
    angabe: 'Prüfung nach SVLFG, Unfallverhütungsvorschrift Jagd (VSG 4.4).',
    kopf: ['Datum', 'Einrichtung', 'Ergebnis', 'Mängel', 'Geprüft von'],
    zeilen: U.checks.filter(p => p.bogen_id === b.id && p.geprueft_am.startsWith(jahr)).reverse().map(p => {
      const e = U.einr.find(x => x.id === p.einrichtung_id);
      return [datum(p.geprueft_am), e ? `${e.typ} ${e.name}` : p.einrichtung_name || '(entfernt)', ERGEBNIS[p.ergebnis], p.bemerkung || '', p.pruefer_name];
    }) });

  const zux = fn => { const b = knopf('✕', fn, 'zux'); b.setAttribute('aria-label', 'Schließen'); return b; };
  function anleitung() {
    const dlg = el('dialog', { class: 'feedback uvvinfo', 'aria-labelledby': 'uvvinfo' });
    dlg.addEventListener('close', () => dlg.remove());
    dlg.append(el('div', { class: 'vkopf' }, el('h3', { id: 'uvvinfo' }, 'So wird geprüft'), zux(() => dlg.close())), el('p', {}, 'Einmal im Jahr, am besten Februar/März. Jeden Sitz einzeln.'),
      el('ol', {}, ...ANLEITUNG.map(([t, x]) => el('li', {}, el('b', {}, t + ': '), x))),
      el('p', { class: 'leer' }, 'Maße sind Richtwerte, maßgeblich ist die aktuelle SVLFG-Broschüre B12.'));
    document.body.append(dlg);
    dlg.showModal();
  }

  /* ---------- Anzeige ---------- */
  function einrichtung(e) {
    const chef = darf(e.bogen_id), p = checks(e)[0], faellig = istFaellig(e);
    const k = el('div', { class: 'msg' + (e.gesperrt ? ' gesperrt' : '') },
      el('b', {}, `${e.typ} ${e.name}`),
      el('p', { class: 'status' }, zustand(e) + (e.gesperrt && e.sperrgrund ? ' · ' + e.sperrgrund : '')),
      // Hier steht nur, wann wieder zu prüfen ist; was festgestellt wurde, steht im Verlauf
      el('p', { class: faellig ? 'meldung' : 'leer' }, faellig ? `Prüfung fällig seit ${datum2(faelligAm(e))}` : `Nächste Prüfung bis ${datum2(faelligAm(e))}`));
    if (offen(e).length) k.append(el('ul', {}, ...offen(e).map(m => el('li', {}, `${m.text} (${datum(m.erfasst_am)}) `,
      ...(chef ? [knopf('Behoben', () => aktion(() => api.mitBogen(e.bogen_id, () => api.aufrufen('uvv_behoben', { p_mangel: m.id }))), 'klein')] : [])))));
    if (chef) {
      const geprueft = knopf('👍 Geprüft', async () => {
        if (await frage(`„${e.name}“ heute als geprüft dokumentieren? (${offen(e).length || e.gesperrt ? zustand(e) : 'in Ordnung'})`, 'Geprüft')) {
          aktion(() => api.mitBogen(e.bogen_id, () => api.aufrufen('uvv_pruefen', { p_einr: e.id })), `„${e.name}“: Prüfung gespeichert.`);
        }
      }, 'pri klein');
      const mangel = knopf('Mangel', async () => {
        const text = (await eingabe(`Mangel an „${e.name}“:`) || '').trim().slice(0, 500);
        if (text) aktion(() => api.mitBogen(e.bogen_id, () => api.aufrufen('uvv_mangel', { p_einr: e.id, p_text: text })));
      }, 'klein');
      const sperre = e.gesperrt
        ? knopf('Freigeben', async () => { if (await frage(`„${e.name}“ wieder freigeben? Sie kann dann belegt werden.`, 'Freigeben')) aktion(() => api.mitBogen(e.bogen_id, () => api.aufrufen('uvv_sperren', { p_einr: e.id, p_gesperrt: false }))); }, 'klein')
        : knopf('Sperren', async () => {
          const grund = await eingabe(`„${e.name}“ sperren. Künftige Belegungen werden aufgehoben.\nGrund:`, offen(e).map(m => m.text).join(', '), 'Sperren');
          if (grund !== null) aktion(() => api.mitBogen(e.bogen_id, () => api.aufrufen('uvv_sperren', { p_einr: e.id, p_gesperrt: true, p_grund: grund })), `„${e.name}“ ist gesperrt.`);
        }, 'klein warn');
      k.append(el('div', { class: 'acts' }, geprueft, mangel, sperre));
    }
    if (checks(e).length) k.append(el('details', {}, el('summary', {}, `Verlauf (${checks(e).length})`),
      ...checks(e).map(c => el('p', { class: 'leer' }, `${datum(c.geprueft_am)} · ${ERGEBNIS[c.ergebnis]} · ${c.pruefer_name}${c.bemerkung ? ' · ' + c.bemerkung : ''}`))));
    return k;
  }

  function zeichne(ziel) {
    ziel.replaceChildren();
    const boegen = sichtbareBoegen();
    const info = knopf('ⓘ', anleitung, 'klein icon');
    info.title = 'So wird geprüft'; info.setAttribute('aria-label', 'So wird geprüft');
    const kopf = el('div', { class: 'zeile' }, el('h2', {}, 'UVV'), info);
    if (adminModus() && S.boegen.length > 1) {
      const sel = el('select', { 'aria-label': 'Revierbogen' }, el('option', { value: 0 }, 'Alle Bögen'),
        ...S.boegen.map(b => el('option', { value: b.id }, bogenTitel(S.boegen, b.name))));
      sel.value = U.wahl;
      sel.addEventListener('change', () => { U.wahl = Number(sel.value); neuZeichnen(); });
      kopf.append(sel);
    }
    // Die Liste erstellen darf der Bogen-Admin (sein Bogen) und der Revieradmin (auch gesamt)
    const listbar = boegen.filter(b => adminModus() || darf(b.id));
    if (listbar.length) kopf.append(knopf('Liste drucken', () => drucke(listbar.map(blattHeute)), 'klein'));
    ziel.append(kopf);
    if (U.meldung) ziel.append(el('p', { class: 'meldung', role: 'status' }, U.meldung));
    if (!boegen.length) ziel.append(el('p', { class: 'leer' }, 'Du gehörst in der Jagd noch zu keinem Revierbogen.'));
    for (const b of boegen) {
      const orte = ansitze(b.id), faellig = orte.filter(istFaellig).length;
      const jahre = [...new Set(U.checks.filter(p => p.bogen_id === b.id).map(p => p.geprueft_am.slice(0, 4)))];
      ziel.append(el('h3', {}, bogenTitel(S.boegen, b.name)));
      if (orte.length) ziel.append(el('div', { class: 'zeile' }, el('span', { class: 'leer' }, faellig ? `${faellig} von ${orte.length} zu prüfen` : `${orte.length} Einrichtungen, nichts fällig`),
        ...(adminModus() || darf(b.id) ? jahre.map(j => knopf(`Protokoll ${j}`, () => drucke([blattJahr(b, j)]), 'klein')) : [])));
      ziel.append(orte.length ? el('div', { class: 'msgs' }, ...orte.map(einrichtung)) : el('p', { class: 'leer' }, 'Noch keine Ansitzeinrichtungen angelegt.'));
    }
  }

  // Beim Öffnen der App: Revieradmin und Bogen-Admin an die fällige Prüfung erinnern
  async function erinnern(oeffnen) {
    if (!adminModus() && !S.rollen.some(r => r.revier_id === S.revierId && r.rolle === 'bogenadmin')) return;
    const faellig = await api.jeBogen(meineBoegen(), () => api.aufrufen('uvv_faellig', { p_revier: S.revierId }), f => f.bogen_id).catch(() => []);
    if (!faellig.length) return;
    const dlg = el('dialog', { class: 'feedback', 'aria-labelledby': 'uvvtitel' });
    const zu = () => { dlg.close(); dlg.remove(); };
    dlg.append(el('h3', { id: 'uvvtitel' }, 'Reviereinrichtungen auf UVV prüfen'),
      ...faellig.map(f => el('p', {}, `${bogenTitel(S.boegen, bogenName(f.bogen_id))}: ${f.anzahl} ${f.anzahl === 1 ? 'Einrichtung ist' : 'Einrichtungen sind'} zu prüfen.`)),
      el('div', { class: 'acts' }, knopf('Jetzt prüfen', () => { zu(); oeffnen(); }, 'pri'), knopf('Später', zu)));
    document.body.append(dlg);
    dlg.showModal();
  }

  return { laden, zeichne, erinnern };
}
