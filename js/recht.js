// Rechtstexte: Links, Zustimmung zu den Nutzungsbedingungen (jeder) und zur Auftragsverarbeitung (Revieradmin).
// Die Texte selbst liegen als eigene Seiten unter recht/. Ändert sich ein Text inhaltlich, hier die Version erhöhen.
import * as api from './api.js';

export const VERSION = { nutzung: '2026-12-23', avv: '2026-12-23' };

const el = (tag, attrs = {}, ...kinder) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else e.setAttribute(k, v); }
  for (const c of kinder) e.append(c);
  return e;
};
export const link = (seite, text) => el('a', { href: `recht/${seite}.html`, target: '_blank', rel: 'noopener' }, text);
export const linkZeile = () => el('p', { class: 'rechtlinks' },
  link('impressum', 'Impressum'), ' · ', link('datenschutz', 'Datenschutz'), ' · ', link('nutzung', 'Nutzungsbedingungen'), ' · ', link('kuendigen', 'Verträge hier kündigen'));

export const zustimmen = (dokument, revier = null) =>
  api.aufrufen('zustimmen', { p_dokument: dokument, p_version: VERSION[dokument], p_revier: revier });

// Haken mit Text, dahinter der Link auf das Dokument
export function haken(vor, seite, text, nach = '.') {
  const box = el('input', { type: 'checkbox', required: '' });
  return { box, zeile: el('label', { class: 'zustimm' }, box, el('span', {}, vor, link(seite, text), nach)) };
}

// Was fehlt noch? reviere: [{ id, name }], für die ich Revieradmin bin
export function fehlend(da, reviere) {
  const hat = (dokument, revier) => da.some(z => z.dokument === dokument && z.version >= VERSION[dokument] && (z.revier_id || null) === revier);
  return [
    ...(hat('nutzung', null) ? [] : [{ dokument: 'nutzung', revier: null }]),
    ...reviere.filter(r => !hat('avv', r.id)).map(r => ({ dokument: 'avv', revier: r.id, name: r.name })),
  ];
}

// Einmaliges Fenster, solange etwas fehlt. Kehrt erst zurück, wenn bestätigt wurde.
export async function pruefe(reviere = []) {
  let offen;
  try {
    const da = await api.abfragen('zustimmungen', `benutzer_id=eq.${api.meineId()}&select=dokument,version,revier_id`);
    offen = fehlend(da, reviere);
  } catch { return; } // ohne Netz oder vor dem Datenbank-Skript nicht aufhalten
  if (!offen.length || document.querySelector('dialog.zustimmung[open]')) return;
  await new Promise(fertig => {
    const dlg = el('dialog', { class: 'feedback zustimmung', 'aria-label': 'Bitte bestätigen' });
    dlg.addEventListener('cancel', e => e.preventDefault());
    const punkte = offen.map(o => ({ ...o, ...(o.dokument === 'nutzung'
      ? haken('Ich akzeptiere die ', 'nutzung', 'Nutzungsbedingungen')
      : haken(`Ich schließe als Revieradmin für „${o.name}“ den `, 'avv', 'Vertrag zur Auftragsverarbeitung')) }));
    const fehler = el('p', { class: 'fehler', role: 'alert' }); fehler.hidden = true;
    const weiter = el('button', { class: 'btn pri', type: 'submit' }, 'Bestätigen');
    const ab = el('button', { class: 'btn textknopf', type: 'button' }, 'Abmelden');
    ab.addEventListener('click', () => { api.abmelden(); location.replace('./'); });
    const form = el('form', {}, ...punkte.map(p => p.zeile),
      el('p', { class: 'leer' }, 'Wie wir mit deinen Daten umgehen, steht in der ', link('datenschutz', 'Datenschutzerklärung'), '.'),
      fehler, weiter, ab);
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      weiter.disabled = true; fehler.hidden = true;
      try {
        for (const p of punkte) await zustimmen(p.dokument, p.revier);
        dlg.close(); dlg.remove(); fertig();
      } catch (e) { fehler.textContent = e.message; fehler.hidden = false; weiter.disabled = false; }
    });
    dlg.append(el('h3', {}, 'Bitte bestätigen'), form);
    document.body.append(dlg);
    dlg.showModal();
  });
}
