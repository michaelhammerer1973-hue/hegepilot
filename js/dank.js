// Dank an die Kitzsucher: ab dem 1. Juli die Bilanz der Saison im eigenen Revierbogen,
// so lange bis „Gelesen“ getippt wurde (merkt sich das Gerät je Saison).
import * as api from './api.js';

// Saison, deren Bilanz gerade dran ist: ab 1.7. das laufende Jahr, davor noch das Vorjahr
export const saison = heute => Number(heute.slice(0, 4)) - (heute.slice(5) < '07-01' ? 1 : 0);

// Nur was wirklich abgesucht wurde, zählt
export function bilanz(flaechen, plan, funde) {
  const ha = new Map(flaechen.map(f => [f.id, Number(f.ha || 0)]));
  const anzahl = new Map(funde.map(k => [k.maehplan_id, k.anzahl]));
  const fertig = plan.filter(p => p.abgesucht_am && ha.has(p.feldstueck_id));
  return {
    kitze: fertig.reduce((s, p) => s + (anzahl.get(p.id) || 0), 0),
    tage: new Set(fertig.map(p => p.datum)).size,
    ha: fertig.reduce((s, p) => s + ha.get(p.feldstueck_id), 0),
  };
}

const el = (tag, attrs = {}, ...kinder) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else e.setAttribute(k, v); }
  for (const c of kinder) e.append(c);
  return e;
};

// PostgREST liefert höchstens 1000 Zeilen je Anfrage
async function alle(tabelle, query) {
  const aus = [];
  for (let seite = 0; ; seite++) {
    const z = await api.abfragen(tabelle, `${query}&limit=1000&offset=${seite * 1000}`);
    aus.push(...z);
    if (z.length < 1000) return aus;
  }
}

export async function melde({ revierId, bogenId, bogenName, heute }) {
  if (!bogenId) return;
  const jahr = saison(heute), ablage = `hegepilot.kitzdank.${api.meineId()}`;
  if (Number(localStorage.getItem(ablage) || 0) >= jahr || document.querySelector('dialog.kitzdank[open]')) return;
  let b;
  try {
    const rev = `revier_id=eq.${revierId}`;
    const [flaechen, plan, funde] = await Promise.all([
      alle('feldstuecke', `${rev}&bogen_id=eq.${bogenId}&select=id,ha&order=id`),
      alle('maehplan', `${rev}&datum=gte.${jahr}-01-01&datum=lt.${jahr + 1}-01-01&select=id,datum,feldstueck_id,abgesucht_am&order=id`),
      alle('kitzfunde', `${rev}&select=maehplan_id,anzahl&order=maehplan_id`),
    ]);
    b = bilanz(flaechen, plan, funde);
  } catch { return; }
  if (!b.tage || document.querySelector('dialog.kitzdank[open]')) return;
  const dlg = el('dialog', { class: 'feedback kitzdank', 'aria-label': 'Dank für die Kitzrettung' });
  dlg.addEventListener('close', () => dlg.remove());
  // Bewusst ohne ✕: nur „Gelesen“ schließt (auch nicht die Esc- oder Zurück-Taste)
  dlg.addEventListener('cancel', e => e.preventDefault());
  const gelesen = el('button', { class: 'btn pri', type: 'button' }, 'Gelesen');
  gelesen.addEventListener('click', () => { localStorage.setItem(ablage, String(jahr)); dlg.close(); });
  const zahlen = `${b.tage} ${b.tage === 1 ? 'Einsatztag' : 'Einsatztage'} · ${b.ha.toLocaleString('de-DE', { maximumFractionDigits: 0 })} ha abgesucht`;
  dlg.append(el('h3', {}, `Kitzrettung ${jahr}`),
    ...(b.kitze ? [el('p', { class: 'dankzahl' }, String(b.kitze)), el('p', { class: 'danktext' }, `${b.kitze === 1 ? 'Kitz' : 'Kitze'} gefunden und gerettet 🦌`)] : []),
    el('p', { class: 'leer dankzeile' }, `Revierbogen ${bogenName} · ${zahlen}`),
    el('p', { class: 'dank' }, 'Vielen Dank für deinen Einsatz!'), gelesen);
  document.body.append(dlg);
  dlg.showModal();
}
