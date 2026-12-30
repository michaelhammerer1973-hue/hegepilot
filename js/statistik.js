// Statistik je Revierbogen (Admin Revierbogen und Admin Gesamt): Kitzsuche und Strecke einer Saison,
// zum Vorzeigen bei der Versammlung und als Text zum Kopieren.
// Was jemand nicht sehen darf (Kitzfunde fremder Bögen), liefert die Datenbank gar nicht erst.
import { vorgabeBogen, merkeBogen, frage, hinweis } from './dialog.js';
import * as api from './api.js';

const zahl = (v, n = 1) => Number(v).toLocaleString('de-DE', { maximumFractionDigits: n });

// PostgREST liefert höchstens 1000 Zeilen je Anfrage: seitenweise holen
async function alle(tabelle, query) {
  const aus = [], bogen = api.genannterBogen();
  for (let seite = 0; ; seite++) {
    const z = await api.mitBogen(bogen, () => api.abfragen(tabelle, `${query}&limit=1000&offset=${seite * 1000}`));
    aus.push(...z);
    if (z.length < 1000) return aus;
  }
}

// Von Januar bis März läuft noch das Jagdjahr des Vorjahres und die Kitzsuche hat noch nicht begonnen
export const vorgabeJahr = (jetzt = new Date()) => jetzt.getFullYear() - (jetzt.getMonth() < 3 ? 1 : 0);

