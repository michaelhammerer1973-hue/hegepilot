// Statistik je Revierbogen (Admin Revierbogen und Admin Gesamt): Kitzsuche und Strecke einer Saison,
// zum Vorzeigen bei der Versammlung und als Text zum Kopieren.
// Was jemand nicht sehen darf (Kitzfunde fremder Bögen), liefert die Datenbank gar nicht erst.
import * as api from './api.js';

const zahl = (v, n = 1) => Number(v).toLocaleString('de-DE', { maximumFractionDigits: n });

// PostgREST liefert höchstens 1000 Zeilen je Anfrage: seitenweise holen
async function alle(tabelle, query) {
  const aus = [];
  for (let seite = 0; ; seite++) {
    const z = await api.abfragen(tabelle, `${query}&limit=1000&offset=${seite * 1000}`);
    aus.push(...z);
    if (z.length < 1000) return aus;
  }
}

export function erzeugeStatistik({ S, el, adminModus, bogenAdminVon, bogenName }) {
  const dialog = el('dialog', { class: 'feedback statistik', 'aria-labelledby': 'sttitel' });
  document.body.append(dialog);
  const Z = { jahr: new Date().getFullYear(), bogen: null, text: '' };

  // Wählbare Bögen: der Admin im Admin-Modus alle (und das Gesamtrevier), der Bogen-Admin nur seinen
  const waehlbar = () => adminModus() ? [{ id: 0, name: 'Gesamtrevier' }, ...S.boegen] : S.boegen.filter(b => b.id === bogenAdminVon());
  const darf = () => adminModus() || !!bogenAdminVon();

  async function daten() {
    const von = `${Z.jahr}-01-01`, bis = `${Z.jahr + 1}-01-01`, rev = `revier_id=eq.${S.revierId}`;
    const [flaechen, plan, funde] = await Promise.all([
      alle('feldstuecke', `${rev}&select=id,bogen_id,ha&order=id`),
      alle('maehplan', `${rev}&datum=gte.${von}&datum=lt.${bis}&select=id,datum,feldstueck_id,team_id,abgesucht_am&order=id`),
      alle('kitzfunde', `${rev}&select=maehplan_id,anzahl&order=maehplan_id`),
    ]);
    let strecke = [];
    try { strecke = await alle('abschuesse', `${rev}&datum=gte.${von}&datum=lt.${bis}&select=bogen_id,wildart,geschlecht&order=id`); } catch { /* ohne Jagdrolle */ }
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
    for (const a of d.strecke) if (!Z.bogen || a.bogen_id === Z.bogen) { const k = a.wildart; wild.set(k, (wild.get(k) || 0) + 1); }
    return {
      geplant: zeilen.length, flaechen: fertig.length, ha: ha(fertig), kitze: kitze(fertig), kitzFlaechen: fertig.filter(p => d.funde.get(p.id)).length,
      tage: tage.length, teams, tage_liste: tage, wild: [...wild].sort((a, b) => b[1] - a[1]),
    };
  }

  const datum = s => new Date(s + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

  async function zeichne() {
    dialog.replaceChildren();
    const opt = waehlbar();
    if (!opt.some(b => b.id === (Z.bogen || 0))) Z.bogen = opt[0] && opt[0].id || null;
    const bogenWahl = el('select', { 'aria-label': 'Revierbogen' });
    for (const b of opt) bogenWahl.append(el('option', { value: b.id }, b.id ? 'Revierbogen ' + b.name : b.name));
    bogenWahl.value = Z.bogen || 0;
    const jahre = []; for (let j = new Date().getFullYear(); j >= new Date().getFullYear() - 4; j--) jahre.push(j);
    const jahrWahl = el('select', { 'aria-label': 'Jahr' }, ...jahre.map(j => el('option', { value: j }, String(j))));
    jahrWahl.value = Z.jahr;
    const neu = () => { Z.bogen = Number(bogenWahl.value) || null; Z.jahr = Number(jahrWahl.value); zeichne(); };
    bogenWahl.addEventListener('change', neu); jahrWahl.addEventListener('change', neu);
    const zu = el('button', { class: 'btn zux', type: 'button', 'aria-label': 'Schließen', title: 'Schließen' }, '✕'); zu.addEventListener('click', () => dialog.close());
    dialog.append(el('div', { class: 'vkopf' }, el('h2', { id: 'sttitel' }, 'Statistik'), zu), el('div', { class: 'acts zwei' }, bogenWahl, jahrWahl), el('p', { class: 'meldung', role: 'status' }, 'Wird geladen …'));
    let r;
    try { r = rechne(await daten()); } catch (e) { dialog.querySelector('.meldung').textContent = e.message; return; }
    dialog.querySelector('.meldung').remove();

    const kpi = (wert, text) => el('div', { class: 'kpi' }, el('b', {}, wert), el('span', {}, text));
    const kitzeUnbekannt = !adminModus() && Z.bogen && Z.bogen !== bogenAdminVon();
    dialog.append(el('div', { class: 'kpis' },
      kpi(String(r.tage), 'Einsatztage'), kpi(String(r.flaechen), 'Flächen abgesucht'), kpi(zahl(r.ha) + ' ha', 'abgesucht'),
      kpi(kitzeUnbekannt ? '–' : String(r.kitze), 'Kitze gefunden'), kpi(String(r.geplant), 'Flächen eingeplant')));
    const tabelle = (kopf, zeilen) => el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ...kopf.map(k => el('th', {}, k)))),
      el('tbody', {}, ...zeilen.map(z => el('tr', {}, ...z.map(x => el('td', {}, x)))))));
    if (r.teams.length) dialog.append(el('h3', {}, 'Je Team'), tabelle(['Team', 'Flächen', 'Größe', 'Kitze'], r.teams.map(t => [t.name, String(t.n), zahl(t.ha) + ' ha', String(t.kitze)])));
    if (r.tage_liste.length) dialog.append(el('h3', {}, 'Je Einsatztag'), tabelle(['Tag', 'Flächen', 'Größe', 'Kitze'], r.tage_liste.map(t => [datum(t.datum), String(t.n), zahl(t.ha) + ' ha', String(t.kitze)])));
    if (r.wild.length) dialog.append(el('h3', {}, 'Strecke'), tabelle(['Wildart', 'Anzahl'], r.wild.map(([w, n]) => [w, String(n)])));
    if (!r.geplant && !r.wild.length) dialog.append(el('p', { class: 'leer' }, 'In diesem Jahr gibt es noch keine Daten.'));

    const titel = (Z.bogen ? `Revierbogen ${bogenName(Z.bogen)}` : 'Gesamtrevier') + ` – Saison ${Z.jahr}`;
    const zeilen = [`Bilanz Kitzrettung ${titel}`, `Einsatztage: ${r.tage}`, `Abgesuchte Flächen: ${r.flaechen} (${zahl(r.ha)} ha)`,
      kitzeUnbekannt ? '' : `Gefundene Kitze: ${r.kitze} auf ${r.kitzFlaechen} Flächen`,
      ...r.teams.map(t => `  ${t.name}: ${t.n} Flächen, ${zahl(t.ha)} ha${kitzeUnbekannt ? '' : ', ' + t.kitze + ' Kitze'}`),
      ...(r.wild.length ? ['Strecke:', ...r.wild.map(([w, n]) => `  ${w}: ${n}`)] : [])].filter(Boolean);
    const kopieren = el('button', { class: 'btn pri', type: 'button' }, 'Bilanz kopieren');
    kopieren.addEventListener('click', async () => { try { await navigator.clipboard.writeText(zeilen.join('\n')); kopieren.textContent = 'Kopiert'; } catch { kopieren.textContent = 'Kopieren nicht möglich'; } });
    dialog.append(el('div', { class: 'acts' }, kopieren));
  }

  return { darf, oeffnen: async () => { if (!darf()) return; dialog.showModal(); await zeichne(); } };
}
