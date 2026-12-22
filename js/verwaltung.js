// Verwaltungsseite der Gesamt-App: nur für den Betreiber. Reviere anlegen und ihre Admins einladen.
// Revierdaten sind hier nicht sichtbar.
import * as api from './api.js';
import './darstellung.js';
import { linkKasten } from './einladung.js';
import { handyNummer } from './flaechen.js';

const el = (tag, attrs = {}, ...kinder) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else e.setAttribute(k, v); }
  for (const c of kinder) e.append(c);
  return e;
};
const inhalt = document.querySelector('#inhalt');
const melde = t => { document.querySelector('#meldung').textContent = t; };
let link = null, offen = null;

function einladen(revier) {
  const name = el('input', { type: 'text', maxlength: 80, required: '' }), handy = el('input', { type: 'tel', placeholder: 'z. B. 0151 2345678' });
  const form = el('form', { class: 'tool' }, el('label', { class: 'feld' }, 'Name', name), el('label', { class: 'feld' }, 'Handynummer (freiwillig, für WhatsApp)', handy),
    el('button', { class: 'btn pri', type: 'submit' }, 'Einladungslink erstellen'));
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    try {
      const nr = handyNummer(handy.value), wer = name.value.trim();
      const code = await api.aufrufen('einladung_anlegen', { p_revier: revier.id, p_name: wer, p_revier_admin: true });
      link = { code, name: wer, revier: revier.name, handy: nr }; offen = null; melde('');
      await zeichne();
    } catch (e) { melde(e.message); }
  });
  return form;
}

async function zeichne() {
  const reviere = await api.aufrufen('reviere_uebersicht');
  inhalt.replaceChildren();
  if (link) inhalt.append(linkKasten(el, link));
  for (const r of reviere) {
    const knopf = el('button', { class: 'btn', type: 'button' }, offen === r.id ? 'Abbrechen' : 'Revier-Admin einladen');
    knopf.addEventListener('click', () => { offen = offen === r.id ? null : r.id; zeichne(); });
    inhalt.append(el('div', { class: 'msg' }, el('b', {}, r.name),
      el('div', {}, r.admins ? `Admin: ${r.admins}` : 'Noch kein Admin'),
      ...(r.offen ? [el('p', { class: 'leer' }, `${r.offen} Einladung(en) noch offen`)] : []),
      el('div', { class: 'acts' }, knopf), ...(offen === r.id ? [einladen(r)] : [])));
  }
  const name = el('input', { type: 'text', maxlength: 60, required: '', 'aria-label': 'Name des neuen Reviers', placeholder: 'z. B. GJR Musterdorf' });
  const form = el('form', { class: 'vzeile' }, name, el('button', { class: 'btn pri', type: 'submit' }, 'Anlegen'));
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    try { await api.aufrufen('revier_anlegen', { p_name: name.value.trim() }); melde('Revier angelegt. Jetzt den Admin einladen.'); await zeichne(); }
    catch (e) { melde(e.message); }
  });
  inhalt.append(el('h2', {}, 'Neues Revier'), form);
}

async function start() {
  if (!api.eingeloggt()) return melde('Bitte zuerst in der App anmelden, dann diese Seite neu laden.');
  try {
    const [ich] = await api.abfragen('benutzer', `id=eq.${api.meineId()}&select=ist_betreiber`);
    if (!ich || !ich.ist_betreiber) return melde('Diese Seite ist nur für den Betreiber von HegePilot.');
    await zeichne();
  } catch (e) { melde(e.message); }
}
start();
