// Team-Anmeldung je Mähtag: Mitglieder melden sich bei einem Team an, der Planer legt Uhrzeit und Treffpunkt fest
// und lädt per WhatsApp ein. Die Datenbank prüft alle Rechte (supabase/22_team_anmeldung.sql).
import * as api from './api.js';
import { waLink, mitTeilen } from './dialog.js';
import { einladenZeile } from './push.js';

const zahl = n => Number(n).toLocaleString('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const tagText = d => new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
export const hinLink = t => `https://www.google.com/maps/dir/?api=1&destination=${t.lat},${t.lng}`;

import { kapselIcon } from './zeichen.js';
// Symbole: Wegweiser-Pfeil (navigieren) und Stecknadel (Treffpunkt setzen)
export const HIN = 'M3 11l18-8-8 18-2.5-7.5z';
export const NADEL = 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z';
export function symbol(pfad) {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  for (const [a, v] of Object.entries({ width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(a, v);
  p.setAttribute('d', pfad); svg.append(p);
  return svg;
}

// Link aus der WhatsApp-Einladung: #einsatz=JJJJ-MM-TT&bogen=Nr; #boxen=… aus der Kitzbox-Warnung
export function einsatzAusLink(hash = location.hash) {
  const m = /^#(einsatz|boxen)=(\d{4}-\d{2}-\d{2})(?:&bogen=(\d+))?$/.exec(hash);
  return m ? { datum: m[2], bogen: m[3] ? Number(m[3]) : null, ...(m[1] === 'boxen' && { boxen: true }) } : null;
}

export function helferText(datum, z, revier, von) {
  const tag = new Date(datum + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
  return `Hallo, danke für deine Hilfe bei der Kitzrettung!\n\nTreffpunkt: ${tag}${z.uhrzeit ? `, ${z.uhrzeit} Uhr` : ''}, Revier ${revier}\n`
    + `Navigation: ${hinLink(z)}\n\nWaidmannsheil${von ? `, ${von}` : ''}`;
}

const GELB = '#f4c430';

export function erzeugeTeams(c) {
  const { S, el } = c;
  const T = { daten: null, offen: new Set(), warten: new Map() };   // offen: aufgeklappte Teams; warten: Uhrzeiten vor dem Speichern

  const wer = l => (S.piloten && S.piloten.has(l.benutzer_id) ? `${l.name} (P)` : l.name);
  const rolle = () => c.meineRolle('kitz');
  const admin = () => c.adminModus();
  const revierName = () => (S.reviere.find(r => r.id === S.revierId) || {}).name || '';
  const darfPlanen = bogen => admin() || !!(c.rolleIn('kitz', bogen) && c.rolleIn('kitz', bogen).rolle === 'planer');
  const teamBogen = teamId => (S.teams.find(t => t.id === teamId) || {}).bogen_id;
  const termin = teamId => (T.daten && T.daten.termine.find(t => t.team_id === teamId)) || null;
  const leute = bogen => (T.daten ? T.daten.leute.filter(l => l.bogen_id === bogen) : []);
  const ich = bogen => leute(bogen).find(l => l.benutzer_id === api.meineId()) || null;

  // Ohne das SQL-Skript 22 bleibt die Anmeldung ausgeblendet
  async function laden() {
    // Aus jedem eigenen Bogen, damit auch dessen Treffpunkte auf der Karte stehen
    const boegen = c.bogenIds('kitz');
    T.daten = await Promise.all((boegen.length > 1 ? boegen : [null]).map(b => api.mitBogen(b, () => api.aufrufen('einsatz_stand', { p_revier: S.revierId, p_datum: S.datum }))))
      .then(staende => {
        if (!staende.every(d => d && d.leute)) return null;
        const einmal = (liste, k) => [...new Map(liste.map(x => [k(x), x])).values()];
        return { termine: einmal(staende.flatMap(d => d.termine), t => t.team_id), leute: einmal(staende.flatMap(d => d.leute), l => `${l.benutzer_id} ${l.bogen_id}`) };
      }).catch(e => { if (e.offline) return T.daten; return null; });
    return T.daten;
  }
  const vorhanden = () => !!T.daten;
  const meinTeam = bogen => (ich(bogen) && ich(bogen).team_id) || null;
  const hatAnmeldungen = () => !!T.daten && (T.daten.termine.length > 0 || T.daten.leute.some(l => l.antwort));

  const speichereTermin = (teamId, neu) => {
    const alt = termin(teamId) || {};
    const t = { uhrzeit: alt.uhrzeit || null, lat: alt.lat ?? null, lng: alt.lng ?? null, ...neu };
    return api.mitBogen(teamBogen(teamId), () => api.aufrufen('termin_setzen', { p_team: teamId, p_datum: S.datum, p_uhrzeit: t.uhrzeit, p_lat: t.lat, p_lng: t.lng }));
  };

  function einladungsText(bogen, teams) {
    const link = location.origin + location.pathname.replace(/[^/]*$/, '') + `#einsatz=${S.datum}&bogen=${bogen}`;
    const zeilen = teams.map(t => { const z = termin(t.id); return `${t.name}${z && z.uhrzeit ? `: ${z.uhrzeit} Uhr` : ''}`; });
    const einzeln = teams.length === 1, zeit = einzeln && (termin(teams[0].id) || {}).uhrzeit;
    return `Kitzrettung am ${tagText(S.datum)} (${c.bogenName(bogen)}).\nBitte ${einzeln ? 'hier' : 'bei deinem Team'} anmelden:\n${link}\n\n`
      + (einzeln ? (zeit ? `Treffen: ${zeit} Uhr` : '') : zeilen.join('\n'));
  }

  // Je Team eine Zeile zum Aufklappen. Zurück kommt der Fuß (Einladung, ohne Antwort), er steht direkt unter den Teams.
  function zeichne(p, { knopf, aktion, sichern, geplant, plan, treffpunktWaehlen, setzTeam }) {
    const boegen = admin() ? S.boegen.map(b => b.id) : c.bogenIds('kitz');
    const kuenftig = S.datum >= c.heute();
    const fuesse = [];
    // Ein Konto zählt nur einmal: wer in einem Bogen dabei ist oder schon unter „ohne Antwort“ steht, kommt nicht noch einmal vor
    const gezaehlt = new Set((T.daten ? T.daten.leute : []).filter(l => l.team_id).map(l => l.benutzer_id));
    for (const bogen of boegen) {
      const teams = c.teamsVon(bogen);
      if (!teams.length) continue;
      const einzeln = teams.length === 1;   // ein Drohnenteam: nichts zuzuteilen, alles Geplante gehört ihm
      const mitglieder = leute(bogen), ichHier = ich(bogen), planer = darfPlanen(bogen) && kuenftig;
      const setze = (b, team, wer) => api.mitBogen(b, () => api.aufrufen('zusage_setzen', { p_revier: S.revierId, p_datum: S.datum, p_bogen: b, p_team: team, p_benutzer: wer || null }));
      const anmelden = (team, wer) => aktion(async () => {
        // Man kann nur in einem Team sein: die Zusage in einem anderen Bogen fällt dabei weg
        const id = wer || api.meineId(), selbst = id === api.meineId();
        const sonst = team ? T.daten.leute.filter(l => l.benutzer_id === id && l.bogen_id !== bogen && l.team_id && (selbst || darfPlanen(l.bogen_id))) : [];
        for (const l of sonst) await setze(l.bogen_id, null, wer);
        await setze(bogen, team, wer);
      });
      const box = el('div', { class: 'teamliste' });
      if (boegen.length > 1) box.append(el('b', {}, c.bogenName(bogen)));
      for (const t of teams) {
        const seine = geplant.filter(f => (einzeln ? f.bogen_id === bogen : plan.get(f.id).team_id === t.id));
        const fertig = seine.filter(f => plan.get(f.id).abgesucht_am);
        const z = termin(t.id), dabei = mitglieder.filter(l => l.team_id === t.id);
        const inhalt = el('div', { class: 'teaminhalt' });
        const karte = el('details', { class: 'teamkarte', style: `border-left-color:${einzeln ? GELB : t.farbe}` },
          el('summary', { class: 'teamzeile' }, el('i', { class: 'sw', style: `background:${einzeln ? GELB : t.farbe}` }), el('b', {}, einzeln ? 'Eingeplant' : t.name),
            el('span', {}, seine.length
              ? `${seine.length} Fläche${seine.length > 1 ? 'n' : ''} · ${zahl(seine.reduce((s, f) => s + Number(f.ha), 0))} ha${fertig.length ? ` · ${fertig.length} abgesucht` : ''}`
              : einzeln ? 'noch nichts' : 'nichts zugeteilt')), inhalt);
        karte.open = T.offen.has(t.id);
        karte.addEventListener('toggle', () => { if (karte.isConnected) T.offen[karte.open ? 'add' : 'delete'](t.id); });
        // Die Uhrzeit für Helfer; Planer sehen sie im Uhrzeitfeld, navigiert wird an der Nadel auf der Karte
        if (!planer && z && z.uhrzeit) inhalt.append(el('div', { class: 'treff' }, `Treffen ${z.uhrzeit} Uhr`));
        if (ichHier && kuenftig) {
          const haken = el('input', { type: 'checkbox' });
          haken.checked = ichHier.team_id === t.id;
          haken.addEventListener('change', () => anmelden(haken.checked ? t.id : null));
          inhalt.append(el('label', { class: 'chk' }, haken, 'Bin am Start! 🦌'));
        }
        inhalt.append(el('div', { class: 'dabei' }, dabei.length ? `${dabei.length} dabei: ${dabei.map(wer).join(', ')}` : 'noch niemand dabei'));
        if (planer) planerFeld(inhalt, t, z, mitglieder.filter(l => l.team_id !== t.id), { knopf, sichern, anmelden, treffpunktWaehlen, setzTeam });
        box.append(karte);
      }
      p.append(box);

      // „Ohne Antwort“ zählt alle mit Kitzsuche im Bogen ohne Haken, auch Planer und Admins (Auftraggeber)
      const offen = mitglieder.filter(l => !gezaehlt.has(l.benutzer_id));
      for (const l of offen) gezaehlt.add(l.benutzer_id);
      const fuss = el('div', { class: 'teamfuss' });
      if (planer) fuss.append(einladenZeile(el, boegen.length > 1 ? `Einladen ${c.bogenName(bogen)}` : 'Einladen',
        einladungsText(bogen, teams),
        `alle Helfer (${c.bogenName(bogen)})`, { art: 'kitz', revier_id: S.revierId, bogen_id: bogen, datum: S.datum }));
      if (offen.length && kuenftig) fuss.append(el('div', { class: 'dabei' }, `${offen.length} ohne Antwort: ${offen.map(wer).join(', ')}`));
      if (fuss.children.length) fuesse.push(fuss);
    }
    return fuesse;
  }

  const navKnopf = (z, text) => el('a', { class: 'btn nav', href: hinLink(z), target: '_blank', rel: 'noopener', 'aria-label': `Zum Treffpunkt navigieren` }, symbol(HIN), el('span', {}, text));

  // Kurzfristige Helfer ohne Konto: jeder kann den Treffpunkt mit Navigationslink weiterschicken
  const helferZeile = (z, team) => el('div', { class: 'helferzeile' }, el('span', {}, 'An Helfer senden'),
    mitTeilen(el('a', { class: 'btn wazeichen', target: '_blank', rel: 'noopener', title: 'Treffpunkt per WhatsApp senden', 'aria-label': `Treffpunkt ${team} per WhatsApp senden`,
      href: waLink('', helferText(S.datum, z, revierName(), S.benutzer.name)) }, 'WhatsApp'), helferText(S.datum, z, revierName(), S.benutzer.name)));

  // Uhrzeit und Treffpunkt speichern sich selbst
  function planerFeld(ziel, t, z, andere, { knopf, sichern, anmelden, treffpunktWaehlen, setzTeam }) {
    const datum = S.datum, schluessel = `${datum}:${t.id}`;
    const zeit = el('input', { type: 'time', value: T.warten.has(schluessel) ? T.warten.get(schluessel).wert : (z && z.uhrzeit) || '', 'aria-label': `Uhrzeit für ${t.name}` });
    const speichern = () => {
      const w = T.warten.get(schluessel);
      if (!w) return;
      clearTimeout(w.uhr); T.warten.delete(schluessel);
      if (datum === S.datum) sichern(() => speichereTermin(t.id, { uhrzeit: w.wert || null }));
    };
    // Kurz warten: beim Tippen oder Drehen am Uhrzeitrad soll nicht jede Zwischenzahl gespeichert werden
    zeit.addEventListener('change', () => {
      clearTimeout((T.warten.get(schluessel) || {}).uhr);
      T.warten.set(schluessel, { wert: zeit.value, uhr: setTimeout(speichern, 2000) });
    });
    zeit.addEventListener('blur', () => { if (zeit.isConnected) speichern(); });
    const weg = (label, neu) => {
      const b = knopf('✕', () => sichern(() => speichereTermin(t.id, neu)), 'klein loeschen');
      b.setAttribute('aria-label', label); b.title = label;
      return b;
    };
    const nadel = knopf('', () => treffpunktWaehlen(t.id), 'symbol' + (setzTeam === t.id ? ' pri' : ''));
    nadel.setAttribute('aria-pressed', String(setzTeam === t.id));
    nadel.append(symbol(NADEL));
    nadel.setAttribute('aria-label', `Treffpunkt für ${t.name} auf der Karte wählen`); nadel.title = 'Treffpunkt wählen';
    const reihe = el('div', { class: 'planzeile' }, el('span', { class: 'planteil' }, zeit, ...(z && z.uhrzeit ? [weg('Uhrzeit löschen', { uhrzeit: null })] : [])),
      el('span', { class: 'planteil' }, nadel, ...(z && z.lat != null ? [weg('Treffpunkt löschen', { lat: null, lng: null })] : [])));
    ziel.append(reihe);
    if (andere.length) {
      const wahl = el('select', { 'aria-label': `Person in ${t.name} eintragen` }, el('option', { value: '' }, 'Person eintragen …'),
        ...andere.map(l => el('option', { value: l.benutzer_id }, wer(l))));
      wahl.addEventListener('change', () => { if (wahl.value) anmelden(t.id, wahl.value); });
      ziel.append(wahl);
    }
  }

  // Treffpunkte des Tages auf der Karte: Uhrzeit (und mein Name) steht dran, antippen zeigt alles
  function zeichneTreffpunkte(ebene, beimOeffnen) {
    for (const z of (T.daten ? T.daten.termine : [])) {
      const team = S.teams.find(t => t.id === z.team_id);
      if (!team || z.lat == null) continue;
      const dabei = leute(team.bogen_id).filter(l => l.team_id === team.id);
      L.marker([z.lat, z.lng], { keyboard: false, zIndexOffset: 500, title: `Treffpunkt ${team.name}`,
        icon: kapselIcon(L, 'leute', c.teamsVon(team.bogen_id).length > 1 ? team.farbe : GELB, z.uhrzeit) })
        .bindPopup(() => el('div', { class: 'ortpopup' }, el('b', {}, `Treffpunkt ${team.name}`), el('span', {}, z.uhrzeit ? `${z.uhrzeit} Uhr` : ''),
          el('div', {}, dabei.length ? `Dabei: ${dabei.map(wer).join(', ')}` : 'noch niemand dabei'), navKnopf(z, 'Navigieren'), helferZeile(z, team.name)),
          { minWidth: 200, autoPanPaddingTopLeft: [16, 16], autoPanPaddingBottomRight: [16, window.matchMedia('(max-width:880px)').matches ? Math.round(window.innerHeight * 0.25) : 20] })
        .on('popupopen', () => beimOeffnen && beimOeffnen())
        .addTo(ebene);
    }
  }

  return {
    laden, vorhanden, meinTeam, hatAnmeldungen, zeichne, zeichneTreffpunkte, speichereTermin,
    stand: () => T.daten,
  };
}
