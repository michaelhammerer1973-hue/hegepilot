// Kitzsuche unter der Karte: Tagesübersicht und WhatsApp-Nachrichten (nur WhatsApp-Links, gesendet wird von Hand).
// Jeder sieht hier nur seinen eigenen Bogen, der Admin alles.
import * as api from './api.js';
import { waLink, teilenKnopf } from './dialog.js';
import { karteZeigen } from './flaechenkarte.js';

const zahl = v => Number(v).toLocaleString('de-DE', { maximumFractionDigits: 1 });
const datumText = s => {
  const [a, b, d] = s.split('-').map(Number);
  return new Date(a, b - 1, d).toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
};
const bez = f => `Fs. ${f.nummer} ${f.name}`.trim();

export function erzeugeBericht(c) {
  const { S, el, kitz } = c;
  let kontakte = [], kontakteRevier = null;

  const rolle = () => c.meineRolle('kitz');
  const admin = () => c.adminModus();
  const planer = () => admin() || (rolle() && rolle().rolle === 'planer');

  // Handynummern der Planer (nur für Planer und Admin)
  async function ladeKontakte() {
    const schluessel = `${S.revierId}:${admin()}`;
    if (!planer() || kontakteRevier === schluessel) return false;
    try { kontakte = await api.aufrufen('planer_kontakte', { p_revier: S.revierId }); kontakteRevier = schluessel; return true; }
    catch { kontakte = []; return false; }
  }

  function nachricht(titel, handy, text) {
    const link = el('a', { class: 'btn wazeichen', target: '_blank', rel: 'noopener',
      href: waLink(handy, text) }, 'WhatsApp');
    const kopieren = el('button', { class: 'btn', type: 'button' }, 'Text kopieren');
    kopieren.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(text); kopieren.textContent = 'Kopiert ✓'; }
      catch { kopieren.textContent = 'Kopieren nicht möglich'; }
    });
    return el('div', { class: 'msg' }, el('b', {}, titel), el('p', { class: 'text' }, text), el('div', { class: 'acts' }, link, teilenKnopf(text), kopieren));
  }

  // Stand des gewählten Mähtags, nur der eigene Bogen (der Admin sieht alles)
  function tagesstand() {
    const plan = kitz.plan();
    const geplant = S.feldstuecke.filter(f => plan.has(f.id))
      .sort((a, b) => a.nummer.localeCompare(b.nummer, 'de', { numeric: true }));
    const eigener = id => !!c.rolleIn('kitz', id);
    const meine = geplant.filter(f => admin() || eigener(f.bogen_id));
    const landwirt = f => S.landwirte.find(l => l.id === f.landwirt_id);
    const status = f => plan.get(f.id).gemaeht_am ? 'gemäht' : kitz.kitzeAuf(f) ? `Kitz gefunden (${kitz.kitzeAuf(f)})` : plan.get(f.id).abgesucht_am ? 'abgesucht, mähbar' : 'offen';
    const summe = l => zahl(l.reduce((s, f) => s + Number(f.ha), 0));
    return { plan, geplant, eigener, meine, status, summe, landwirt };
  }

  // Tagesübersicht für das untere Menü; ohne geplante Fläche entfällt sie
  function uebersicht() {
    const { plan, eigener, meine, status, summe, landwirt } = tagesstand();
    if (!meine.length) return null;
    const ziel = el('div', { class: 'uebersicht' });
    {
      const abgesucht = meine.filter(f => plan.get(f.id).abgesucht_am);
      const mehrere = f => c.teamsVon(f.bogen_id).length > 1, zuteilen = meine.some(mehrere);
      const kpi = (wert, text) => el('div', { class: 'kpi' }, el('b', {}, String(wert)), el('span', {}, text));
      ziel.append(el('div', { class: 'kpis' },
        kpi(meine.length, `Flächen geplant (${summe(meine)} ha)`),
        kpi(abgesucht.length, `abgesucht (${summe(abgesucht)} ha)`),
        ...(zuteilen ? [kpi(meine.filter(f => mehrere(f) && !plan.get(f.id).team_id).length, 'ohne Team')] : []),
        kpi(meine.reduce((s, f) => s + kitz.kitzeAuf(f), 0), 'Kitze gefunden')));
      // Je Team: zugeteilte Flächen und Hektar
      const teams = S.teams.filter(t => (admin() || eigener(t.bogen_id)) && c.teamsVon(t.bogen_id).length > 1);
      if (teams.length) {
        const je = teams.map(t => {
          const seine = meine.filter(f => plan.get(f.id).team_id === t.id);
          return el('tr', {}, el('td', {}, t.name), el('td', {}, String(seine.length)), el('td', {}, summe(seine) + ' ha'),
            el('td', {}, String(seine.filter(f => plan.get(f.id).abgesucht_am).length)));
        });
        ziel.append(el('div', { class: 'scroll' }, el('table', {},
          el('thead', {}, el('tr', {}, ...['Team', 'Flächen', 'Größe', 'abgesucht'].map(t => el('th', {}, t)))),
          el('tbody', {}, ...je))));
      }
      const zeilen = meine.map(f => {
        const team = S.teams.find(t => t.id === plan.get(f.id).team_id);
        return el('tr', {}, el('td', {}, bez(f)), el('td', {}, landwirt(f) ? landwirt(f).name : '–'), el('td', {}, c.bogenName(f.bogen_id)),
          el('td', {}, zahl(f.ha) + ' ha'), ...(zuteilen ? [el('td', {}, team && mehrere(f) ? team.name : '–')] : []), el('td', {}, status(f)));
      });
      ziel.append(el('div', { class: 'scroll flaechenliste' }, el('table', { class: 'stack' },
        el('thead', {}, el('tr', {}, ...['Feldstück', 'Landwirt', 'Bogen', 'Größe', ...(zuteilen ? ['Team'] : []), 'Status'].map(t => el('th', {}, t)))),
        el('tbody', {}, ...zeilen))));
    }
    return ziel;
  }

  function zeichne(ziel) {
    ziel.replaceChildren();
    const zurueck = el('button', { class: 'btn pri nurhandy zurkarte', type: 'button' }, '‹ Zur Karte');
    zurueck.addEventListener('click', () => document.body.classList.remove('bericht'));
    ziel.append(zurueck);
    const { plan, geplant, eigener, meine } = tagesstand();

    const karten = [];
    // An die Landwirte: Stand dieses Tages
    for (const l of S.landwirte) {
      // Schon Gemähtes braucht der Landwirt nicht mehr
      const seine = meine.filter(f => f.landwirt_id === l.id && !plan.get(f.id).gemaeht_am);
      if (!seine.length) continue;
      const kitzFlaechen = seine.filter(f => kitz.kitzeAuf(f));
      const fertig = seine.filter(f => plan.get(f.id).abgesucht_am && !kitz.kitzeAuf(f));
      const offen = seine.filter(f => !plan.get(f.id).abgesucht_am);
      const zeilen = [`Hallo ${l.name}, Stand Kitzsuche ${datumText(S.datum)}${admin() ? '' : ' (' + [...new Set(seine.map(f => c.bogenName(f.bogen_id)))].join(', ') + ')'}:`];
      // Reihenfolge: erst die Kitz-Flächen (Vorrang beim Mähen), dann mähbar, zuletzt noch nicht abgesucht
      if (kitzFlaechen.length) zeilen.push([`🦌 Kitz gefunden – bitte zuerst mähen und kurz melden, damit wir das Kitz wieder freilassen können:`,
        ...kitzFlaechen.map(bez)].join('\n'));
      if (fertig.length) zeilen.push(`✅ Abgesucht, mähbar: ${fertig.map(bez).join(', ')}`);
      if (offen.length) zeilen.push(`⛔ Noch nicht abgesucht, bitte noch nicht mähen: ${offen.map(bez).join(', ')}`);
      const karte = nachricht(`An ${l.name}${l.handy ? '' : ' (keine Nummer, Kontakt in WhatsApp wählen)'}`, l.handy, zeilen.join('\n\n'));
      if (offen.length) karte.insertBefore(el('p', { class: 'leer' }, `Noch ${offen.length} von ${seine.length} Flächen offen.`), karte.querySelector('.acts'));
      const bild = el('button', { class: 'btn', type: 'button' }, '🗺 Flächenkarte');
      bild.addEventListener('click', () => karteZeigen(el, {
        titel: `Kitzsuche ${datumText(S.datum)}`, unter: l.name,
        flaechen: seine.map(f => ({ f, art: kitz.kitzeAuf(f) ? 'kitz' : plan.get(f.id).abgesucht_am ? 'fertig' : 'offen' })),
        orte: kitzFlaechen.flatMap(f => kitz.orteAuf(f)),
      }, `flaechenkarte-${S.datum}.jpg`));
      karte.querySelector('.acts').append(bild);
      karten.push(karte);
    }
    // An den Planer des anderen Bogens: dort sind Flächen eingeplant
    if (planer()) {
      for (const b of S.boegen.filter(b => !eigener(b.id))) {
        const dort = geplant.filter(f => f.bogen_id === b.id);
        if (!dort.length) continue;
        const k = kontakte.find(k => k.bogen === b.name);
        const ohne = dort.filter(f => !plan.get(f.id).team_id).length;
        const text = `Hallo${k ? ' ' + k.name : ''}, für ${datumText(S.datum)} sind im Revierbogen ${b.name} Flächen zum Mähen eingeplant: `
          + `${dort.map(bez).join(', ')}.` + (c.teamsVon(b.id).length > 1 ? `\n\n${ohne ? 'Bitte Teams zuteilen.' : 'Alle haben schon ein Team.'}` : '');
        karten.push(nachricht(`An Planer ${b.name}${k ? ': ' + k.name : ''}`, k && k.handy, text));
      }
    }
    ziel.append(el('h2', {}, `Nachrichten · ${datumText(S.datum)}`), karten.length ? el('div', { class: 'msgs' }, ...karten)
      : el('p', { class: 'leer' }, 'Für diesen Tag ist keine Fläche geplant.'));
  }

  return { ladeKontakte, zeichne, uebersicht };
}
