// Abschussplan je Revierbogen: Soll über 1 bis 5 Jagdjahre, Ist aus den gemeldeten Abschüssen.
// Plan: { id?, bogen_id, beginn (Jagdjahr), jahre, fallwild_zaehlt, soll: [{ wildart, klasse, anzahl }] }
import { jagdjahrBeginn } from './zeitraum.js';
import { SCHALEN, ALLE, stueck } from './wildarten.js';

export const jagdjahr = datum => Number(jagdjahrBeginn(datum).slice(0, 4));
export const jahrText = j => `${j}/${String((j + 1) % 100).padStart(2, '0')}`;
export const zeitraumText = p => (p.jahre === 1 ? `Jagdjahr ${jahrText(p.beginn)}` : `${p.jahre} Jahre, ${jahrText(p.beginn)} bis ${jahrText(p.beginn + p.jahre - 1)}`);

// Der laufende Plan, sonst der jüngste
export function waehlePlan(plaene, heute) {
  const j = jagdjahr(heute), nach = [...plaene].sort((a, b) => b.beginn - a.beginn);
  return nach.find(p => j >= p.beginn && j < p.beginn + p.jahre) || nach[0] || null;
}

// Je Zeile: Ist im Jahr und im ganzen Zeitraum; „jahr“ ist das laufende, davor/danach das erste bzw. letzte
export function planStand(plan, abschuesse, heute) {
  const jahr = Math.min(plan.beginn + plan.jahre - 1, Math.max(plan.beginn, jagdjahr(heute)));
  const zeilen = plan.soll.map(z => {
    const passt = abschuesse.filter(a => a.wildart === z.wildart && (!z.klasse || a.klasse === z.klasse) && (plan.fallwild_zaehlt || a.fallwild == null));
    const jahre = Array.from({ length: plan.jahre }, (_, i) => stueck(passt.filter(a => jagdjahr(a.datum) === plan.beginn + i)));
    return { ...z, jahre, imJahr: jahre[jahr - plan.beginn], gesamt: jahre.reduce((s, n) => s + n, 0), jahresSoll: z.anzahl / plan.jahre };
  });
  return { jahr, zeilen };
}

export const zahlText = n => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });
export const zeilenName = z => (z.klasse ? `${z.wildart} ${z.klasse}` : z.wildart);

// Prüft die Eingaben; liefert den Grund oder ''
export function planMangel(f) {
  const zeilen = f.soll.filter(z => z.wildart || z.anzahl);
  if (!zeilen.length) return 'Bitte mindestens eine Zeile eintragen.';
  if (zeilen.some(z => !z.wildart || !Number.isInteger(z.anzahl) || z.anzahl < 0 || z.anzahl > 9999)) return 'Bitte je Zeile Wildart und Anzahl angeben.';
  if (new Set(zeilen.map(z => `${z.wildart}|${z.klasse || ''}`)).size < zeilen.length) return 'Eine Wildart oder Klasse steht doppelt da.';
  return '';
}

/* ---------- Anzeige ---------- */
export function planInhalt({ el, knopf, plaene, abschuesse, heute, zustand, speichern, loeschen, neuZeichnen }) {
  const plan = waehlePlan(plaene, heute);
  const box = el('div', { class: 'aplan' });
  const bearbeiten = vorlage => { zustand.form = vorlage; neuZeichnen(); };
  const neu = () => {
    const j = jagdjahr(heute), frei = plan && plan.beginn + plan.jahre > j ? plan.beginn + plan.jahre : j;
    return { beginn: frei, jahre: plan ? plan.jahre : 3, fallwild_zaehlt: plan ? plan.fallwild_zaehlt : true,
      soll: plan ? plan.soll.map(z => ({ ...z })) : [{ wildart: 'Rehwild', klasse: '', anzahl: null }] };
  };
  if (zustand.form) { box.append(formular({ el, knopf, zustand, heute, plaene, speichern, loeschen, neuZeichnen })); return box; }
  if (!plan) {
    box.append(el('p', { class: 'leer' }, 'Noch kein Abschussplan.'), el('div', { class: 'zeile' }, knopf('＋ Plan anlegen', () => bearbeiten(neu()), 'klein')));
    return box;
  }
  const s = planStand(plan, abschuesse, heute);
  const wert = (ist, soll) => el('td', { class: ist >= soll ? 'erreicht' : '' }, el('b', {}, String(ist)), ` / ${zahlText(soll)}`);
  const mehr = plan.jahre > 1;
  box.append(el('p', { class: 'leer' }, zeitraumText(plan) + (plan.fallwild_zaehlt ? ', Fallwild zählt mit' : ', ohne Fallwild')),
    el('table', { class: 'kurz' }, el('thead', {}, el('tr', {}, ...['Wild', `Jahr ${jahrText(s.jahr)}`, ...(mehr ? ['Gesamt'] : [])].map(t => el('th', {}, t)))),
      el('tbody', {}, ...s.zeilen.map(z => el('tr', {},
        el('td', {}, zeilenName(z), ...(mehr ? [el('small', {}, z.jahre.map((n, i) => `${jahrText(plan.beginn + i)}: ${n}`).join(' · '))] : [])),
        wert(z.imJahr, z.jahresSoll), ...(mehr ? [wert(z.gesamt, z.anzahl)] : []))))));
  const stift = knopf('✎', () => bearbeiten({ ...plan, soll: plan.soll.map(z => ({ ...z })) }), 'klein icon stift');
  stift.title = 'Abschussplan ändern'; stift.setAttribute('aria-label', stift.title);
  box.append(el('div', { class: 'zeile' }, stift, knopf('＋ Neuer Plan', () => bearbeiten(neu()), 'klein')));
  return box;
}

