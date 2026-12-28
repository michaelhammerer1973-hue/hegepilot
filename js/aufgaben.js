// To-Dos und Ideenspeicher des Betreibers auf der Verwaltungsseite (SQL 78).
import * as api from './api.js';
import { frage } from './dialog.js';

const heute = () => new Date().toLocaleDateString('sv-SE');
const tag = s => new Date(s + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

// Nächster Termin im selben Takt, der nach dem Stichtag liegt
export function naechsterTermin(faellig, monate, ab) {
  const [j, m, t] = (faellig || ab).split('-').map(Number);
  for (let n = 1; ; n++) {
    const letzter = new Date(Date.UTC(j, m - 1 + n * monate + 1, 0)).getUTCDate();
    const d = new Date(Date.UTC(j, m - 1 + n * monate, Math.min(t, letzter))).toISOString().slice(0, 10);
    if (d > ab) return d;
  }
}

export function aufgabenTeil({ el, liste, melde, neuZeichnen, offen }) {
  const tun = async (fn, text = 'Gespeichert.') => {
    try { await fn(); melde(text); } catch (e) { melde(e.message); }
    await neuZeichnen();
  };
  const knopf = (text, klasse, fn, name) => {
    const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text);
    if (name) { b.title = name; b.setAttribute('aria-label', name); }
    b.addEventListener('click', fn);
    return b;
  };

  function formular(art, a) {
    const titel = el('input', { type: 'text', maxlength: 200, required: '', 'aria-label': 'Titel', placeholder: art === 'idee' ? 'Neue Idee' : 'Neues To-Do' });
    const notiz = el('textarea', { maxlength: 2000, rows: 3, 'aria-label': 'Notiz', placeholder: 'Notiz (freiwillig)' });
    const faellig = el('input', { type: 'date' });
    const takt = el('input', { type: 'number', min: 1, max: 120, inputmode: 'numeric', placeholder: 'einmalig' });
    if (a) { titel.value = a.titel; notiz.value = a.notiz || ''; faellig.value = a.faellig || ''; takt.value = a.intervall_monate || ''; }
    const form = el('form', { class: 'tool' }, titel, notiz,
      ...(art === 'aufgabe' ? [el('label', { class: 'feld' }, 'Fällig am', faellig), el('label', { class: 'feld' }, 'Wiederholen alle … Monate', takt)] : []),
      el('div', { class: 'acts' }, el('button', { class: 'btn speichern', type: 'submit', title: 'Speichern', 'aria-label': 'Speichern' }, 'Speichern')));
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      const werte = { art, titel: titel.value.trim(), notiz: notiz.value.trim() || null,
        faellig: faellig.value || null, intervall_monate: Number(takt.value) || null };
      if (!werte.titel) return;
      // Ein neuer Termin soll wieder erinnern und das To-Do wieder öffnen
      tun(() => (a ? api.aendern('betreiber_aufgaben', `id=eq.${a.id}`, { ...werte, erinnert_am: null, erledigt_am: null })
        : api.einfuegen('betreiber_aufgaben', werte)));
    });
    return form;
  }

  function zeile(a) {
    const faellig = a.art === 'aufgabe' && !a.erledigt_am && a.faellig && a.faellig <= heute();
    const unter = [a.erledigt_am ? `Erledigt am ${tag(a.erledigt_am)}` : a.faellig ? `${faellig ? 'Fällig seit' : 'Fällig am'} ${tag(a.faellig)}` : '',
      a.intervall_monate ? `alle ${a.intervall_monate} Monate` : ''].filter(Boolean).join(' · ');
    const inhalt = el('details', { class: 'aufgabe' }, el('summary', {}, el('b', {}, (faellig ? '⚠ ' : '') + a.titel),
      el('div', { class: faellig ? 'fehler' : 'leer' }, unter)));
    if (a.notiz) inhalt.append(el('p', {}, a.notiz));
    const erledigt = knopf('Erledigt', 'pri', () => tun(() => api.aendern('betreiber_aufgaben', `id=eq.${a.id}`,
      a.intervall_monate ? { faellig: naechsterTermin(a.faellig, a.intervall_monate, heute()), erinnert_am: null } : { erledigt_am: heute() }),
    a.intervall_monate ? 'Erledigt. Der nächste Termin ist eingetragen.' : 'Erledigt.'));
    const aendern = knopf('✎', 'symbol stift', () => { aendern.disabled = true; inhalt.append(formular(a.art, a)); }, 'Ändern');
    const weg = knopf('Löschen', 'loeschen', async () => {
      if (await frage(`„${a.titel}“ löschen?`, 'Löschen')) tun(() => api.loeschen('betreiber_aufgaben', `id=eq.${a.id}`), 'Gelöscht.');
    }, 'Löschen');
    inhalt.append(el('div', { class: 'acts' }, ...(a.art === 'aufgabe' && !a.erledigt_am ? [erledigt] : []), aendern, weg));
    return el('div', { class: 'msg' }, inhalt);
  }

  function block(art, titel) {
    const eigene = liste.filter(a => a.art === art).sort((a, b) => (a.erledigt_am ? 1 : 0) - (b.erledigt_am ? 1 : 0)
      || (a.faellig || '9999').localeCompare(b.faellig || '9999') || a.id - b.id);
    const faellige = eigene.filter(a => !a.erledigt_am && a.faellig && a.faellig <= heute()).length;
    const d = el('details', { class: 'aufgaben' }, el('summary', {}, el('b', {}, `${titel} (${eigene.filter(a => !a.erledigt_am).length})`
      + (faellige ? ` · ⚠ ${faellige} fällig` : ''))), ...eigene.map(zeile),
    el('details', { class: 'neubogen' }, el('summary', {}, art === 'idee' ? '+ Idee' : '+ To-Do'), formular(art)));
    d.open = offen[art] ?? !!faellige;
    d.addEventListener('toggle', () => { offen[art] = d.open; });
    return d;
  }

  return [block('aufgabe', 'To-Dos'), block('idee', 'Ideenspeicher')];
}
