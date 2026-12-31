// HegePilot – Ansicht „Jagd“: Einrichtungen auf der Karte, Belegung, Abschussmeldung, Änderungsanträge, Strecke.
// Alle Rechte setzt die Datenbank durch; die Oberfläche blendet nur aus, was ohnehin nicht erlaubt wäre.
import { jagdjahrBeginn, schnellwahl } from './zeitraum.js';
import { alterPflicht, gewichtPflicht, fotoPflicht as foto } from './pflicht.js';
import { nadel, ringeSichtbar, entfernungsringe, zugfahne } from './hochsitz.js';
import { sitzblick } from './sitzblick.js';
import { xlsx, herunterladen } from './export.js';
import { regenAn, regenAus, regenKnopf } from './regen.js';
import { messenAn, messenAus, messKnopf } from './messen.js';
import { vorgabeJahr } from './statistik.js';
const AUGE = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
import { rotfilter, rotAus, rotKnopf } from './rotfilter.js';
import { zugWind, planWind, kmh, richtung } from './wind.js';
import * as astro from './astro.js';
import * as windfahne from './windfahne.js';
import * as jagduhr from './jagduhr.js';
import * as api from './api.js';
import { fotoSpeichern, fotoZeigen, verkleinere } from './fotos.js';
import { geraeteAblage, erzeugeAbschussWarte } from './abschusswarte.js';
import { planInhalt, waehlePlan, planStand, zeilenName, zahlText, jahrText, zeitraumText as planZeitraum } from './abschussplan.js';
import { hinLink, symbol, NADEL } from './teams.js';
import { ausgang } from './push.js';
import { frage, hinweis, kartenhinweis, bogenTitel, vorgabeBogen, merkeBogen } from './dialog.js';
import { ARBEIT } from './zeichen.js';
import { SCHALEN, ALLE, WILDARTEN, FEDERWILD, istSchalen, geschlechtVon, istTrophaee, jugendAlter, haeufige, suche, klasseVorschlag, stueck, abschussText } from './wildarten.js';
export { WILDARTEN };
/* Zeichen des Fallwild-Knopfs: Rehfährte mit Kreuz */
const FAEHRTE = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + '<path d="M9.6 8C6 10.6 3.6 16.4 5.4 19.6C7 22 9.6 20.6 9.8 17Z"/><path d="M11.8 8C15.4 10.6 17.8 16.4 16 19.6C14.4 22 11.8 20.6 11.6 17Z"/>'
  + '<path d="M19 2.5v8M16.2 5h5.6" fill="none" stroke="#f4c430" stroke-width="2.2"/></svg>';

// Standardarten; je Revier stehen sie in der Datenbank (Admin kann ergänzen). Kategorie „ansitz“ = belegbar.
const STANDARD_ARTEN = [
  { name: 'Hochsitz', kurz: 'H', kategorie: 'ansitz' }, { name: 'Kanzel', kurz: 'K', kategorie: 'ansitz' },
  { name: 'Leiter', kurz: 'L', kategorie: 'ansitz' }, { name: 'Mobile Einrichtung', kurz: 'M', kategorie: 'ansitz' },
  { name: 'Fütterung', kurz: 'FÜ', kategorie: 'sonstiges' }, { name: 'Kirrung', kurz: 'KI', kategorie: 'sonstiges' },
  { name: 'Leckstein', kurz: 'LS', kategorie: 'sonstiges' },
  { name: 'Drückjagdbock', kurz: 'DB', kategorie: 'ansitz' }, { name: 'Ansitzschirm', kurz: 'AS', kategorie: 'ansitz' },
  { name: 'Erdsitz', kurz: 'ES', kategorie: 'ansitz' }, { name: 'Futterautomat', kurz: 'FA', kategorie: 'sonstiges' },
  { name: 'Heuraufe', kurz: 'HR', kategorie: 'sonstiges' }, { name: 'Wildacker', kurz: 'WA', kategorie: 'sonstiges' },
  { name: 'Suhle', kurz: 'SU', kategorie: 'sonstiges' }, { name: 'Falle', kurz: 'FL', kategorie: 'sonstiges' },
  { name: 'Wildkamera', kurz: 'WK', kategorie: 'sonstiges' }, { name: 'Jagdhütte', kurz: 'JH', kategorie: 'sonstiges' },
];
const FILTER_KEY = 'hegewerk.jagdfilter';
function filterLaden() {
  try { return { ansitz: true, sonst: true, ...JSON.parse(localStorage.getItem(FILTER_KEY) || '{}') }; } catch { return { ansitz: true, sonst: true }; }
}
const FARBE = { frei: '#2f9e44', belegt: '#e03131', ich: '#f08c00', futter: '#8d6e63' };
const ANSITZ = { morgen: 'morgens', abend: 'abends' };

const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const zahl = (v, d = 0) => Number(v).toLocaleString('de-DE', { maximumFractionDigits: d });
const tagPlus = (s, n) => {
  const [a, b, d] = s.split('-').map(Number), x = new Date(a, b - 1, d + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const datumKurz = s => {
  const [a, b, d] = s.split('-').map(Number);
  return new Date(a, b - 1, d).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
};

// Liegt der Punkt in einem GeoJSON-Polygon? (für „in welchem Bogen liegt die neue Einrichtung“)
function imPolygon(lng, lat, ring) {
  let innen = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < (xj - xi) * (lat - yi) / (yj - yi) + xi) innen = !innen;
  }
  return innen;
}
export function imBogen(geo, lng, lat) {
  const flaechen = [];
  for (const f of (geo && geo.features) || []) {
    const g = f.geometry;
    if (g.type === 'Polygon') flaechen.push(g.coordinates);
    if (g.type === 'MultiPolygon') flaechen.push(...g.coordinates);
  }
  return flaechen.some(p => imPolygon(lng, lat, p[0]) && !p.slice(1).some(loch => imPolygon(lng, lat, loch)));
}

// Bogen an dieser Stelle. Liegen Grenzen übereinander, gewinnt wie in der Datenbank der kleinere.
export function bogenAn(boegen, lng, lat) {
  const groesse = geo => ((geo && geo.features) || []).reduce((summe, f) => {
    const g = f.geometry, teile = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    return summe + teile.reduce((s, p) => s + Math.abs(p[0].reduce((a, [x, y], i) => {
      const [u, v] = p[0][(i + 1) % p[0].length]; return a + x * v - u * y;
    }, 0)) / 2, 0);
  }, 0);
  return boegen.filter(b => imBogen(b.geometrie, lng, lat))
    .sort((a, b) => groesse(a.geometrie) - groesse(b.geometrie) || a.id - b.id)[0];
}

const PFEILE = '<svg viewBox="-11 -11 22 22" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M0-9V9M-9 0H9M-3-6 0-9 3-6M-3 6 0 9 3 6M-6-3-9 0-6 3M6-3 9 0 6 3"/></svg>';

