// Rechtstexte: Links, Zustimmung zu den Nutzungsbedingungen (jeder) und zur Auftragsverarbeitung (Revieradmin).
// Die Texte selbst liegen als eigene Seiten unter recht/. Ändert sich ein Text inhaltlich, hier die Version erhöhen.
import * as api from './api.js';

export const VERSION = { nutzung: '2026-12-24', avv: '2026-12-24' };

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

/* ---------- Hinweis vor Kostenbeginn (Revieradmin), das Lesen wird als Nachweis gespeichert ---------- */
const PAKETPREIS = { klein: '2 Jagd-Nutzer für 19,90 €', mittel: '6 Jagd-Nutzer für 39,90 €', gross: 'unbegrenzt Jagd-Nutzer für 49,90 €' };
const tagDavor = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') - n * 86400000).toISOString().slice(0, 10);
const deutsch = d => new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

// Zeile im Benutzermenü, leer sobald das Revier zahlt
export function aboText(stand, heute) {
  if (!stand) return '';
  if (stand.kostenlos) return 'Probeabo kostenlos';
  return stand.pflichtig_ab && heute < stand.pflichtig_ab ? `Probeabo kostenlos bis ${deutsch(tagDavor(stand.pflichtig_ab, 1))}` : '';
}
// Ab 3 Wochen vor dem ersten berechneten Tag, solange nicht gekündigt
export const hinweisFaellig = (stand, heute) => !!(stand && !stand.kostenlos && !stand.gekuendigt_zum
  && stand.pflichtig_ab && heute >= tagDavor(stand.pflichtig_ab, 21));

export async function kostenhinweis(revier, stand, heute) {
  if (!hinweisFaellig(stand, heute) || document.querySelector('dialog.kostenhinweis[open]')) return;
  try {
    const da = await api.abfragen('zustimmungen', `benutzer_id=eq.${api.meineId()}&dokument=eq.kostenhinweis&revier_id=eq.${revier.id}&version=eq.${stand.pflichtig_ab}&select=id`);
    if (da.length) return;
  } catch { return; }
  const dlg = el('dialog', { class: 'feedback zustimmung kostenhinweis', 'aria-label': 'HegePilot wird kostenpflichtig' });
  dlg.addEventListener('cancel', e => e.preventDefault());
  const fehler = el('p', { class: 'fehler', role: 'alert' }); fehler.hidden = true;
  const gelesen = el('button', { class: 'btn pri', type: 'button' }, 'Gelesen');
  gelesen.addEventListener('click', async () => {
    gelesen.disabled = true; fehler.hidden = true;
    try {
      await api.aufrufen('zustimmen', { p_dokument: 'kostenhinweis', p_version: stand.pflichtig_ab, p_revier: revier.id });
      dlg.close(); dlg.remove();
    } catch (e) { fehler.textContent = e.message; fehler.hidden = false; gelesen.disabled = false; }
  });
  dlg.append(el('h3', {}, `Ab ${deutsch(stand.pflichtig_ab)} kostenpflichtig`),
    el('p', {}, `Das Probeabo für „${revier.name}“ endet am ${deutsch(tagDavor(stand.pflichtig_ab, 1))}. Danach gilt euer Jahrespaket (${PAKETPREIS[stand.paket] || '19,90 €, 39,90 € oder 49,90 €'}), jeweils im Voraus. Kitzsuche und Landwirte bleiben kostenlos.`),
    el('p', { class: 'leer' }, stand.bestellt ? 'Kündigen kannst du unter „Revier verwalten → Abrechnung“.' : 'Noch nicht bestellt: Ohne Bestellung lassen sich keine neuen Jagd-Nutzer anlegen. Bestellen unter „Revier verwalten → Abrechnung“.'),
    fehler, gelesen);
  document.body.append(dlg);
  dlg.showModal();
}