export function erzeugeStatistik({ S, el, adminModus, adminBogenIds, bogenName }) {
  const dialog = el('dialog', { class: 'feedback statistik', 'aria-labelledby': 'sttitel' });
  document.body.append(dialog);
  const Z = { jahr: vorgabeJahr(), bogen: null, text: '' };

  // Wählbare Bögen: der Admin im Admin-Modus alle (und das Gesamtrevier), der Bogen-Admin nur seinen
  const waehlbar = () => adminModus() ? [{ id: 0, name: 'Gesamtrevier' }, ...S.boegen] : S.boegen.filter(b => adminBogenIds().includes(b.id));
  const darf = () => adminModus() || adminBogenIds().length > 0;

  async function daten() {
    // Kitzsuche zählt im Kalenderjahr, die Strecke im Jagdjahr ab 1.4. des gewählten Jahres
    const von = `${Z.jahr}-01-01`, bis = `${Z.jahr + 1}-01-01`, rev = `revier_id=eq.${S.revierId}`;
    const imGewaehlten = fn => api.mitBogen(Z.bogen, fn);   // Kitzfunde und Strecke liefert die Datenbank je Bogen
    const [flaechen, plan, funde] = await Promise.all([
      alle('feldstuecke', `${rev}&select=id,bogen_id,ha&order=id`),
      alle('maehplan', `${rev}&datum=gte.${von}&datum=lt.${bis}&select=id,datum,feldstueck_id,team_id,abgesucht_am&order=id`),
      imGewaehlten(() => alle('kitzfunde', `${rev}&select=maehplan_id,anzahl&order=maehplan_id`)),
    ]);
    let strecke = [];
    try { strecke = await imGewaehlten(() => alle('abschuesse', `${rev}&datum=gte.${Z.jahr}-04-01&datum=lt.${Z.jahr + 1}-04-01&select=bogen_id,wildart,anzahl,fallwild&order=id`)); } catch { /* ohne Jagdrolle */ }
    return { flaechen: new Map(flaechen.map(f => [f.id, f])), plan, funde: new Map(funde.map(k => [k.maehplan_id, k.anzahl])), strecke };
  }

  function rechne(d) {
    const imBogen = f => !Z.bogen || (f && f.bogen_id === Z.bogen);
    const zeilen = d.plan.filter(p => imBogen(d.flaechen.get(p.feldstueck_id)));
    const fertig = zeilen.filter(p => p.abgesucht_am);
    const ha = l => l.reduce((s, p) => s + Number((d.flaechen.get(p.feldstueck_id) || {}).ha || 0), 0);
    const kitze = l => l.reduce((s, p) => s + (d.funde.get(p.id) || 0), 0);
    const je = (l, schluessel) => { const m = new Map(); for (const p of l) { const k = schluessel(p); (m.get(k) || m.set(k, []).get(k)).push(p); } return m; };
    const teams = [...je(fertig, p => p.team_id || 0)].map(([id, l]) => ({ name: id ? (S.teams.find(t => t.id === id) || {}).name || '?' : 'ohne Team', n: l.length, ha: ha(l), kitze: kitze(l) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
    const tage = [...je(fertig, p => p.datum)].map(([datum, l]) => ({ datum, n: l.length, ha: ha(l), kitze: kitze(l) })).sort((a, b) => a.datum.localeCompare(b.datum));
    const wild = new Map();
    for (const a of d.strecke) if (!a.fallwild && (!Z.bogen || a.bogen_id === Z.bogen)) { const k = a.wildart; wild.set(k, (wild.get(k) || 0) + (a.anzahl || 1)); }
    return {
      geplant: zeilen.length, flaechen: fertig.length, ha: ha(fertig), kitze: kitze(fertig), kitzFlaechen: fertig.filter(p => d.funde.get(p.id)).length,
      tage: tage.length, teams, tage_liste: tage, wild: [...wild].sort((a, b) => b[1] - a[1]),
    };
  }

  const datum = s => new Date(s + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

  /* ---------- Einsatznachweis: je Tag und Fläche, wer wann was gemacht hat (SQL 62) ---------- */
  // Uhrzeit; lag der Zeitpunkt an einem anderen Tag als der Mähtag, mit Datum davor
  const zeit = (wann, tag) => {
    if (!wann) return '';
    const d = new Date(wann), t = d.toLocaleDateString('sv-SE') === tag ? '' : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ';
    return t + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr';
  };
  const flaeche = z => `Fs. ${z.nummer} ${z.flaeche}`.trim();
  const team = z => z.team ? z.team + (z.helfer ? ` (${z.helfer})` : '') : '';
  const suche = z => z.abgesucht_am ? `${zeit(z.abgesucht_am, z.datum)}${z.abgesucht_von ? ', ' + z.abgesucht_von : ''}` : 'nicht abgesucht';
  const kitzText = z => !z.abgesucht_am ? '' : !z.kitze ? 'kein Kitz' : `${z.kitze} Kitz${z.kitze > 1 ? 'e' : ''}`
    + (z.freigelassen_am ? `, frei ${zeit(z.freigelassen_am, z.datum)}` : z.boxen ? ', noch in der Box' : '');
  const maehText = z => z.gemaeht_am ? `${zeit(z.gemaeht_am, z.datum)}${z.gemaeht_von ? ', ' + z.gemaeht_von : ''}` : '';

  function nachweisDrucken(titel, liste) {
    const kopf = ['Mähtag', 'Fläche', 'Landwirt', 'Team', 'Abgesucht', 'Kitze', 'Gemäht'];
    const zelle = t => el('td', {}, t || '–');
    const d = el('div', { id: 'druck', class: 'quer' }, el('section', {}, el('h2', {}, `Einsatznachweis Kitzsuche – ${titel}`),
      el('p', {}, `Erstellt am ${new Date().toLocaleDateString('de-DE')}`),
      el('table', {}, el('thead', {}, el('tr', {}, ...kopf.map(t => el('th', {}, t)))),
        el('tbody', {}, ...liste.map(z => el('tr', {}, ...[datum(z.datum), `${flaeche(z)}, ${zahl(z.ha, 2)} ha`, z.landwirt, team(z), suche(z), kitzText(z), maehText(z)].map(zelle)))))));
    document.querySelector('#druck')?.remove();
    document.body.append(d);
    window.print();
  }

  async function nachweis(ziel, titel) {
    ziel.replaceChildren(el('p', { class: 'meldung', role: 'status' }, 'Wird geladen …'));
    let zeilen;
    try { zeilen = await api.aufrufen('einsatznachweis', { p_revier: S.revierId, p_bogen: Z.bogen, p_jahr: Z.jahr }); }
    catch (e) { ziel.replaceChildren(el('p', { class: 'meldung', role: 'alert' }, e.message)); return; }
    if (!zeilen.length) { ziel.replaceChildren(el('p', { class: 'leer' }, 'In diesem Jahr gibt es noch keine Einsätze.')); return; }
    const namen = [...new Map(zeilen.map(z => [z.landwirt_id || 0, z.landwirt || 'ohne Landwirt']))].sort((a, b) => a[1].localeCompare(b[1], 'de'));
    const wahl = el('select', { 'aria-label': 'Landwirt' }, el('option', { value: '' }, 'Alle Landwirte'), ...namen.map(([id, name]) => el('option', { value: id }, name)));
    const liste = el('div', { class: 'nachweis' }), knoepfe = el('div', { class: 'acts zwei' });
    const zeige = () => {
      const auswahl = zeilen.filter(z => wahl.value === '' || String(z.landwirt_id || 0) === wahl.value);
      const wer = wahl.value === '' ? titel : `${wahl.selectedOptions[0].textContent} – ${titel}`;
      liste.replaceChildren();
      let tag = '';
      for (const z of auswahl) {
        if (z.datum !== tag) { tag = z.datum; liste.append(el('h4', {}, datum(tag))); }
        liste.append(el('div', { class: 'msg' }, el('b', {}, `${flaeche(z)} · ${z.landwirt || 'ohne Landwirt'}`),
          el('p', {}, `Abgesucht: ${suche(z)}`),
          ...[team(z), kitzText(z), maehText(z) && 'Gemäht: ' + maehText(z)].filter(Boolean).map(t => el('p', {}, t))));
      }
      const text = [`Einsatznachweis Kitzsuche – ${wer}`, ...auswahl.map(z => [`${datum(z.datum)}: ${flaeche(z)} (${z.landwirt || 'ohne Landwirt'})`,
        `abgesucht: ${suche(z)}`, team(z), kitzText(z), maehText(z) && 'gemäht: ' + maehText(z)].filter(Boolean).join(' | '))].join('\n');
      const drucken = el('button', { class: 'btn', type: 'button' }, 'Drucken');
      drucken.addEventListener('click', () => nachweisDrucken(wer, auswahl));
      const teilen = el('button', { class: 'btn', type: 'button' }, navigator.share ? 'Weiterschicken' : 'Kopieren');
      teilen.addEventListener('click', async () => {
        try {
          if (navigator.share) await navigator.share({ title: 'Einsatznachweis', text });
          else { await navigator.clipboard.writeText(text); teilen.textContent = 'Kopiert'; }
        } catch { /* abgebrochen */ }
      });
      knoepfe.replaceChildren(drucken, teilen);
    };
    wahl.addEventListener('change', zeige);
    ziel.replaceChildren(wahl, knoepfe, liste);
    zeige();
  }

  /* ---------- Ansitze je Einrichtung und Teilnahme je Person (SQL 87): nur Admin Revierbogen und Revieradmin ---------- */
  const AB_ANSITZEN = 5;   // vorher sagt ein Prozentwert nichts (Auftraggeber)
  const offen = { ansitze: false, personen: false, person: null };

  function klappe(schluessel, titel, ...inhalt) {
    const d = el('details', { class: 'mehr' }, el('summary', {}, titel), ...inhalt);
    d.open = offen[schluessel];
    d.addEventListener('toggle', () => { if (d.isConnected) offen[schluessel] = d.open; });
    return d;
  }

  async function mehr(ziel) {
    const bogen = Z.bogen, jahr = Z.jahr;
    let d;
    try { d = await api.aufrufen('statistik_personen_ansitze', { p_revier: S.revierId, p_bogen: bogen, p_jahr: jahr }); }
    catch { return; }   // Skript 87 fehlt noch oder kein Recht
    if (!d || !d.ansitze || bogen !== Z.bogen || jahr !== Z.jahr) return;
    const tabelle = (kopf, zeilen) => el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ...kopf.map(k => el('th', {}, k)))),
      el('tbody', {}, ...zeilen.map(z => el('tr', {}, ...z.map(x => el('td', {}, x)))))));
    const teile = [];
    if (d.ansitze.length) {
      const summe = k => d.ansitze.reduce((s, a) => s + Number(a[k]), 0);
      const quote = (erfolg, n) => n >= AB_ANSITZEN ? `${Math.round(100 * erfolg / n)} %` : '–';
      teile.push(klappe('ansitze', `Ansitze je Einrichtung · Jagdjahr ${jahr}/${String(jahr + 1).slice(2)}`,
        tabelle(['Einrichtung', 'Ansitze', 'Abschüsse', 'Erfolg'], [...d.ansitze.map(a => [a.name, String(a.ansitze), String(a.abschuesse), quote(a.erfolg, a.ansitze)]),
          ['Alle', String(summe('ansitze')), String(summe('abschuesse')), quote(summe('erfolg'), summe('ansitze'))]]),
        el('p', { class: 'leer' }, `Erfolg: Ansitze mit Abschuss, ab ${AB_ANSITZEN} Ansitzen. Ein Ansitz ist eine Belegung oder ein gemeldeter Abschuss.`)));
    }
    if (d.personen.length) {
      const liste = el('div', {});
      for (const p of d.personen) {
        const eintraege = [...p.kitz.map(k => ({ ...k, text: 'Kitzsuche' })), ...p.arbeit.map(a => ({ ...a, text: a.aufgabe }))].sort((a, b) => a.datum.localeCompare(b.datum));
        const kopf = el('summary', {}, el('b', {}, p.name), el('span', {}, [p.kitz.length ? `${p.kitz.length} × Kitzsuche` : '', p.arbeit.length ? `${p.arbeit.length} × Arbeitseinsatz` : ''].filter(Boolean).join(' · ')));
        const karte = el('details', { class: 'teilnahme' }, kopf, ...eintraege.map(e => {
          const weg = el('button', { class: 'btn klein icon', type: 'button', title: 'War nicht dabei', 'aria-label': `${p.name} am ${datum(e.datum)} austragen` }, '✕');
          weg.addEventListener('click', async () => {
            if (!await frage(`${p.name} war am ${datum(e.datum)} nicht dabei?`, 'Austragen')) return;
            try { await api.aufrufen('teilnahme_entfernen', { p_benutzer: p.benutzer_id, p_bogen: e.bogen_id, p_datum: e.datum, p_einsatz: e.einsatz_id ?? null }); }
            catch (f) { await hinweis(f.message); return; }
            await zeichne();
          });
          return el('div', { class: 'todozeile' }, el('span', {}, `${datum(e.datum)} · ${e.text}`), weg);
        }));
        karte.open = offen.person === p.benutzer_id;
        karte.addEventListener('toggle', () => { if (karte.isConnected && karte.open) offen.person = p.benutzer_id; });
        liste.append(karte);
      }
      const text = ['Teilnahme', ...d.personen.map(p => `${p.name}: ${p.kitz.length} × Kitzsuche, ${p.arbeit.length} × Arbeitseinsatz`)].join('\n');
      const kopieren = el('button', { class: 'btn', type: 'button' }, 'Liste kopieren');
      kopieren.addEventListener('click', async () => { try { await navigator.clipboard.writeText(text); kopieren.textContent = 'Kopiert'; } catch { kopieren.textContent = 'Kopieren nicht möglich'; } });
      teile.push(klappe('personen', `Teilnahme je Person (${d.personen.length})`, liste, el('div', { class: 'acts' }, kopieren)));
    }
    ziel.replaceChildren(...teile);
  }

  async function zeichne() {
    dialog.replaceChildren();
    const opt = waehlbar();
    // Das Gesamtrevier bleibt die Grundstellung, sonst der zuletzt gewählte Bogen
    if (!opt.some(b => b.id === (Z.bogen || 0))) Z.bogen = vorgabeBogen(S.revierId, opt.map(b => b.id)) || null;
    const bogenWahl = el('select', { 'aria-label': 'Revierbogen' });
    for (const b of opt) bogenWahl.append(el('option', { value: b.id }, b.name));
    bogenWahl.value = Z.bogen || 0;
    const jahre = []; for (let j = new Date().getFullYear(); j >= new Date().getFullYear() - 4; j--) jahre.push(j);
    const jahrWahl = el('select', { 'aria-label': 'Jahr' }, ...jahre.map(j => el('option', { value: j }, String(j))));
    jahrWahl.value = Z.jahr;
    const neu = () => { Z.bogen = Number(bogenWahl.value) || null; Z.jahr = Number(jahrWahl.value); merkeBogen(S.revierId, Z.bogen); zeichne(); };
    bogenWahl.addEventListener('change', neu); jahrWahl.addEventListener('change', neu);
    const zu = el('button', { class: 'btn zux', type: 'button', 'aria-label': 'Schließen', title: 'Schließen' }, '✕'); zu.addEventListener('click', () => dialog.close());
    dialog.append(el('div', { class: 'vkopf' }, el('h2', { id: 'sttitel' }, 'Statistik'), zu), el('div', { class: 'acts zwei' }, bogenWahl, jahrWahl), el('p', { class: 'meldung', role: 'status' }, 'Wird geladen …'));
    let r;
    try { r = rechne(await daten()); } catch (e) { dialog.querySelector('.meldung').textContent = e.message; return; }
    dialog.querySelector('.meldung').remove();

    const jagdjahr = `Jagdjahr ${Z.jahr}/${String(Z.jahr + 1).slice(2)}`;
    const kpi = (wert, text) => el('div', { class: 'kpi' }, el('b', {}, wert), el('span', {}, text));
    const kitzeUnbekannt = !adminModus() && Z.bogen && !adminBogenIds().includes(Z.bogen);
    dialog.append(el('div', { class: 'kpis' },
      kpi(String(r.tage), 'Einsatztage'), kpi(String(r.flaechen), 'Flächen abgesucht'), kpi(zahl(r.ha) + ' ha', 'abgesucht'),
      kpi(kitzeUnbekannt ? '–' : String(r.kitze), 'Kitze gefunden'), kpi(String(r.geplant), 'Flächen eingeplant')));
    const tabelle = (kopf, zeilen) => el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ...kopf.map(k => el('th', {}, k)))),
      el('tbody', {}, ...zeilen.map(z => el('tr', {}, ...z.map(x => el('td', {}, x)))))));
    if (r.teams.length) dialog.append(el('h3', {}, 'Je Team'), tabelle(['Team', 'Flächen', 'Größe', 'Kitze'], r.teams.map(t => [t.name, String(t.n), zahl(t.ha) + ' ha', String(t.kitze)])));
    if (r.tage_liste.length) dialog.append(el('h3', {}, 'Je Einsatztag'), tabelle(['Tag', 'Flächen', 'Größe', 'Kitze'], r.tage_liste.map(t => [datum(t.datum), String(t.n), zahl(t.ha) + ' ha', String(t.kitze)])));
    if (r.wild.length) dialog.append(el('h3', {}, `Strecke ${jagdjahr}`), tabelle(['Wildart', 'Anzahl'], r.wild.map(([w, n]) => [w, String(n)])));
    if (!r.geplant && !r.wild.length) dialog.append(el('p', { class: 'leer' }, 'In diesem Jahr gibt es noch keine Daten.'));

    const titel = (Z.bogen ? bogenName(Z.bogen) : 'Gesamtrevier') + ` – Saison ${Z.jahr}`;
    const zeilen = [`Bilanz Kitzrettung ${titel}`, `Einsatztage: ${r.tage}`, `Abgesuchte Flächen: ${r.flaechen} (${zahl(r.ha)} ha)`,
      kitzeUnbekannt ? '' : `Gefundene Kitze: ${r.kitze} auf ${r.kitzFlaechen} Flächen`,
      ...r.teams.map(t => `  ${t.name}: ${t.n} Flächen, ${zahl(t.ha)} ha${kitzeUnbekannt ? '' : ', ' + t.kitze + ' Kitze'}`),
      ...(r.wild.length ? [`Strecke ${jagdjahr}:`, ...r.wild.map(([w, n]) => `  ${w}: ${n}`)] : [])].filter(Boolean);
    const kopieren = el('button', { class: 'btn pri', type: 'button' }, 'Bilanz kopieren');
    kopieren.addEventListener('click', async () => { try { await navigator.clipboard.writeText(zeilen.join('\n')); kopieren.textContent = 'Kopiert'; } catch { kopieren.textContent = 'Kopieren nicht möglich'; } });
    dialog.append(el('div', { class: 'acts' }, kopieren));
    if (adminModus() || (Z.bogen && adminBogenIds().includes(Z.bogen))) {
      const weitere = el('div', {});
      dialog.append(weitere);
      mehr(weitere);
      const ziel = el('div', {});
      const d = el('details', { class: 'mehr' }, el('summary', {}, 'Einsatznachweis'), ziel);
      let geladen = false;
      d.addEventListener('toggle', () => { if (d.open && !geladen) { geladen = true; nachweis(ziel, titel); } });
      dialog.append(d);
    }
  }

  // Bei jedem Öffnen neu vorbelegen: die installierte App bleibt oft über den Jahreswechsel offen
  return { darf, oeffnen: async () => { if (!darf()) return; Z.jahr = vorgabeJahr(); dialog.showModal(); await zeichne(); } };
}