function formular({ el, knopf, zustand, heute, speichern, loeschen, neuZeichnen }) {
  const f = zustand.form;
  const wahl = (werte, aktuell, tun, name) => {
    const s = el('select', { 'aria-label': name });
    for (const [w, t] of werte) { const o = el('option', { value: w }, t); if (String(w) === String(aktuell)) o.selected = true; s.append(o); }
    s.addEventListener('change', () => { tun(s.value); });
    return s;
  };
  const j = jagdjahr(heute);
  const beginne = [...new Set([...Array.from({ length: 10 }, (_, i) => j - 5 + i), f.beginn])].sort((a, b) => a - b);
  const haken = el('input', { type: 'checkbox' }); haken.checked = f.fallwild_zaehlt;
  haken.addEventListener('change', () => { f.fallwild_zaehlt = haken.checked; });
  const zeilen = f.soll.map((z, i) => {
    const anzahl = el('input', { type: 'number', min: 0, max: 9999, step: 1, inputmode: 'numeric', 'aria-label': 'Soll im ganzen Zeitraum', placeholder: 'Soll', value: z.anzahl ?? '' });
    anzahl.addEventListener('input', () => { z.anzahl = anzahl.value === '' ? null : Number(anzahl.value); });
    const weg = knopf('Löschen', () => { f.soll.splice(i, 1); neuZeichnen(); }, 'klein loeschen');
    weg.setAttribute('aria-label', 'Zeile löschen');
    const klassen = SCHALEN[z.wildart];
    return el('div', { class: 'aplanzeile' },
      wahl([['', 'Wildart …'], ...ALLE.map(w => [w, w])], z.wildart, w => { z.wildart = w; z.klasse = ''; neuZeichnen(); }, 'Wildart'),
      klassen ? wahl([['', 'alle Klassen'], ...klassen.map(k => [k[0], k[0]])], z.klasse || '', k => { z.klasse = k; }, 'Klasse') : el('span', {}),
      anzahl, weg);
  });
  const fehler = el('p', { class: 'meldung', role: 'alert', hidden: '' });
  const abbruch = knopf('✕', () => { zustand.form = null; neuZeichnen(); }, 'zux abbruch');
  abbruch.title = 'Abbrechen'; abbruch.setAttribute('aria-label', 'Abbrechen');
  const sichern = knopf('Speichern', () => {
    const grund = planMangel(f);
    fehler.textContent = grund; fehler.hidden = !grund;
    if (!grund) speichern({ ...f, soll: f.soll.filter(z => z.wildart).map(z => ({ wildart: z.wildart, klasse: z.klasse || '', anzahl: z.anzahl })) });
  }, 'pri speichern');
  sichern.title = 'Speichern';
  return el('div', { class: 'aplanform' },
    el('div', { class: 'zeile' },
      el('label', { class: 'feld' }, 'Beginn (Jagdjahr)', wahl(beginne.map(x => [x, jahrText(x)]), f.beginn, v => { f.beginn = Number(v); }, 'Beginn')),
      el('label', { class: 'feld' }, 'Laufzeit', wahl([1, 2, 3, 4, 5].map(n => [n, n === 1 ? '1 Jahr' : `${n} Jahre`]), f.jahre, v => { f.jahre = Number(v); }, 'Laufzeit'))),
    el('label', { class: 'chk' }, haken, 'Fallwild zählt mit'),
    el('p', { class: 'leer' }, 'Soll immer für die ganze Laufzeit eintragen.'),
    ...zeilen,
    el('div', { class: 'zeile' }, knopf('＋ Zeile', () => { f.soll.push({ wildart: '', klasse: '', anzahl: null }); neuZeichnen(); }, 'klein')),
    fehler,
    el('div', { class: 'zeile' }, abbruch, sichern, ...(f.id ? [(() => { const b = knopf('Plan löschen', () => loeschen(f), 'klein loeschen'); b.setAttribute('aria-label', 'Abschussplan löschen'); return b; })()] : [])));
}
