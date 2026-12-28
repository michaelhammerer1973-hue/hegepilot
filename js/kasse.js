// Kasse (Ansicht „€“): Einnahmen und Ausgaben je Revierbogen, Grundlage der Kostenteilung.
// Die Rechte prüft die Datenbank (Ausgaben sehen alle im Bogen, Einnahmen nur der Erfasser und der Admin des Bogens;
// Änderungen nur per Antrag, den der Admin des Bogens bestätigt). Hier wird nur angezeigt, was dort erlaubt ist.
import * as api from './api.js';
import { frage, bogenTitel, vorgabeBogen, merkeBogen } from './dialog.js';

const euro = v => Number(v).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const datumKurz = s => new Date(s + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const heuteStr = () => new Date().toLocaleDateString('sv-SE');   // JJJJ-MM-TT

async function alle(tabelle, query) {
  const aus = [], bogen = api.genannterBogen();
  for (let seite = 0; ; seite++) {
    const z = await api.mitBogen(bogen, () => api.abfragen(tabelle, `${query}&limit=1000&offset=${seite * 1000}`));
    aus.push(...z);
    if (z.length < 1000) return aus;
  }
}

export function erzeugeKasse({ S, el, adminModus, adminBogenIds, bogenName }) {
  const Q = { buchungen: [], antraege: [], bogen: null, jahr: new Date().getFullYear(), meldung: '', laeuft: false };
  const dialog = el('dialog', { class: 'feedback kassenform', 'aria-labelledby': 'kftitel' });
  document.body.append(dialog);
  let ziel = null;

  const ich = () => api.meineId();
  // Bögen, in denen ich buchen darf: mein Bogen (alle meine Rollen) bzw. beim Admin Gesamt alle
  const meineBoegen = () => {
    if (adminModus()) return S.boegen;
    const ids = new Set(S.rollen.filter(r => r.revier_id === S.revierId).map(r => r.bogen_id));
    return S.boegen.filter(b => ids.has(b.id));
  };
  const istBogenAdmin = bogen => adminModus() || adminBogenIds().includes(bogen);

  async function laden() {
    if (!S.revierId) return;
    try {
      const ids = meineBoegen().map(x => x.id);
      const [b, a] = await Promise.all([
        api.jeBogen(ids, () => alle('buchungen', `revier_id=eq.${S.revierId}&select=*&order=datum.desc,id.desc`), x => x.id),
        api.jeBogen(ids, () => api.abfragen('buchung_antraege', `revier_id=eq.${S.revierId}&select=*&order=beantragt_am.desc`), x => x.id).catch(() => []),
      ]);
      b.sort((x, y) => y.datum.localeCompare(x.datum) || y.id - x.id);
      a.sort((x, y) => String(y.beantragt_am).localeCompare(String(x.beantragt_am)));
      Q.buchungen = b; Q.antraege = a;
    } catch (e) { Q.meldung = e.message; }
  }

  async function aktion(fn, erfolg) {
    if (Q.laeuft) return;
    Q.laeuft = true; Q.meldung = '';
    try { await fn(); Q.meldung = erfolg || ''; } catch (e) { Q.meldung = e.message; }
    await laden(); Q.laeuft = false; zeichne(ziel);
  }

  const knopf = (text, fn, klasse = '') => { const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text); b.addEventListener('click', fn); return b; };
  const abbruch = klick => { const b = knopf('✕', klick, 'zux abbruch'); b.title = 'Abbrechen'; b.setAttribute('aria-label', 'Abbrechen'); return b; };
  const feld = (text, ...kinder) => el('label', { class: 'feld' }, text, ...kinder);

  /* ---------- Formular (neu, Änderung beantragen, direkt ändern) ---------- */
  function formular(art, b, bogen) {
    const w = b || { art: 'ausgabe', betrag: '', wofuer: '', gegenueber: '', datum: heuteStr() };
    dialog.replaceChildren();
    const titel = art === 'neu' ? 'Buchung erfassen' : art === 'antrag' ? 'Änderung beantragen' : 'Buchung ändern';
    const artWahl = el('select', { id: 'k-art' }, el('option', { value: 'ausgabe' }, 'Ausgabe'), el('option', { value: 'einnahme' }, 'Einnahme'));
    artWahl.value = w.art;
    const betrag = el('input', { id: 'k-betrag', type: 'text', inputmode: 'decimal', required: '', placeholder: '0,00', value: w.betrag === '' ? '' : String(w.betrag).replace('.', ',') });
    const wofuer = el('input', { id: 'k-wofuer', type: 'text', maxlength: 200, required: '', value: w.wofuer, placeholder: 'z. B. Pacht, Wildschaden, Material' });
    const gegen = el('input', { id: 'k-gegen', type: 'text', maxlength: 100, value: w.gegenueber || '', placeholder: 'freiwillig, z. B. Landwirt Müller' });
    const datum = el('input', { id: 'k-datum', type: 'date', required: '', value: w.datum });
    const bem = el('input', { id: 'k-bem', type: 'text', maxlength: 300 });
    const streichen = el('input', { id: 'k-streichen', type: 'checkbox' });
    const info = el('p', { class: 'meldung', role: 'status' });
    const form = el('form', {}, el('h2', { id: 'kftitel' }, titel));
    if (art === 'antrag') form.append(el('p', { class: 'leer' }, 'Du kannst die Buchung nicht selbst ändern. Der Admin des Revierbogens prüft deinen Vorschlag und nimmt ihn an oder lehnt ihn ab.'));
    form.append(feld('Art', artWahl), feld('Betrag in Euro', betrag), feld('Wofür', wofuer), feld('Gegenüber (freiwillig)', gegen), feld('Datum', datum));
    if (art === 'antrag') form.append(feld('Bemerkung für den Admin', bem), el('label', { class: 'chk' }, streichen, 'Buchung ganz streichen (zum Beispiel doppelt erfasst)'));
    form.append(info, el('div', { class: 'acts' }, abbruch(() => dialog.close()), el('button', { class: 'btn pri' + (art === 'antrag' ? '' : ' speichern'), type: 'submit' }, art === 'antrag' ? 'Antrag senden' : 'Speichern')));
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      const zahl = Math.round(parseFloat(betrag.value.replace(/\./g, '').replace(',', '.')) * 100) / 100;
      if (!(zahl > 0)) { info.textContent = 'Bitte einen Betrag größer als 0 eingeben (zum Beispiel 25,50).'; return; }
      const wert = { art: artWahl.value, betrag: zahl, wofuer: wofuer.value.trim(), gegenueber: gegen.value.trim() || null, datum: datum.value };
      if (!wert.wofuer) { info.textContent = 'Bitte angeben, wofür die Buchung ist.'; return; }
      dialog.close();
      if (art === 'neu') aktion(() => api.einfuegen('buchungen', { ...wert, bogen_id: bogen }), 'Buchung gespeichert.');
      else if (art === 'antrag') aktion(() => api.mitBogen(b.bogen_id, () => api.aufrufen('buchung_antrag_stellen', {
        p_buchung: b.id, p_art: wert.art, p_betrag: wert.betrag, p_wofuer: wert.wofuer, p_gegenueber: wert.gegenueber, p_datum: wert.datum,
        p_loeschen: streichen.checked, p_bemerkung: bem.value.trim() || null })), 'Antrag gesendet. Der Admin des Revierbogens entscheidet darüber.');
      else aktion(async () => { const r = await api.mitBogen(b.bogen_id, () => api.aendern('buchungen', `id=eq.${b.id}`, wert)); if (!r.length) throw new Error('Änderung nicht erlaubt.'); }, 'Buchung geändert.');
    });
    dialog.append(form); dialog.showModal();
  }

  /* ---------- Anzeige ---------- */
  function zeichne(z) {
    ziel = z; if (!z) return;
    z.replaceChildren();
    const optionen = meineBoegen();
    if (!optionen.length) { z.append(el('p', { class: 'leer' }, 'Dein Konto gehört noch zu keinem Revierbogen.')); return; }
    Q.bogen = vorgabeBogen(S.revierId, optionen.map(b => b.id), Q.bogen);
    const bogen = Q.bogen, admin = istBogenAdmin(bogen);

    const kopf = el('div', { class: 'zeile kassenkopf' });
    if (optionen.length > 1) {
      const sel = el('select', { 'aria-label': 'Revierbogen' }, ...optionen.map(b => el('option', { value: b.id }, bogenTitel(S.boegen, b.name))));
      sel.value = bogen; sel.addEventListener('change', () => { Q.bogen = Number(sel.value); merkeBogen(S.revierId, Q.bogen); zeichne(z); });
      kopf.append(sel);
    } else kopf.append(el('b', {}, 'Kasse ' + bogenTitel(S.boegen, bogenName(bogen))));
    const jahre = []; for (let j = new Date().getFullYear(); j >= new Date().getFullYear() - 4; j--) jahre.push(j);
    const jsel = el('select', { 'aria-label': 'Jahr' }, ...jahre.map(j => el('option', { value: j }, String(j)))); jsel.value = Q.jahr;
    jsel.addEventListener('change', () => { Q.jahr = Number(jsel.value); zeichne(z); });
    kopf.append(jsel, knopf('＋ Buchung', () => formular('neu', null, bogen), 'pri'));
    z.append(kopf);
    if (Q.meldung) z.append(el('p', { class: 'meldung', role: 'status' }, Q.meldung));

    const liste = Q.buchungen.filter(b => b.bogen_id === bogen && b.datum.startsWith(String(Q.jahr)));
    const aus = liste.filter(b => b.art === 'ausgabe'), ein = liste.filter(b => b.art === 'einnahme');
    const summe = l => l.reduce((s, b) => s + Number(b.betrag), 0);
    const kpi = (wert, text) => el('div', { class: 'kpi' }, el('b', {}, wert), el('span', {}, text));
    z.append(el('div', { class: 'kpis' }, kpi(euro(summe(aus)), 'Ausgaben'),
      kpi(euro(summe(ein)), admin ? 'Einnahmen' : 'Deine Einnahmen'),
      ...(admin ? [kpi(euro(summe(aus) - summe(ein)), 'Kosten netto (Ausgaben − Einnahmen)')] : [])));

    // Offene Anträge: der Admin entscheidet, der Antragsteller sieht seinen Stand
    const offen = Q.antraege.filter(a => a.bogen_id === bogen && a.status === 'offen' && admin);
    if (offen.length) {
      z.append(el('h3', {}, 'Offene Änderungsanträge'));
      z.append(el('div', { class: 'msgs' }, ...offen.map(a => {
        const alt = Q.buchungen.find(b => b.id === a.buchung_id);
        const text = x => `${datumKurz(x.datum)} · ${x.art === 'einnahme' ? 'Einnahme' : 'Ausgabe'} ${euro(x.betrag)} · ${x.wofuer}${x.gegenueber ? ' · ' + x.gegenueber : ''}`;
        return el('div', { class: 'msg' }, el('b', {}, `${a.antragsteller_name} beantragt: ${a.loeschen ? 'Buchung streichen' : 'Änderung'}`),
          el('p', { class: 'leer' }, 'Bisher: ' + (alt ? text(alt) : '–')),
          ...(a.loeschen ? [] : [el('p', { class: 'text' }, 'Neu: ' + text(a))]),
          ...(a.bemerkung ? [el('p', { class: 'leer' }, 'Bemerkung: ' + a.bemerkung)] : []),
          el('div', { class: 'acts' }, knopf('Annehmen', () => aktion(() => api.mitBogen(a.bogen_id, () => api.aufrufen('buchung_antrag_entscheiden', { p_antrag: a.id, p_annehmen: true })), 'Antrag angenommen.'), 'pri'),
            knopf('Ablehnen', () => aktion(() => api.mitBogen(a.bogen_id, () => api.aufrufen('buchung_antrag_entscheiden', { p_antrag: a.id, p_annehmen: false })), 'Antrag abgelehnt.'))));
      })));
    }

    z.append(el('h3', {}, `Buchungen ${Q.jahr}`));
    if (!liste.length) z.append(el('p', { class: 'leer' }, 'Noch keine Buchungen in diesem Jahr.'));
    else z.append(el('div', { class: 'scroll' }, el('table', { class: 'kasse' },
      el('thead', {}, el('tr', {}, ...['Datum', 'Betrag', 'Wofür', 'Gegenüber', 'Erfasst von', ''].map(t => el('th', {}, t)))),
      el('tbody', {}, ...liste.map(b => {
        const antrag = Q.antraege.find(a => a.buchung_id === b.id && a.status === 'offen');
        const aktionen = el('td', {});
        if (antrag) aktionen.append(el('span', { class: 'leer' }, 'Änderung beantragt'));
        else if (admin) aktionen.append(knopf('Ändern', () => formular('aendern', b, bogen), 'klein aendern'),
          knopf('Löschen', async () => { if (await frage('Diese Buchung wirklich löschen?', 'Löschen')) aktion(() => api.mitBogen(b.bogen_id, () => api.loeschen('buchungen', `id=eq.${b.id}`)), 'Buchung gelöscht.'); }, 'klein loeschen'));
        else if (b.erfasser_id === ich()) aktionen.append(knopf('Änderung beantragen', () => formular('antrag', b, bogen), 'klein'));
        const tr = el('tr', { class: b.art }, el('td', {}, datumKurz(b.datum)),
          el('td', { class: 'betrag' }, (b.art === 'einnahme' ? '+ ' : '− ') + euro(b.betrag)),
          el('td', {}, b.wofuer), el('td', {}, b.gegenueber || ''), el('td', {}, b.erfasser_name), aktionen);
        return tr;
      })))));

    // Ausgaben je Person: Grundlage für die Kostenteilung (verteilt wird außerhalb der App)
    if (aus.length) {
      const je = new Map(); for (const b of aus) je.set(b.erfasser_name || '?', (je.get(b.erfasser_name || '?') || 0) + Number(b.betrag));
      z.append(el('h3', {}, 'Ausgaben je Person'), el('div', { class: 'scroll' }, el('table', { class: 'kasse' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Person'), el('th', {}, 'Ausgaben'))),
        el('tbody', {}, ...[...je].sort((a, b) => b[1] - a[1]).map(([n, s]) => el('tr', {}, el('td', {}, n), el('td', { class: 'betrag' }, euro(s))))))));
    }
    const text = [`Kasse ${bogenTitel(S.boegen, bogenName(bogen))} – ${Q.jahr}`, `Ausgaben: ${euro(summe(aus))}`, `Einnahmen: ${euro(summe(ein))}`,
      ...(admin ? [`Kosten netto: ${euro(summe(aus) - summe(ein))}`] : []), '',
      ...[...liste].sort((a, b) => a.datum.localeCompare(b.datum)).map(b => `${datumKurz(b.datum)}  ${b.art === 'einnahme' ? '+' : '−'}${euro(b.betrag)}  ${b.wofuer}${b.gegenueber ? ' (' + b.gegenueber + ')' : ''}  [${b.erfasser_name}]`)].join('\n');
    const kop = knopf('Liste kopieren', async () => { try { await navigator.clipboard.writeText(text); kop.textContent = 'Kopiert'; } catch { kop.textContent = 'Kopieren nicht möglich'; } });
    z.append(el('div', { class: 'zeile', style: 'margin-top:10px' }, kop));
  }

  return { laden, zeichne };
}
