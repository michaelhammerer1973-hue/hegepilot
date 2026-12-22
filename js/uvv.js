// HegePilot – UVV: Mängel, Sperre und jährliche Prüfung der Ansitzeinrichtungen.
// Ändern darf nur der Admin des Revierbogens (die Datenbank setzt das durch), alle anderen sehen nur.
import * as api from './api.js';

const datum = s => new Date(String(s).length === 10 ? s + 'T12:00:00' : s).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const plusJahr = s => { const d = new Date(s + 'T12:00:00'); d.setFullYear(d.getFullYear() + 1); return d; };
const ERKLAERUNG = 'Alle Ansitzeinrichtungen dieses Revierbogens wurden nach den Vorgaben der Berufsgenossenschaft (SVLFG, Unfallverhütungsvorschrift Jagd, VSG 4.4) geprüft.';

export function erzeugeUvv({ S, el, adminModus, bogenAdminVon, meineRolle, bogenName, heute, hinweis, neuZeichnen }) {
  const U = { einr: [], arten: [], maengel: [], pruefungen: [], wahl: 0, meldung: '' };

  const knopf = (text, klick, klasse = '') => { const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text); b.addEventListener('click', klick); return b; };
  const darf = bogen => bogenAdminVon() === bogen;
  const meinBogen = () => bogenAdminVon() || (meineRolle('jagd') || {}).bogen_id || null;
  // Der Revieradmin sieht alle Bögen, alle anderen nur den eigenen
  const sichtbareBoegen = () => (adminModus() ? S.boegen.filter(b => !U.wahl || b.id === U.wahl) : S.boegen.filter(b => b.id === meinBogen()));
  const ansitze = bogen => {
    const arten = new Set(U.arten.filter(a => a.kategorie === 'ansitz').map(a => a.name));
    return U.einr.filter(e => !e.geloescht && e.bogen_id === bogen && arten.has(e.typ))
      .sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  };
  const offen = e => U.maengel.filter(m => m.einrichtung_id === e.id && !m.behoben_am);
  const letzte = bogen => U.pruefungen.find(p => p.bogen_id === bogen);
  const zustand = e => e.gesperrt ? 'GESPERRT' : offen(e).length ? `${offen(e).length} ${offen(e).length === 1 ? 'Mangel' : 'Mängel'}` : 'ohne Mängel';

  async function laden() {
    const q = `revier_id=eq.${S.revierId}`;
    try {
      [U.einr, U.arten, U.maengel, U.pruefungen] = await Promise.all([
        api.abfragen('einrichtungen', `${q}&select=*`),
        api.abfragen('einrichtungsarten', `${q}&select=name,kategorie`),
        api.abfragen('uvv_maengel', `${q}&select=*&order=erfasst_am`),
        api.abfragen('uvv_pruefungen', `${q}&select=*&order=geprueft_am.desc,id.desc`),
      ]);
    } catch (e) { hinweis(e.message); }
  }

  async function aktion(fn, erfolg = '') {
    U.meldung = '';
    try { await fn(); U.meldung = erfolg; } catch (e) { U.meldung = e.message; }
    await laden(); neuZeichnen();
  }

  /* ---------- Liste drucken / kopieren ---------- */
  const zeilenAus = (stand) => stand.map(s => ({ name: `${s.typ} ${s.name}`, zustand: s.gesperrt ? 'gesperrt' : s.maengel.length ? 'Mängel' : 'in Ordnung',
    text: [s.gesperrt && s.sperrgrund ? 'Sperrgrund: ' + s.sperrgrund : '', ...s.maengel].filter(Boolean).join('; ') }));
  const standHeute = bogen => ansitze(bogen).map(e => ({ name: e.name, typ: e.typ, gesperrt: e.gesperrt, sperrgrund: e.sperrgrund, maengel: offen(e).map(m => m.text) }));

  // blaetter: je Bogen eine Überschrift, Angaben zur Prüfung und die Einrichtungen
  function drucke(blaetter) {
    const d = el('div', { id: 'druck' });
    for (const b of blaetter) {
      d.append(el('section', {}, el('h2', {}, b.titel), ...b.angaben.map(a => el('p', {}, a)),
        el('table', {}, el('thead', {}, el('tr', {}, ...['Einrichtung', 'Zustand', 'Mängel'].map(t => el('th', {}, t)))),
          el('tbody', {}, ...zeilenAus(b.stand).map(z => el('tr', {}, el('td', {}, z.name), el('td', {}, z.zustand), el('td', {}, z.text))))),
        el('p', { class: 'unterschrift' }, 'Datum, Unterschrift: ______________________')));
    }
    document.querySelector('#druck')?.remove();
    document.body.append(d);
    window.print();
  }
  const blattHeute = b => {
    const p = letzte(b.id);
    return { titel: `UVV-Liste Ansitzeinrichtungen – Revierbogen ${b.name}`, stand: standHeute(b.id),
      angaben: [`Stand ${datum(heute())}`, p ? `Letzte bestätigte Prüfung: ${datum(p.geprueft_am)} durch ${p.pruefer_name}` : 'Noch keine Prüfung bestätigt.'] };
  };
  const blattProtokoll = p => ({ titel: `UVV-Prüfprotokoll – Revierbogen ${bogenName(p.bogen_id)}`, stand: p.stand,
    angaben: [`Geprüft am ${datum(p.geprueft_am)} durch ${p.pruefer_name}`, ERKLAERUNG, ...(p.bemerkung ? ['Bemerkung: ' + p.bemerkung] : [])] });

  /* ---------- Anzeige ---------- */
  function einrichtung(e) {
    const chef = darf(e.bogen_id);
    const k = el('div', { class: 'msg' + (e.gesperrt ? ' gesperrt' : '') },
      el('b', {}, `${e.typ} ${e.name}`),
      el('p', { class: 'status' }, zustand(e) + (e.gesperrt && e.sperrgrund ? ' · ' + e.sperrgrund : '')));
    if (offen(e).length) k.append(el('ul', {}, ...offen(e).map(m => el('li', {}, `${m.text} (${datum(m.erfasst_am)}, ${m.erfasst_name}) `,
      ...(chef ? [knopf('Behoben', () => aktion(() => api.aufrufen('uvv_behoben', { p_mangel: m.id })), 'klein')] : [])))));
    if (!chef) return k;
    const text = el('input', { type: 'text', maxlength: 500, placeholder: 'Mangel, z. B. Sprosse morsch', 'aria-label': 'Neuer Mangel an ' + e.name });
    const neu = el('form', { class: 'zeile nowrap' }, text, el('button', { class: 'btn klein', type: 'submit' }, 'Eintragen'));
    neu.addEventListener('submit', ev => {
      ev.preventDefault();
      if (text.value.trim()) aktion(() => api.aufrufen('uvv_mangel', { p_einr: e.id, p_text: text.value.trim() }));
    });
    const sperre = e.gesperrt
      ? knopf('Wieder freigeben', () => { if (confirm(`„${e.name}“ wieder freigeben? Sie kann dann belegt werden.`)) aktion(() => api.aufrufen('uvv_sperren', { p_einr: e.id, p_gesperrt: false })); }, 'klein')
      : knopf('Sperren', () => {
        const grund = prompt(`„${e.name}“ sperren. Künftige Belegungen werden aufgehoben.\nGrund:`, offen(e).map(m => m.text).join(', '));
        if (grund !== null) aktion(() => api.aufrufen('uvv_sperren', { p_einr: e.id, p_gesperrt: true, p_grund: grund }), `„${e.name}“ ist gesperrt.`);
      }, 'klein warn');
    k.append(neu, el('div', { class: 'acts' }, sperre));
    return k;
  }

  function pruefung(b) {
    const p = letzte(b.id), faellig = !p || plusJahr(p.geprueft_am) <= new Date(heute() + 'T12:00:00');
    const k = el('div', { class: 'tool' }, el('h3', {}, 'Jährliche Prüfung'),
      el('p', { class: faellig ? 'meldung' : 'leer' }, p
        ? `Zuletzt ${datum(p.geprueft_am)} (${p.pruefer_name}) · ${faellig ? 'jetzt fällig' : 'nächste bis ' + plusJahr(p.geprueft_am).toLocaleDateString('de-DE')}`
        : 'Noch nicht bestätigt – bitte prüfen.'));
    if (darf(b.id)) {
      const tag = el('input', { type: 'date', value: heute(), max: heute(), required: '', 'aria-label': 'Prüfdatum' });
      const ok = el('input', { type: 'checkbox', required: '' });
      const bem = el('input', { type: 'text', maxlength: 500, placeholder: 'Bemerkung (optional)', 'aria-label': 'Bemerkung' });
      const form = el('form', {}, el('label', { class: 'feld' }, 'Geprüft am', tag), el('label', { class: 'chk' }, ok, ERKLAERUNG),
        el('div', { class: 'zeile nowrap' }, bem, el('button', { class: 'btn pri', type: 'submit' }, 'Bestätigen')));
      form.addEventListener('submit', ev => {
        ev.preventDefault();
        aktion(() => api.aufrufen('uvv_bestaetigen', { p_revier: S.revierId, p_bogen: b.id, p_datum: tag.value, p_bemerkung: bem.value.trim() || null }),
          'Prüfung dokumentiert.');
      });
      k.append(form);
    }
    const alle = U.pruefungen.filter(x => x.bogen_id === b.id);
    if (alle.length) k.append(el('details', {}, el('summary', {}, `Protokolle (${alle.length})`),
      ...alle.map(x => el('div', { class: 'zeile' }, el('span', {}, `${datum(x.geprueft_am)} · ${x.pruefer_name}`), knopf('Drucken', () => drucke([blattProtokoll(x)]), 'klein')))));
    return k;
  }

  function zeichne(ziel) {
    // Offene Eingaben nicht durch erneutes Zeichnen verlieren
    if (ziel.contains(document.activeElement) && document.activeElement.matches('input[type=text]') && document.activeElement.value) return;
    ziel.replaceChildren();
    const boegen = sichtbareBoegen();
    const kopf = el('div', { class: 'zeile' }, el('h2', {}, 'UVV – Ansitzeinrichtungen'));
    if (adminModus() && S.boegen.length > 1) {
      const sel = el('select', { 'aria-label': 'Revierbogen' }, el('option', { value: 0 }, 'Alle Bögen'),
        ...S.boegen.map(b => el('option', { value: b.id }, 'Revierbogen ' + b.name)));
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
      const orte = ansitze(b.id);
      ziel.append(el('h3', {}, `Revierbogen ${b.name}`), pruefung(b),
        orte.length ? el('div', { class: 'msgs' }, ...orte.map(einrichtung)) : el('p', { class: 'leer' }, 'Noch keine Ansitzeinrichtungen angelegt.'));
    }
  }

  // Beim Öffnen der App: den Bogen-Admin an die fällige Prüfung erinnern
  async function erinnern(oeffnen) {
    if (!S.rollen.some(r => r.revier_id === S.revierId && r.rolle === 'bogenadmin')) return;
    const faellig = await api.aufrufen('uvv_faellig', { p_revier: S.revierId }).catch(() => []);
    if (!faellig.length) return;
    const dlg = el('dialog', { class: 'feedback', 'aria-labelledby': 'uvvtitel' });
    const zu = () => { dlg.close(); dlg.remove(); };
    dlg.append(el('h3', { id: 'uvvtitel' }, 'Reviereinrichtungen auf UVV prüfen'),
      ...faellig.map(f => el('p', {}, `Revierbogen ${bogenName(f.bogen_id)}: ${f.zuletzt ? 'zuletzt geprüft am ' + datum(f.zuletzt) : 'noch keine Prüfung dokumentiert'}.`)),
      el('div', { class: 'acts' }, knopf('Jetzt prüfen', () => { zu(); oeffnen(); }, 'pri'), knopf('Später', zu)));
    document.body.append(dlg);
    dlg.showModal();
  }

  return { laden, zeichne, erinnern };
}