export function erzeugeJagd(c) {
  const { S, el } = c;
  const J = {
    einr: [], arten: STANDARD_ARTEN, haeufig: new Map(), quote: new Map(), bel: [], abs: [], antr: [], regeln: [], gewicht: [], beob: [], sel: null, formular: null,
    slot: new Date().getHours() < 12 ? 'morgen' : 'abend', reiter: 'karte', schalter: null,
    filter: filterLaden(), zeitraum: new Map(), plaene: null, planform: new Map(), zu: false, bearb: null, neu: false, neuOrt: null, neuName: '', wegSel: null, endFrage: null, neuTyp: 'Hochsitz', meldung: '', ebene: null, aktiv: false,
  };

  const art = typ => {
    const a = J.arten.find(x => x.name === typ);
    return a ? { kurz: a.kurz, belegbar: a.kategorie === 'ansitz' } : { kurz: String(typ).slice(0, 2), belegbar: false };
  };

  /* ---------- Rechte (nur für die Anzeige, durchgesetzt wird in der Datenbank) ---------- */
  const rolle = () => c.meineRolle('jagd');
  // Rechte gelten je Bogen; wer in mehreren Bögen ist, sieht sie alle gleichzeitig
  const rolleIn = bogen => c.rolleIn('jagd', bogen);
  const darfPflegen = bogen => !!rolleIn(bogen) && rolleIn(bogen).rolle === 'planer';
  const istAdmin = () => c.adminModus();
  // Abschüsse ändern und Anträge entscheiden: nur Admin Revierbogen (eigener Bogen) und Revieradmin
  const darfEntscheiden = bogenId => istAdmin() || c.adminBogenIds().includes(bogenId);
  const darfStrecke = () => istAdmin() || c.adminBogenIds().length > 0;
  const jeDatum = (a, b) => String(b.datum).localeCompare(String(a.datum)) || b.id - a.id;
  const jeAntrag = (a, b) => String(b.beantragt_am).localeCompare(String(a.beantragt_am));
  const holeAbschuesse = rev => api.jeBogen(c.bogenIds('jagd'), () => api.abfragen('abschuesse', `revier_id=eq.${rev}&select=*&order=datum.desc,id.desc`), a => a.id).then(l => l.sort(jeDatum));
  const holeAntraege = rev => api.jeBogen(c.bogenIds('jagd'), () => api.abfragen('abschuss_antraege', `revier_id=eq.${rev}&select=*&order=beantragt_am.desc`), a => a.id).then(l => l.sort(jeAntrag));
  const offeneAntraege = () => J.antr.filter(x => x.status === 'offen' && darfEntscheiden(x.bogen_id));
  async function ladeAntraege() {
    try { J.antr = await holeAntraege(c.S.revierId); } catch { /* ohne Netz: Zähler bleibt */ }
  }
  // Strecke und Trophäenschau sind beim Öffnen zu, nur offene Anträge zeigen sich gleich
  const geklappt = new Map();   // was seither von Hand auf- oder zugeklappt wurde
  const abschnitt = (titel, ...inhalt) => {
    const d = el('details', { class: 'klapp' }, el('summary', {}, el('h2', {}, titel)), ...inhalt);
    d.open = geklappt.get(titel) ?? titel === 'Offene Änderungsanträge';
    d.addEventListener('toggle', () => { if (d.isConnected) geklappt.set(titel, d.open); });
    return d;
  };
  const istPlaner = () => istAdmin() || c.bogenIds('jagd').some(darfPflegen);
  const eigen = e => istAdmin() || !!rolleIn(e.bogen_id);
  const belegbar = e => art(e.typ).belegbar && !e.geloescht && !e.gesperrt && eigen(e) && (istAdmin() || !!rolle());
  const pflegen = e => istAdmin() || darfPflegen(e.bogen_id);
  // Mobile Einrichtungen darf jeder mit Jagd-Rolle im Bogen versetzen (die Datenbank prüft mit, SQL 85)
  const mobil = e => e.typ === 'Mobile Einrichtung';
  const versetzbar = e => mobil(e) && !e.geloescht && (istAdmin() || (eigen(e) && !!rolle()));
  const sichtbar = () => J.einr.filter(e => !e.geloescht);
  // Auf der Karte: nach Ein-/Ausblenden gefiltert (beim Anlegen immer alles)
  const aufKarte = () => sichtbar().filter(e => J.neu || (art(e.typ).belegbar ? J.filter.ansitz : J.filter.sonst));
  // Datensätze endgültig gelöschter Einrichtungen tragen den Namen selbst
  const einrName = x => (!x.einrichtung_id && !x.einrichtung_name ? 'ohne Einrichtung' : (J.einr.find(e => e.id === x.einrichtung_id) || {}).name || x.einrichtung_name || '(entfernt)');
  const belegung = (e, slot) => J.bel.find(b => b.einrichtung_id === e.id && b.ansitz === slot);
  const belegtText = (e, slot) => {
    if (e.gesperrt) return 'gesperrt';
    const b = belegung(e, slot);
    return !b ? 'frei' : b.von_mir ? 'belegt von dir' : b.name ? 'belegt von ' + b.name : 'belegt';
  };
  const wer = a => a.erleger_name || '–';

  /* ---------- Laden ---------- */
  // Foto-Pflicht: der Admin des Bogens legt je Wildart oder Klasse fest, ob ein Foto nötig ist
  const fotoPflicht = (bogen, wildart, klasse) => foto(J.gewicht, J.regeln, bogen, wildart, klasse);
  const bogenDerEinr = id => (J.einr.find(e => e.id === Number(id)) || {}).bogen_id;

  async function laden() {
    const rev = c.S.revierId;
    if (!rev) return;
    await ladeWartende();
    if (wartend.some(w => !w.fehler)) nachsenden();
    try {
      const [einr, bel, abs, antr, arten, regeln, beob, gewicht] = await Promise.all([
        api.jeBogen(c.bogenIds('jagd'), () => api.abfragen('einrichtungen', `revier_id=eq.${rev}&select=*&order=name`), e => e.id),
        // Den Namen liefert die Datenbank nur im Bogen der Anfrage: die Zeile mit Namen zählt
        api.jeBogen(c.bogenIds('jagd'), () => api.aufrufen('belegung_status', { p_datum: S.datum, p_revier: rev }),
          b => `${b.einrichtung_id} ${b.ansitz}`, (alt, neu) => (alt.name ? alt : neu)),
        holeAbschuesse(rev),
        holeAntraege(rev),
        api.abfragen('einrichtungsarten', `revier_id=eq.${rev}&select=*&order=id`).catch(() => []),
        api.jeBogen(c.bogenIds('jagd'), () => api.abfragen('foto_regeln', `revier_id=eq.${rev}&select=*`),
          r => `${r.bogen_id} ${r.wildart} ${r.geschlecht}`).catch(() => []),
        // Eigene Beobachtungen: die Datenbank liefert nur die des angemeldeten Benutzers
        api.abfragen('beobachtungen', `revier_id=eq.${rev}&select=*&order=datum.desc,id.desc&limit=200`).catch(() => []),
        api.jeBogen(c.bogenIds('jagd'), () => api.abfragen('gewicht_regeln', `revier_id=eq.${rev}&select=*`), r => `${r.bogen_id} ${r.wildart} ${r.klasse || ''}`).catch(() => []),
      ]);
      J.plaene = darfStrecke() ? await api.jeBogen(c.bogenIds('jagd'), () => api.abfragen('abschussplaene', `revier_id=eq.${rev}&select=*`), p => p.id).catch(() => null) : null;
      einr.sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
      for (const id of c.bogenIds('jagd'))
        api.mitBogen(id, () => api.aufrufen('wildarten_haeufig', { p_bogen: id })).then(l => J.haeufig.set(id, l), () => {});
      [J.einr, J.bel, J.abs, J.antr, J.regeln, J.beob, J.gewicht] = [einr, bel, abs, antr, regeln, beob, gewicht];
      J.arten = arten.length ? arten : STANDARD_ARTEN;
      if (J.sel && !sichtbar().some(e => e.id === J.sel)) J.sel = null;
    } catch (e) { c.hinweis(e.message); }
  }

  async function aktion(fn, erfolg) {
    J.meldung = '';
    try { await fn(); if (erfolg) J.meldung = erfolg; }
    catch (e) { J.meldung = e.code === '23505' ? 'Das ist schon belegt.' : e.message; }
    await laden(); c.neuZeichnen();
  }

  /* ---------- Meldungen ohne Netz ---------- */
  const warte = erzeugeAbschussWarte({
    ablage: geraeteAblage(), benutzer: () => api.meineId(), fotoHochladen: (pfad, blob) => api.fotoHochladen(pfad, blob),
    einfuegen: (bogen, zeile) => api.mitBogen(bogen, () => api.einfuegen('abschuesse', zeile)),
  });
  let wartend = [];
  async function ladeWartende() {
    try { wartend = api.meineId() ? await warte.meine() : []; } catch { wartend = []; }
  }
  // Im Hintergrund nachsenden, sobald wieder Netz da ist
  async function nachsenden(nochmal = false) {
    if (!api.meineId()) return;
    let angekommen = 0;
    try { angekommen = await warte.uebertragen(nochmal); } catch { return; }
    const vorher = wartend.length; await ladeWartende();
    if (angekommen) { ausgang(500); if (J.aktiv) await laden(); }
    if (J.aktiv && (angekommen || vorher !== wartend.length || nochmal) && !J.formular && !J.neuOrt) c.neuZeichnen();
  }
  window.addEventListener('online', () => nachsenden());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) nachsenden(); });
  setInterval(() => { if (wartend.some(w => !w.fehler)) nachsenden(); }, 20000);

  // Eine neue Meldung: erst merken, dann senden; höchstens 8 Sekunden warten
  async function meldeNeu(bogen, wert, foto) {
    const id = crypto.randomUUID(), was = wert.fallwild ? 'Fallwild' : 'Abschuss';
    const bild = foto ? await verkleinere(foto) : null;
    try { await warte.dazu({ id, bogen, wert, foto: bild }); }
    catch {
      // Gerät erlaubt kein Merken: wie bisher direkt senden
      if (foto) wert.foto_pfad = await fotoSpeichern(foto);
      await api.mitBogen(bogen, () => api.einfuegen('abschuesse', { bogen_id: bogen, meldung_id: id, ...wert }));
      ausgang(500); return `${was} gespeichert. Zu sehen unter „Meine“.`;
    }
    await Promise.race([warte.uebertragen(), new Promise(ok => setTimeout(ok, 8000))]);
    await ladeWartende();
    const rest = wartend.find(w => w.id === id);
    if (!rest) { ausgang(500); return `${was} gespeichert. Zu sehen unter „Meine“.`; }
    // Sofort abgelehnt: nicht liegen lassen, das Formular bleibt mit dem Grund offen
    if (rest.fehler) { await verwerfe(rest); throw new Error(rest.fehler); }
    return `Kein Netz: ${was} ist auf dem Handy gemerkt und wird nachgesendet.`;
  }

  // Verworfenes nimmt ein schon hochgeladenes Foto mit
  async function verwerfe(w) {
    if (w.wert.foto_pfad) api.fotoLoeschen(w.wert.foto_pfad);
    await warte.verwerfen(w.id); await ladeWartende();
  }

  function wartendeBox() {
    return el('div', { class: 'wartendebox' }, el('h3', {}, '⏳ Noch nicht übertragen'),
      ...wartend.map(w => {
        const weg = knopf('Löschen', async () => {
          if (!await frage('Diese nicht übertragene Meldung löschen? Sie ist dann verloren.', 'Löschen')) return;
          await verwerfe(w); c.neuZeichnen();
        }, 'klein loeschen');
        weg.setAttribute('aria-label', 'Nicht übertragene Meldung löschen');
        return el('div', { class: 'wartende' }, el('div', {}, `${datumKurz(w.wert.datum)} · ${abschussText(w.wert)}`,
          el('div', { class: w.fehler ? 'meldung' : 'leer' }, w.fehler ? `Abgelehnt: ${w.fehler}` : 'wartet auf Netz')), weg);
      }),
      knopf('Jetzt senden', () => nachsenden(true), 'klein'));
  }

  /* ---------- Karte ---------- */
  function marker(e, pos) {
    const t = art(e.typ);
    const f1 = b => (!b ? FARBE.frei : b.von_mir ? FARBE.ich : FARBE.belegt);
    const [fm, fa] = [f1(belegung(e, 'morgen')), f1(belegung(e, 'abend'))];
    // linke Hälfte = Morgen, rechte = Abend
    const rand = J.sel === e.id ? '#14201a' : '#fff';
    const stil = `background:${FARBE.futter};border:${J.sel === e.id ? 3 : 1.5}px ${eigen(e) ? 'solid' : 'dashed'} ${rand}`;
    const zieht = J.umzug?.id === e.id;
    const beweglich = zieht;
    // Ansitz: Nadel mit Hochsitz (Spitze = Standort), Sonstiges: kleiner brauner Kreis
    const zeichen = t.belegbar
      ? `<div class="jn${zieht ? ' zieht' : ''}${beweglich ? ' beweglich' : ''}${eigen(e) ? '' : ' nachbar'}">${nadel(e.gesperrt ? '#495057' : fm, e.gesperrt ? '#495057' : fa, { rand, stark: J.sel === e.id })}${mobil(e) ? `<span class="vpfeile">${PFEILE}</span>` : ''}</div>`
      : `<div class="jm rund${beweglich ? ' beweglich' : ''}" style="${stil}"></div>`;
    const icon = L.divIcon({
      className: 'jicon', iconSize: [44, 44], iconAnchor: t.belegbar ? [22, 36] : [22, 22],
      html: `${zeichen}<div class="jl${t.belegbar ? ' unter' : ''}">${esc(e.name)}</div>`,
    });
    // Die Einrichtung, die gerade versetzt wird, hat eine größere Fläche zum Anfassen
    if (zieht) Object.assign(icon.options, { iconSize: [76, 76], iconAnchor: [38, 68] });
    const m = L.marker(pos, { icon, title: `${e.typ} ${e.name}`, keyboard: true, draggable: beweglich, autoPan: zieht, zIndexOffset: zieht ? 2000 : 0 });
    m.on('click', () => {
      if (J.formular && J.formular.ortWahl) return fundort(e.lat, e.lng);
      if (J.umzug) return umzugZiel(e.lat, e.lng);
      J.neuOrt = null;
      // Zweiter Tipp auf dieselbe Einrichtung schließt das Fenster wieder (ein offenes Formular bleibt erhalten)
      J.wegSel = null; if (J.bearb !== e.id) J.bearb = null;
      if (J.sel === e.id && !J.formular && !J.bearb && !J.zu) { J.sel = null; J.meldung = ''; return c.neuZeichnen(); }
      J.sel = e.id; J.neu = false; J.formular = null; J.meldung = ''; J.zu = false; c.neuZeichnen();
      // Handy: das untere Fenster verdeckt die Karte, daher den Marker in den oberen Teil schieben
      if (window.matchMedia('(max-width:880px)').matches) {
        const k = c.karte(), pt = k.latLngToContainerPoint([e.lat, e.lng]), h = k.getSize().y;
        if (pt.y > h * 0.3) k.panBy([0, pt.y - h * 0.2]);
      }
    });
    if (beweglich) m.on('dragend', () => { const { lat, lng } = m.getLatLng(); umzugZiel(lat, lng); });
    return m;
  }

  // Dicht beieinanderliegende Einrichtungen fächern auf, eine Linie führt zum echten Standort.
  function zeichneKarte() {
    const karte = c.karte();
    if (!J.ebene) J.ebene = L.layerGroup();
    J.ebene.clearLayers(); J.ebene.addTo(karte);
    // Platz der neuen Einrichtung, solange Art und Name noch offen sind
    if (J.neu && J.neuOrt) {
      L.marker([J.neuOrt.lat, J.neuOrt.lng], { interactive: false, keyboard: false, zIndexOffset: 1000,
        icon: L.divIcon({ className: 'fundpunkt', iconSize: [24, 24], iconAnchor: [12, 12], html: '<i></i>' }) }).addTo(J.ebene);
    }
    // Gewählter Fundort, solange das Formular offen ist: so sieht man, dass der Tipp angekommen ist
    const fw = J.formular?.werte;
    if (fw && fw.fallwild != null && fw.lat != null) {
      L.marker([fw.lat, fw.lng], { interactive: false, keyboard: false, zIndexOffset: 1000,
        icon: L.divIcon({ className: 'fundpunkt', iconSize: [24, 24], iconAnchor: [12, 12], html: '<i></i>' }) }).addTo(J.ebene);
    }
    // Beim Versetzen steht die Nadel schon am angetippten Platz, der alte bleibt blass sichtbar
    const alt = J.umzug?.ziel && J.einr.find(e => e.id === J.umzug.id);
    const liste = aufKarte().map(e => (alt && e.id === alt.id ? { ...e, ...J.umzug.ziel } : e)), benutzt = new Set();
    if (alt) {
      L.polyline([[alt.lat, alt.lng], [J.umzug.ziel.lat, J.umzug.ziel.lng]], { color: '#14201a', weight: 2, dashArray: '5 6', interactive: false }).addTo(J.ebene);
      L.marker([alt.lat, alt.lng], { interactive: false, keyboard: false, opacity: 0.4, icon: L.divIcon({ className: 'jicon', iconSize: [44, 44], iconAnchor: [22, 36],
        html: `<div class="jn">${nadel('#868e96')}</div>` }) }).addTo(J.ebene);
    }
    ansitzplanung(liste);
    ringe(liste);
    const pt = e => karte.latLngToLayerPoint([e.lat, e.lng]);
    // Beim Versetzen bleibt die gewählte Nadel einzeln, sie wird nicht mit anderen aufgefächert
    const gezogen = J.umzug && liste.find(e => e.id === J.umzug.id);
    if (gezogen) { benutzt.add(gezogen.id); marker(gezogen, [gezogen.lat, gezogen.lng]).addTo(J.ebene); }
    for (const e of liste) {
      if (benutzt.has(e.id)) continue;
      const p = pt(e);
      const gruppe = liste.filter(o => !benutzt.has(o.id) && pt(o).distanceTo(p) < 24);
      gruppe.forEach(o => benutzt.add(o.id));
      if (gruppe.length === 1) { marker(e, [e.lat, e.lng]).addTo(J.ebene); continue; }
      const mx = gruppe.reduce((s, o) => s + pt(o).x, 0) / gruppe.length;
      const my = gruppe.reduce((s, o) => s + pt(o).y, 0) / gruppe.length;
      const r = gruppe.length > 2 ? 22 : 16;
      gruppe.forEach((o, i) => {
        const w = -Math.PI / 2 + i * 2 * Math.PI / gruppe.length;
        const ziel = karte.layerPointToLatLng(L.point(mx + r * Math.cos(w) * 1.6, my + r * Math.sin(w)));
        L.polyline([[o.lat, o.lng], ziel], { color: '#14201a', weight: 2, interactive: false }).addTo(J.ebene);
        L.circleMarker([o.lat, o.lng], { radius: 4, color: '#14201a', fillColor: '#14201a', fillOpacity: 1, interactive: false }).addTo(J.ebene);
        marker(o, ziel).addTo(J.ebene);
      });
    }
    // Eine angesehene gelöschte Einrichtung erscheint grau an ihrem Platz
    const weg = J.einr.find(e => e.id === J.wegSel && e.geloescht);
    if (weg) {
      const ansitz = art(weg.typ).belegbar;
      L.marker([weg.lat, weg.lng], { interactive: false, icon: L.divIcon({ className: 'jicon', iconSize: [44, 44], iconAnchor: ansitz ? [22, 36] : [22, 22],
        html: `${ansitz ? `<div class="jn">${nadel('#868e96', '#868e96', { rand: '#14201a', gestrichelt: true })}</div>` : '<div class="jm geloescht rund"></div>'}<div class="jl${ansitz ? ' unter' : ''}">${esc(weg.name)} (gelöscht)</div>` }) }).addTo(J.ebene);
    }
  }

  // Entfernungsringe um meinen heute belegten Sitz; wann sie zu sehen sind, steht in hochsitz.js
  function ringe(liste) {
    if (c.karte().getZoom() < 15) return;   // herausgezoomt wären sie nur ein Knäuel
    const wind = zugWind(windfahne.stand());
    for (const e of liste.filter(x => art(x.typ).belegbar)) {
      const belegt = ['morgen', 'abend'].filter(slot => belegung(e, slot)?.von_mir);
      if (!ringeSichtbar(S.datum, belegt, new Date())) continue;
      // In der Ansitzplanung liegt schon an jedem Sitz eine Fahne
      if (wind != null && !J.plan?.slot) zugfahne(L, J.ebene, e.lat, e.lng, wind, c.karte().getZoom() >= 16);
      entfernungsringe(L, J.ebene, e.lat, e.lng);
    }
  }

  /* ---------- Ansitzplanung ---------- */
  // Runder Knopf unten auf der Karte: sofort bekommt jeder Sitz seine Zugfahne für die anstehende Tageszeit
  // (Vorhersage zum Sonnenaufgang bzw. -untergang), darüber lässt sich die andere wählen. Ein weiterer Tipp blendet aus.
  const PLAN_BILD = '<svg viewBox="0 0 34 30" width="34" height="30" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<path stroke="currentColor" stroke-width="2" d="M2 8L17 4M4 8v7h11V6M4 15h11M6 15l-3 11M13 15l3 11M5 21h9"/>'
    + '<g class="planwind" stroke-width="2.2"><path d="M20 9q6-4 12 0"/><path d="M21 16q6-4 12 0"/><path d="M20 23q6-4 12 0"/></g></svg>';

  function planZeit(wahl) {
    const ort = reviermitte(), s = ort && astro.sonne(ort, wahl.tag);
    return s ? (wahl.slot === 'morgen' ? s.auf : s.unter) : null;
  }

  function ansitzplanung(liste) {
    let kasten = J.planKasten;
    if (!kasten) {
      kasten = J.planKasten = el('div', { class: 'ansitzplan' });
      L.DomEvent.disableClickPropagation(kasten); L.DomEvent.disableScrollPropagation(kasten);
      c.karte().getContainer().append(kasten);
    }
    kasten.replaceChildren();
    if (J.neu || J.umzug) messenAus();
    if (J.neu) regenAus();
    kasten.hidden = !!(J.neu || regenAn() || messenAn());
    if (kasten.hidden) return;
    let an = null;
    if (J.plan) {
      const wahlen = astro.planWahlen();
      an = wahlen.find(x => x.slot === J.plan.slot) || wahlen[0];
      J.plan.slot = an.slot;
      const wahl = el('div', { class: 'planwahl' });
      for (const x of wahlen) {
        const zeit = x === an && planZeit(x);
        const b = knopf(zeit ? `${x.titel} ${astro.uhrzeit(zeit)}` : x.titel, () => { J.plan = { slot: x.slot }; zeichneKarte(); }, 'klein');
        b.setAttribute('aria-pressed', String(x === an));
        wahl.append(b);
      }
      kasten.append(wahl);
    }
    if (an) {
      const w = planWind(windfahne.stand(), planZeit(an));
      kasten.append(el('div', { class: 'planinfo', role: 'status' }, w.grund || `${richtung(w.richtung)} ${kmh(w.ms)} km/h`));
      if (!w.grund) {
        const nah = c.karte().getZoom() >= 16;
        for (const e of liste.filter(x => art(x.typ).belegbar && !x.gesperrt)) zugfahne(L, J.ebene, e.lat, e.lng, w.richtung, false, !nah);
      }
    }
    const k = knopf('', () => { J.plan = J.plan ? null : {}; zeichneKarte(); }, 'planknopf' + (an ? ' an' : ''));
    k.innerHTML = PLAN_BILD;
    k.title = 'Ansitzplanung'; k.setAttribute('aria-label', 'Ansitzplanung'); k.setAttribute('aria-pressed', String(!!J.plan));
    kasten.append(k);
    if (J.umzug) kasten.hidden = true;
  }

  /* ---------- Mobile Einrichtung versetzen: ziehen (oder Platz antippen), dann ✓ ---------- */
  function umzugBeginnen(e) {
    J.umzug = { id: e.id, ziel: null }; J.meldung = ''; c.neuZeichnen();
    c.karte().panTo([e.lat, e.lng]);   // die Nadel liegt dann in der Mitte, gut erreichbar
  }
  function umzugEnde(meldung = '') {
    J.umzug = null; J.meldung = meldung; c.neuZeichnen();
  }
  function umzugZiel(lat, lng) {
    const e = J.einr.find(x => x.id === J.umzug.id);
    const eigener = e && S.boegen.find(b => b.id === e.bogen_id);
    if (eigener?.geometrie && bogenAn(S.boegen, lng, lat)?.id !== e.bogen_id) {
      J.umzug.fehler = 'Nur innerhalb des eigenen Bogens';
    } else { J.umzug.ziel = { lat, lng }; J.umzug.fehler = ''; }
    c.neuZeichnen();
  }
  function umzugSpeichern() {
    const { id, ziel } = J.umzug, e = J.einr.find(x => x.id === id);
    J.umzug = null;
    if (!e || !ziel) return c.neuZeichnen();
    aktion(async () => {
      await api.mitBogen(e.bogen_id, () => (mobil(e)
        ? api.aufrufen('einrichtung_versetzen', { p_id: id, p_lat: ziel.lat, p_lng: ziel.lng })
        : api.aendern('einrichtungen', `id=eq.${id}`, { lat: ziel.lat, lng: ziel.lng })));
    }, `„${e.name}“ versetzt.`);
  }
  // ✕ und ✓ unten auf der Karte
  function umzugLeiste() {
    document.querySelector('#umzugleiste')?.remove();
    if (!J.umzug) return;
    const e = J.einr.find(x => x.id === J.umzug.id);
    const kasten = el('div', { id: 'umzugleiste' }, abbruch(() => umzugEnde()));
    if (J.umzug.ziel) {
      const ok = knopf('✓', umzugSpeichern, 'klein icon ok'); ok.title = 'Neuen Platz übernehmen'; ok.setAttribute('aria-label', 'Neuen Platz übernehmen');
      kasten.append(ok);
    }
    document.querySelector('.kartenbox').append(kasten);
    kartenhinweis(J.umzug.fehler || (J.umzug.ziel ? `${e.name}: passt der Platz?` : `${e.name}: mit dem Finger verschieben`));
  }

  // In welchem Bogen liegt die Stelle, und darf ich dort etwas anlegen? (sonst Meldung und null)
  function erlaubterBogen(lat, lng) {
    const bogen = bogenAn(S.boegen, lng, lat);
    if (!bogen) { J.meldung = 'Diese Stelle liegt außerhalb des Reviers.'; return null; }
    if (!istAdmin() && !darfPflegen(bogen.id)) {
      J.meldung = `Diese Stelle liegt im Bogen ${bogen.name}, dort darfst du nichts anlegen oder verschieben.`; return null;
    }
    return bogen;
  }


  function bei_kartenklick(ev) {
    // Ein Knopf auf der Karte, der sich beim Antippen neu zeichnet, meldet sich auch als Kartentipp: nicht mitzählen
    if (ev.originalEvent?.target?.isConnected === false) return;
    if (J.umzug) return umzugZiel(ev.latlng.lat, ev.latlng.lng);
    // Ein Tipp auf die Karte beendet die Ansitzplanung
    if (J.plan) { J.plan = null; zeichneKarte(); }
    if (J.formular && J.formular.ortWahl) return fundort(ev.latlng.lat, ev.latlng.lng);
    if (J.neu) {
      // Erst der Platz: ein weiterer Tipp verschiebt ihn, angelegt wird erst beim Speichern
      const { lat, lng } = ev.latlng;
      J.meldung = '';
      const bogen = erlaubterBogen(lat, lng);
      if (bogen) J.neuOrt = { lat, lng, bogen_id: bogen.id };
      c.neuZeichnen();
      return bogen ? platzFreilegen() : undefined;
    }
    // Auf die freie Karte tippen: Auswahl und Formular schließen, das Fenster zeigt wieder die Ausgangsansicht
    if (J.sel || J.formular || J.wegSel) { J.bearb = null; J.wegSel = null; J.sel = null; J.formular = null; J.meldung = ''; c.neuZeichnen(); }
  }

  // Den angetippten Platz über das Fenster schieben, das sich von unten öffnet
  function platzFreilegen() {
    const karte = c.karte(), o = J.neuOrt;
    if (!o) return;
    const ziel = document.querySelector('#panel').getBoundingClientRect(), rahmen = karte.getContainer().getBoundingClientRect();
    if (ziel.left > rahmen.right - 40) return;   // am PC steht das Fenster daneben
    const pt = karte.latLngToContainerPoint([o.lat, o.lng]), frei = ziel.top - rahmen.top;
    if (pt.y > frei - 40) karte.panBy([0, pt.y - frei / 2]);
  }

  // Sonst legt der nächste Tipp gleich die nächste an; nur beim ersten Einrichten des Reviers geht es weiter
  function anlegeSpeichern() {
    const o = J.neuOrt, typ = J.neuTyp, name = J.neuName.trim();
    if (!o || !typ) return;
    J.neuOrt = null; J.neuName = ''; document.activeElement?.blur();
    if (!c.einrichtungWeiter?.()) { J.neu = false; kartenhinweis(null); }
    c.neuZeichnen();
    aktion(async () => {
      await api.mitBogen(o.bogen_id, () => api.einfuegen('einrichtungen', { revier_id: S.revierId, bogen_id: o.bogen_id, typ, name: name || `${typ} ${J.einr.length + 1}`, lat: o.lat, lng: o.lng }));
      J.sel = null;
    }, '');
  }

  function aktivieren() {
    J.aktiv = true;
    c.karte().on('click', bei_kartenklick).on('zoomend', zeichneKarte);
    // Damit die Ringe zur richtigen Uhrzeit erscheinen und verschwinden
    clearInterval(J.ringuhr);
    J.ringuhr = setInterval(() => zeichneKarte(), 60000);
  }
  function deaktivieren() {
    J.neuOrt = null; J.neuName = '';
    clearInterval(J.ringuhr);
    rotAus();
    regenAus();
    messenAus();
    J.aktiv = false; J.bearb = null; J.wegSel = null; J.neu = false; J.umzug = null; kartenhinweis(null);
    document.querySelector('#umzugleiste')?.remove();
    document.body.classList.remove('zieht', 'gesetzt');
    const k = c.karte();
    if (k) k.off('click', bei_kartenklick).off('zoomend', zeichneKarte);
    if (J.schalter) { J.schalter.remove(); J.schalter = null; J.ansitz.remove(); J.ansitz = null; }
    windfahne.weg();
    kartenknoepfe(false);
    if (J.planKasten) { J.planKasten.remove(); J.planKasten = null; }
    J.plan = null;
    J.reiter = 'karte'; J.formular = null; delete document.body.dataset.jr; document.querySelector('#juhr').hidden = true;
    if (J.ebene) J.ebene.remove();
  }

  // Rechts oben: das Legendensymbol und darunter der Fallwild-Knopf
  function legendeSpalte() {
    const spalte = el('div', { class: 'kspalte' }, legende());
    // Der Knopf wird beim Tippen neu gezeichnet: ohne diese Sperre am eigenen Kasten hielte die Karte den Tipp für ihren
    L.DomEvent.disableClickPropagation(spalte);
    if (meldeBoegen().length) {
      const fall = knopf('', () => melden(leereMeldung({ fallwild: '' })), 'klein icon symbol fallknopf');
      fall.innerHTML = FAEHRTE; fall.title = 'Fallwild melden'; fall.setAttribute('aria-label', 'Fallwild melden');
      spalte.append(fall);
    }
    if (wartend.length) {
      const b = knopf(`⏳${wartend.length}`, () => { waehle('meine'); c.neuZeichnen(); }, 'klein icon symbol wartknopf');
      b.title = 'Noch nicht übertragene Meldungen'; b.setAttribute('aria-label', b.title);
      spalte.append(b);
    }
    // Radar und Messen teilen sich den Platz unten: immer nur eines
    spalte.append(regenKnopf(c.karte(), reviermitte(), () => { messenAus(); c.neuZeichnen(); }),
      messKnopf(c.karte(), () => { regenAus(); c.neuZeichnen(); }), rotKnopf());
    return spalte;
  }

  /* ---------- Legende ---------- */
  // Eingeklappt unter den Schaltern: Bogenfarben mit Namen und die Zeichen der Karte
  function legende() {
    const zeile = (bild, text) => { const i = el('i', { class: 'jzeichen' }); i.innerHTML = bild; return el('span', {}, i, text); };
    const hs = (links, rechts, mehr) => nadel(links, rechts, { breite: 16, ...mehr });
    const kreis = farbe => `<b class="kreis" style="background:${farbe}"></b>`;
    const boegen = c.S.boegen.map(b => zeile(`<b class="linie" style="border-color:${esc(b.farbe)}"></b>`, c.S.boegen.length === 1 ? 'Reviergrenze' : b.name));
    const symbol = el('summary', { 'aria-label': 'Legende', title: 'Legende' });
    symbol.innerHTML = document.querySelector('#legende summary').innerHTML;
    const d = el('details', { class: 'jlegende' },
      // Dasselbe Listensymbol wie bei der Kitzsuche (index.html)
      symbol,
      el('div', { class: 'jlinhalt' }, ...boegen,
        zeile(hs(FARBE.frei), 'Ansitz frei'), zeile(hs(FARBE.belegt), 'belegt'), zeile(hs(FARBE.ich), 'von dir belegt'),
        zeile(hs(FARBE.frei, FARBE.belegt), 'links morgens, rechts abends'), zeile(hs('#495057'), 'gesperrt (UVV)'),
        zeile(`<b class="nachbar">${hs(FARBE.frei)}</b>`, 'Nachbarsitz'),
        zeile(`<b class="kreis pfeilkreis">${PFEILE}</b>`, 'mit Pfeilen: mobil, versetzbar'),
        zeile(kreis(FARBE.futter), 'Sonstiges (Fütterung, Kirrung …)'), zeile(kreis(ARBEIT), 'Arbeitseinsatz'), zeile(kreis('#1f4fa3'), 'Treffpunkt Jagdgast')));
    d.open = !!J.legendeOffen;
    d.addEventListener('toggle', () => { if (d.isConnected) J.legendeOffen = d.open; });
    return d;
  }

  /* ---------- Seitenleiste ---------- */
  const feld = (text, steuerung) => el('label', { class: 'feld' }, text, steuerung);
  const auswahlMit = (id, werte, aktuell, tun) => { const s = auswahl(id, werte, aktuell); s.addEventListener('change', () => tun(s.value)); return s; };
  const auswahl = (id, werte, aktuell) => {
    const s = el('select', { id });
    for (const [wert, text] of werte) { const o = el('option', { value: wert }, text); if (String(wert) === String(aktuell)) o.selected = true; s.append(o); }
    return s;
  };
  const knopf = (text, klick, klasse = '') => { const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text); b.addEventListener('click', klick); return b; };
  // Abbrechen ist überall das ✕ (Auftraggeber), in Formularen links neben dem Speichern
  const abbruch = klick => { const b = knopf('✕', klick, 'zux abbruch'); b.title = 'Abbrechen'; b.setAttribute('aria-label', 'Abbrechen'); return b; };

  // Beobachtung notieren: nur für den Benutzer selbst sichtbar
  function beobFormular(p) {
    const w = J.formular.werte;
    const einr = J.einr.find(e => e.id === w.einrichtung_id);
    const text = el('textarea', { rows: 3, maxlength: 1000, required: '', 'aria-label': 'Beobachtung', placeholder: 'z. B. 2 Rehe, 1 junger Bock, 19:45 Uhr' });
    const datum = el('input', { type: 'date', value: w.datum, required: '' });
    const ansitz = auswahl('b-slot', [['morgen', 'morgens'], ['abend', 'abends']], w.ansitz);
    const form = el('form', { class: 'tool' }, el('h3', {}, `Beobachtung – ${einr ? einr.name : ''}`),
      el('p', { class: 'leer' }, 'Nur du kannst deine Beobachtungen sehen.'), text,
      el('div', { class: 'zeile' }, feld('Datum', datum), feld('Ansitz', ansitz)),
      el('div', { class: 'zeile' }, abbruch(() => { J.formular = null; c.neuZeichnen(); }),
        el('button', { class: 'btn pri speichern', type: 'submit', title: 'Speichern' }, 'Speichern')));
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      const t = text.value.trim(); if (!t) return;
      const zeile = { revier_id: c.S.revierId, einrichtung_id: w.einrichtung_id, datum: datum.value, ansitz: ansitz.value, text: t };
      aktion(async () => { await api.mitBogen(bogenDerEinr(zeile.einrichtung_id), () => api.einfuegen('beobachtungen', zeile)); J.formular = null; }, 'Beobachtung gespeichert.');
    });
    p.append(form);
  }

  /* ---------- Abschuss und Fallwild ---------- */
  const meldeBoegen = () => (istAdmin() ? c.boegenGeordnet().map(b => b.id) : c.bogenIds('jagd').filter(id => rolleIn(id)));
  const leereMeldung = mehr => ({
    einrichtung_id: null, bogen_id: vorgabeBogen(c.S.revierId, meldeBoegen()), datum: S.datum, ansitz: J.slot, wildart: '', klasse: null, geschlecht: null,
    alter_jahre: null, gewicht_kg: null, anzahl: 1, fallwild: null, vermerk: null, lat: null, lng: null, ...mehr,
  });
  function melden(werte) { J.formular = { art: 'neu', werte }; J.sel = werte.einrichtung_id; J.meldung = ''; J.zu = false; J.bearb = null; J.wegSel = null; J.neu = false; c.neuZeichnen(); }
  function fundort(lat, lng) {
    const w = J.formular.werte, bogen = bogenAn(S.boegen, lng, lat);
    w.lat = lat; w.lng = lng;
    if (!w.einrichtung_id && bogen && meldeBoegen().includes(bogen.id)) w.bogen_id = bogen.id;
    J.formular.ortWahl = false; c.neuZeichnen();
    // Handy: das Formular verdeckt die Karte, die Markierung soll darüber sichtbar bleiben
    if (window.matchMedia('(max-width:880px)').matches) {
      const k = c.karte(), pt = k.latLngToContainerPoint([lat, lng]), h = k.getSize().y;
      if (pt.y > h * 0.3 || pt.y < 40) k.panBy([0, pt.y - h * 0.2]);
    }
  }
  const bogenVon = w => bogenDerEinr(w.einrichtung_id) || (J.formular.abschuss && J.formular.abschuss.bogen_id) || w.bogen_id;

  // Alles steht in J.formular.werte; die Felder werden je nach Wildart neu zusammengestellt
  function formular(p) {
    const f = J.formular;
    if (f.art === 'beob') return beobFormular(p);
    const w = f.werte;
    if (f.abschuss && !f.klasseGesetzt) { f.klasseGesetzt = true; w.klasse = w.klasse || klasseVorschlag(w); w.anzahl = w.anzahl || 1; }
    const form = el('form', { class: 'tool', id: 'jform', novalidate: '' });
    const fehler = el('p', { class: 'meldung', role: 'alert', hidden: '' });
    const datei = el('input', { id: 'f-foto', type: 'file', accept: 'image/*' });
    datei.addEventListener('change', () => { f.datei = datei.files[0]; });
    const eingabe = (name, attr, wandeln = v => v) => {
      const i = el('input', { id: 'f-' + name, ...attr, value: w[name] ?? '' });
      i.addEventListener('input', () => { w[name] = i.value === '' ? null : wandeln(i.value); });
      return i;
    };
    const wahl = (werte, aktuell, tun, beschriftung) => el('div', { class: 'wahl', role: 'group', 'aria-label': beschriftung }, ...werte.map(([wert, text]) => {
      const b = knopf(text, () => { tun(wert); bauen(); }, 'klein' + (aktuell === wert ? ' pri' : ''));
      b.setAttribute('aria-pressed', String(aktuell === wert)); return b;
    }));

    function artFeld() {
      if (w.wildart && !f.sucht) {
        const b = knopf(w.wildart, () => { f.sucht = true; bauen(); form.querySelector('#f-suche').focus(); }, 'artgewaehlt');
        b.setAttribute('aria-label', `Wildart ${w.wildart}, ändern`);
        return el('div', { class: 'feld' }, 'Wildart', b);
      }
      const liste = el('div', { class: 'artliste' });
      const nimm = art => { if (art !== w.wildart) { w.wildart = art; w.klasse = null; w.anzahl = 1; } f.sucht = false; bauen(); };
      const i = el('input', { id: 'f-suche', type: 'search', placeholder: 'tippen …', autocomplete: 'off', enterkeyhint: 'search' });
      const zeigen = () => {
        const t = i.value.trim(), treffer = suche(t);
        const zeile = art => knopf(art, () => nimm(art), 'artzeile');
        const oben = t ? [] : [el('div', { class: 'artkopf' }, 'Häufig bei uns'), ...haeufige(J.haeufig.get(bogenVon(w)) || []).map(zeile), el('div', { class: 'artkopf' }, 'Alle')];
        const eigene = t.length > 1 && !ALLE.some(a => a.toLocaleLowerCase('de') === t.toLocaleLowerCase('de'))
          ? [knopf(`„${t}“ als eigene Wildart übernehmen`, () => nimm(t.slice(0, 40)), 'artzeile eigene')] : [];
        liste.replaceChildren(...oben, ...treffer.map(zeile), ...eigene);
      };
      i.addEventListener('input', zeigen);
      i.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); const t = i.value.trim(); if (t) nimm(suche(t)[0] || t.slice(0, 40)); } });
      zeigen();
      return el('div', { class: 'feld' }, 'Wildart', i, liste);
    }

    function bauen() {
      const schalen = istSchalen(w.wildart), fall = w.fallwild != null, bogen = bogenVon(w);
      const teile = [el('h3', {}, f.art === 'neu' ? (fall ? 'Fallwild melden' : 'Abschuss melden') : f.art === 'aendern' ? 'Meldung korrigieren' : 'Änderung beantragen')];
      if (f.art === 'antrag') teile.push(el('p', { class: 'leer' }, 'Du kannst die Meldung nicht selbst ändern. Der Admin Revierbogen prüft deinen Vorschlag und nimmt ihn an oder lehnt ihn ab.'));
      teile.push(wahl([[false, 'Erlegt'], [true, 'Fallwild']], fall, v => { w.fallwild = v ? (w.fallwild ?? '') : null; }, 'Erlegt oder Fallwild'));
      teile.push(artFeld());
      if (w.wildart && !f.sucht) {
        if (schalen) teile.push(el('div', { class: 'feld' }, 'Klasse', wahl(SCHALEN[w.wildart].map(k => [k[0], k[0]]), w.klasse, v => { w.klasse = v; }, 'Klasse')));
        else teile.push(feld('Anzahl', eingabe('anzahl', { type: 'number', min: 1, max: 500, step: 1, inputmode: 'numeric' }, v => parseInt(v, 10))));
        const trophaee = schalen && istTrophaee(w.klasse);
        const alterMuss = trophaee && !fall && geschlechtVon(w.wildart, w.klasse) === 'männlich' && alterPflicht(J.gewicht, bogen, w.wildart, w.klasse);
        const kgMuss = schalen && !fall && gewichtPflicht(J.gewicht, bogen, w.wildart, w.klasse);
        if (trophaee) teile.push(feld(`Alter in Jahren${alterMuss ? ' (Pflicht)' : ''}`, eingabe('alter_jahre', { type: 'number', min: 0, max: 20, step: 1, inputmode: 'numeric', 'data-muss': alterMuss ? '1' : '' }, v => parseInt(v, 10))));
        if (schalen) teile.push(feld(`Gewicht aufgebrochen in kg${kgMuss ? ' (Pflicht)' : ''}`, eingabe('gewicht_kg', { type: 'number', min: 0, step: 0.5, inputmode: 'decimal', 'data-muss': kgMuss ? '1' : '' }, v => parseFloat(String(v).replace(',', '.')))));
      }
      if (fall) {
        teile.push(el('div', { class: 'feld' }, 'Ursache', wahl([['verkehr', 'Verkehr'], ['sonstiges', 'Sonstiges']], w.fallwild, v => { w.fallwild = v; }, 'Ursache')));
        const ort = knopf(w.lat == null ? 'Fundort auf der Karte' : '✓ Fundort gewählt – ändern', () => { f.ortWahl = true; c.neuZeichnen(); }, 'klein');
        teile.push(el('div', { class: 'feld' }, 'Fundort (freiwillig)', ort));
      }
      teile.push(el('div', { class: 'zeile' },
        feld(fall ? 'Auffindetag' : 'Datum', eingabe('datum', { type: 'date', max: c.heute() })),
        ...(w.einrichtung_id && !fall ? [feld('Ansitz', auswahlMit('f-slot', [['morgen', 'morgens'], ['abend', 'abends']], w.ansitz || J.slot, v => { w.ansitz = v; }))] : [])));
      if (!fall) {
        const orte = sichtbar().filter(belegbar);
        const alt = J.einr.find(e => e.id === w.einrichtung_id); if (alt && !orte.includes(alt)) orte.push(alt);
        teile.push(feld('Ansitzeinrichtung', auswahlMit('f-einr', [['', f.abschuss && f.abschuss.einrichtung_id == null && f.abschuss.einrichtung_name ? `${f.abschuss.einrichtung_name} (gelöscht)` : 'ohne Einrichtung'],
          ...orte.map(e => [e.id, `${e.typ} ${e.name}`])], w.einrichtung_id ?? '', v => { w.einrichtung_id = Number(v) || null; bauen(); })));
      }
      if (f.art === 'neu' && !w.einrichtung_id && meldeBoegen().length > 1)
        teile.push(feld('Bogen', auswahlMit('f-bogen', meldeBoegen().map(id => [id, c.bogenName(id)]), w.bogen_id, v => { w.bogen_id = Number(v); merkeBogen(c.S.revierId, w.bogen_id); bauen(); })));
      teile.push(feld('Bemerkung', eingabe('vermerk', { type: 'text', maxlength: 300 })));
      if (!fall && w.wildart && (f.art === 'neu' || (f.art === 'aendern' && f.abschuss.erleger_id === api.meineId()))) {
        const muss = fotoPflicht(bogen, w.wildart, w.klasse);
        teile.push(el('label', { class: 'feld' }, muss ? 'Foto (Pflicht)' : 'Foto (freiwillig)', datei));
      }
      if (f.art === 'antrag') {
        const bem = el('input', { id: 'f-bem', type: 'text', maxlength: 300, value: f.grund || '' });
        bem.addEventListener('input', () => { f.grund = bem.value; });
        const weg = el('input', { id: 'f-loeschen', type: 'checkbox' }); weg.checked = !!f.streichen;
        weg.addEventListener('change', () => { f.streichen = weg.checked; });
        teile.push(feld('Begründung für den Admin Revierbogen', bem), el('label', { class: 'chk' }, weg, 'Meldung ganz streichen (zum Beispiel doppelt gemeldet)'));
      }
      teile.push(fehler, el('div', { class: 'zeile' },
        abbruch(() => { J.formular = null; c.neuZeichnen(); }),
        el('button', { class: 'btn pri' + (f.art === 'antrag' ? '' : ' speichern'), type: 'submit' }, f.art === 'antrag' ? 'Antrag senden' : 'Speichern')));
      form.replaceChildren(...teile);
    }
    bauen();
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      const grund = f.art === 'antrag' && f.streichen ? '' : mangel();
      fehler.textContent = grund; fehler.hidden = !grund;
      if (grund) return fehler.scrollIntoView({ block: 'nearest' });
      sendeFormular();
    });
    p.append(form);
  }

  // Was fehlt noch? Leer heißt: kann gespeichert werden
  function mangel() {
    const f = J.formular, w = f.werte;
    if (!w.wildart) return 'Bitte die Wildart wählen.';
    if (istSchalen(w.wildart) && !w.klasse) return 'Bitte die Klasse antippen.';
    if (w.fallwild === '') return 'Bitte die Ursache antippen.';
    if (!w.datum) return 'Bitte das Datum angeben.';
    if (w.datum > c.heute()) return 'Das Datum liegt in der Zukunft.';
    const fehlt = [...document.querySelectorAll('#jform input[data-muss="1"]')].find(i => i.value === '' || (i.id === 'f-gewicht_kg' && !(parseFloat(i.value) > 0)));
    if (fehlt) return `Bitte ${fehlt.id === 'f-alter_jahre' ? 'das Alter' : 'das Gewicht'} angeben.`;
    if (w.fallwild == null && fotoPflicht(bogenVon(w), w.wildart, w.klasse)) {
      const hat = f.datei || (f.abschuss && (f.abschuss.foto_pfad || f.abschuss.foto_geloescht));
      if (!hat && f.art === 'neu') return 'Für diesen Abschuss ist ein Foto Pflicht.';
    }
    return '';
  }

  function werteZumSpeichern(w) {
    const schalen = istSchalen(w.wildart), fall = w.fallwild != null;
    return {
      einrichtung_id: fall ? null : w.einrichtung_id, datum: w.datum, ansitz: !fall && w.einrichtung_id ? w.ansitz || J.slot : null,
      wildart: w.wildart, klasse: schalen ? w.klasse : null, geschlecht: schalen ? geschlechtVon(w.wildart, w.klasse) : null,
      alter_jahre: schalen ? (istTrophaee(w.klasse) && w.alter_jahre != null ? w.alter_jahre : jugendAlter(w.klasse)) : null,
      gewicht_kg: schalen ? w.gewicht_kg : null, anzahl: schalen ? 1 : w.anzahl || 1, fallwild: fall ? w.fallwild : null,
      vermerk: w.vermerk || null, lat: fall ? w.lat : null, lng: fall ? w.lng : null,
    };
  }

  function sendeFormular() {
    const f = J.formular, wert = werteZumSpeichern(f.werte), bogen = bogenVon(f.werte);
    const fertig = () => { J.formular = null; };
    const foto = wert.fallwild ? null : f.datei;
    if (f.art === 'neu') {
      // Zweimal tippen darf nicht zweimal melden
      if (f.laeuft) return;
      f.laeuft = true;
      (async () => {
        let text;
        try { text = await meldeNeu(bogen, wert, foto); merkeBogen(c.S.revierId, bogen); fertig(); }
        catch (e) { text = e.message; f.laeuft = false; }
        J.meldung = text;
        await laden(); c.neuZeichnen();
      })();
    } else if (f.art === 'aendern') {
      aktion(async () => {
        if (foto) wert.foto_pfad = await fotoSpeichern(foto);
        const r = await api.mitBogen(f.abschuss.bogen_id, () => api.aendern('abschuesse', `id=eq.${f.abschuss.id}`, wert));
        if (!r.length) throw new Error('Änderung nicht erlaubt.');
        fertig();
      }, 'Meldung geändert.');
    } else {
      aktion(async () => {
        // Beim Streichen bleiben die bisherigen Werte stehen
        await api.mitBogen(f.abschuss.bogen_id, () => api.aufrufen('antrag_stellen', {
          p_abschuss: f.abschuss.id, p_werte: f.streichen ? f.abschuss : wert, p_loeschen: !!f.streichen, p_bemerkung: f.grund || null,
        }));
        fertig();
      }, 'Antrag gesendet. Der Admin Revierbogen entscheidet darüber.');
    }
  }

  /* ---------- Belegen / Aufheben (Karte und Tabelle nutzen dasselbe) ---------- */
  const belege = (e, slot) => aktion(async () => {
    await api.mitBogen(e.bogen_id, () => api.einfuegen('belegungen', { einrichtung_id: e.id, datum: S.datum, ansitz: slot, benutzer_id: api.meineId() }));
  });
  const hebeAuf = (e, slot) => aktion(async () => {
    await api.mitBogen(e.bogen_id, () => api.loeschen('belegungen', `einrichtung_id=eq.${e.id}&datum=eq.${S.datum}&ansitz=eq.${slot}`));
  });

  function datumZeile() {
    return el('div', { class: 'zeile datumzeile' },
      knopf('‹', () => c.datumSetzen(tagPlus(S.datum, -1)), 'klein icon'),
      el('b', {}, datumKurz(S.datum)),
      knopf('›', () => c.datumSetzen(tagPlus(S.datum, 1)), 'klein icon'));
  }

  // In der Jagd stehen Standort und Kartenwahl links unter den Einrichtungen, sonst unten links
  function kartenknoepfe(oben) {
    const karte = c.karte()?.getContainer();
    if (!karte) return;
    const ziel = karte.querySelector(oben ? '.leaflet-top.leaflet-left' : '.leaflet-bottom.leaflet-left');
    for (const e of [karte.querySelector('.ichknopf'), karte.querySelector('.kwahl')]) {
      if (ziel && e && (e.parentNode !== ziel || (oben && J.ansitz && J.ansitz.getContainer().compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING))) ziel.append(e);
    }
  }

  // Kleine Schalter direkt auf der Karte: was wird gezeigt, und (Planer) bearbeiten oder anlegen
  function kartenSchalter() {
    if (!J.schalter) {
      J.schalter = L.control({ position: 'topright' });
      J.schalter.onAdd = () => {
        const d = L.DomUtil.create('div', 'kschalter');
        L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
        return d;
      };
      J.schalter.addTo(c.karte());
      // Links: oben der Wind, darunter die Zeichen für Ansitz und Sonstiges
      J.ansitz = L.control({ position: 'topleft' });
      J.ansitz.onAdd = J.schalter.onAdd;
      J.ansitz.addTo(c.karte());
      // Steht der Wind schon da, kommen die Zeichen darunter
      const wind = J.ansitz.getContainer().parentNode.querySelector('.windbox');
      if (wind) wind.after(J.ansitz.getContainer()); else J.ansitz.getContainer().parentNode.prepend(J.ansitz.getContainer());
    }
    kartenknoepfe(true);
    const d = J.schalter.getContainer(); d.replaceChildren();
    const links = J.ansitz.getContainer(); links.replaceChildren();
    const fb = (schluessel, text, klasse) => {
      const b = knopf('', () => {
        J.filter[schluessel] = !J.filter[schluessel];
        try { localStorage.setItem(FILTER_KEY, JSON.stringify(J.filter)); } catch { /* egal */ }
        c.neuZeichnen();
      }, 'klein filterknopf');
      // Nur das Zeichen (Auftraggeber); der Name steht für Vorleser und beim Draufzeigen dabei
      const zeichen = el('i', { class: 'sw ' + klasse });
      if (klasse === 'ansitz') zeichen.innerHTML = nadel(FARBE.frei, FARBE.frei, { breite: 22 });
      b.append(zeichen);
      b.setAttribute('aria-pressed', String(J.filter[schluessel])); b.title = `${text} auf der Karte ein- oder ausblenden`; b.setAttribute('aria-label', `${text} anzeigen`); return b;
    };
    // Ist nicht heute gewählt, steht der Tag durchscheinend unter „Ansitz“
    const anderer = S.datum !== astro.datumText(new Date());
    links.append(el('div', { class: 'ansitzspalte' }, fb('ansitz', 'Ansitz', 'ansitz'), fb('sonst', 'Sonstiges', 'rund'),
      ...(anderer ? [el('span', { class: 'jdatum', role: 'status' }, datumKurz(S.datum).replace(/\d{4}$/, ''))] : [])));
    d.append(legendeSpalte());
  }

  // Umschalter unter der Kopfzeile: immer nur ein Bereich, damit nichts hinter der Karte versteckt ist
  // Mitte des Reviers: Standort für Sonne und Mond. Ohne Umrisse gilt die Kartenmitte.
  function reviermitte() {
    const L = window.L, grenzen = L.featureGroup(c.S.boegen.filter(b => b.geometrie).map(b => L.geoJSON(b.geometrie))).getBounds();
    return grenzen.isValid() ? grenzen.getCenter() : c.karte() && c.karte().getCenter();
  }

  // Die Bereiche der Jagd stehen im Menü; hier wird nur gemerkt und angezeigt, was gewählt ist
  function menueStand() {
    if (!darfStrecke() && J.reiter === 'strecke') J.reiter = 'karte';
    return { reiter: J.reiter, strecke: darfStrecke(), offen: offeneAntraege().length };
  }
  function waehle(k) { J.reiter = k; J.meldung = ''; J.umzug = null; geklappt.clear();
    for (const d of document.querySelectorAll('#jagdbereich [data-reiter=meine] details')) d.open = false; }
  function reiter() {
    c.menue(menueStand());
    document.body.dataset.jr = J.reiter;
    jagduhr.leiste(document.querySelector('#juhr'), reviermitte(), S.revierId, S.datum, c.datumSetzen);
    for (const teil of document.querySelectorAll('#jagdbereich [data-reiter]')) teil.hidden = teil.dataset.reiter !== J.reiter;
  }

  // Erfolg je Sitz im laufenden Jagdjahr (Ansitze mit Abschuss), nur für den Admin des Bogens. Leer unter 5 Ansitzen.
  function erfolg(e) {
    if (!darfEntscheiden(e.bogen_id)) return '';
    const jahr = vorgabeJahr(), schluessel = `${e.bogen_id} ${jahr}`;
    const alt = J.quote.get(schluessel) || { zeit: 0, je: new Map() };
    if (Date.now() - alt.zeit > 60000) {
      const neu = { zeit: Date.now(), je: alt.je };
      J.quote.set(schluessel, neu);
      api.mitBogen(e.bogen_id, () => api.aufrufen('statistik_personen_ansitze', { p_revier: S.revierId, p_bogen: e.bogen_id, p_jahr: jahr })).then(d => {
        neu.je = new Map((d?.ansitze || []).map(a => [a.einrichtung_id, a]));
        if (J.aktiv && J.sel === e.id && !J.formular && !J.bearb && !J.neu) zeichnePanel();
      }, () => {});   // ohne Netz oder ohne Recht: keine Zahl
    }
    const a = J.quote.get(schluessel).je.get(e.id);
    if (!a || a.ansitze < 5) return '';
    const text = `Erfolg im Jagdjahr: ${a.erfolg} von ${a.ansitze} Ansitzen mit Abschuss`;
    return el('b', { class: 'quote', title: text, 'aria-label': text }, `${Math.round(100 * a.erfolg / a.ansitze)} %`);
  }

  function zeichnePanel() {
    const p = document.querySelector('#panel'); p.replaceChildren();
    if (J.umzug && (J.sel !== J.umzug.id || J.neu || J.formular)) { J.umzug = null; kartenhinweis(null); }
    const setzt = istPlaner() && J.neu && !J.formular;
    const zieht = !!J.umzug;
    document.querySelector('.kartenbox').classList.toggle('setzen', setzt);
    document.body.classList.toggle('setzt', setzt || zieht);
    document.body.classList.toggle('zieht', zieht);
    document.body.classList.toggle('gesetzt', !!J.umzug?.ziel);
    c.karte().getContainer().style.cursor = setzt ? 'crosshair' : '';
    p.classList.toggle('zu', J.zu && !setzt); p.classList.remove('setz', 'neublatt');
    reiter(); kartenSchalter(); if (J.aktiv) rotfilter(reviermitte()); windfahne.zeige(c.karte(), S.revierId, reviermitte(), () => { if (J.aktiv) zeichneKarte(); });
    const waehlt = !!(J.formular && J.formular.ortWahl);
    document.querySelector('.kartenbox').classList.toggle('setzen', setzt || waehlt || zieht);
    // Nach dem Versetzen verschwinden Leiste und Hinweis wieder
    if (!zieht && document.querySelector('#umzugleiste')) kartenhinweis(null);
    umzugLeiste();
    if (zieht) { c.karte().getContainer().style.cursor = 'crosshair'; return; }
    if (waehlt) {
      c.karte().getContainer().style.cursor = 'crosshair';
      const zurueck = abbruch(() => { J.formular.ortWahl = false; c.neuZeichnen(); });
      return p.append(el('div', { class: 'zeile fundhinweis' }, el('b', {}, 'Auf die Fundstelle tippen'), zurueck));
    }
    if (setzt) return neuPanel(p);
    if (J.meldung) p.append(el('p', { class: 'meldung' }, J.meldung));
    if (J.formular) { formular(p); return; }

    const weg = J.wegSel && J.einr.find(x => x.id === J.wegSel && x.geloescht);
    if (weg) return p.append(el('div', { class: 'tool' }, wegZeile(weg), abbruch(() => { J.wegSel = null; J.endFrage = null; c.neuZeichnen(); })));
    const e = J.einr.find(x => x.id === J.sel && !x.geloescht);
    if (!e) {
      // Am Handy bleibt das untere Fenster dann ganz weg, am PC steht ein kurzer Hinweis daneben
      if (!J.meldung) p.append(el('p', { class: 'leer nurpc' }, 'Tippe auf eine Einrichtung in der Karte.'));
      return;
    }
    const t = art(e.typ);
    const zu = knopf('✕', () => { J.sel = null; J.bearb = null; c.neuZeichnen(); }, 'zux');
    zu.title = 'Schließen'; zu.setAttribute('aria-label', 'Einrichtung schließen');
    // Stecknadel führt per Google Maps zur Einrichtung: in der Datumszeile, sonst unter dem ✕
    const hin = el('a', { class: 'btn symbol', href: hinLink(e), target: '_blank', rel: 'noopener', 'aria-label': `Zu ${e.name} navigieren`, title: 'Navigieren' }, symbol(NADEL));
    p.append(el('div', { class: 'detailkopf' }, el('div', {}, el('h3', {}, e.name),
      el('p', { class: 'status' }, `${e.typ} · ${bogenTitel(S.boegen, c.bogenName(e.bogen_id))}${eigen(e) ? '' : ' · Nachbareinrichtung (nur Ansicht)'}`)), t.belegbar ? erfolg(e) : '', J.bearb === e.id && pflegen(e) ? '' : el('div', { class: 'kopfknoepfe' }, el('div', { class: 'kzeile' }, pflegen(e) ? stiftKnopf(e) : '', zu), t.belegbar && !e.gesperrt ? '' : hin)));
    if (J.bearb === e.id && pflegen(e)) return p.append(bearbeiten(e));
    if (!t.belegbar) return;
    const versetzen = () => {
      const b = knopf('', () => umzugBeginnen(e), 'versetzen');
      b.innerHTML = PFEILE + '<span>Versetzen</span>';
      return b;
    };
    if (e.gesperrt) { p.append(el('p', { class: 'meldung' }, `Gesperrt (UVV) – darf nicht besetzt werden.${e.sperrgrund ? ' ' + e.sperrgrund : ''}`)); if (versetzbar(e) && !pflegen(e)) p.append(versetzen()); return; }
    const blick = knopf('', () => sitzblick(e, aufKarte().filter(o => art(o.typ).belegbar)), 'symbol blickknopf');
    blick.innerHTML = AUGE; blick.title = 'Blick vom Sitz'; blick.setAttribute('aria-label', `Blick von ${e.name}`);
    const zeileDatum = datumZeile(); zeileDatum.append(blick, hin); p.append(zeileDatum);
    for (const slot of ['morgen', 'abend']) {
      const b = belegung(e, slot);
      let knopfRechts = '';
      if (belegbar(e)) {
        if (!b) knopfRechts = knopf('Belegen', () => belege(e, slot), 'pri klein');
        else if (b.von_mir || pflegen(e)) knopfRechts = knopf('Aufheben', () => hebeAuf(e, slot), 'klein');
      }
      p.append(el('div', { class: 'slotzeile' }, el('b', {}, ANSITZ[slot]),
        el('span', { class: 'slotstatus ' + (!b ? 'frei' : b.von_mir ? 'ich' : 'belegt') }, belegtText(e, slot)), knopfRechts));
    }
    if (belegbar(e)) p.append(el('div', { class: 'acts zwei' }, knopf('Abschuss melden', () => melden(leereMeldung({ einrichtung_id: e.id, bogen_id: e.bogen_id }))), knopf('Beobachtung', () => {
      J.formular = { art: 'beob', werte: { einrichtung_id: e.id, datum: S.datum, ansitz: J.slot } };
      c.neuZeichnen();
    })));
    // Wer den Stift hat, versetzt dort; Jäger ohne Stift brauchen den Knopf hier
    if (versetzbar(e) && !pflegen(e)) p.append(versetzen());
  }

  /* ---------- ＋ Neue Einrichtung: erst der Platz, dann Art und Name ---------- */
  function modusEnde() { J.neu = false; J.neuOrt = null; J.neuName = ''; J.wegSel = null; J.endFrage = null; J.meldung = ''; c.neuZeichnen(); }
  const modusKopf = titel => el('div', { class: 'pflegekopf' }, el('b', {}, titel));

  function neuPanel(p) {
    const weiter = c.einrichtungWeiter?.();
    const ab = abbruch(() => modusEnde());
    const fertig = weiter ? knopf('Weiter zu den Flächen', () => { modusEnde(); weiter(); }, 'pri') : '';
    p.classList.toggle('neublatt', !!J.neuOrt);
    if (!J.neuOrt) {
      p.append(el('div', { class: 'zleiste' }, ab, fertig));
      return kartenhinweis(J.meldung || 'Auf die Stelle tippen');
    }
    kartenhinweis(J.meldung || null);
    if (!J.arten.some(a => a.name === J.neuTyp)) J.neuTyp = J.arten.length ? J.arten[0].name : '';
    const kacheln = [];
    const gruppe = (titel, kategorie) => {
      const arten = J.arten.filter(a => a.kategorie === kategorie);
      if (!arten.length) return '';
      return el('div', { role: 'group', 'aria-label': titel }, el('h4', {}, titel), el('div', { class: 'artgitter' }, ...arten.map(a => {
        // Nur die Markierung wechseln, nicht neu zeichnen: ein schon getippter Name bleibt stehen
        const b = knopf(a.name, () => { J.neuTyp = a.name; for (const k of kacheln) k.setAttribute('aria-pressed', String(k === b)); }, kategorie === 'ansitz' ? 'art' : 'art sonst');
        b.setAttribute('aria-pressed', String(a.name === J.neuTyp));
        kacheln.push(b);
        return b;
      })));
    };
    const name = el('input', { type: 'text', maxlength: 60, value: J.neuName, placeholder: 'Name (freiwillig)', 'aria-label': 'Name', enterkeyhint: 'done', autocomplete: 'off' });
    name.addEventListener('input', () => { J.neuName = name.value; });
    const ok = el('button', { class: 'btn speichern', type: 'submit', 'aria-label': 'Speichern', title: 'Speichern' }, 'Speichern');
    const form = el('form', { class: 'neuform' }, gruppe('Ansitz', 'ansitz'), gruppe('Sonstiges', 'sonstiges'), name,
      el('div', { class: 'zleiste neuleiste' }, ab, fertig, ok));
    form.addEventListener('submit', ev => { ev.preventDefault(); anlegeSpeichern(); });
    p.append(form);
  }

  /* ---------- ✎ an der Einrichtung: umbenennen, freigeben, versetzen, löschen ---------- */
  function stiftKnopf(e) {
    const b = knopf('✎', () => { J.bearb = e.id; J.meldung = ''; c.neuZeichnen(); }, 'klein icon stift');
    b.title = 'Einrichtung bearbeiten'; b.setAttribute('aria-label', `${e.name} bearbeiten`);
    return b;
  }
  function bearbeiten(e) {
    const t = art(e.typ);
    const name = el('input', { type: 'text', value: e.name, maxlength: 60, 'aria-label': 'Name' });
    const frei = el('input', { type: 'checkbox' }); frei.checked = e.freigegeben;
    const versetzen = knopf('', () => { J.bearb = null; umzugBeginnen(e); }, 'versetzen');
    versetzen.innerHTML = PFEILE + '<span>Versetzen</span>';
    const weg = knopf('Löschen', async () => {
      if (!await frage(`„${e.name}“ löschen?`, 'Löschen')) return;
      aktion(async () => {
        await api.mitBogen(e.bogen_id, () => api.aendern('einrichtungen', `id=eq.${e.id}`, { geloescht: true }));
        J.bearb = null; J.sel = null;
      }, `„${e.name}“ gelöscht.`);
    }, 'loeschen');
    weg.setAttribute('aria-label', 'Einrichtung löschen'); weg.title = 'Löschen';
    const ok = el('button', { class: 'btn speichern', type: 'submit', 'aria-label': 'Speichern', title: 'Speichern' }, 'Speichern');
    const form = el('form', { class: 'einrform' }, name,
      // Freigeben für den Nachbarbogen gibt es nur bei Ansitzeinrichtungen
      ...(t.belegbar ? [el('label', { class: 'chk', title: 'Dort steht nur „belegt“, ohne Namen' }, frei, 'Für den Nachbarbogen sichtbar')] : []),
      versetzen, el('div', { class: 'zleiste' }, abbruch(() => { J.bearb = null; c.neuZeichnen(); }), weg, ok));
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      const werte = { name: name.value.trim() || e.name, ...(t.belegbar ? { freigegeben: frei.checked } : {}) };
      J.bearb = null;
      aktion(() => api.mitBogen(e.bogen_id, () => api.aendern('einrichtungen', `id=eq.${e.id}`, werte)), 'Gespeichert.');
    });
    return form;
  }

  function wegZeile(e) {
    const ansehen = () => {
      J.wegSel = e.id; J.endFrage = null;
      c.karte().setView([e.lat, e.lng], Math.max(c.karte().getZoom(), 17)); c.neuZeichnen();
      // Handy: das untere Fenster verdeckt die Karte, daher die Stelle nach oben schieben
      if (window.matchMedia('(max-width:880px)').matches) c.karte().panBy([0, c.karte().getSize().y * 0.3], { animate: false });
    };
    const zeige = knopf('', ansehen, 'link wegname');
    zeige.title = 'Auf der Karte ansehen';
    zeige.append(el('b', {}, `${e.typ} ${e.name}`), el('span', { class: 'leer' }, ` · ${c.bogenName(e.bogen_id)}`));
    const knoepfe = J.endFrage === e.id
      ? [el('b', { class: 'frage' }, 'Für immer löschen?'),
         knopf('Ja', () => aktion(async () => {
           await api.mitBogen(e.bogen_id, () => api.aufrufen('einrichtung_loeschen', { p_einr: e.id }));
           J.endFrage = null; J.wegSel = null;
         }, `„${e.name}“ endgültig gelöscht.`), 'klein gefahr'),
         knopf('Nein', () => { J.endFrage = null; c.neuZeichnen(); }, 'klein')]
      : [knopf('⌖ Ansehen', ansehen, 'klein'),
         knopf('Reaktivieren', () => aktion(async () => {
           await api.mitBogen(e.bogen_id, () => api.aendern('einrichtungen', `id=eq.${e.id}`, { geloescht: false }));
           J.wegSel = null;
         }, `„${e.name}“ ist wieder da.`), 'klein'),
         knopf('Endgültig löschen', () => { J.endFrage = e.id; c.neuZeichnen(); }, 'klein loeschen')];
    const z = el('div', { class: 'wegzeile' + (J.wegSel === e.id ? ' gewaehlt' : '') }, zeige, el('div', { class: 'zeile' }, ...knoepfe));
    if (J.endFrage === e.id) z.append(el('span', { class: 'leer' }, 'Streckenliste und Prüfprotokoll behalten den Namen. Belegungen und offene Mängel werden mit gelöscht.'));
    return z;
  }

  /* ---------- Listen unter der Karte ---------- */
  const tabelle = (kopf, zeilen) => {
    const t = el('table', { class: 'stack' }, el('thead', {}, el('tr', {}, ...kopf.map(k => el('th', {}, k)))));
    const tb = el('tbody'); for (const z of zeilen) { [...z.children].forEach((td, i) => { if (kopf[i]) td.dataset.l = kopf[i]; }); tb.append(z); } t.append(tb);
    return el('div', { class: 'scroll' }, t);
  };
  const zeile = (...zellen) => el('tr', {}, ...zellen.map((z, i) => (z instanceof Node) ? el('td', {}, z) : el('td', {}, String(z))));
  const farbText = (text, farbe) => el('span', { style: `font-weight:600;color:${farbe}` }, text);

  // Zeitraum der Streckenliste: ohne Wahl das laufende Jagdjahr ab 1.4. bis heute
  const zeitraum = bogen => J.zeitraum.get(bogen) || { von: jagdjahrBeginn(c.heute()), bis: c.heute() };
  const imZeitraum = (a, bogen) => { const z = zeitraum(bogen); return a.datum >= z.von && a.datum <= z.bis; };
  const punktDatum = d => d.split('-').reverse().join('.');
  const zeitraumText = bogen => `${punktDatum(zeitraum(bogen).von)} – ${punktDatum(zeitraum(bogen).bis)}`;

  function streckeText(bogenId) {
    const l = J.abs.filter(a => a.bogen_id === bogenId && imZeitraum(a, bogenId)).sort((x, y) => (x.datum < y.datum ? -1 : 1));
    return [`Streckenliste ${bogenTitel(S.boegen, c.bogenName(bogenId))}, ${zeitraumText(bogenId)}`, ...l.map(a =>
      `${datumKurz(a.datum)} ${ansitzText(a)} – ${abschussText(a)}, ${alterText(a)}, ${kgText(a)} – ${einrName(a)} – ${wer(a)}${a.vermerk ? ` – ${a.vermerk}` : ''}`)].join('\n');
  }

  // Dieselben Stücke wie in der Liste, älteste zuerst: als Excel-Datei und als Druckansicht (dort „Als PDF speichern“)
  const imExport = bogenId => J.abs.filter(a => a.bogen_id === bogenId && imZeitraum(a, bogenId)).sort((x, y) => (x.datum < y.datum ? -1 : x.datum > y.datum ? 1 : x.id - y.id));
  const summenZeilen = l => [...new Set(l.map(a => a.wildart))].sort((x, y) => ALLE.indexOf(x) - ALLE.indexOf(y)).map(w => {
    const erlegt = l.filter(a => a.wildart === w && !a.fallwild), fall = l.filter(a => a.wildart === w && a.fallwild);
    return [w, stueck(erlegt), stueck(erlegt.filter(a => a.geschlecht === 'männlich')), stueck(erlegt.filter(a => a.geschlecht === 'weiblich')), stueck(fall)];
  });
  const SUMMEN_KOPF = ['Wildart', 'Erlegt', 'davon männlich', 'davon weiblich', 'Fallwild'];

  function streckeExcel(bogenId) {
    const l = imExport(bogenId), z = zeitraum(bogenId), soll = planFuerExport(bogenId);
    herunterladen(xlsx([
      ...(soll ? [{ name: 'Abschussplan', breiten: [26, 10, 10, 10, 12, 12], kopf: PLAN_KOPF, zeilen: soll.zeilen }] : []),
      { name: 'Strecke', breiten: [12, 10, 16, 18, 11, 8, 8, 10, 12, 20, 22, 30],
        kopf: ['Datum', 'Ansitz', 'Wildart', 'Klasse', 'Geschlecht', 'Anzahl', 'Alter', 'Gewicht kg', 'Fallwild', 'Einrichtung', 'Erleger/Melder', 'Bemerkung'],
        zeilen: l.map(a => [{ datum: a.datum }, ansitzText(a), a.wildart, a.klasse, a.geschlecht, a.anzahl || 1, a.alter_jahre, a.gewicht_kg == null ? null : Number(a.gewicht_kg),
          a.fallwild ? ursache(a) : null, einrName(a), a.erleger_name, a.vermerk]) },
      { name: 'Summen', breiten: [20, 10, 16, 16, 10], kopf: SUMMEN_KOPF, zeilen: summenZeilen(l) },
    ]), `Streckenliste_${c.bogenName(bogenId).replace(/[^\p{L}\p{N}]+/gu, '-')}_${z.von}_bis_${z.bis}.xlsx`);
  }

  function streckeDrucken(bogenId) {
    const tab = (kopf, zeilen) => el('table', {}, el('thead', {}, el('tr', {}, ...kopf.map(k => el('th', {}, k)))), el('tbody', {}, ...zeilen.map(z => zeile(...z))));
    const l = imExport(bogenId), soll = planFuerExport(bogenId);
    const d = el('div', { id: 'druck', class: 'quer strecke' }, el('section', {},
      el('h2', {}, `Streckenliste ${bogenTitel(S.boegen, c.bogenName(bogenId))}`), el('p', {}, `Zeitraum ${zeitraumText(bogenId)}, Stand ${punktDatum(c.heute())}`),
      tab(['Datum', 'Wildart', 'Klasse', 'Anzahl', 'Alter', 'kg', 'Fallwild', 'Einrichtung', 'Erleger/Melder', 'Bemerkung'],
        l.map(a => [punktDatum(a.datum), a.wildart, klasseText(a), a.anzahl || 1, a.alter_jahre ?? '', a.gewicht_kg == null ? '' : zahl(a.gewicht_kg, 1),
          a.fallwild ? ursache(a) : '', einrName(a), wer(a), a.vermerk || ''])),
      el('h3', {}, 'Summen'), tab(SUMMEN_KOPF, summenZeilen(l)),
      ...(soll ? [el('h3', {}, `Abschussplan: ${soll.text}`), tab(PLAN_KOPF, soll.zeilen.map(r => r.map(v => (typeof v === 'number' ? zahlText(v) : v))))] : [])));
    document.querySelector('#druck')?.remove();
    document.body.append(d);
    window.print();
  }

  // Zeile nach links wischen: löschen bzw. Streichung beantragen (verschoben werden die Zellen, nicht die Zeile)
  function wischen(tr, tun) {
    let start = null, dx = 0;
    const schieben = x => { for (const td of tr.children) td.style.transform = x ? `translateX(${x}px)` : ''; tr.classList.toggle('wischt', !!x); };
    const zurueck = () => { start = null; dx = 0; schieben(0); };
    tr.classList.add('wischbar');
    tr.addEventListener('touchstart', ev => { start = ev.touches.length === 1 ? ev.touches[0] : null; dx = 0; }, { passive: true });
    tr.addEventListener('touchmove', ev => {
      if (!start) return;
      const x = ev.touches[0].clientX - start.clientX, y = ev.touches[0].clientY - start.clientY;
      if (!dx && Math.abs(y) > Math.abs(x)) { start = null; return; }   // senkrecht: scrollen
      if (!dx && x > -12) return;
      dx = Math.min(0, x);
      schieben(Math.max(dx, -120));
    }, { passive: true });
    tr.addEventListener('touchend', () => { const genug = dx < -90; zurueck(); if (genug) tun(); });
    tr.addEventListener('touchcancel', zurueck);
  }
  const abschussLoeschen = async a => {
    if (await frage('Diesen Abschuss wirklich löschen?', 'Löschen')) aktion(() => api.mitBogen(a.bogen_id, () => api.loeschen('abschuesse', `id=eq.${a.id}`)), 'Abschuss gelöscht.');
  };
  const streichungBeantragen = async a => {
    if (!await frage(`Streichung beantragen: ${abschussText(a)} vom ${datumKurz(a.datum)}? Der Admin Revierbogen entscheidet.`, 'Beantragen')) return;
    aktion(() => api.mitBogen(a.bogen_id, () => api.aufrufen('antrag_stellen', {
      p_abschuss: a.id, p_werte: a, p_loeschen: true, p_bemerkung: null,
    })), 'Antrag gesendet. Der Admin Revierbogen entscheidet darüber.');
  };
  const alterText = a => a.alter_jahre == null ? '–' : `${a.alter_jahre} J.`;
  const kgText = a => (a.gewicht_kg == null ? '–' : zahl(a.gewicht_kg, 1) + ' kg');
  const ansitzText = a => ANSITZ[a.ansitz] || '';
  const ursache = a => (a.fallwild === 'verkehr' ? 'Verkehr' : 'Sonstiges');
  const klasseText = a => a.klasse || a.geschlecht || (a.anzahl > 1 ? `${a.anzahl} Stück` : '–');
  const datumZwei = d => new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });

  // Beobachtungen: je eine Zeile, nach jeder Überschrift sortierbar; Antippen zeigt den ganzen Text
  const beobSort = { feld: 'datum', ab: true };
  const offeneBeob = new Set();
  function beobTabelle() {
    const felder = [['datum', 'Datum', b => b.datum + (b.ansitz === 'abend' ? '1' : '0')], ['ansitz', 'Ansitz', b => ANSITZ[b.ansitz]],
      ['einr', 'Einrichtung', einrName], ['text', 'Beobachtung', b => b.text]];
    const wert = felder.find(f => f[0] === beobSort.feld)[2];
    const liste = [...J.beob].sort((x, y) => String(wert(x)).localeCompare(String(wert(y)), 'de') * (beobSort.ab ? -1 : 1));
    const kopf = el('tr', {}, ...felder.map(([k, name]) => {
      const b = knopf(name + (beobSort.feld === k ? (beobSort.ab ? ' ▾' : ' ▴') : ''), () => {
        if (beobSort.feld === k) beobSort.ab = !beobSort.ab; else { beobSort.feld = k; beobSort.ab = k === 'datum'; }
        zeichneListen();
      }, 'sortknopf');
      return el('th', {}, b);
    }));
    const tb = el('tbody');
    for (const b of liste) {
      const loeschen = async () => { if (await frage('Diese Beobachtung löschen?', 'Löschen')) aktion(() => api.loeschen('beobachtungen', `id=eq.${b.id}`), 'Beobachtung gelöscht.'); };
      const weg = knopf('Löschen', loeschen, 'klein loeschen');
      weg.setAttribute('aria-label', 'Beobachtung löschen');
      const details = el('tr', { class: 'detail' }, el('td', { colspan: '4' }, el('div', {}, b.text), el('div', { class: 'leer' }, einrName(b)), weg));
      details.hidden = !offeneBeob.has(b.id);
      const tr = el('tr', {}, el('td', {}, datumZwei(b.datum)), el('td', {}, ANSITZ[b.ansitz]), el('td', {}, einrName(b)), el('td', { class: 'btext' }, b.text));
      tr.addEventListener('click', () => { details.hidden = !details.hidden; offeneBeob[details.hidden ? 'delete' : 'add'](b.id); });
      wischen(tr, loeschen);
      tb.append(tr, details);
    }
    return el('table', { class: 'kurz beob' }, el('thead', {}, kopf), tb);
  }

  // Kleine Tabelle für „Meine“ und „Strecke“: Datum, Wildart, Geschlecht; der Rest hinter ⓘ
  const offeneDetails = new Set();
  const formularOeffnen = (art, a) => {
    J.formular = { art, abschuss: a, werte: { ...a } }; J.reiter = 'karte'; c.neuZeichnen(); document.querySelector('#rollbereich').scrollTo({ top: 0, behavior: 'smooth' });
  };
  const kleineTabelle = (liste, strecke = false) => {
    const tb = el('tbody');
    for (const a of liste) {
      const antrag = J.antr.filter(x => x.abschuss_id === a.id).sort((x, y) => (x.id < y.id ? 1 : -1))[0];
      const offen = antrag && antrag.status === 'offen';
      const darf = darfEntscheiden(a.bogen_id), admin = strecke && darf;
      const paare = [...(strecke ? [['Erleger', wer(a)]] : []), ...(a.fallwild ? [['Fallwild', ursache(a)]] : []), ...(a.anzahl > 1 ? [['Anzahl', String(a.anzahl)]] : []),
        ...(a.ansitz ? [['Ansitz', ansitzText(a)]] : []), ['Einrichtung', einrName(a)], ...(a.alter_jahre == null ? [] : [['Alter', alterText(a)]]),
        ...(a.gewicht_kg == null ? [] : [['Gewicht', kgText(a)]]), ...(a.vermerk ? [['Bemerkung', a.vermerk]] : []), ...(antrag ? [['Antrag', offen ? 'wartet auf Entscheidung' : antrag.status]] : [])];
      const inhalt = el('td', { colspan: '4' }, ...paare.map(([k, v]) => el('div', {}, el('span', { class: 'leer' }, k + ': '), v)));
      if (a.foto_pfad && (a.erleger_id === api.meineId() || darfEntscheiden(a.bogen_id)))
        inhalt.append(knopf('Foto', () => fotoZeigen(a.foto_pfad, el, `${abschussText(a)} – ${datumKurz(a.datum)}`), 'klein'));
      if (a.lat != null) inhalt.append(el('a', { class: 'btn klein', href: hinLink(a), target: '_blank', rel: 'noopener' }, 'Zum Fundort'));
      if (darf) inhalt.append(knopf('Löschen', () => abschussLoeschen(a), 'klein loeschen'));
      const schluessel = (strecke ? 's' : 'm') + a.id;
      const details = el('tr', { class: 'detail' }, inhalt);
      details.hidden = !offeneDetails.has(schluessel);
      const info = knopf('ⓘ', () => { details.hidden = !details.hidden; offeneDetails[details.hidden ? 'delete' : 'add'](schluessel); info.setAttribute('aria-expanded', String(!details.hidden)); }, 'klein icon');
      info.setAttribute('aria-label', 'Details'); info.setAttribute('aria-expanded', String(!details.hidden));
      const tasten = el('td', { class: 'tasten' }, info);
      if (!strecke && offen) tasten.append(el('span', { class: 'wartet', title: 'Änderung beantragt' }, '⏳'));
      else if (!strecke || admin) {
        const text = strecke ? 'Ändern' : 'Änderung beantragen';
        const stift = knopf('✎', () => formularOeffnen(strecke ? 'aendern' : 'antrag', a), 'klein icon stift');
        stift.setAttribute('aria-label', text); stift.title = text;
        tasten.append(stift);
      }
      const kurz = new Date(a.datum + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
      const tr = el('tr', {}, el('td', {}, kurz), el('td', {}, a.wildart, ...(a.fallwild ? [el('span', { class: 'leer' }, ' Fallwild')] : [])), el('td', {}, klasseText(a)), tasten);
      // Wischen: wer entscheiden darf, löscht; alle anderen beantragen die Streichung ihrer eigenen Meldung
      if (darf) wischen(tr, () => abschussLoeschen(a));
      else if (!strecke && !offen) wischen(tr, () => streichungBeantragen(a));
      tb.append(tr, details);
    }
    return el('table', { class: 'kurz' }, el('thead', {}, el('tr', {}, ...['Datum', 'Wildart', 'Klasse', ''].map(k => el('th', {}, k)))), tb);
  };

  const antragText = x => [`${datumKurz(x.datum)} ${ansitzText(x)}`.trim(), einrName(x), abschussText(x), alterText(x), kgText(x), x.vermerk].filter(t => t && t !== '–').join(', ');

  function zeichneListen() {
    reiter();
    const m = document.querySelector('#jmeldung'); m.textContent = J.meldung; m.hidden = !J.meldung || J.reiter === 'karte';
    document.querySelector('#jbelhead').textContent = 'Belegung';
    const bel = document.querySelector('#jbel'); bel.replaceChildren();
    const orte = sichtbar().filter(e => art(e.typ).belegbar)
      .sort((x, y) => (c.bogenName(x.bogen_id) + x.name).localeCompare(c.bogenName(y.bogen_id) + y.name, 'de'));
    const dat = el('input', { type: 'date', value: S.datum, 'aria-label': 'Jagdtag' });
    dat.addEventListener('change', () => dat.value && c.datumSetzen(dat.value));
    bel.append(el('div', { class: 'zeile datumzeile' },
      knopf('‹', () => c.datumSetzen(tagPlus(S.datum, -1)), 'klein icon'), dat,
      knopf('›', () => c.datumSetzen(tagPlus(S.datum, 1)), 'klein icon'),
      el('span', { class: 'leer' }, 'Feld antippen: belegen oder aufheben.')));
    // Ein Feld pro Ansitz: anklicken = belegen, nochmal anklicken = aufheben
    const feldFuer = (e, slot) => {
      const b = belegung(e, slot), klasse = 'slot ' + (e.gesperrt ? 'belegt' : !b ? 'frei' : b.von_mir ? 'ich' : 'belegt');
      const text = `${ANSITZ[slot]}: ${belegtText(e, slot)}`;
      if (!belegbar(e)) return el('span', { class: klasse + ' still' }, text);
      const darf = !b || b.von_mir || pflegen(e);
      const k = el('button', { class: klasse, type: 'button',
        title: !b ? 'Anklicken zum Belegen' : b.von_mir ? 'Anklicken zum Aufheben' : darf ? 'Fremde Belegung aufheben (Planer)' : 'Belegt' }, text);
      if (!darf) k.disabled = true;
      k.addEventListener('click', async () => {
        if (!b) return belege(e, slot);
        if (!b.von_mir && !await frage(`Belegung von ${b.name || 'anderem Jäger'} wirklich aufheben?`, 'Aufheben')) return;
        hebeAuf(e, slot);
      });
      return k;
    };
    bel.append(orte.length ? el('div', { class: 'msgs' }, ...orte.map(e => el('div', { class: 'msg beleg' },
      el('b', {}, `${e.typ} ${e.name}`, ...(istAdmin() || c.bogenIds('jagd').length > 1 ? [el('span', { class: 'leer' }, ` · ${c.bogenName(e.bogen_id)}`)] : [])),
      el('div', { class: 'acts zwei' }, feldFuer(e, 'morgen'), feldFuer(e, 'abend')))))
      : el('p', { class: 'leer' }, 'Noch keine Ansitzeinrichtungen angelegt.'));

    const meine = J.abs.filter(a => a.erleger_id === api.meineId());
    const mine = document.querySelector('#jmine'); mine.replaceChildren();
    if (wartend.length) { mine.append(wartendeBox()); const klapp = mine.closest('details'); if (klapp) klapp.open = true; }
    mine.append(meine.length ? kleineTabelle(meine) : el('p', { class: 'leer' }, 'Du hast noch keine Abschüsse gemeldet.'));

    const beob = document.querySelector('#jbeob'); beob.replaceChildren();
    beob.append(J.beob.length ? beobTabelle() : el('p', { class: 'leer' }, 'Noch keine Beobachtungen. Tippe auf eine Ansitzeinrichtung und wähle „Beobachtung“.'));

    // Admin Revierbogen und Revieradmin: offene Anträge und Streckenliste
    const plan = document.querySelector('#jplaner'); plan.replaceChildren();
    if (!darfStrecke()) return;
    const offen = offeneAntraege();
    plan.append(abschnitt('Offene Änderungsanträge', offen.length ? el('div', { class: 'msgs' }, ...offen.map(x => {
      const a = J.abs.find(y => y.id === x.abschuss_id);
      const neu = x.loeschen ? 'Meldung streichen' :
        antragText(x);
      return el('div', { class: 'msg' }, el('b', {}, `Antrag von ${x.antragsteller_name}`),
        el('p', { class: 'leer' }, 'Bisher: ' + (a ? antragText(a) : '–')),
        el('p', {}, 'Vorschlag: ' + neu), x.bemerkung ? el('p', { class: 'leer' }, 'Bemerkung: ' + x.bemerkung) : '',
        el('div', { class: 'zeile' },
          knopf('Annehmen', () => aktion(() => api.mitBogen(x.bogen_id, () => api.aufrufen('antrag_entscheiden', { p_antrag: x.id, p_annehmen: true })), 'Antrag angenommen.'), 'pri'),
          knopf('Ablehnen', () => aktion(() => api.mitBogen(x.bogen_id, () => api.aufrufen('antrag_entscheiden', { p_antrag: x.id, p_annehmen: false })), 'Antrag abgelehnt.'))));
    })) : el('p', { class: 'leer' }, 'Keine offenen Anträge.')));

    zeichneStrecke(plan);
  }

  // Von–bis und drei Schnellwahlen; ein zweiter Tipp auf die gewählte führt zum laufenden Jagdjahr zurück.
  // Neu gezeichnet wird nur die Liste darunter, damit die Datumsauswahl am Handy offen bleibt.
  function streckenFilter(bogen, neu) {
    const feld = (text, art) => {
      const i = el('input', { type: 'date', 'data-art': art });
      i.addEventListener('change', () => {
        if (!i.value) return;
        const z = { ...zeitraum(bogen), wahl: null, [art]: i.value };
        if (z.von > z.bis) z[art === 'von' ? 'bis' : 'von'] = i.value;
        J.zeitraum.set(bogen, z); zeigen(); neu();
      });
      return i;
    };
    const von = feld('Von', 'von'), bis = feld('Bis', 'bis');
    const tasten = [['woche', 'Letzte Woche'], ['monat', 'Letzter Monat'], ['jahr', 'Letztes Jahr']].map(([wahl, text]) => {
      const b = knopf(text, () => {
        if (zeitraum(bogen).wahl === wahl) J.zeitraum.delete(bogen); else J.zeitraum.set(bogen, { ...schnellwahl(wahl, c.heute()), wahl });
        zeigen(); neu();
      }, 'klein');
      b.dataset.wahl = wahl;
      return b;
    });
    function zeigen() {
      von.value = zeitraum(bogen).von; bis.value = zeitraum(bogen).bis;
      for (const b of tasten) {
        const an = zeitraum(bogen).wahl === b.dataset.wahl;
        b.classList.toggle('pri', an); b.setAttribute('aria-pressed', String(an));
      }
    }
    zeigen();
    return el('div', { class: 'streckenfilter' }, el('label', {}, 'Von', von), el('label', {}, 'Bis', bis), el('div', { class: 'schnell' }, ...tasten));
  }

  // Bis zu vier Kästchen mit den erlegten Stücken; Fallwild steht gesondert darunter
  const gruppe = w => (w === 'Rotwild' || w === 'Rehwild' ? w : FEDERWILD.includes(w) ? 'Federwild' : 'Sonstiges Wild');
  const geschlechter = l => {
    const m = l.filter(a => a.geschlecht === 'männlich').length, w = l.filter(a => a.geschlecht === 'weiblich').length;
    return m + w ? `${m} m, ${w} w` : '';
  };
  const kaestchen = alle => {
    const l = alle.filter(a => !a.fallwild), fall = alle.filter(a => a.fallwild);
    const kacheln = el('div', { class: 'kpis strecke' }, ...['Rotwild', 'Rehwild', 'Sonstiges Wild', 'Federwild'].filter(name => l.some(a => gruppe(a.wildart) === name)).map(name => {
      const seine = l.filter(a => gruppe(a.wildart) === name);
      const inhalt = [el('b', {}, String(stueck(seine))), el('span', {}, name), el('span', {}, geschlechter(seine))];
      if (name === 'Rotwild' || name === 'Rehwild') return el('div', { class: 'kpi' }, ...inhalt);
      const b = el('button', { class: 'kpi auf', type: 'button', 'aria-label': `${name}: Wildarten anzeigen` }, ...inhalt);
      b.addEventListener('click', () => {
        const arten = [...new Set(seine.map(a => a.wildart))].sort((x, y) => ALLE.indexOf(x) - ALLE.indexOf(y));
        hinweis([name, ...arten.map(w => { const x = seine.filter(a => a.wildart === w), g = geschlechter(x); return `${w}: ${stueck(x)}${g ? ` (${g})` : ''}`; })].join('\n'));
      });
      return b;
    }));
    const verkehr = stueck(fall.filter(a => a.fallwild === 'verkehr'));
    return el('div', {}, kacheln, ...(fall.length ? [el('p', { class: 'leer' }, `Fallwild: ${stueck(fall)} (Verkehr ${verkehr}, Sonstiges ${stueck(fall) - verkehr})`)] : []));
  };

  // Je Bogen: Summen, darunter der Zeitraum, dann die einzelnen Abschüsse
  function zeichneStrecke(plan) {
    const bogenIds = istAdmin() ? c.boegenGeordnet().map(b => b.id) : c.adminBogenIds();
    for (const id of bogenIds) {
      const summen = el('div', {}), eintraege = el('div', {}), trophaeen = el('div', {});
      const fuellen = () => {
        const l = J.abs.filter(a => a.bogen_id === id && imZeitraum(a, id));
        const tro = l.filter(a => a.wildart === 'Rehwild' && a.geschlecht === 'männlich' && (a.alter_jahre == null || a.alter_jahre >= 1));
        // Weniger Kästchen lassen den Platz stehen, damit der Zeitraum darunter nicht wandert
        if (summen.offsetHeight) summen.style.minHeight = `${summen.offsetHeight}px`;
        summen.replaceChildren(kaestchen(l));
        eintraege.replaceChildren(l.length ? kleineTabelle(l, true) : el('p', { class: 'leer' }, 'Keine Abschüsse in diesem Zeitraum.'));
        trophaeen.replaceChildren(tro.length ? tabelle(['Datum', 'Alter', 'kg', 'Einrichtung', 'Erleger'], tro.map(a =>
          zeile(datumKurz(a.datum), a.alter_jahre == null ? '–' : `${a.alter_jahre} ${a.alter_jahre === 1 ? 'Jahr' : 'Jahre'}`, a.gewicht_kg == null ? '–' : zahl(a.gewicht_kg, 1), einrName(a), wer(a))))
          : el('p', { class: 'leer' }, 'Keine Rehböcke gemeldet.'));
      };
      fuellen();
      const kop = knopf(`Streckenliste ${c.bogenName(id)} kopieren`, async () => {
        try { await navigator.clipboard.writeText(streckeText(id)); kop.textContent = 'Kopiert'; } catch { kop.textContent = 'Kopieren nicht möglich'; }
        setTimeout(() => { kop.textContent = `Streckenliste ${c.bogenName(id)} kopieren`; }, 1800);
      });
      if (J.plaene) plan.append(abschussPlanAbschnitt(id, bogenIds.length));
      plan.append(abschnitt('Strecke ' + c.bogenName(id), summen, streckenFilter(id, fuellen), eintraege,
        el('div', { class: 'zeile', style: 'margin-top:10px' }, knopf('Excel', () => streckeExcel(id)), knopf('PDF', () => streckeDrucken(id))),
        el('div', { class: 'zeile', style: 'margin-top:8px' }, kop)));
      plan.append(abschnitt(bogenIds.length > 1 ? `Trophäenschau ${c.bogenName(id)}` : 'Trophäenschau: Rehböcke', trophaeen));
    }
  }

  /* ---------- Abschussplan ---------- */
  const plaeneVon = bogenId => (J.plaene || []).filter(p => p.bogen_id === bogenId);
  function abschussPlanAbschnitt(bogenId, mehrere) {
    let zustand = J.planform.get(bogenId);
    if (!zustand) J.planform.set(bogenId, zustand = { form: null });
    const titel = mehrere > 1 ? `Abschussplan ${c.bogenName(bogenId)}` : 'Abschussplan';
    const inhalt = el('div', {});
    const zeichne = () => inhalt.replaceChildren(planInhalt({
      el, knopf, zustand, plaene: plaeneVon(bogenId), abschuesse: J.abs.filter(a => a.bogen_id === bogenId), heute: c.heute(), neuZeichnen: zeichne,
      speichern: f => {
        const wert = { beginn: f.beginn, jahre: f.jahre, fallwild_zaehlt: f.fallwild_zaehlt, soll: f.soll };
        aktion(async () => {
          try {
            const r = await api.mitBogen(bogenId, () => (f.id ? api.aendern('abschussplaene', `id=eq.${f.id}`, wert)
              : api.einfuegen('abschussplaene', { revier_id: c.S.revierId, bogen_id: bogenId, ...wert })));
            if (!r.length) throw new Error('Änderung nicht erlaubt.');
          } catch (e) { throw e.code === '23505' ? new Error(`Für ${jahrText(f.beginn)} gibt es schon einen Plan.`) : e; }
          zustand.form = null;
        }, 'Abschussplan gespeichert.');
      },
      loeschen: async f => {
        if (!await frage('Diesen Abschussplan wirklich löschen? Die Abschüsse bleiben.', 'Löschen')) return;
        aktion(async () => { await api.mitBogen(bogenId, () => api.loeschen('abschussplaene', `id=eq.${f.id}`)); zustand.form = null; }, 'Abschussplan gelöscht.');
      },
    }));
    zeichne();
    return abschnitt(titel, inhalt);
  }
  // Für Excel und PDF: der laufende Plan des Bogens
  const PLAN_KOPF = ['Wild', 'Jagdjahr', 'Ist Jahr', 'Soll Jahr', 'Ist gesamt', 'Soll gesamt'];
  function planFuerExport(bogenId) {
    const p = waehlePlan(plaeneVon(bogenId), c.heute());
    if (!p) return null;
    const s = planStand(p, J.abs.filter(a => a.bogen_id === bogenId), c.heute());
    return { text: planZeitraum(p), zeilen: s.zeilen.map(z => [zeilenName(z), jahrText(s.jahr), z.imJahr, Math.round(z.jahresSoll * 10) / 10, z.gesamt, z.anzahl]) };
  }

  // Aus dem Einrichtungsassistenten: gleich im Anlegen-Modus starten
  function anlegen() { J.reiter = 'karte'; J.neu = true; J.neuOrt = null; J.neuName = ''; J.bearb = null; J.wegSel = null; J.zu = false; J.meldung = ''; J.sel = null; J.formular = null; c.neuZeichnen(); }
  // Für „Revier verwalten“: gelöschte Einrichtungen (nur die, die man verwalten darf) und eine davon auf der Karte zeigen
  const geloeschte = async () => { await laden(); return J.einr.filter(e => e.geloescht && pflegen(e)).map(e => ({ id: e.id, text: `${e.typ} ${e.name}`, bogen: c.bogenName(e.bogen_id) })); };
  function zeigeWeg(id) {
    const e = J.einr.find(x => x.id === id && x.geloescht);
    if (!e) return;
    J.reiter = 'karte'; J.sel = null; J.formular = null; J.neu = false; J.wegSel = id; J.endFrage = null; J.zu = false; J.meldung = '';
    c.neuZeichnen();
    c.karte().setView([e.lat, e.lng], Math.max(c.karte().getZoom(), 17));
    // Handy: das untere Fenster verdeckt die Karte, daher die Stelle nach oben schieben
    if (window.matchMedia('(max-width:880px)').matches) c.karte().panBy([0, c.karte().getSize().y * 0.3], { animate: false });
  }
  // Bogen der angetippten Einrichtung: für ihn gelten dann die Rechte
  const gewaehlterBogen = () => (J.sel && ['karte', 'belegung'].includes(J.reiter) ? bogenDerEinr(J.sel) : null);
  return { gewaehlterBogen, laden, aktivieren, deaktivieren, zeichneKarte, zeichnePanel, zeichneListen, menueStand, waehle, ladeAntraege, anlegen, geloeschte, zeigeWeg, darfAnlegen: istPlaner };
}
