// Team-Anmeldung je Mähtag: Mitglieder melden sich bei einem Team an, der Planer legt Uhrzeit und Treffpunkt fest
// und lädt per WhatsApp ein. Die Datenbank prüft alle Rechte (supabase/22_team_anmeldung.sql).
import * as api from './api.js';

const zahl = n => Number(n).toLocaleString('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const tagText = d => new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
export const hinLink = t => `https://www.google.com/maps/dir/?api=1&destination=${t.lat},${t.lng}`;

// Link aus der WhatsApp-Einladung: #einsatz=JJJJ-MM-TT&bogen=Nr
export function einsatzAusLink(hash = location.hash) {
  const m = /^#einsatz=(\d{4}-\d{2}-\d{2})(?:&bogen=(\d+))?$/.exec(hash);
  return m ? { datum: m[1], bogen: m[2] ? Number(m[2]) : null } : null;
}

export function erzeugeTeams(c) {
  const { S, el } = c;
  const T = { daten: null, offen: null, setzen: null };   // setzen: Team, dessen Treffpunkt gerade angetippt wird

  const rolle = () => c.meineRolle('kitz');
  const admin = () => c.adminModus();
  const darfPlanen = bogen => admin() || !!(rolle() && rolle().rolle === 'planer' && rolle().bogen_id === bogen);
  const termin = teamId => (T.daten && T.daten.termine.find(t => t.team_id === teamId)) || null;
  const leute = bogen => (T.daten ? T.daten.leute.filter(l => l.bogen_id === bogen) : []);
  const ich = bogen => leute(bogen).find(l => l.benutzer_id === api.meineId()) || null;

  // Ohne das SQL-Skript 22 bleibt die Anmeldung ausgeblendet
  async function laden() {
    T.daten = await api.aufrufen('einsatz_stand', { p_revier: S.revierId, p_datum: S.datum })
      .then(d => (d && d.leute ? d : null)).catch(e => { if (e.offline) return T.daten; return null; });
    return T.daten;
  }
  const vorhanden = () => !!T.daten;
  const meinTeam = bogen => (ich(bogen) && ich(bogen).team_id) || null;
  const hatAnmeldungen = () => !!T.daten && (T.daten.termine.length > 0 || T.daten.leute.some(l => l.antwort));

  const speichereTermin = (teamId, neu) => {
    const alt = termin(teamId) || {};
    const t = { uhrzeit: alt.uhrzeit || null, lat: alt.lat ?? null, lng: alt.lng ?? null, ...neu };
    return api.aufrufen('termin_setzen', { p_team: teamId, p_datum: S.datum, p_uhrzeit: t.uhrzeit, p_lat: t.lat, p_lng: t.lng });
  };

  function einladungsText(bogen, teams) {
    const link = location.origin + location.pathname.replace(/[^/]*$/, '') + `#einsatz=${S.datum}&bogen=${bogen}`;
    const zeilen = teams.map(t => { const z = termin(t.id); return `${t.name}${z && z.uhrzeit ? `: ${z.uhrzeit} Uhr` : ''}`; });
    return `Kitzrettung am ${tagText(S.datum)} (${c.bogenName(bogen)}).\nBitte bei deinem Team anmelden:\n${link}\n\n${zeilen.join('\n')}`;
  }

  // Eine Karte je Team; knopf und aktion kommen aus der Kitzsuche
  function zeichne(p, { knopf, aktion, geplant, plan, treffpunktWaehlen }) {
    const meinBogen = rolle() && rolle().bogen_id;
    const boegen = admin() ? S.boegen.map(b => b.id) : [meinBogen];
    const kuenftig = S.datum >= c.heute();
    for (const bogen of boegen) {
      const teams = c.teamsVon(bogen);
      if (!teams.length) continue;
      const mitglieder = leute(bogen), ichHier = ich(bogen), planer = darfPlanen(bogen) && kuenftig;
      const anmelden = (team, wer) => aktion(() => api.aufrufen('zusage_setzen', { p_revier: S.revierId, p_datum: S.datum, p_bogen: bogen, p_team: team, p_benutzer: wer || null }));
      const box = el('div', { class: 'teamliste' });
      if (boegen.length > 1) box.append(el('b', {}, c.bogenName(bogen)));
      for (const t of teams) {
        const seine = geplant.filter(f => plan.get(f.id).team_id === t.id);
        const fertig = seine.filter(f => plan.get(f.id).abgesucht_am);
        const z = termin(t.id), dabei = mitglieder.filter(l => l.team_id === t.id);
        const karte = el('div', { class: 'teamkarte', style: `border-left-color:${t.farbe}` },
          el('div', { class: 'teamzeile' }, el('i', { class: 'sw', style: `background:${t.farbe}` }), el('b', {}, t.name),
            el('span', {}, seine.length
              ? `${seine.length} Fläche${seine.length > 1 ? 'n' : ''} · ${zahl(seine.reduce((s, f) => s + Number(f.ha), 0))} ha${fertig.length ? ` · ${fertig.length} abgesucht` : ''}`
              : 'nichts zugeteilt')));
        if (z && (z.uhrzeit || z.lat != null)) {
          const zeile = el('div', { class: 'treff' }, el('span', {}, `${z.uhrzeit ? z.uhrzeit + ' Uhr' : ''}${z.uhrzeit && z.lat != null ? ' · ' : ''}${z.lat != null ? 'Treffpunkt' : ''}`));
          if (z.lat != null) zeile.append(el('a', { class: 'btn klein', href: hinLink(z), target: '_blank', rel: 'noopener' }, 'Hinfinden'));
          karte.append(zeile);
        }
        karte.append(el('div', { class: 'dabei' }, dabei.length ? `${dabei.length} dabei: ${dabei.map(l => l.name).join(', ')}` : 'noch niemand dabei'));
        if (ichHier && kuenftig) {
          const meins = ichHier.team_id === t.id;
          const b = knopf(meins ? '✓ Ich bin dabei' : 'Ich bin dabei', () => anmelden(t.id), 'breit' + (meins ? ' pri' : ''));
          b.setAttribute('aria-pressed', String(meins));
          karte.append(b);
        }
        if (planer) karte.append(planerFeld(t, z, mitglieder.filter(l => l.team_id !== t.id), { knopf, aktion, anmelden, treffpunktWaehlen }));
        box.append(karte);
      }
      const nein = mitglieder.filter(l => l.antwort && !l.team_id);
      // „Ohne Antwort“ zählt die Team-Mitglieder; Planer müssen sich nicht anmelden
      const offen = mitglieder.filter(l => !l.antwort && l.rolle === 'team');
      const fuss = el('div', { class: 'acts' });
      if (ichHier && kuenftig) {
        const abgesagt = ichHier.antwort && !ichHier.team_id;
        fuss.append(knopf(abgesagt ? '✓ Ich kann nicht' : 'Ich kann nicht', () => anmelden(null), abgesagt ? 'pri' : ''));
      }
      if (planer) fuss.append(el('a', { class: 'btn whatsapp', href: `https://wa.me/?text=${encodeURIComponent(einladungsText(bogen, teams))}`, target: '_blank', rel: 'noopener' }, 'Einladung per WhatsApp'));
      box.append(fuss);
      if (nein.length) box.append(el('div', { class: 'dabei' }, `Kann nicht: ${nein.map(l => l.name).join(', ')}`));
      if (offen.length && kuenftig) box.append(el('div', { class: 'dabei' }, `${offen.length} ohne Antwort: ${offen.map(l => l.name).join(', ')}`));
      p.append(box);
    }
  }

  function planerFeld(t, z, andere, { knopf, aktion, anmelden, treffpunktWaehlen }) {
    const d = el('details', { class: 'mehr teamplan' }, el('summary', {}, 'Uhrzeit, Treffpunkt, Personen'));
    d.open = T.offen === t.id;
    d.addEventListener('toggle', () => { if (d.isConnected) T.offen = d.open ? t.id : (T.offen === t.id ? null : T.offen); });
    const zeit = el('input', { type: 'time', value: (z && z.uhrzeit) || '', 'aria-label': `Uhrzeit für ${t.name}` });
    // Speichern per Knopf: beim Tippen am PC würde sonst jede Ziffer das Fenster neu aufbauen
    d.append(el('label', { class: 'feld' }, 'Uhrzeit', zeit),
      knopf('Uhrzeit speichern', () => aktion(() => speichereTermin(t.id, { uhrzeit: zeit.value || null }))),
      knopf(z && z.lat != null ? 'Treffpunkt neu auf der Karte antippen' : 'Treffpunkt auf der Karte antippen', () => treffpunktWaehlen(t.id)));
    if (andere.length) {
      const wahl = el('select', { 'aria-label': `Person in ${t.name} eintragen` }, el('option', { value: '' }, 'Person eintragen …'),
        ...andere.map(l => el('option', { value: l.benutzer_id }, l.name)));
      wahl.addEventListener('change', () => { if (wahl.value) anmelden(t.id, wahl.value); });
      d.append(wahl);
    }
    return d;
  }

  // Treffpunkte des Tages auf der Karte
  function zeichneTreffpunkte(ebene) {
    for (const z of (T.daten ? T.daten.termine : [])) {
      const team = S.teams.find(t => t.id === z.team_id);
      if (!team || z.lat == null) continue;
      L.marker([z.lat, z.lng], { keyboard: false, zIndexOffset: 500,
        icon: L.divIcon({ className: '', html: `<span class="treffmarke" style="background:${team.farbe}">T</span>`, iconSize: [30, 30], iconAnchor: [15, 15] }) })
        .bindPopup(() => el('div', { class: 'ortpopup' }, el('b', {}, `Treffpunkt ${team.name}`), el('span', {}, z.uhrzeit ? `${z.uhrzeit} Uhr` : ''),
          el('a', { class: 'btn', href: hinLink(z), target: '_blank', rel: 'noopener' }, 'Hinfinden')))
        .addTo(ebene);
    }
  }

  return {
    laden, vorhanden, meinTeam, hatAnmeldungen, zeichne, zeichneTreffpunkte, speichereTermin,
    stand: () => T.daten,
  };
}
