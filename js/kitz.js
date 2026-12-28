// Kitzsuche: Mähtag planen (Fläche antippen oder alle Flächen eines Landwirts), Teams zuteilen,
// Absuche und Kitzfund melden.
// Rechte prüft die Datenbank; hier wird nur angezeigt, was dort auch erlaubt ist.
import { erzeugeChance } from './chancedaten.js';
import { eingeplantText } from './eingeplant.js';
import * as api from './api.js';
import * as push from './push.js';
import { erzeugeTeams, symbol, HIN } from './teams.js';
import { erzeugeWarteschlange } from './offline.js';
import { frage, hinweis } from './dialog.js';
import { tropfen, tropfenIcon, ROT, GRUEN, siegel, siegelIcon, siegelZoom, STROH } from './zeichen.js';

const GELB = '#f4c430';
// Symbol: Kasten mit Pfeil nach oben (teilen)
const TEILEN = 'M12 15V3M8 7l4-4 4 4M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2';
const FREI = 'M7 11V8a5 5 0 0 1 9.6-2M5 11h14v10H5zM12 15v2';   // offenes Schloss: freilassen
// Zeichen der schwebenden Leiste: Traktor, Personen, geteilte Flur
const LEISTE = {
  mahd: '<path d="M5 12V6h7l2 6h5v4M5 6h5"/><circle cx="7.5" cy="16" r="4"/><circle cx="18" cy="17.5" r="2.5"/><path d="M11.5 16.5h4M16 12V8"/>',
  teams: '<circle cx="12" cy="7" r="3.2"/><path d="M6.5 19c0-4 2.5-6 5.5-6s5.5 2 5.5 6z"/><circle cx="4.5" cy="9.5" r="2"/><circle cx="19.5" cy="9.5" r="2"/><path d="M1.5 17c0-2.5 1.5-4 3.8-3.8M22.5 17c0-2.5-1.5-4-3.8-3.8"/>',
  flaechen: '<path d="M3 6l8-3 10 4-2 12-9 2-7-5zM11 3l-1 18M10 11l11-4"/>',
};
const MARKE = '#e64980';   // Flächen des gewählten Landwirts
const zahl = v => Number(v).toLocaleString('de-DE', { maximumFractionDigits: 1 });
const uhr = s => new Date(s).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
// Kartenlink zu einem Kitzbox-Standort: öffnet auf jedem Handy die Karten-App zum Hinfinden
export const ortLink = o => `https://www.google.com/maps/search/?api=1&query=${o.lat.toFixed(6)},${o.lng.toFixed(6)}`;

