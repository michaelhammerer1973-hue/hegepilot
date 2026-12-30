// Rotfilter für den Ansitz: färbt die Jagd von Sonnenuntergang bis Sonnenaufgang rot.
// Der Knopf schaltet ihn jederzeit um; diese Wahl gilt bis zum nächsten Sonnenauf- oder -untergang.
import * as astro from './astro.js';

const KEY = 'hegewerk.rotfilter';
const BILD = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M14.5 3a9 9 0 1 0 6.5 14.6A8 8 0 0 1 14.5 3z"/></svg>';
let ort = null, phase = null, uhr = null;

const wahl = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };

function setze() {
  if (!ort) return;
  const jetzt = new Date();
  phase = globalThis.Astronomy ? astro.nachtPhase(ort, jetzt) : { nacht: false, bis: jetzt.getTime() + 3600000 };
  const w = wahl(), an = w && jetzt.getTime() < w.bis ? w.an : phase.nacht;
  document.documentElement.classList.toggle('rot', an);
  for (const b of document.querySelectorAll('.rotknopf')) b.setAttribute('aria-pressed', String(an));
}

// Aufrufen, solange die Jagd zu sehen ist (auch wiederholt, damit der Sonnenuntergang wirkt)
export function rotfilter(standort) {
  ort = standort || null;
  // Von selbst prüfen, damit Sonnenuntergang und -aufgang auch ohne neues Zeichnen wirken
  if (ort && !uhr) uhr = setInterval(setze, 60000);
  setze();
}

export function rotAus() {
  ort = null;
  clearInterval(uhr); uhr = null;
  document.documentElement.classList.remove('rot');
}

export function rotKnopf() {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn klein icon symbol rotknopf'; b.innerHTML = BILD;
  b.title = 'Rotfilter'; b.setAttribute('aria-label', 'Rotfilter');
  b.setAttribute('aria-pressed', String(document.documentElement.classList.contains('rot')));
  b.addEventListener('click', () => {
    const an = !document.documentElement.classList.contains('rot');
    try { localStorage.setItem(KEY, JSON.stringify({ an, bis: phase ? phase.bis : Date.now() + 3600000 })); } catch { /* egal */ }
    setze();
  });
  return b;
}

if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) setze(); });
