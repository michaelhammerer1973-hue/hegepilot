// Öffentliche Kündigungsseite (ohne Anmeldung): speichert die Kündigung und zeigt den Eingang zum Aufbewahren.
import * as api from './api.js';

const form = document.querySelector('#kform'), fehler = document.querySelector('#kfehler'), fertig = document.querySelector('#kfertig');
const el = (tag, text) => { const e = document.createElement(tag); e.textContent = text; return e; };

form.addEventListener('submit', async ev => {
  ev.preventDefault();
  const p = Object.fromEntries(new FormData(form));
  const knopf = form.querySelector('button');
  knopf.disabled = true; fehler.hidden = true;
  try {
    const um = await api.anonym('kuendigung_einreichen', { p });
    const drucken = el('button', 'Bestätigung drucken oder speichern');
    drucken.type = 'button';
    drucken.addEventListener('click', () => window.print());
    fertig.replaceChildren(el('h2', 'Deine Kündigung ist eingegangen'),
      el('p', `Eingang: ${new Date(um).toLocaleString('de-DE')}`),
      el('p', `${p.art === 'ordentlich' ? 'Ordentliche' : 'Außerordentliche'} Kündigung von HegePilot für das Revier „${p.revier}“ durch ${p.name} zum Ende des laufenden Vertragsjahres.`),
      ...(p.grund ? [el('p', `Grund: ${p.grund}`)] : []),
      el('p', `Die Bestätigung per E-Mail geht an ${p.email}.`), drucken);
    fertig.hidden = false; form.hidden = true;
  } catch (e) {
    fehler.textContent = e.message + ' Du kannst auch per E-Mail an m.hammerer@zahlen-werk.com kündigen.';
    fehler.hidden = false; knopf.disabled = false;
  }
});