export function erzeugeKitz(c) {
  const { S, el } = c;
  const K = { wer: new Map(), plan: new Map(), kitze: new Map(), sel: null, modus: false, landwirt: null, orte: new Map(), setzOrt: null, meldung: '', laeuft: false, zu: true, stand: '', gemeldet: [], zeige: null, unterwegs: new Set(), ladeNr: 0, setzTreff: null, marker: new Map() };
  const chanceVon = erzeugeChance(c);
  const teams = erzeugeTeams(c);
  const warte = erzeugeWarteschlange({ speicher: localStorage, benutzer: () => api.meineId(), senden });

  /* ---------- Markieren, auch ohne Netz ---------- */
  async function senden(e) {
    const zeit = { zeit: 15000 }, tue = fn => api.mitBogen(e.bogen, fn);
    if (e.art === 'uebernehmen') return tue(() => api.aufrufen('uebernehmen', { p_plan: e.plan }, zeit));
    if (e.art === 'abgesucht') return tue(() => api.aufrufen('abgesucht_setzen', { p_plan: e.plan, p_abgesucht: e.wert }, zeit));
    if (e.art === 'kitz') return tue(() => api.aufrufen('kitz_setzen', { p_plan: e.plan, p_anzahl: e.wert }, zeit));
    if (e.art === 'gemaeht') {
      await tue(() => api.aufrufen('gemaeht_setzen', { p_plan: e.plan, p_gemaeht: e.wert }, zeit));
      if (e.wert) push.ausgang();
      return;
    }
    // Kam der Standort beim letzten Versuch doch an, nicht ein zweites Mal speichern
    const { lat, lng } = e.wert;
    const da = await tue(() => api.abfragen('kitz_standorte', `maehplan_id=eq.${e.plan}&lat=eq.${lat}&lng=eq.${lng}&select=id`));
    if (!da.length) await tue(() => api.einfuegen('kitz_standorte', { maehplan_id: e.plan, lat, lng }));
  }
  // Sofort merken und anzeigen, übertragen wird im Hintergrund
  function markieren(f, plan, art, wert, was) {
    warte.dazu({ revier: S.revierId, datum: S.datum, feld: f.id, plan: plan.id, art, wert, bogen: f.bogen_id, team: meinTeam(f), text: `Fs. ${f.nummer} ${was}` });
    K.meldung = '';
    warte.anwenden(K, S.revierId, S.datum);
    c.neuZeichnen();
    uebertragen();
  }
  async function uebertragen() {
    if (!api.eingeloggt() || !warte.offen().length) return;
    if (!(await warte.uebertragen())) return;
    await laden();
    c.neuZeichnen();
  }
  window.addEventListener('online', uebertragen);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) uebertragen(); });
  setInterval(uebertragen, 15000);

  /* ---------- Rechte ---------- */
  const admin = () => c.adminModus();
  const rolle = () => c.meineRolle('kitz');
  const istPlaner = () => admin() || (rolle() && rolle().rolle === 'planer');
  // Rechte gelten je Bogen; wer in mehreren Bögen ist, arbeitet in allen ohne Umschalten
  const rolleIn = bogen => c.rolleIn('kitz', bogen);
  const darfPlanen = () => admin() || (istPlaner() && S.datum >= c.heute());
  const darfTeams = f => admin() || (!!rolleIn(f.bogen_id) && rolleIn(f.bogen_id).rolle === 'planer');
  const istHelfer = f => !admin() && !!rolleIn(f.bogen_id) && !!rolleIn(f.bogen_id).helfer;
  // Das Team gilt je Mähtag nach der Anmeldung; ohne SQL-Skript 22 noch das fest zugeordnete
  const meinTeam = f => (!istHelfer(f) ? null : teams.vorhanden() ? teams.meinTeam(f.bogen_id) : rolleIn(f.bogen_id).team_id);

  const imBogen = f => admin() || !!rolleIn(f.bogen_id);
  // Abgesucht und Kitzfund zurücknehmen: Planer/Admin oder das Team, dem die Fläche gehört
  const darfZurueck = (f, plan) => darfTeams(f) || (meinTeam(f) !== null && meinTeam(f) === plan.team_id);
  const kitzeAuf = f => { const p = K.plan.get(f.id); return (p && K.kitze.get(p.id)) || 0; };

  /* ---------- Daten ---------- */
  async function laden() {
    if (!S.revierId) return false;
    const nr = ++K.ladeNr, beginn = Date.now(), ohneNetzVorher = api.speicherTreffer();
    try {
      // Was nicht voneinander abhängt, gleichzeitig holen
      const [zeilen, gemeldet, einsatz, eingeplant] = await Promise.all([
        api.abfragen('maehplan', `revier_id=eq.${S.revierId}&datum=eq.${S.datum}&select=*&order=feldstueck_id`),
        // Von Landwirten gemeldete Flächen ohne Team, an allen kommenden Tagen (ohne SQL-Skript 15 keine)
        istPlaner()
          ? api.abfragen('maehplan', `revier_id=eq.${S.revierId}&vom_landwirt=is.true&team_id=is.null&abgesucht_am=is.null&datum=gte.${c.heute()}&select=datum,feldstueck_id&order=datum`).catch(() => []) : [],
        teams.laden(),
        // Wer wann eingeplant hat (ohne das SQL-Skript 68 keine Angabe)
        api.aufrufen('maehplan_wer', { p_revier: S.revierId, p_datum: S.datum }).catch(() => []),
      ]);
      // Kitzfunde liefert die Datenbank nur für den eigenen Bogen
      const funde = zeilen.length
        ? await api.jeBogen(c.bogenIds('kitz'), () => api.abfragen('kitzfunde', `maehplan_id=in.(${zeilen.map(z => z.id).join(',')})&select=maehplan_id,anzahl&order=maehplan_id`), z => z.maehplan_id) : [];
      // Ohne das SQL-Skript 12 gibt es die Kitzbox-Standorte noch nicht
      const orte = funde.length
        ? await api.jeBogen(c.bogenIds('kitz'), () => api.abfragen('kitz_standorte', `maehplan_id=in.(${funde.map(z => z.maehplan_id).join(',')})&select=*&order=id`), o => o.id).catch(() => []) : [];
      if (nr !== K.ladeNr) return false;   // eine neuere Abfrage läuft schon, deren Stand gilt
      if (api.speicherTreffer() === ohneNetzVorher) warte.aufraeumen(beginn);
      const stand = JSON.stringify([zeilen, eingeplant, funde, orte, gemeldet, einsatz, warte.offen().length, warte.fehler().length]), neu = stand !== K.stand;
      K.gemeldet = gemeldet;
      K.wer = new Map((eingeplant || []).map(z => [z.maehplan_id, z]));
      K.stand = stand; K.plan = new Map(zeilen.map(z => [z.feldstueck_id, z]));
      // Gerade angetippte Flächen bleiben gelb, bis der Server geantwortet hat
      for (const f of S.feldstuecke) if (K.unterwegs.has(`${S.datum}:${f.id}`) && !K.plan.has(f.id)) K.plan.set(f.id, platzhalter(f));
      K.kitze = new Map(funde.map(z => [z.maehplan_id, z.anzahl]));
      K.orte = new Map();
      for (const o of orte) (K.orte.get(o.maehplan_id) || K.orte.set(o.maehplan_id, []).get(o.maehplan_id)).push(o);
      warte.anwenden(K, S.revierId, S.datum);
      if (K.setzOrt && !K.kitze.has(K.setzOrt)) K.setzOrt = null;
      return neu;
    } catch (e) { c.hinweis(e.message); return false; }
  }

  const platzhalter = f => ({ id: null, feldstueck_id: f.id, team_id: null, abgesucht_am: null });
  // Antippen beim markierten Landwirt: sofort gelb, gespeichert wird im Hintergrund.
  // Läuft an „aktion“ vorbei, damit beim schnellen Antippen kein Tipp verloren geht.
  async function sofortEinplanen(f) {
    const schluessel = `${S.datum}:${f.id}`;
    K.unterwegs.add(schluessel); K.plan.set(f.id, platzhalter(f));
    K.sel = null; K.zu = true; K.meldung = ''; c.neuZeichnen();
    let fehler = '';
    try { await einplanen(f); } catch (e) { fehler = `Fs. ${f.nummer} nicht eingeplant: ${e.message}`; }
    K.unterwegs.delete(schluessel);
    await laden();
    if (fehler) { K.meldung = fehler; K.zu = false; }
    c.neuZeichnen();
  }

  async function aktion(fn) {
    if (K.laeuft) return;
    K.laeuft = true; K.meldung = '';
    try { await fn(); } catch (e) { K.meldung = e.message; }
    await laden();
    K.laeuft = false; c.neuZeichnen();
  }

  /* ---------- Kitzbox-Standorte ---------- */
  const orteAuf = f => { const p = K.plan.get(f.id); return (p && K.orte.get(p.id)) || []; };
  // Nummer der Kitzbox: je Tag und Revierbogen durchgezählt, in der Reihenfolge, wie sie gesetzt wurden
  function kitzboxNr(f, o) {
    const alle = S.feldstuecke.filter(x => x.bogen_id === f.bogen_id).flatMap(orteAuf)
      .sort((a, b) => a.erstellt_am.localeCompare(b.erstellt_am) || a.id - b.id);
    return alle.findIndex(x => x.id === o.id) + 1;
  }
  // Kitz aus der Box freigelassen: das Zeichen bleibt und wird grün. Am Stand der Fläche ändert sich nichts.
  const freilassen = async (o, frei) => {
    if (frei && !await frage('Kitz aus dieser Box freigelassen? Das Zeichen wird dann für alle grün.', 'Freigelassen')) return;
    const f = S.feldstuecke.find(x => (K.plan.get(x.id) || {}).id === o.maehplan_id);
    aktion(() => api.mitBogen(f && f.bogen_id, () => api.aufrufen('kitz_freilassen', { p_standort: o.id, p_frei: frei })));
  };
  function speichereOrt(planId, lat, lng, genau = 0) {
    K.setzOrt = null; K.zu = false;
    const f = S.feldstuecke.find(x => (K.plan.get(x.id) || {}).id === planId);
    if (!f) return c.neuZeichnen();
    markieren(f, K.plan.get(f.id), 'ort', { lat, lng }, 'Kitzbox');
    if (genau) genauigkeit.set(`${lat},${lng}`, genau);
    K.meldung = '';
    c.neuZeichnen();
  }
  // Eigene Position vom Handy (GPS); der Browser fragt beim ersten Mal nach der Erlaubnis
  function meinStandort(f, plan) {
    if (!navigator.geolocation) { K.meldung = 'Dieses Gerät kann den Standort nicht bestimmen. Bitte auf die Karte setzen.'; return c.neuZeichnen(); }
    K.meldung = 'Standort wird bestimmt …'; c.neuZeichnen();
    navigator.geolocation.getCurrentPosition(async pos => {
      const { latitude: lat, longitude: lng, accuracy } = pos.coords;
      const weg = L.geoJSON(f.geometrie).getBounds().getCenter().distanceTo([lat, lng]);
      if (weg > 500 && !await frage(`Du bist ${zahl(weg / 1000)} km von der Fläche entfernt. Trotzdem als Standort der Kitzbox speichern?`, 'Speichern')) { K.meldung = ''; return c.neuZeichnen(); }
      speichereOrt(plan.id, lat, lng, Math.round(accuracy));
    }, () => {
      K.meldung = 'Standort nicht verfügbar. Bitte die Standortfreigabe erlauben oder auf die Karte setzen.'; c.neuZeichnen();
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  }
  async function teileOrt(f, o, taste) {
    const daten = { title: 'Kitzbox', text: `Kitzbox auf Fs. ${f.nummer} ${f.name}`, url: ortLink(o) };
    try {
      if (navigator.share) await navigator.share(daten);
      else { await navigator.clipboard.writeText(`${daten.text}: ${daten.url}`); taste.textContent = '✓'; taste.title = 'Link kopiert'; }
    } catch { /* abgebrochen */ }
  }
  function ortLinks(f, o) {
    const noch = o.wartet ? [el('span', {}, '⏳ wartet auf Übertragung')] : null;
    if (o.freigelassen_am) return [el('span', {}, `✓ freigelassen ${uhr(o.freigelassen_am)} Uhr · ${o.freigelassen_name || ''}`), knopf('Zurücknehmen', () => freilassen(o, false), 'klein')];
    const hin = el('a', { class: 'btn symbol hin', href: ortLink(o), target: '_blank', rel: 'noopener', 'aria-label': 'Hinfinden', title: 'Hinfinden' }, symbol(HIN));
    const teilen = el('button', { class: 'btn symbol', type: 'button', 'aria-label': 'Teilen', title: 'Teilen' }, symbol(TEILEN));
    teilen.addEventListener('click', () => teileOrt(f, o, teilen));
    const frei = el('button', { class: 'btn symbol', type: 'button', 'aria-label': 'Kitz freilassen', title: 'Kitz freilassen' }, symbol(FREI));
    frei.addEventListener('click', () => freilassen(o, true));
    return noch ? [hin, teilen, ...noch] : [hin, teilen, frei];
  }
  const genauigkeit = new Map();   // Standort → Meter, nur für gerade per GPS gesetzte
  async function ortZurueck(f, plan, o) {
    if (!await frage(`Standort von Box ${kitzboxNr(f, o)} zurücknehmen?`, 'Zurücknehmen')) return;
    if (o.id < 1e12) return aktion(() => api.mitBogen(f.bogen_id, () => api.loeschen('kitz_standorte', `id=eq.${o.id}`)));
    // Noch nicht übertragen: aus der Warteschlange nehmen
    warte.verwerfen(o.id - 1e12);
    K.orte.set(plan.id, (K.orte.get(plan.id) || []).filter(x => x !== o));
    c.neuZeichnen();
  }

  // Nur das Setzen: Navigieren, Teilen und Freilassen liegen an der Stecknadel; löschen heißt den Kitzfund zurücknehmen
  function ortKasten(p, f, plan) {
    const liste = K.orte.get(plan.id) || [];
    p.append(el('div', { class: 'acts zwei' },
      knopf('📍 Kitzbox: mein Standort', () => meinStandort(f, plan), liste.length ? '' : 'pri'),
      knopf('Auf Karte setzen', () => { K.setzOrt = plan.id; K.modus = false; K.zu = true; K.meldung = ''; c.neuZeichnen(); })));
    if (K.meldung) p.append(el('p', { class: 'meldung', role: 'status' }, K.meldung));
    // Je Box eine Zeile; ein schlechter Standort lässt sich zurücknehmen, ohne den Kitzfund anzutasten
    for (const o of liste) {
      const genau = genauigkeit.get(`${o.lat},${o.lng}`);
      const zeile = el('div', { class: 'boxstand' }, el('span', {}, `✓ Box ${kitzboxNr(f, o)} ${o.freigelassen_am ? 'freigelassen' : o.wartet ? 'wartet auf Übertragung' : 'gemerkt'}${genau ? ` · ±${genau} m` : ''}`));
      if (!o.freigelassen_am && (darfTeams(f) || o.gespeichert_von === api.meineId())) zeile.append(knopf('‹ zurücknehmen', () => ortZurueck(f, plan, o), 'zurueck'));
      p.append(zeile);
    }
  }

  // Speichern ohne Knopf: darf nicht verloren gehen, wenn gerade etwas anderes läuft
  async function sichern(fn) {
    K.meldung = '';
    try { await fn(); } catch (e) { K.meldung = e.message; }
    await laden();
    c.neuZeichnen();
  }

  function speichereTreff(ll) {
    const teamId = K.setzTreff;
    K.setzTreff = null; K.zu = false;
    return aktion(async () => { await teams.speichereTermin(teamId, { lat: ll.lat, lng: ll.lng }); K.meldung = 'Treffpunkt gespeichert.'; });
  }

  // Erst ab zwei Drohnenteams im Bogen wird zugeteilt und je Team gefärbt; sonst ist alles gelb
  const mehrereTeams = bogenId => c.teamsVon(bogenId).length > 1;
  const einplanen = f => api.aufrufen('einplanen', { p_datum: S.datum, p_feldstueck: f.id });
  const ausplanen = f => api.aufrufen('ausplanen', { p_datum: S.datum, p_feldstueck: f.id });

  /* ---------- Karte ---------- */
  function zeichneFeld(f, ebene) {
    const p = K.plan.get(f.id), team = p && mehrereTeams(f.bogen_id) && S.teams.find(t => t.id === p.team_id);
    const farbe = team ? team.farbe : p ? GELB : '#fff';
    const gewaehlt = K.sel === f.id;
    const stil = { color: gewaehlt ? '#14201a' : p ? farbe : '#fff', weight: gewaehlt ? 4 : 1.5, fillColor: farbe, fillOpacity: team ? 0.35 : p ? 0.55 : 0.3 };
    if (team) stil.weight = gewaehlt ? 4 : 2.5;
    if (p && p.abgesucht_am) Object.assign(stil, { fillOpacity: 0.8, color: gewaehlt ? '#14201a' : '#fff', weight: gewaehlt ? 4 : 2.5 });
    if (!imBogen(f) && !istPlaner()) stil.fillOpacity *= 0.5;   // fremder Bogen blass
    else if (!imBogen(f)) stil.fillOpacity *= 0.65;
    if (f.gesperrt) Object.assign(stil, { color: '#c92a2a', weight: gewaehlt ? 4 : 2.5, fillColor: '#fff', fillOpacity: 0.12 });
    if (K.zeige && f.landwirt_id === K.zeige) {
      Object.assign(stil, { color: gewaehlt ? '#14201a' : MARKE, weight: 5 });
      if (!p && !f.gesperrt) Object.assign(stil, { fillColor: MARKE, fillOpacity: 0.45 });
    }
    if (p && p.gemaeht_am) Object.assign(stil, { fillColor: STROH, fillOpacity: 0.82, color: gewaehlt ? '#14201a' : farbe, weight: gewaehlt ? 4 : 3.5 });
    if (p && p.wartet) Object.assign(stil, { color: '#14201a', weight: 3, dashArray: '4 5' });
    const flaeche = L.geoJSON(f.geometrie, { style: stil });
    flaeche.on('click', ev => {
      L.DomEvent.stopPropagation(ev);
      if (c.zeichner.aktiv()) return c.zeichner.punkt(ev.latlng);
      if (K.setzOrt) return speichereOrt(K.setzOrt, ev.latlng.lat, ev.latlng.lng);
      if (K.setzTreff) return speichereTreff(ev.latlng);
      if (K.modus && darfPlanen() && !f.gesperrt) return aktion(() => (K.plan.has(f.id) ? ausplanen(f) : einplanen(f)));
      if (K.unterwegs.has(`${S.datum}:${f.id}`)) return;   // wird gerade gespeichert
      // Markierter Landwirt: ein Tipp plant ein, erst der nächste öffnet das Menü
      if (K.zeige && f.landwirt_id === K.zeige && darfPlanen() && !f.gesperrt && !K.plan.has(f.id)) return sofortEinplanen(f);
      // Tipp auf eine Fläche öffnet „Mahd“; nur wer gerade unter „Flächen“ arbeitet, bleibt dort
      if (K.reiter !== 'flaechen' || (K.zu && window.matchMedia('(max-width:880px)').matches)) K.reiter = 'mahd';
      K.sel = f.id; K.meldung = ''; K.zu = false; c.neuZeichnen();
      // Handy: das untere Fenster verdeckt die Karte, daher die Fläche in den oberen Teil schieben
      if (window.matchMedia('(max-width:880px)').matches) {
        const k = c.karte(), pt = k.latLngToContainerPoint(flaeche.getBounds().getCenter()), h = k.getSize().y;
        if (pt.y > h * 0.3) k.panBy([0, pt.y - h * 0.2]);
      }
    });
    flaeche.addTo(ebene);
    // Blitz auf geplanten Flächen, mit und ohne Team, bis sie abgesucht sind (auch nicht mehr bei Kitzfund); beim Setzen eines Punkts stört er nicht
    const chance = p && !p.abgesucht_am && !kitzeAuf(f) && !p.gemaeht_am && !f.gesperrt && !K.setzOrt && !K.setzTreff && !c.zeichner.aktiv() && chanceVon(f);
    if (chance) {
      siegelZoom(c.karte());
      const icon = L.divIcon({ className: 'blitz', iconSize: [80, 44], iconAnchor: [40, 22], html: `<span>⚡${chance.prozent}\u00a0%</span>` });
      L.marker(flaeche.getBounds().getCenter(), { icon, interactive: false, keyboard: false }).addTo(ebene);
    }
    // Siegel: gemäht oder abgesucht; beim Kitzfund steht an der Stelle das K
    if (p && (p.gemaeht_am || p.abgesucht_am) && !kitzeAuf(f) && !f.gesperrt) {
      siegelZoom(c.karte());
      L.marker(flaeche.getBounds().getCenter(), { icon: siegelIcon(L, p.gemaeht_am ? 'gemaeht' : 'abgesucht', farbe), interactive: false, keyboard: false }).addTo(ebene);
    }
    if (kitzeAuf(f)) {
      const icon = tropfenIcon(L, 'K', ROT);
      L.marker(flaeche.getBounds().getCenter(), { icon, interactive: false, keyboard: false }).addTo(ebene);
    }
    orteAuf(f).forEach(o => {
      const icon = tropfenIcon(L, 'kitz', o.freigelassen_am ? GRUEN : ROT);
      const titel = `Kitzbox ${kitzboxNr(f, o)}`;
      const unten = window.matchMedia('(max-width:880px)').matches ? Math.round(window.innerHeight * 0.25) : 20;
      K.marker.set(o.id, L.marker([o.lat, o.lng], { icon, title: titel }))
      K.marker.get(o.id)
        .bindPopup(() => el('div', { class: 'ortpopup' }, el('b', {}, titel), el('span', {}, `${o.name}, ${uhr(o.erstellt_am)} Uhr`), el('div', { class: 'acts' }, ...ortLinks(f, o))),
          { minWidth: 190, autoPanPaddingTopLeft: [16, 16], autoPanPaddingBottomRight: [70, unten] })
        // Das untere Fenster einklappen, damit es das Kitzbox-Fenster nicht verdeckt (ohne neu zu zeichnen)
        .on('popupopen', () => { K.zu = true; document.querySelector('#panel').classList.add('zu'); })
        .addTo(ebene);
    });
  }

  function kartenklick(ev) {
    if (K.setzOrt && ev && ev.latlng) return speichereOrt(K.setzOrt, ev.latlng.lat, ev.latlng.lng);
    if (K.setzTreff && ev && ev.latlng) return speichereTreff(ev.latlng);
    // Tipp auf die Karte: Auswahl aufheben und das Bedienfeld einklappen (mehr Platz für die Karte)
    if (K.sel === null && K.zu) return;
    if (!K.modus) K.sel = null;
    K.zu = true; K.meldung = ''; c.neuZeichnen();
  }

  function legende(l) {
    const zeichen = (art, farbe) => { const i = el('i', { class: 'tlegende' }); i.innerHTML = tropfen(art, farbe, 16); return i; };
    const punkt = (farbe, text) => el('span', {}, el('i', { class: 'sw', style: `background:${farbe}` }), text);
    const stempel = (art, farbe) => { const i = el('i', { class: 'tlegende' }); i.innerHTML = siegel(art, farbe, 18); return i; };
    l.append(el('div', { class: 'gruppe' }, punkt('#fff', 'nicht geplant'), punkt(GELB, c.boegenMitTeams() ? 'Mahd geplant, noch kein Team' : 'Mahd geplant'),
      el('span', {}, stempel('abgesucht', '#1f4fa3'), 'Haken = abgesucht, mähbar'),
      el('span', {}, stempel('gemaeht', '#1f4fa3'), 'Doppelhaken, strohfarben = gemäht'),
      el('span', {}, el('i', { class: 'sw sperrzeichen' }), 'roter Rand = gesperrt, wird nicht gemäht'),
      el('span', {}, el('b', { class: 'blitzzeichen' }, '⚡'), 'Kitzfund wahrscheinlich: über 30 % bei Absuchen im Umkreis'), el('span', {}, zeichen('K'), 'Kitz gefunden'), el('span', {}, zeichen('kitz'), 'Kitzbox'), el('span', {}, zeichen('kitz', GRUEN), 'freigelassen')));
  }

  /* ---------- Seitenleiste ---------- */
  const knopf = (text, fn, klasse = '') => {
    const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text);
    if (K.laeuft) b.disabled = true;
    b.addEventListener('click', fn);
    return b;
  };

  /* ---------- Die drei Bereiche des Fensters ---------- */
  const darfFlaechen = () => (istPlaner() && !(rolle() && rolle().helfer && !admin())) || c.flaechen.darf();
  const reiter = () => {
    let k = K.reiter;
    if (!k) k = !S.feldstuecke.length && c.flaechen.darf() ? 'flaechen' : !admin() && rolle() && rolle().helfer ? 'teams' : 'mahd';
    return k === 'flaechen' && !darfFlaechen() ? 'mahd' : k;
  };
  // Antippen zeigt immer die Übersicht des Bereichs, auch wenn gerade eine Fläche gewählt ist
  function waehle(k) {
    K.reiter = k; K.sel = null; K.zu = false; K.modus = false; K.setzOrt = null; K.setzTreff = null; K.meldung = '';
    if (k === 'flaechen') K.zeige = K.landwirt = null;   // hier soll ein Tipp nicht einplanen
    c.neuZeichnen();
  }
  function reiterLeiste() {
    const aktiv = reiter();
    return el('div', { class: 'reiter kreiter', role: 'group', 'aria-label': 'Bereich' },
      ...[['mahd', 'Mahd'], ['teams', 'Teams'], ['flaechen', 'Flächen']].filter(([k]) => k !== 'flaechen' || darfFlaechen()).map(([k, name]) => {
        const b = knopf('', () => waehle(k));
        b.innerHTML = `<svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LEISTE[k]}</svg><span>${name}</span>`;
        b.dataset.k = k;
        b.disabled = false; b.setAttribute('aria-pressed', String(k === aktiv));
        return b;
      }));
  }

  function zeichnePanel(p) {
    // Kein Balken zum Öffnen: ein Reiter öffnet den Bereich, ein Tipp auf die Karte schließt ihn
    p.classList.toggle('zu', K.zu);
    p.classList.toggle('feld', S.feldstuecke.some(x => x.id === K.sel));
    // Die Leiste schwebt unten über der Karte, nicht im Fenster
    const unterleiste = document.querySelector('#kleiste');
    if (unterleiste) unterleiste.replaceChildren(reiterLeiste());
    else p.append(reiterLeiste());
    const tab = reiter();
    // Gelber Kartenrand: der nächste Tipp setzt den Treffpunkt
    document.querySelector('.kartenbox').classList.toggle('setzen', !!K.setzTreff);

    const geplant = S.feldstuecke.filter(f => K.plan.has(f.id));
    const ohneTeam = geplant.filter(f => mehrereTeams(f.bogen_id) && !K.plan.get(f.id).team_id).length;
    // Der Planungsmodus steht in der Leiste, die auch am Handy bei zugeklapptem Fenster sichtbar bleibt
    const leiste = el('div', { class: 'leiste zeile' + (K.modus || K.setzOrt ? ' planmodus' : '') });
    const hinweisText = K.setzOrt ? 'Tippe auf die Karte, wo die Kitzbox liegt'
      : K.modus ? 'Planungsmodus: Fläche antippen plant sie ein oder aus'
      : tab !== 'teams' || (teams.vorhanden() && !c.boegenMitTeams()) ? '' : geplant.length
        ? `${geplant.length} Fläche${geplant.length > 1 ? 'n' : ''} geplant · ${zahl(geplant.reduce((s, f) => s + Number(f.ha), 0))} ha${ohneTeam ? ` · ${ohneTeam} ohne Team` : ''}`
        : 'Noch keine Fläche geplant';
    if (hinweisText) leiste.append(el('b', {}, hinweisText));
    if (K.setzOrt) {
      const zu = knopf('✕', () => { K.setzOrt = null; K.zu = false; c.neuZeichnen(); }, 'zux abbruch');
      zu.title = 'Abbrechen'; zu.setAttribute('aria-label', 'Abbrechen');
      leiste.append(zu);
    }
    const markiert = K.zeige && S.landwirte.find(l => l.id === K.zeige);
    if (markiert) {
      const weg = knopf('✕', () => { K.zeige = K.landwirt = null; c.neuZeichnen(); }, 'zux');
      weg.setAttribute('aria-label', 'Markierung aufheben');
      leiste.append(el('div', { class: 'marke' }, el('i', { class: 'sw', style: `background:${MARKE}` }), el('span', {}, darfPlanen() && !K.modus ? `${markiert.name} · antippen plant ein` : markiert.name), weg));
    }
    // In der Leiste, damit der Hinweis auch bei zugeklapptem Fenster zu sehen ist
    const offen = warte.offen().length;
    if (offen) leiste.append(el('p', { class: 'wartet', role: 'status' }, `⏳ ${offen} Markierung${offen > 1 ? 'en warten' : ' wartet'} auf Übertragung`));
    if (leiste.children.length) p.append(leiste);
    const abgelehnt = warte.fehler();
    if (abgelehnt.length) p.append(el('div', { class: 'meldung', role: 'alert' }, el('b', {}, 'Nicht übertragen:'), ...abgelehnt.map(x => el('div', {}, x.text)),
      knopf('Verstanden', () => { warte.fehlerGelesen(); c.neuZeichnen(); }, 'klein')));
    const f = S.feldstuecke.find(x => x.id === K.sel);
    // Beim Kitzfund steht die Meldung unter den Kitzbox-Knöpfen
    const beiBox = f && tab !== 'flaechen' && kitzeAuf(f) && imBogen(f) && !(K.plan.get(f.id) || {}).gemaeht_am;
    if (K.meldung && !beiBox) p.append(el('p', { class: 'meldung', role: 'status' }, K.meldung));
    if (f) return tab === 'flaechen' ? verwalten(p, f) : detail(p, f);

    // Ohne gewählte Fläche: die Übersicht des Bereichs
    const unten = el('div', { class: 'planblock' + (tab === 'flaechen' ? ' flaechentab' : '') });
    p.append(unten);
    if (tab === 'teams') {
      if (K.modus || K.setzOrt) return;
      let fuesse = [];
      if (teams.vorhanden()) fuesse = teams.zeichne(unten, { knopf, aktion, sichern, geplant, plan: K.plan, treffpunktWaehlen, setzTeam: K.setzTreff });
      else teamUebersicht(unten);
      unten.append(...fuesse);
      if (!unten.children.length) unten.append(el('p', { class: 'leer' }, 'Für dich ist hier kein Team eingerichtet.'));
    } else if (tab === 'flaechen') {
      if (S.feldstuecke.length) unten.append(el('p', { class: 'leer' }, 'Tippe auf eine Fläche, um sie zu sperren, zu lösen oder zu übertragen.'));
    } else {
      if (darfPlanen() && S.feldstuecke.length) planen(unten);
      else if (istPlaner() && S.datum < c.heute()) unten.append(el('p', { class: 'leer' }, 'Vergangene Mähtage lassen sich nicht mehr ändern.'));
      if (K.modus) return;
      // Handy: Tagesübersicht und Nachrichten sind eine eigene Seite, nicht ein zweites Fenster hinter diesem
      if (!K.setzOrt) unten.append(knopf('Nachrichten', () => { document.body.classList.add('bericht'); document.querySelector('#rollbereich').scrollTop = 0; }, 'nurhandy sprechtext'));
      if (!K.setzOrt) boxenTabelle(unten);
      meldungen(unten);
      const uebersicht = !K.setzOrt ? c.uebersicht() : null;
      if (uebersicht) {
        const d = el('details', { class: 'mehr' }, el('summary', {}, 'Tagesübersicht'), uebersicht);
        d.open = !!K.uebersichtOffen;
        d.addEventListener('toggle', () => { if (d.isConnected) K.uebersichtOffen = d.open; });
        unten.append(d);
      }
    }
  }

  // Alle Kitzboxen des Mähtags: rot = Kitz noch in der Box, grün = freigelassen. Antippen zeigt sie auf der Karte.
  function boxenTabelle(p) {
    const liste = S.feldstuecke.filter(imBogen).flatMap(f => orteAuf(f).map(o => ({ f, o, nr: kitzboxNr(f, o) })))
      .sort((a, b) => a.o.erstellt_am.localeCompare(b.o.erstellt_am) || a.o.id - b.o.id);
    const einstellen = erinnerungWahl();
    if (!liste.length && !einstellen) return;
    const offen = liste.filter(x => !x.o.freigelassen_am).length;
    const zeilen = liste.map(({ f, o, nr }) => {
      const stunden = stundenFuer(f.bogen_id);
      const frei = !!o.freigelassen_am, lange = !frei && Date.now() - new Date(o.erstellt_am) > stunden * 3600000;
      const b = el('button', { class: 'boxzeile' + (lange ? ' lange' : ''), type: 'button' },
        el('i', { class: 'boxpunkt', style: `background:${frei ? GRUEN : ROT}` }),
        el('b', {}, `Box ${nr}`), el('span', {}, `Fs. ${f.nummer} ${f.name}`),
        el('small', {}, o.wartet ? '⏳ wartet' : frei ? `frei ${uhr(o.freigelassen_am)}` : `${lange ? `über ${stunden} h · ` : ''}seit ${uhr(o.erstellt_am)}`));
      b.addEventListener('click', () => {
        K.zu = true; c.neuZeichnen();
        const m = K.marker.get(o.id);
        if (!m) return;
        c.karte().setView(m.getLatLng(), Math.max(c.karte().getZoom(), 16));
        m.openPopup();
      });
      return b;
    });
    // Ein Kasten wie die Tagesübersicht; offen, solange noch ein Kitz in einer Box ist, sonst wie zuletzt gewählt
    const titel = !liste.length ? 'Kitzboxen' : offen ? `Kitzboxen · ${offen} noch belegt` : 'Kitzboxen · alle freigelassen';
    const d = el('details', { class: 'mehr' }, el('summary', {}, titel), el('div', { class: 'boxliste' }, ...zeilen, ...(einstellen || [])));
    d.open = K.boxenOffen ?? offen > 0;
    d.addEventListener('toggle', () => { if (d.isConnected && d.open !== (K.boxenOffen ?? offen > 0)) K.boxenOffen = d.open; });
    p.append(d);
  }

  // Nach wie vielen Stunden die Planer erinnert werden, stellt jeder Revierbogen selbst ein (ohne SQL 62 fest 5)
  const stundenFuer = bogenId => (S.boegen.find(b => b.id === bogenId) || {}).kitzbox_stunden || 5;
  function erinnerungWahl() {
    if (!istPlaner() || (!admin() && rolle() && rolle().helfer)) return null;
    const boegen = S.boegen.filter(b => b.kitzbox_stunden && (admin() || !!rolleIn(b.id)));
    if (!boegen.length) return null;
    return boegen.map(b => {
      const wahl = el('select', { 'aria-label': 'Erinnerung bei belegter Kitzbox' },
        ...[1, 2, 3, 4, 5].map(n => el('option', { value: n }, `nach ${n} Stunde${n > 1 ? 'n' : ''}`)));
      wahl.value = b.kitzbox_stunden;
      wahl.addEventListener('change', () => sichern(async () => {
        await api.mitBogen(b.id, () => api.aufrufen('kitzbox_zeit_setzen', { p_bogen: b.id, p_stunden: Number(wahl.value) }));
        await c.ladeRevier();
      }));
      return el('label', { class: 'boxzeit' }, el('span', {}, boegen.length > 1 ? `Erinnerung ${b.name}` : 'Erinnerung, wenn noch belegt'), wahl);
    });
  }

  // Tage, an denen Landwirte Flächen gemeldet haben, die noch kein Team haben: antippen wechselt den Mähtag
  function meldungen(p) {
    if (!istPlaner() || !K.gemeldet.length) return;
    const tage = new Map();
    for (const z of K.gemeldet) tage.set(z.datum, (tage.get(z.datum) || 0) + 1);
    const liste = el('div', { class: 'acts' });
    for (const [datum, n] of tage) {
      const [, m, t] = datum.split('-');
      liste.append(knopf(`${t}.${m}. · ${n} Fläche${n > 1 ? 'n' : ''}`, () => c.datumSetzen(datum), 'klein'));
    }
    p.append(el('div', { class: 'gemeldet' }, el('b', {}, 'Von Landwirten gemeldet'), liste));
  }

  // Je Team: wie viel ist für den Mähtag zugeteilt (nur Teams des eigenen Bogens, der Admin sieht alle)
  function teamUebersicht(p) {
    const teams = S.teams.filter(t => admin() || !!rolleIn(t.bogen_id));
    if (!teams.length) return;
    const liste = el('div', { class: 'teamliste' });
    for (const t of teams) {
      const seine = S.feldstuecke.filter(f => K.plan.has(f.id) && K.plan.get(f.id).team_id === t.id);
      const fertig = seine.filter(f => K.plan.get(f.id).abgesucht_am);
      liste.append(el('div', { class: 'teamzeile' }, el('i', { class: 'sw', style: `background:${t.farbe}` }), el('b', {}, t.name),
        el('span', {}, seine.length
          ? `${seine.length} Fläche${seine.length > 1 ? 'n' : ''} · ${zahl(seine.reduce((s, f) => s + Number(f.ha), 0))} ha${fertig.length ? ` · ${fertig.length} abgesucht` : ''}`
          : 'nichts zugeteilt')));
    }
    p.append(liste);
  }

  function treffpunktWaehlen(teamId) {
    K.setzTreff = K.setzTreff === teamId ? null : teamId;
    K.setzOrt = null; K.modus = false; K.zu = !!K.setzTreff; K.meldung = ''; c.neuZeichnen();
  }

  // Das Flächenfenster führt Schritt für Schritt: einplanen → Team → absuchen → gemäht.
  // Sichtbar sind nur der nächste Schritt und oben klein der Weg einen Schritt zurück.
  function detail(p, f) {
    const plan = K.plan.get(f.id), mehrere = mehrereTeams(f.bogen_id), team = plan && mehrere && S.teams.find(t => t.id === plan.team_id);
    const landwirt = S.landwirte.find(l => l.id === f.landwirt_id);
    const kitze = kitzeAuf(f);
    const gemaeht = plan && plan.gemaeht_am;
    const zu = knopf('✕', () => { K.sel = null; c.neuZeichnen(); }, 'zux');
    zu.setAttribute('aria-label', 'Fläche schließen');
    const stand = f.gesperrt ? `Gesperrt${f.sperrgrund ? ': ' + f.sperrgrund : ''}` : !plan ? 'Nicht geplant'
      : gemaeht ? `Gemäht ${uhr(gemaeht)} Uhr${orteAuf(f).some(o => !o.freigelassen_am) ? ' – Kitze freilassen' : ''}`
      : kitze ? `Kitz gefunden (${kitze}) – zuerst mähen` : plan.abgesucht_am ? 'Abgesucht, mähbar' : team ? `${team.name} sucht` : mehrere ? 'Geplant, noch kein Team' : 'Geplant';
    // Oben das Handeln (Schritt zurück bzw. erster Schritt neben dem ✕), die Angaben zur Fläche ganz unten
    const oben = el('div', { class: 'kopfleiste' }, zu);
    p.append(oben);
    // Amtliche Drohnen-Flugkarte (dipul) klein oben neben dem ✕; die Adresse erwartet erst Länge, dann Breite
    const mitte = window.L.geoJSON(f.geometrie).getBounds().getCenter();
    oben.insertBefore(el('a', { class: 'btn klein flugkarte', target: '_blank', rel: 'noopener',
      href: `https://maptool-dipul.dfs.de/geozones@${mitte.lng.toFixed(5)},${mitte.lat.toFixed(5)}?zoom=15` }, 'Flugkarte'), zu);
    const zurueck = (text, fn) => oben.prepend(knopf(`‹ ${text}`, fn, 'zurueck'));
    const haupt = (...knoepfe) => p.append(el('div', { class: 'acts schritt' }, ...knoepfe));
    const mt = meinTeam(f);
    const uebernimmt = klasse => knopf(`${c.teamName(mt)} übernimmt`, () => markieren(f, plan, 'uebernehmen', mt, 'übernehmen'), klasse);
    const teamsHier = c.teamsVon(f.bogen_id);

    if (f.gesperrt) { /* gesperrte Flächen haben keine Schritte */ }
    else if (!plan) {
      if (darfPlanen()) oben.prepend(knopf('Für diesen Tag einplanen', () => aktion(() => einplanen(f)), 'pri'));
    } else if (gemaeht) {
      if (imBogen(f)) {
        if (S.datum <= c.heute()) zurueck('„Gemäht“ zurücknehmen', () => markieren(f, plan, 'gemaeht', false, '„gemäht“ zurücknehmen'));
      }
    } else if (plan.abgesucht_am || kitze) {
      if (imBogen(f)) {
        if (darfZurueck(f, plan)) {
          if (kitze) zurueck('Kitzfund zurücknehmen', async () => {
            if (orteAuf(f).length && !await frage('Die Kitzbox-Standorte dieser Fläche werden mit gelöscht.', 'Zurücknehmen')) return;
            markieren(f, plan, 'kitz', 0, 'Kitzfund zurücknehmen');
          });
          else zurueck('Absuche zurücknehmen', () => markieren(f, plan, 'abgesucht', false, 'Absuche zurücknehmen'));
        }
        if (kitze) { ortKasten(p, f, plan); anzahl(p, f, plan, kitze); }
        maeh(p, f, plan);
      }
    } else if (!team && mehrere && (darfTeams(f) || mt)) {
      if (darfPlanen()) zurueck('Aus Planung nehmen', () => aktion(() => ausplanen(f)));
      if (darfTeams(f)) {
        p.append(el('p', { class: 'frage' }, 'Welches Team sucht?'));
        haupt(...teamsHier.map(t => {
          const b = knopf(t.name, () => aktion(() => api.aufrufen('team_zuteilen', { p_plan: plan.id, p_team: t.id })), 'teamknopf');
          b.style.borderColor = t.farbe; b.style.background = t.farbe + '33';
          return b;
        }));
      } else haupt(uebernimmt('pri'));
    } else {
      if (team && darfTeams(f)) zurueck('Team entfernen', () => aktion(() => api.aufrufen('team_zuteilen', { p_plan: plan.id, p_team: null })));
      else if (darfPlanen()) zurueck('Aus Planung nehmen', () => aktion(() => ausplanen(f)));
      if (imBogen(f)) {
        if (mt && mehrere && plan.team_id !== mt) haupt(uebernimmt(''));
        haupt(knopf('Abgesucht – mähbar', () => markieren(f, plan, 'abgesucht', true, 'abgesucht'), 'pri'),
          knopf('Kitz gefunden', () => markieren(f, plan, 'kitz', 1, 'Kitzfund'), 'warn'));
      }
    }

    // „Alle …“ braucht es nur beim Einplanen, nicht mehr ab Absuche oder Kitzfund
    const beimPlanen = !plan || !(plan.abgesucht_am || kitze || gemaeht);
    const mitAlle = beimPlanen && darfPlanen() && landwirt && S.feldstuecke.filter(x => x.landwirt_id === f.landwirt_id).length > 1;
    if (mitAlle) {
      if (!plan) p.append(el('p', { class: 'bewirtschafter' }, landwirt.name));
      p.append(alleKnoepfe(f.landwirt_id));
    }
    const wer = plan && K.wer.get(plan.id);
    const info = el('div', { class: 'flaecheinfo' }, el('h3', {}, `Fs. ${f.nummer} ${f.name}`),
      el('p', { class: 'kurzinfo' }, mitAlle && !plan ? `${zahl(f.ha)} ha` : `${landwirt ? landwirt.name : '–'} · ${zahl(f.ha)} ha`), el('p', { class: 'status' }, stand));
    if (wer) info.append(el('p', { class: 'kurzinfo' }, eingeplantText(wer, S.datum) + (plan.vom_landwirt ? ' · vom Landwirt gemeldet' : '')));
    else if (plan && plan.vom_landwirt) info.append(el('p', { class: 'kurzinfo' }, 'Vom Landwirt gemeldet'));
    if (plan && plan.wartet) p.append(el('p', { class: 'wartet' }, '⏳ wartet auf Übertragung'));
    p.append(info);
    queueMicrotask(() => verstecke(p, info));
  }

  // Handy: Angaben ohne Knöpfe liegen unter dem Rand und kommen erst beim Hochschieben
  function verstecke(p, info) {
    if (!info.isConnected || !window.matchMedia('(max-width:880px)').matches) return;
    if (info.offsetTop) p.style.maxHeight = `min(62dvh, ${info.offsetTop + parseFloat(getComputedStyle(p).paddingBottom)}px)`;
    // Was sonst hinter der schwebenden Leiste durchschimmert, erst beim Schieben zeigen
    const zeigen = () => info.classList.toggle('verdeckt', p.scrollTop < 5);
    p.onscroll = () => info.isConnected && zeigen();
    // Eine neu gewählte Fläche beginnt wieder oben bei den Knöpfen
    if (p.dataset.feld !== String(K.sel)) { p.dataset.feld = String(K.sel); p.scrollTop = 0; }
    zeigen();
  }

  // Gemäht: tippt an, wer es weiß (Planer nach dem Anruf des Landwirts). Planer und Suchteam bekommen nur
  // Bescheid, wenn noch eine Kitzbox zu leeren ist.
  function maeh(p, f, plan) {
    if (S.datum > c.heute()) return p.append(el('p', { class: 'leer' }, '„Gemäht“ geht ab dem Mähtag.'));
    p.append(el('div', { class: 'acts schritt' }, knopf('Gemäht', async () => {
      const bescheid = orteAuf(f).some(o => !o.freigelassen_am) ? ' Planer und Suchteam bekommen eine Nachricht.' : '';
      if (await frage(`Fs. ${f.nummer} ${f.name} ist gemäht?${bescheid}`, 'Gemäht')) markieren(f, plan, 'gemaeht', true, 'gemäht');
    }, 'pri')));
  }

  // Bereich „Flächen“: alles, was die Fläche selbst betrifft
  function verwalten(p, f) {
    const landwirt = S.landwirte.find(l => l.id === f.landwirt_id);
    const zu = knopf('✕', () => { K.sel = null; c.neuZeichnen(); }, 'zux');
    zu.setAttribute('aria-label', 'Fläche schließen');
    p.append(el('div', { class: 'detailkopf' }, el('div', {}, el('h3', {}, `Fs. ${f.nummer} ${f.name}`),
      el('p', { class: 'status' + (f.gesperrt ? '' : ' leerzeile') }, f.gesperrt ? `Gesperrt${f.sperrgrund ? ': ' + f.sperrgrund : ''}` : '')), zu));
    const kopfzeile = p.lastChild;
    p.append(el('p', { class: 'kurzinfo' }, `${landwirt ? landwirt.name : '–'} · ${zahl(f.ha)} ha`));
    if (!darfTeams(f) && !c.flaechen.darf(f)) return p.append(el('p', { class: 'leer' }, 'Diese Fläche kannst du nicht ändern.'));
    sperre(p, f);
    if (!c.flaechen.darf(f)) return;
    const wechsel = c.flaechen.landwirtWahl(f.landwirt_id, true);
    p.append(el('div', { class: 'tool' }, el('b', {}, 'Bewirtschafter wechseln zu'), wechsel.node));
    const speichern = knopf('Speichern', () => aktion(async () => { await c.flaechen.zuordnen([f], await wechsel.wert()); K.meldung = 'Fläche übertragen.'; }), 'speichern');
    speichern.title = 'Bewirtschafter speichern';
    kopfzeile.insertBefore(speichern, zu);
    const acts = el('div', { class: 'acts zwei' });
    if (c.flaechen.aenderbar(f)) acts.append(knopf('Fläche ändern', () => c.flaechen.aendern(f), 'aendern'));
    // Entfernen nur bei selbst gezeichneten Flächen (iBALIS-Flächen gehören zum Betrieb und werden nur gelöst)
    if (c.flaechen.aenderbar(f)) acts.append(knopf('Fläche entfernen', () => aktion(async () => { if (await c.flaechen.entfernen(f)) K.sel = null; }), 'loeschen'));
    if (acts.children.length) p.append(acts);
  }

  // Dauerhaft sperren (Acker, Programme mit Mahd erst nach Juni ...) und vom Bewirtschafter lösen
  function sperre(p, f) {
    const setzen = (an, grund) => aktion(async () => {
      await api.aufrufen('flaeche_sperren', { p_feldstueck: f.id, p_gesperrt: an, p_grund: grund || null });
      await c.ladeRevier();
    });
    const landwirt = c.flaechen.darf(f) && S.landwirte.find(l => l.id === f.landwirt_id);
    const block = el('div', { class: 'tool knopfzeilen' });
    if (darfTeams(f)) {
      if (f.gesperrt) block.append(knopf('Sperre\naufheben', () => setzen(false), 'pri'), el('span'));
      else {
        const grund = el('textarea', { rows: 2, maxlength: 80, placeholder: 'z. B. Acker oder Mahd erst im Juli', 'aria-label': 'Grund der Sperre' });
        block.append(knopf('Fläche\nsperren', () => setzen(true, grund.value)), grund);
      }
    }
    if (landwirt) block.append(knopf('Fläche\nlösen', async () => {
      if (!await frage(`Fs. ${f.nummer} ${f.name} von ${landwirt.name} lösen? Die Fläche bleibt im Revier.`, 'Lösen')) return;
      aktion(async () => { await c.flaechen.zuordnen([f], null); K.meldung = 'Vom Bewirtschafter gelöst.'; });
    }), el('span', { class: 'leer' }, 'kein Bewirtschafter bekannt'));
    if (block.children.length) p.append(block);
  }

  function anzahl(p, f, plan, kitze) {
    const setzeKitze = n => markieren(f, plan, 'kitz', n, 'Kitzfund');
    const weniger = knopf('−', () => setzeKitze(kitze - 1), 'icon'), mehr = knopf('+', () => setzeKitze(kitze + 1), 'icon');
    weniger.setAttribute('aria-label', 'Ein Kitz weniger'); mehr.setAttribute('aria-label', 'Ein Kitz mehr');
    if (kitze <= 1) weniger.disabled = true;
    if (kitze >= 9) mehr.disabled = true;
    p.append(el('div', { class: 'zeile anzahl' }, el('b', {}, 'Anzahl Kitze:'), weniger, el('b', {}, String(kitze)), mehr));
  }

  // Flächen eines Landwirts farbig hervorheben, die Karte darauf ausrichten und am Handy das Fenster einklappen
  function markiere(id) {
    K.landwirt = K.zeige = id; K.sel = null; K.zu = true; c.neuZeichnen();
    const seine = S.feldstuecke.filter(f => f.landwirt_id === id);
    if (seine.length) c.karte().fitBounds(L.featureGroup(seine.map(f => L.geoJSON(f.geometrie))).getBounds(), { padding: [50, 50], maxZoom: 16 });
  }

  // Alle Flächen eines Landwirts für den Mähtag einplanen oder herausnehmen (gesperrte bleiben außen vor)
  function alleKnoepfe(landwirtId) {
    const alle = an => aktion(async () => {
      const liste = S.feldstuecke.filter(f => f.landwirt_id === landwirtId && !f.gesperrt && K.plan.has(f.id) !== an);
      let fehler = 0;
      for (const f of liste) { try { await (an ? einplanen(f) : ausplanen(f)); } catch (e) { if (e.offline) throw e; fehler++; } }
      if (fehler) throw new Error(`${fehler} Fläche(n) konnten nicht geändert werden (z. B. im anderen Bogen schon abgesucht).`);
    });
    return el('div', { class: 'acts zwei' }, knopf('Alle einplanen', () => alle(true)), knopf('Alle herausnehmen', () => alle(false)));
  }

  function planen(p) {
    const tool = el('div', { class: 'tool' });

    const mitFlaechen = S.landwirte.filter(l => S.feldstuecke.some(f => f.landwirt_id === l.id));
    if (mitFlaechen.length) {
      // Ohne Suche ist kein Landwirt gewählt
      const gewaehlt = mitFlaechen.find(l => l.id === K.landwirt);
      // Suchfeld: wenige Buchstaben tippen, ein Tipp wählt den Landwirt
      const suche = el('input', { type: 'search', placeholder: gewaehlt ? `Landwirt suchen (gewählt: ${gewaehlt.name})` : 'Landwirt suchen', 'aria-label': 'Landwirt suchen', autocomplete: 'off', enterkeyhint: 'search' });
      const treffer = el('div', { class: 'treffer' });
      const norm = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const zeige = () => {
        treffer.replaceChildren();
        const q = norm(suche.value.trim());
        if (!q) return;
        const liste = mitFlaechen.filter(l => norm(l.name).includes(q)).slice(0, 6);
        if (!liste.length) treffer.append(el('p', { class: 'leer' }, 'Kein Landwirt gefunden.'));
        for (const l of liste) {
          const b = el('button', { class: 'btn', type: 'button' }, l.name);
          b.addEventListener('click', () => markiere(l.id));
          treffer.append(b);
        }
      };
      suche.addEventListener('input', zeige);
      tool.append(suche, treffer);
      if (gewaehlt) {
        const anzahl = S.feldstuecke.filter(f => f.landwirt_id === gewaehlt.id && !f.gesperrt).length;
        tool.append(el('p', { class: 'kurzinfo' }, `${gewaehlt.name} · ${anzahl} Fläche${anzahl === 1 ? '' : 'n'}`));
        tool.append(alleKnoepfe(gewaehlt.id));
      }
    }
    p.append(tool);
  }

  // Aufruf über den Einladungslink: Anmeldung sofort sichtbar
  const oeffne = (bereich = 'teams') => { K.sel = null; K.zu = false; K.reiter = bereich; };
  // Bogen der angetippten Fläche: für ihn gelten dann die Rechte
  const gewaehlterBogen = () => (S.feldstuecke.find(f => f.id === K.sel) || {}).bogen_id || null;
  return { gewaehlterBogen, oeffne, reiter, wartend: () => warte.offen().length, zeichneTreffpunkte: ebene => teams.zeichneTreffpunkte(ebene, () => { K.zu = true; document.querySelector('#panel').classList.add('zu'); }), laden, kitzeAuf, orteAuf, plan: () => K.plan, gewaehlt: () => K.sel, zeichneFeld, zeichnePanel, legende, kartenklick, zuruecksetzen: () => { K.sel = null; K.modus = false; K.meldung = ''; K.stand = ''; K.plan = new Map(); K.kitze = new Map(); K.orte = new Map(); K.setzOrt = null; K.setzTreff = null; K.gemeldet = []; K.zeige = K.landwirt = null; K.reiter = null; } };
}
