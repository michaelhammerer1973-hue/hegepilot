import { LAENDER, setzeLand } from './karten.js';
// „Revier verwalten“: Mitglieder und ihre Rechte, Einladungen, Pflichtfelder, Revierbögen und Teams.
// Die Datenbank prüft jede Änderung; der Admin Revierbogen sieht nur seinen Bogen.
import { alterPflicht, gewichtPflicht, fotoPflicht } from './pflicht.js';
import * as api from './api.js';
import * as abr from './abrechnung.js';
import { link } from './recht.js';
import { linkKasten, rolleText, ROLLENTEXT } from './einladung.js';
import { handyNummer } from './flaechen.js';
import { SCHALEN, HAARWILD, FEDERWILD, istSchalen, istTrophaee } from './wildarten.js';
import { sortiere } from './reihenfolge.js';
import { gaesteAbschnitt } from './gaeste.js';
import { polygon, ueberlappt, ecken, hektar } from './zeichnen.js';
import { frage, hinweis, namenFelder, nachNachname, vorgabeBogen, merkeBogen } from './dialog.js';

// Gesamte Fläche aller äußeren Ringe einer Grenze in Hektar
const grenzeHa = geo => (geo?.features || []).reduce((s, f) => s + (f.geometry.type === 'Polygon' ? hektar(f.geometry.coordinates[0].map(([lng, lat]) => [lat, lng])) : 0), 0);

// Umrisse aus einer KML-Datei (z. B. aus dem BayernAtlas exportiert)
export function leseKml(text) {
  const xml = new DOMParser().parseFromString(text, 'application/xml');
  const features = [...xml.getElementsByTagName('Polygon')].map(p => {
    const ringe = [...p.getElementsByTagName('coordinates')].map(c => c.textContent.trim().split(/\s+/).map(t => t.split(',').slice(0, 2).map(Number)));
    if (!ringe.length || ringe.some(r => r.length < 4 || r.some(x => x.length !== 2 || x.some(isNaN)))) throw new Error('Die KML-Datei enthält unvollständige Umrisse.');
    return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: ringe } };
  });
  if (!features.length) throw new Error('In der Datei ist keine Fläche (Polygon). Bitte im BayernAtlas eine Fläche zeichnen und als KML exportieren.');
  return { type: 'FeatureCollection', features };
}

export function erzeugeVerwaltung({ S, el, adminModus, bogenName, jetzigerBogen, revierName, zeichner, flaechen, scheine, waehleBogen, karteZeigen, neuLaden, einrichtungen }) {
  const V = { reiter: 'mitglieder', mitglieder: [], einladungen: [], konten: [], archiv: [], regeln: [], stand: null, rechnung: null, uebergabe: null, bogen: null, arten: [], geloeschte: [], archivOffen: false, meldung: '', link: null, offen: null, neu: false, neuLw: false, weg: null, landwirt: null, suche: '', reihenfolge: null, namen: new Map(), bloecke: new Set(), pruefe: null };
  let dialog = null;

  const admin = () => adminModus();
  const meineBoegen = () => (admin() ? S.boegen : S.boegen.filter(b =>
    S.rollen.some(r => r.revier_id === S.revierId && r.rolle === 'bogenadmin' && r.bogen_id === b.id)));
  const teams = bogen => S.teams.filter(t => t.bogen_id === bogen);

  const knopf = (text, fn, klasse = '') => {
    const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text);
    b.addEventListener('click', fn);
    return b;
  };
  const wahl = (paare, wert) => {
    const s = el('select', {}, ...paare.map(([v, t]) => el('option', { value: v }, t)));
    s.value = String(wert ?? '');
    return s;
  };
  const feld = (name, node) => el('label', { class: 'feld' }, name, node);

  const revierAdmin = () => S.admins.some(a => a.revier_id === S.revierId);
  async function laden() {
    V.geloeschte = einrichtungen.darf() ? await einrichtungen.geloeschte().catch(() => []) : [];
    if (nurEinrichtungen()) return;
    V.stand = (await api.aufrufen('abrechnung_stand', { p_revier: S.revierId }).catch(() => []))[0] || null;
    V.rechnung = revierAdmin() ? (await api.abfragen('rechnungsdaten', `revier_id=eq.${S.revierId}&select=*`).catch(() => []))[0] || null : null;
    V.speicher = revierAdmin() ? (await api.aufrufen('speicher_stand', { p_revier: S.revierId }).catch(() => []))[0] || null : null;
    // Reste eines abgebrochenen Löschens entfernen, dann die Fotos je Jagdjahr
    if (V.speicher && admin()) await abr.fotoLoeschen(S.revierId, null).catch(() => {});
    V.jahre = V.speicher && admin() ? await api.aufrufen('fotos_jahre', { p_revier: S.revierId }).catch(() => []) : [];
    V.uebergabe = revierAdmin() ? (await api.aufrufen('uebergaben_offen').catch(() => [])).find(u => u.revier_id === S.revierId && !u.an_mich) || null : null;
    [V.mitglieder, V.einladungen, V.konten, V.archiv, V.regeln, V.gewicht] = await Promise.all([
      api.aufrufen('mitglieder', { p_revier: S.revierId }),
      api.abfragen('einladungen', `revier_id=eq.${S.revierId}&eingeloest_am=is.null&revier_admin=is.false&order=erstellt_am.desc`
        + '&select=id,name,bogen_id,kitz_rolle,team_id,jagd_rolle,revier_admin,gueltig_bis,landwirt_id,drohnenpilot'),
      api.aufrufen('landwirt_konten', { p_revier: S.revierId }),
      api.aufrufen('archiv_liste', { p_revier: S.revierId }).catch(() => []),
      api.jeBogen(meineBoegen().map(b => b.id), () => api.abfragen('foto_regeln', `revier_id=eq.${S.revierId}&select=*`), r => `${r.bogen_id} ${r.wildart} ${r.geschlecht}`).catch(() => []),
      // null: das SQL-Skript 67 fehlt noch
      api.jeBogen(meineBoegen().map(b => b.id), () => api.abfragen('gewicht_regeln', `revier_id=eq.${S.revierId}&select=*`), r => `${r.bogen_id} ${r.wildart} ${r.klasse || ''}`).catch(() => null),
    ]);
    // Vor- und Nachname derer, die man berichtigen darf (leer, solange SQL 72 fehlt)
    V.namen = new Map((await api.aufrufen('mitglied_namen', { p_revier: S.revierId }).catch(() => [])).map(z => [z.benutzer_id, z]));
    // null: das SQL-Skript 71 fehlt noch, dann gibt es kein Sortieren
    V.reihenfolge = await api.abfragen('mitglied_reihenfolge', `revier_id=eq.${S.revierId}&benutzer_id=eq.${api.meineId()}&select=liste`)
      .then(r => r[0]?.liste || [], () => null);
    V.arten = admin() ? await api.abfragen('einrichtungsarten', `revier_id=eq.${S.revierId}&select=*&order=kategorie,name`).catch(() => []) : [];
  }
  async function aktion(fn, erfolg = '') {
    V.meldung = '';
    try { await fn(); V.meldung = erfolg; await neuLaden(); await laden(); } catch (e) { V.meldung = e.message; zeichne(); return hinweis(e.message); }
    zeichne();
  }
  // Schreiben ohne Treffer heißt: die Datenbank hat es nicht erlaubt
  const geprueft = async versprechen => { if (!(await versprechen).length) throw new Error('Nicht gespeichert. Ist „Revieradmin“ eingeschaltet?'); };

  // Auswahl der Rechte in einem Bogen; vorbelegt(bogenId) liefert den jetzigen Stand
  function rechteFelder(vorbelegt = () => ({}), start = vorgabeBogen(S.revierId, meineBoegen().map(b => b.id), jetzigerBogen()), { pilot } = {}) {
    const boegen = meineBoegen();
    const bogen = wahl(boegen.map(b => [b.id, b.name]), (boegen.find(b => b.id === start) || boegen[0] || {}).id);
    const chef = el('input', { type: 'checkbox' });
    const rest = el('div', { class: 'setzblock' });
    let kitz, jagd, anfang, jetzt;
    // Was in einem Bogen eingestellt wurde, bleibt beim Wechsel erhalten und wird mitgespeichert
    const entwurf = new Map();
    const merken = () => { if (jetzt && JSON.stringify(werte()) !== anfang) entwurf.set(jetzt, werte()); else entwurf.delete(jetzt); };
    const chefZeile = el('label', { class: 'haken' }, chef, ' Bogen-Admin (alle Rechte im Bogen)');
    chef.addEventListener('change', () => { if (chef.checked) hinweis(ROLLENTEXT.bogenadmin); });
    // Immer sichtbar; ohne das Recht ausgegraut und mit Hinweis, warum
    chef.disabled = !admin();
    if (chef.disabled) chefZeile.classList.add('grau');
    function fuellen() {
      const id = Number(bogen.value), alt = vorbelegt(id), neu = entwurf.get(id);
      const w = neu ? { kitz: neu.p_kitz, jagd: neu.p_jagd } : alt;
      jetzt = id;
      chef.checked = w.kitz === 'bogenadmin' || w.jagd === 'bogenadmin';
      kitz = wahl([['', 'keine'], ['planer', 'Planer'], ['team', 'Team-Mitglied']], w.kitz === 'team' ? 'team' : w.kitz === 'planer' ? 'planer' : '');
      jagd = wahl([['', 'keine'], ['planer', 'Planer'], ['jaeger', 'Jäger']], w.jagd === 'bogenadmin' ? '' : w.jagd || '');
      for (const [bereich, auswahl] of [['kitz', kitz], ['jagd', jagd]]) {
        auswahl.addEventListener('change', () => { if (auswahl.value) hinweis(ROLLENTEXT[`${bereich}_${auswahl.value}`]); });
      }
      rest.replaceChildren(feld('Kitzsuche', kitz), feld('Jagd', jagd));
      rest.hidden = chef.checked;
      anfang = JSON.stringify(neu ? { p_bogen: id, p_team: null, p_kitz: alt.kitz || null, p_jagd: alt.jagd || null } : werte());
    }
    bogen.addEventListener('change', () => { merkeBogen(S.revierId, Number(bogen.value)); merken(); fuellen(); });
    chef.addEventListener('change', () => { rest.hidden = chef.checked; });
    fuellen();
    const node = el('div', { class: 'setzblock' }, feld(S.boegen.length === 1 ? 'Revier' : 'Revierbogen', bogen));
    if (pilot) node.append(pilot);
    node.append(chefZeile);
    if (!admin()) node.append(el('p', { class: 'leer' }, revierAdmin()
      ? 'Für Bogen-Admin zuerst den Schalter „Revieradmin“ unter dem Benutzer-Knopf einschalten.'
      : 'Bogen-Admins ernennt nur der Revieradmin.'));
    node.append(rest);
    function werte() {
      return { p_bogen: jetzt, p_team: null,
        p_kitz: chef.checked ? 'bogenadmin' : kitz.value || null,
        p_jagd: chef.checked ? 'bogenadmin' : jagd.value || null };
    }
    // Alle geänderten Bögen, auch die vorher gewählten
    return { node, werte, aenderungen: () => { merken(); return [...entwurf.values()]; } };
  }

  // Vor allem, was die geöffnete Mitgliederkarte schließt: nach ungespeicherten Änderungen fragen
  async function verlassen(weiter) {
    const k = V.pruefe;
    if (!k || !k.geaendert()) return weiter();
    const antwort = await frage('Die Änderungen sind noch nicht gespeichert.', 'Speichern', { zweit: 'Ohne Speichern schließen' });
    if (!antwort) return;
    if (antwort !== 'zweit') {
      await k.speichern();
      if (V.offen !== null) return; // Speichern hat nicht geklappt
    }
    V.pruefe = null; V.offen = null;
    return weiter();
  }

  /* ---------- Mitglieder ---------- */
  function mitglieder(ziel) {
    const personen = new Map();
    for (const z of V.mitglieder) {
      const p = personen.get(z.benutzer_id) || { id: z.benutzer_id, name: z.name, revierAdmin: z.revier_admin, boegen: new Map() };
      if (z.bogen_id) {
        const b = p.boegen.get(z.bogen_id) || {};
        b[z.bereich] = z.rolle; if (z.team_id) b.team = z.team_id;
        p.boegen.set(z.bogen_id, b);
      }
      personen.set(z.benutzer_id, p);
    }
    const geordnet = sortiere(personen.values(), V.reihenfolge);
    if (V.link && !V.link.landwirt) ziel.append(linkKasten(el, V.link));
    if (V.neu && meineBoegen().length) ziel.append(einladenKarte());
    else ziel.append(meineBoegen().length
      ? knopf('＋ Neues Mitglied einladen', () => verlassen(() => { V.neu = true; V.offen = null; V.link = null; V.meldung = ''; zeichne(); }), 'pri')
      : el('p', { class: 'leer' }, revierAdmin() && !admin()
        ? 'Zum Einladen zuerst den Schalter „Revieradmin“ unter dem Benutzer-Knopf einschalten.'
        : 'Lege zuerst unter „Revier“ einen Revierbogen an.'));
    if (!personen.size) ziel.append(el('p', { class: 'leer' }, 'Noch keine Mitglieder.'));
    for (const p of geordnet) {
      // Kopfzeile je Mitglied: Name links, beim Ändern rechts das ✕
      // Im Kopf stehen Name und Rechte; alles Weitere öffnet nur der Stift
      const titel = el('div', { class: 'lwtitel' }, el('b', {}, p.name + (S.piloten.has(p.id) ? ' (P)' : '') + (p.revierAdmin ? ' · Revieradmin' : '')));
      for (const [id, w] of p.boegen) {
        const team = (S.teams.find(t => t.id === w.team) || {}).name;
        titel.append(el('small', {}, `${bogenName(id)}: ${rolleText({ kitz_rolle: w.kitz, jagd_rolle: w.jagd, team })}`));
      }
      const kopf = el('div', { class: 'mkopf' }, titel);
      const auf = V.offen === p.id;
      const karte = el('div', { class: auf ? 'msg mitglied offen' : 'msg mitglied zu' }, kopf);
      if (V.reihenfolge && personen.size > 1) {
        karte.dataset.id = p.id;
        if (V.offen !== p.id) {
          const griff = el('button', { class: 'ziehgriff', type: 'button', title: 'Ziehen zum Verschieben', 'aria-label': `${p.name} verschieben` }, '⠿');
          kopf.prepend(griff);
          ziehbar(griff, karte);
        }
      }
      // Den Admin eines Bogens ändert nur der Admin Gesamt
      const gesperrt = !admin() && meineBoegen().every(b => { const w = p.boegen.get(b.id); return w && (w.kitz === 'bogenadmin' || w.jagd === 'bogenadmin'); });
      if (!gesperrt && meineBoegen().length) {
        if (auf) {
          const pilot = el('input', { type: 'checkbox' });
          pilot.checked = S.piloten.has(p.id);
          const felder = rechteFelder(id => { const w = p.boegen.get(id) || {}; return { kitz: w.kitz, jagd: w.jagd }; }, [...p.boegen.keys()][0],
            { pilot: el('label', { class: 'haken' }, pilot, ' Drohnenpilot (P)') });
          const alt = V.namen.get(p.id);
          const namen = alt && namenFelder(alt.nachname ? alt : { nachname: p.name });
          const speichern = () => aktion(async () => {
            if (namen) {
              if (namen.fehlt()) throw new Error('Bitte den Nachnamen eintragen.');
              const w = namen.werte();
              if (w.vorname !== alt.vorname || w.nachname !== alt.nachname) await api.aufrufen('name_setzen', { p_revier: S.revierId, p_benutzer: p.id, p_vorname: w.vorname, p_nachname: w.nachname });
            }
            if (pilot.checked !== S.piloten.has(p.id)) await api.aufrufen('drohnenpilot_setzen', { p_revier: S.revierId, p_benutzer: p.id, p_an: pilot.checked });
            for (const w of felder.aenderungen()) await api.aufrufen('rechte_setzen', { p_revier: S.revierId, p_benutzer: p.id, ...w });
            V.offen = null;
          }, 'Gespeichert.');
          kopf.append(symbolKnopf('Speichern', 'Speichern', speichern, 'speichern'));
          // Stand beim Öffnen; auch ein noch nicht gespeichertes Datum beim Begehungsschein zählt
          const eingaben = () => JSON.stringify([namen && namen.werte(), pilot.checked, [...karte.querySelectorAll('input[type=date]')].map(i => i.value)]);
          let vorher = null;
          queueMicrotask(() => { vorher = eingaben(); });
          V.pruefe = { geaendert: () => felder.aenderungen().length > 0 || eingaben() !== vorher, speichern };
          // Sich selbst und Revieradmins kann man nicht archivieren
          if (p.id !== api.meineId() && !p.revierAdmin) kopf.append(symbolKnopf('Löschen', 'Archivieren und Rechte entziehen', async () => {
            const nur = admin() ? '' : ' in deinem Revierbogen';
            if (!await frage(`${p.name} wird archiviert und die Rechte${nur} werden entzogen. Künftige Hochsitz-Belegungen werden frei, Abschüsse und Buchungen bleiben erhalten.`, 'Archivieren')) return;
            aktion(() => api.aufrufen('mitglied_archivieren', { p_revier: S.revierId, p_benutzer: p.id }), `${p.name} ist archiviert.`);
          }, 'loeschen'));
          if (namen) karte.append(...namen.knoten);
          karte.append(felder.node);
          if (!p.revierAdmin) karte.append(el('p', { class: 'leer' }, '„keine“ bei beiden entfernt die Person aus diesem Bogen.'));
        }
      }
      const jagdBoegen = meineBoegen().filter(b => (p.boegen.get(b.id) || {}).jagd).map(b => b.id);
      // Fremde Bogen-Admins ändert man nicht, ihre Nachweise sieht man trotzdem über den Stift
      // Ein Tipp auf die Kopfzeile öffnet und schließt die Karte, der Pfeil zeigt das an
      if ((!gesperrt && meineBoegen().length) || jagdBoegen.length) {
        const um = () => verlassen(() => { V.offen = auf ? null : p.id; V.neu = false; zeichne(); });
        const pfeil = el('button', { class: auf ? 'pfeil auf' : 'pfeil', type: 'button', title: auf ? 'Schließen' : 'Öffnen', 'aria-label': `${p.name} ${auf ? 'schließen' : 'öffnen'}` });
        pfeil.setAttribute('aria-expanded', String(auf));
        kopf.append(pfeil);
        kopf.classList.add('klappbar');
        kopf.addEventListener('click', ev => { const knopf = ev.target.closest('button'); if (!knopf || knopf === pfeil) um(); });
      }
      if (auf && jagdBoegen.length) karte.append(scheine.kasten(p.id, p.name, jagdBoegen, V.schein === p.id,
        auf => { V.schein = auf ? p.id : (V.schein === p.id ? null : V.schein); },
        async () => { V.meldung = `Nachweise für ${p.name} gespeichert.`; await neuLaden(); zeichne(); }));
      ziel.append(karte);
    }
    offeneEinladungen(ziel, V.einladungen.filter(e => !e.landwirt_id));
    archiv(ziel);
    ziel.append(gaesteAbschnitt(el, { revierId: S.revierId, revierName: revierName(), boegen: meineBoegen(), bogenName }));
  }

  // Karte am Griff packen und ziehen. Während des Ziehens zeigen alle nur den Namen.
  // Die gezogene Karte bleibt im Dokument stehen (sonst reißt die Berührung ab), die anderen rücken um sie herum.
  function ziehbar(griff, karte) {
    griff.addEventListener('pointerdown', ev => {
      if (ev.button) return;
      ev.preventDefault();
      const box = karte.parentNode;
      const karten = () => [...box.querySelectorAll('.mitglied[data-id]')];
      const vorher = karten().map(k => k.dataset.id).join();
      const versatz = ev.clientY - karte.getBoundingClientRect().top;
      const mitte = n => { const r = n.getBoundingClientRect(); return r.top + r.height / 2; };
      let y = ev.clientY, lauf;
      box.classList.add('zieht'); karte.classList.add('gezogen');
      const setzen = () => {
        karte.style.transform = '';
        let n;
        while ((n = karte.previousElementSibling) && n.matches('.mitglied[data-id]') && y < mitte(n)) karte.after(n);
        while ((n = karte.nextElementSibling) && n.matches('.mitglied[data-id]') && y > mitte(n)) karte.before(n);
        karte.style.transform = `translateY(${y - versatz - karte.getBoundingClientRect().top}px)`;
      };
      // Am Rand des Fensters läuft die Liste mit
      const rollen = () => {
        const r = dialog.getBoundingClientRect(), d = y < r.top + 70 ? -8 : y > r.bottom - 70 ? 8 : 0;
        if (d) { dialog.scrollTop += d; setzen(); }
        lauf = requestAnimationFrame(rollen);
      };
      const ziehen = e => { y = e.clientY; setzen(); };
      const los = async () => {
        cancelAnimationFrame(lauf);
        removeEventListener('pointermove', ziehen); removeEventListener('pointerup', los); removeEventListener('pointercancel', los);
        box.classList.remove('zieht'); karte.classList.remove('gezogen'); karte.style.transform = '';
        karte.scrollIntoView({ block: 'nearest' });
        const liste = karten().map(k => k.dataset.id);
        if (liste.join() === vorher) return;
        const alt = V.reihenfolge;
        V.reihenfolge = liste;
        try { await api.ersetzen('mitglied_reihenfolge', 'revier_id,benutzer_id', { revier_id: S.revierId, benutzer_id: api.meineId(), liste }); }
        catch (e) { V.reihenfolge = alt; zeichne(); hinweis(e.message); }
      };
      addEventListener('pointermove', ziehen); addEventListener('pointerup', los); addEventListener('pointercancel', los);
      setzen(); rollen();
    });
  }

  // Löschantrag nach DSGVO: Konto und Nachweise weg, Abschüsse und Buchungen bleiben
  async function endgueltigLoeschen(a) {
    if (!await frage(`${a.name} endgültig löschen? Anmeldung, Jagdschein und persönliche Angaben werden gelöscht und lassen sich nicht zurückholen. Abschüsse und Buchungen bleiben mit dem Namen erhalten.`, 'Löschen')) return;
    let konto = true;
    await aktion(async () => {
      const erg = await api.aufrufen('mitglied_loeschen', { p_revier: S.revierId, p_benutzer: a.benutzer_id });
      konto = erg.konto !== false;
      for (const p of erg.pfade || []) await api.dateiEntfernen('scheine', p);
    }, `${a.name} ist gelöscht.`);
    if (!konto) await hinweis('Die Daten in diesem Revier sind gelöscht. Das Konto selbst bleibt, weil es noch anderweitig genutzt wird.');
  }

  function archiv(ziel) {
    if (!V.archiv.length) return;
    const d = el('details', { class: 'mehr' }, el('summary', {}, `Archiv (${V.archiv.length})`));
    d.open = V.archivOffen;
    d.addEventListener('toggle', () => { V.archivOffen = d.open; });
    for (const a of V.archiv) {
      const team = (S.teams.find(t => t.id === a.team_id) || {}).name;
      d.append(el('div', { class: 'msg' }, el('b', {}, a.name + (S.piloten.has(a.benutzer_id) ? ' (P)' : '')),
        el('div', {}, `${bogenName(a.bogen_id)}: ${rolleText({ kitz_rolle: a.kitz_rolle, jagd_rolle: a.jagd_rolle, team })}`),
        el('div', { class: 'leer' }, `Archiviert am ${new Date(a.archiviert_am).toLocaleDateString('de-DE')} von ${a.archiviert_von_name || 'unbekannt'}`),
        el('div', { class: 'acts' }, knopf('Zurückholen', () => aktion(() => api.aufrufen('mitglied_zurueckholen', { p_revier: S.revierId, p_benutzer: a.benutzer_id, p_bogen: a.bogen_id }), `${a.name} hat wieder die früheren Rechte.`), 'klein'),
          ...(admin() ? [knopf('Löschen', () => endgueltigLoeschen(a), 'klein loeschen')] : []))));
    }
    ziel.append(d);
  }

  /* ---------- Einladen ---------- */
  const offeneJagdLinks = () => V.einladungen.filter(e => e.jagd_rolle && new Date(e.gueltig_bis) > new Date()).length;
  // Liefert false, wenn der Revieradmin nicht bestellen möchte. Ob es erlaubt ist, entscheidet die Datenbank.
  async function paketGesichert() {
    const s = V.stand;
    if (!s || s.kostenlos || !revierAdmin()) return true;
    const bestellt = V.rechnung && s.paket && !s.gekuendigt_zum;
    const noetig = (s.jagd_anzahl || 0) + offeneJagdLinks() + 1;
    if (bestellt && noetig <= abr.paket(s.paket).nutzer) return true;
    return bestellFenster(s, bestellt, abr.paket(abr.passendesPaket(noetig)));
  }

  function bestellFenster(s, bestellt, neu) {
    return new Promise(fertig => {
      const d = el('dialog', { class: 'feedback bestellung', 'aria-label': 'Paket bestellen' }), r = V.rechnung || {};
      const tag = t => new Date(t + 'T12:00:00').toLocaleDateString('de-DE');
      const heuteTag = new Date().toLocaleDateString('sv-SE');
      const wann = s.vertrag_bis && bestellt
        ? `Du wechselst von „${abr.paket(s.paket).name}“. Gilt sofort, du bekommst eine Rechnung über die Differenz ab diesem Monat: ${abr.euro(abr.anteil(s.paket, neu.id, heuteTag, s.vertrag_bis))} €.`
        : s.pflichtig_ab > heuteTag ? `Berechnet wird erst nach den kostenlosen 6 Monaten, ab ${tag(s.pflichtig_ab)}.` : 'Die Rechnung für das Vertragsjahr folgt.';
      const eingabeFeld = (name, wert, typ = 'text') => el('input', { type: typ, value: wert || '', required: '', maxlength: name === 'postal-code' ? 10 : 120, autocomplete: name });
      const f = bestellt ? null : { name: eingabeFeld('name', r.name), strasse: eingabeFeld('street-address', r.strasse), plz: eingabeFeld('postal-code', r.plz),
        ort: eingabeFeld('address-level2', r.ort), email: eingabeFeld('email', r.email || api.meineEmail(), 'email') };
      const ok = el('input', { type: 'checkbox' });
      if (!bestellt) ok.required = true;
      const fehler = el('p', { class: 'fehler', role: 'alert' }); fehler.hidden = true;
      const ab = el('button', { class: 'btn zux', type: 'button', title: 'Abbrechen', 'aria-label': 'Abbrechen' }, '✕');
      const los = el('button', { class: 'btn pri', type: 'submit' }, 'Zahlungspflichtig bestellen');
      const form = el('form', { class: 'tool' }, el('h3', {}, `Paket „${neu.name}“ wird aktiv`),
        el('p', {}, `${neu.umfang} · ${abr.euro(neu.cent)} € im Jahr. ${wann}`),
        ...(bestellt ? [] : [feld('Rechnung an (Name oder Verein)', f.name), feld('Straße und Hausnummer', f.strasse), feld('PLZ', f.plz), feld('Ort', f.ort), feld('E-Mail für die Rechnung', f.email),
          el('label', { class: 'zustimm' }, ok, el('span', {}, 'Ich bestelle zu den ', link('nutzung', 'Nutzungsbedingungen'), ' und habe die ', link('widerruf', 'Widerrufsbelehrung'), ' gelesen.'))]),
        fehler, el('div', { class: 'acts' }, ab, los));
      let bestaetigt = false;
      ab.addEventListener('click', () => d.close());
      d.addEventListener('close', () => { d.remove(); fertig(bestaetigt); });
      form.addEventListener('submit', async ev => {
        ev.preventDefault();
        los.disabled = true; fehler.hidden = true;
        const anschrift = bestellt ? { name: r.name, strasse: r.strasse, plz: r.plz, ort: r.ort, email: r.email }
          : Object.fromEntries(Object.entries(f).map(([k, i]) => [k, i.value.trim()]));
        try {
          await api.aufrufen('bestellen', { p_revier: S.revierId, p: { ...anschrift, paket: neu.id, preisstand: abr.PREISSTAND, neu: !bestellt } });
          await laden();
          bestaetigt = true; d.close();
        } catch (e) { fehler.textContent = e.message; fehler.hidden = false; los.disabled = false; }
      });
      d.append(form);
      document.body.append(d);
      d.showModal();
    });
  }

  function offeneEinladungen(ziel, liste) {
    if (liste.length) ziel.append(el('h3', {}, 'Offene Einladungen'));
    for (const e of liste) {
      const team = (S.teams.find(t => t.id === e.team_id) || {}).name;
      const bis = new Date(e.gueltig_bis);
      ziel.append(el('div', { class: 'msg' }, el('b', {}, e.name + (e.drohnenpilot ? ' (P)' : '')),
        el('div', {}, e.landwirt_id ? 'Zugang für Landwirt' : `${e.bogen_id ? bogenName(e.bogen_id) + ': ' : ''}${rolleText({ ...e, team })}`),
        el('p', { class: 'leer' }, bis < new Date() ? 'abgelaufen' : `gültig bis ${bis.toLocaleDateString('de-DE')}`),
        el('div', { class: 'acts' }, knopf('Einladung zurückziehen', () => aktion(() => geprueft(api.loeschen('einladungen', `id=eq.${e.id}&select=id`)), 'Einladung zurückgezogen.'), 'klein'))));
    }
  }

  function einladenKarte() {
    const namen = namenFelder(), handy = el('input', { type: 'tel', placeholder: 'z. B. 0151 2345678' });
    const pilot = el('input', { type: 'checkbox' });
    const felder = rechteFelder();
    const zu = symbolKnopf('✕', 'Schließen', () => { V.neu = false; zeichne(); }, 'zux');
    const form = el('form', { class: 'msg mitglied offen' },
      el('div', { class: 'mkopf' }, el('b', {}, 'Neues Mitglied'), el('button', { class: 'btn speichern', type: 'submit', title: 'Einladungslink erstellen', 'aria-label': 'Einladungslink erstellen' }, 'Speichern'), zu),
      ...namen.knoten, feld('Handynummer (freiwillig, für WhatsApp)', handy),
      el('label', { class: 'haken' }, pilot, ' Drohnenpilot (P)'), felder.node,
      el('button', { class: 'btn pri', type: 'submit' }, 'Einladungslink erstellen'));
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      // Fehlendes vorher melden, damit die Eingaben stehen bleiben
      if (!felder.werte().p_kitz && !felder.werte().p_jagd) return hinweis('Bitte eine Rolle für Kitzsuche oder Jagd wählen.');
      try { handyNummer(handy.value); } catch (e) { return hinweis(e.message); }
      // Ein Jagd-Nutzer mehr: Fehlt das Paket oder ist es voll, erst bestätigen lassen, welches jetzt aktiv wird
      if (felder.werte().p_jagd && !await paketGesichert()) return;
      aktion(async () => {
        const nr = handyNummer(handy.value), w = felder.werte(), wer = namen.name();
        const code = await api.aufrufen('einladung_anlegen', { p_revier: S.revierId, p_name: wer, ...w });
        await api.aufrufen('einladung_namen', { p_code: code, p_vorname: namen.werte().vorname, p_nachname: namen.werte().nachname }).catch(() => {});
        // Fehlt das Kennzeichen, bleibt die Einladung gültig; es lässt sich unter „Mitglieder“ nachholen
        if (pilot.checked) await api.aufrufen('einladung_drohnenpilot', { p_code: code }).catch(() => {});
        V.link = { code, name: wer, revier: revierName(), handy: nr, kitz: w.p_kitz, jagd: w.p_jagd };
        V.neu = false;
      });
    });
    if (V.stand && !V.stand.kostenlos) {
      const offeneLinks = offeneJagdLinks;
      const p = abr.paket(V.stand.paket);
      form.append(el('p', { class: 'leer' }, !p ? revierAdmin() ? 'Beim ersten Jagd-Nutzer bestätigst du dein Paket. Berechnet wird erst nach den 6 kostenlosen Monaten.' : 'Für Jagd-Nutzer muss der Revieradmin zuerst ein Paket bestellen.'
        : p.nutzer === Infinity ? 'Paket: Unlimited.' : `Paket ${p.name}: ${V.stand.jagd_anzahl} von ${p.nutzer} Plätzen vergeben${offeneLinks() ? `, davon ${offeneLinks() === 1 ? 'ein versendeter Einladungslink' : `${offeneLinks()} versendete Einladungslinks`}` : ''}. Ein Link hält seinen Platz 7 Tage frei.`));
      // Paket voll: der Revieradmin kommt von hier direkt zum größeren Paket
      if (p && V.stand.jagd_anzahl >= p.nutzer) form.append(revierAdmin()
        ? knopf('Größeres Paket buchen', () => { V.reiter = 'abrechnung'; V.bloecke.add('paket'); V.meldung = ''; zeichne(); }, 'pri')
        : el('p', {}, 'Höchstzahl der Nutzer erreicht. Der Revieradmin kann ein größeres Paket buchen.'));
    }
    form.append(el('p', { class: 'leer' }, 'Landwirte lädst du unter „Landwirte“ ein: Namen antippen.'));
    return form;
  }

  /* ---------- Landwirte: Flächen übertragen oder lösen, Ansicht freigeben ---------- */
  async function loescheLandwirt(l, seine, meine) {
    if (seine.length > meine.length) return hinweis(`${l.name} hat noch Flächen in einem anderen Bogen. Löschen kann ihn nur der Revieradmin.`);
    const n = seine.length;
    const text = n
      ? `Achtung: ${n === 1 ? 'Eine Fläche wurde' : `${n} Flächen wurden`} noch nicht auf einen neuen Landwirt übertragen. Trotzdem löschen?\n${l.name} und ${n === 1 ? 'die Fläche werden' : 'die Flächen werden'} aus dem Revier entfernt. Frühere Einsätze bleiben in der Statistik.`
      : `${l.name} löschen? Zugang und offene Einladungen verfallen.`;
    if (!await frage(text, 'Löschen')) return;
    aktion(async () => {
      if (n) await geprueft(api.aendern('feldstuecke', `id=in.(${seine.map(f => f.id).join(',')})`, { aktiv: false, landwirt_id: null }));
      // Auch früher entfernte Flächen dürfen nicht mehr auf ihn zeigen
      await api.aendern('feldstuecke', `landwirt_id=eq.${l.id}&aktiv=eq.false`, { landwirt_id: null });
      await geprueft(api.loeschen('landwirte', `id=eq.${l.id}`)).catch(e => {
        throw e.code === '23503' ? new Error('Es gibt noch Flächen dieses Landwirts in einem anderen Bogen.') : e;
      });
      V.landwirt = null;
    }, 'Landwirt gelöscht.');
  }

  function neuerLandwirt() {
    const namen = namenFelder({}, 'Nachname oder Betrieb'), handy = el('input', { type: 'tel', placeholder: 'z. B. 0151 2345678' });
    const form = el('form', { class: 'msg mitglied lw offen' },
      el('div', { class: 'mkopf' }, el('b', {}, 'Neuer Landwirt'),
        el('button', { class: 'btn speichern', type: 'submit', title: 'Speichern', 'aria-label': 'Speichern' }, 'Speichern'),
        symbolKnopf('✕', 'Schließen', () => { V.neuLw = false; zeichne(); }, 'zux')),
      ...namen.knoten, feld('Handynummer (freiwillig)', handy));
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      if (namen.fehlt()) return hinweis('Bitte den Nachnamen oder Betrieb eingeben.');
      aktion(async () => {
        const [l] = await api.einfuegen('landwirte', { revier_id: S.revierId, ...namen.werte(), name: namen.name(), handy: handyNummer(handy.value) });
        V.neuLw = false; V.landwirt = l.id; V.suche = '';
      }, 'Landwirt angelegt.');
    });
    return form;
  }

  function landwirtKarte(l) {
    const darfFlaeche = f => flaechen.darf(f);
    const seine = S.feldstuecke.filter(f => f.landwirt_id === (l ? l.id : null))
      .sort((a, b) => a.nummer.localeCompare(b.nummer, 'de', { numeric: true }));
    const meine = seine.filter(darfFlaeche);
    const offen = V.landwirt === (l ? l.id : 0);
    const konten = l ? V.konten.filter(k => k.landwirt_id === l.id) : [];
    const eingeladen = l && V.einladungen.some(e => e.landwirt_id === l.id && new Date(e.gueltig_bis) > new Date());
    const titel = knopf(`${offen ? '▾' : '▸'} ${l ? l.name : 'Ohne Landwirt'}`,
      () => { V.landwirt = offen ? null : l ? l.id : 0; V.meldung = ''; V.link = null; V.weg = null; zeichne(); }, 'lwtitel');
    titel.append(el('small', {}, `${seine.length} Fläche${seine.length === 1 ? '' : 'n'}${offen ? '' : konten.length ? ' · Zugang ✓' : eingeladen ? ' · eingeladen' : ''}`));
    titel.setAttribute('aria-expanded', String(offen));
    // Kopfzeile bleibt beim Scrollen oben: Name, Zugang und Speichern
    const kopf = el('div', { class: 'mkopf' }, titel);
    const karte = el('div', { class: offen ? 'msg mitglied lw offen' : 'msg mitglied lw' }, kopf);
    if (!offen) return karte;

    if (l) {
      const namen = namenFelder(l.nachname ? l : { nachname: l.name }, 'Nachname oder Betrieb');
      const handy = el('input', { type: 'tel', value: l.handy || '', placeholder: 'z. B. 0151 2345678' });
      // Runder Haken = Zugang; ein Tipp macht daraus ein ✕, der zweite entfernt ihn
      for (const k of konten) {
        const weg = V.weg === k.benutzer_id;
        const rund = symbolKnopf(weg ? '✕' : '✓', weg ? `Zugang von ${k.name} jetzt entfernen` : `Zugang für ${k.name}`, () => {
          if (!weg) { V.weg = k.benutzer_id; zeichne(); return; }
          V.weg = null;
          aktion(() => geprueft(api.loeschen('landwirt_zugaenge', `benutzer_id=eq.${k.benutzer_id}&landwirt_id=eq.${l.id}`)), 'Zugang entfernt.');
        }, weg ? 'zugangknopf weg' : 'zugangknopf');
        kopf.append(el('span', { class: 'zugang' }, rund, weg ? 'entfernen?' : 'Zugang'));
      }
      kopf.append(symbolKnopf('Löschen', `${l.name} löschen`, () => loescheLandwirt(l, seine, meine), 'loeschen'));
      kopf.append(symbolKnopf('Speichern', 'Speichern', () => {
        if (namen.fehlt()) return hinweis('Bitte den Nachnamen oder Betrieb eingeben.');
        aktion(async () => {
          await geprueft(api.aendern('landwirte', `id=eq.${l.id}`, { ...namen.werte(), name: namen.name(), handy: handyNummer(handy.value) }));
        }, 'Gespeichert.');
      }, 'speichern'));
      karte.append(...namen.knoten, feld('Handynummer', handy));
      if (V.link && V.link.landwirt === l.id) karte.append(linkKasten(el, V.link));
      karte.append(knopf('Einladungslink erstellen', () => aktion(async () => {
        const code = await api.aufrufen('einladung_landwirt', { p_revier: S.revierId, p_landwirt: l.id });
        V.link = { code, name: l.name, revier: revierName(), handy: l.handy, landwirt: l.id };
      }), 'klein'));
    }

    if (meine.length) {
      const haken = meine.map(f => ({ f, box: el('input', { type: 'checkbox' }) }));
      const alle = el('input', { type: 'checkbox' });
      alle.addEventListener('change', () => haken.forEach(h => { h.box.checked = alle.checked; }));
      const wechsel = flaechen.landwirtWahl(l ? l.id : null);
      karte.append(el('b', {}, 'Flächen'), el('label', { class: 'haken' }, alle, el('b', {}, ' alle auswählen')),
        ...haken.map(h => el('label', { class: 'haken' }, h.box, ` Fs. ${h.f.nummer} ${h.f.name} · ${Number(h.f.ha).toLocaleString('de-DE')} ha`)),
        wechsel.node,
        knopf('Ausgewählte übertragen', () => aktion(async () => {
          const wahl = haken.filter(h => h.box.checked).map(h => h.f);
          if (!wahl.length) throw new Error('Bitte zuerst Flächen anhaken.');
          await flaechen.zuordnen(wahl, await wechsel.wert());
        }, 'Flächen übertragen.'), 'pri'));
    }
    if (seine.length > meine.length) karte.append(el('p', { class: 'leer' }, `${seine.length - meine.length} weitere Fläche(n) liegen in einem anderen Bogen.`));
    if (!l) return karte;

    return karte;
  }

  function landwirte(ziel) {
    const suche = el('input', { type: 'search', placeholder: 'Landwirt suchen', 'aria-label': 'Landwirt suchen', value: V.suche });
    const karten = [...S.landwirte].sort(nachNachname).map(l => ({ text: l.name.toLowerCase(), node: landwirtKarte(l) }));
    const filtern = () => { V.suche = suche.value; const q = suche.value.trim().toLowerCase(); karten.forEach(k => { k.node.hidden = !k.text.includes(q); }); };
    suche.addEventListener('input', filtern); filtern();
    ziel.append(el('div', { class: 'tool lwsuche' }, suche,
      symbolKnopf('＋', 'Neuen Landwirt anlegen', () => { V.neuLw = true; V.landwirt = null; V.link = null; V.meldung = ''; zeichne(); })));
    ziel.append(el('p', {}, el('a', { class: 'btn', target: '_blank', rel: 'noopener',
      href: 'recht/landwirte.html?revier=' + encodeURIComponent((S.reviere.find(r => r.id === S.revierId) || {}).name || '') }, 'Einverständnis zum Ausdrucken')));
    if (V.neuLw) ziel.append(neuerLandwirt());
    ziel.append(...karten.map(k => k.node));
    if (S.feldstuecke.some(f => !f.landwirt_id)) ziel.append(landwirtKarte(null));
    if (!S.landwirte.length) ziel.append(el('p', { class: 'leer' }, 'Noch keine Landwirte. Mit ＋ anlegen, oder sie entstehen beim Import und beim Einzeichnen.'));
    offeneEinladungen(ziel, V.einladungen.filter(e => e.landwirt_id));
  }

  /* ---------- Bögen und Teams ---------- */
  // Größere Überschneidungen mit einem anderen Bogen werden nicht gespeichert
  function pruefeGrenze(b, geometrie) {
    const anderer = S.boegen.find(x => x.id !== b.id && ueberlappt(geometrie, x.geometrie));
    if (anderer) throw new Error(`Nicht gespeichert: Die Grenze ragt zu weit in „${anderer.name}“. Revierbögen dürfen sich nicht überlappen. Zum Aufteilen zuerst die Grenze von „${anderer.name}“ verkleinern.`);
  }

  // Vorschlag aus den amtlichen Gemarkungen: erst nach bestätigtem Hinweis, die Bestätigung wird gespeichert
  async function ausGemarkung(b) {
    const ja = await frage('Die Gemarkungsgrenze ist nur eine Orientierungshilfe, um dein Revier einfacher anzulegen. Für Grenzen und Größe bist du als Revierinhaber selbst verantwortlich.', 'Verstanden');
    if (!ja) return;
    try { await api.aufrufen('zustimmen', { p_dokument: 'grenze', p_version: '2026-12-28', p_revier: S.revierId }); }
    catch (e) { return hinweis('Die Bestätigung ließ sich nicht speichern: ' + e.message); }
    const land = (S.reviere.find(r => r.id === S.revierId) || {}).bundesland || 'BY';
    zeichneGrenze(b, land);
  }

  function zeichneGrenze(b, amtlich) {
    dialog?.close(); karteZeigen();
    zeichner.starte({
      amtlich,
      titel: S.boegen.length === 1 ? 'Reviergrenze' : `Grenze ${b.name}`,
      punkte: amtlich ? [] : ecken(b.geometrie) || [],
      formular: (punkte, ende, zurueck) => {
        const meldung = el('p', { class: 'meldung', role: 'status' });
        return el('div', { class: 'tool' }, el('p', { class: 'leer' }, `${Math.round(hektar(punkte))} ha. Die bisherige Grenze wird ersetzt.`), meldung,
          el('div', { class: 'acts zwei' }, knopf('Ecken ändern', zurueck, 'aendern'), knopf('Grenze speichern', async () => {
            try {
              const geometrie = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: polygon(punkte) }] };
              pruefeGrenze(b, geometrie);
              await geprueft(api.aendern('boegen', `id=eq.${b.id}`, { geometrie }));
              ende(); await neuLaden(true);
            } catch (e) { meldung.textContent = e.message; }
          }, 'pri speichern')));
      },
    });
  }

  const symbolKnopf = (zeichen, name, fn, klasse = '') => {
    const b = knopf(zeichen, fn, 'symbol ' + klasse); b.setAttribute('aria-label', name); b.title = name;
    return b;
  };

  // Übersicht: ein Gesamtrevier oder mehrere Bögen, die zusammen das Gesamtrevier sind
  function boegen(ziel) {
    const hier = S.reviere.find(r => r.id === S.revierId) || {};
    const geteilt = S.boegen.length > 1;
    const karte = b => {
      const ha = grenzeHa(b.geometrie), n = teams(b.id).length;
      const stand = b.geometrie?.features?.length
        ? `Grenze ✓${ha ? ` ${Math.round(ha)} ha` : ''} · ${n} ${n === 1 ? 'Suchteam' : 'Suchteams'}`
        : 'Grenze fehlt (Pflicht)';
      const k = knopf('', () => { V.bogen = b.id; V.meldung = ''; zeichne(); }, 'bogenkarte');
      k.style.setProperty('--bogen', b.farbe);
      k.append(el('span', { class: 'bogentext' }, el('b', {}, geteilt ? b.name : 'Gesamtrevier'),
        el('small', { class: b.geometrie?.features?.length ? '' : 'fehlt' }, stand)), el('span', { class: 'stiftzeichen', 'aria-hidden': 'true' }, '✎'));
      return k;
    };
    if (!S.boegen.length) ziel.append(knopf('+ Revier anlegen', () => aktion(() => api.einfuegen('boegen', { revier_id: S.revierId, name: 'Gesamtrevier', farbe: '#e03131' })), 'gestrichelt'));
    else if (!geteilt) {
      ziel.append(el('h3', {}, 'Dein Revier'), karte(S.boegen[0]),
        knopf('In Revierbögen aufteilen', aufteilen, 'gestrichelt'),
        el('p', { class: 'leer mitte' }, 'Nur nötig bei getrennter Jagd und Kasse.'));
    } else {
      const ha = S.boegen.reduce((s, b) => s + grenzeHa(b.geometrie), 0);
      const name = el('input', { type: 'text', maxlength: 40, placeholder: 'Name, z. B. Nord', 'aria-label': 'Name des neuen Revierbogens' });
      const neu = el('details', { class: 'neubogen' }, el('summary', {}, '+ Revierbogen'), el('div', { class: 'vzeile' }, name,
        knopf('Anlegen', () => { if (name.value.trim()) aktion(() => api.einfuegen('boegen', { revier_id: S.revierId, name: name.value.trim(), farbe: '#e8590c' }), 'Angelegt. Jetzt die Grenze zeichnen.'); }, 'pri')));
      ziel.append(el('h3', {}, 'Gesamtrevier'),
        el('p', { class: 'leer' }, `${ha ? `${Math.round(ha)} ha, ` : ''}besteht aus ${S.boegen.length} Bögen`),
        el('div', { class: 'bogenliste' }, ...S.boegen.map(karte), neu));
    }
    const bl = el('select', { 'aria-label': 'Bundesland' }, ...Object.entries(LAENDER).map(([k, l]) => el('option', { value: k }, l.name)));
    bl.value = hier.bundesland || 'BY';
    bl.addEventListener('change', () => aktion(async () => {
      await api.aufrufen('revier_bundesland', { p_revier: S.revierId, p_land: bl.value });
      hier.bundesland = bl.value; setzeLand(bl.value);
    }, 'Gespeichert.'));
    ziel.append(feld('Bundesland (Karten und Jagdzeiten)', bl));
  }

  async function aufteilen() {
    if (!await frage('Dein Revier in Revierbögen aufteilen?\nVerkleinere zuerst die Grenze des ersten Bogens und zeichne dann den zweiten; überlappen dürfen sie nicht. Flächen, Jagdeinrichtungen und Abschüsse gehen nach ihrer Lage in den richtigen Bogen. Mitglieder, Teams und Kasse bleiben im ersten Bogen.', 'Aufteilen')) return;
    aktion(async () => {
      const erster = S.boegen[0];
      if (erster.name === 'Gesamtrevier') await geprueft(api.aendern('boegen', `id=eq.${erster.id}`, { name: 'Bogen 1' }));
      await api.einfuegen('boegen', { revier_id: S.revierId, name: 'Bogen 2', farbe: '#1f4fa3' });
    }, 'Aufgeteilt. Jetzt beide Grenzen zeichnen.');
  }

  // Ein Bogen für sich: Name, Farbe und Speichern stehen oben, damit die Tastatur sie nicht verdeckt
  function bogenDetail(b) {
    const name = el('input', { type: 'text', maxlength: 40, value: b.name, 'aria-label': 'Name' });
    const farbe = el('input', { type: 'color', value: b.farbe, 'aria-label': 'Farbe' });
    const speichern = () => aktion(() => geprueft(api.aendern('boegen', `id=eq.${b.id}`, { name: name.value.trim(), farbe: farbe.value })), 'Gespeichert.');
    const kopf = el('div', { class: 'vkopf bogenkopf' }, farbe, name,
      symbolKnopf('Speichern', 'Speichern', speichern, 'speichern'),
      symbolKnopf('✕', 'Zurück zur Übersicht', () => { V.bogen = null; V.meldung = ''; zeichne(); }, 'zux'));
    const kml = el('input', { type: 'file', accept: '.kml', hidden: true });
    kml.addEventListener('change', () => kml.files[0] && aktion(async () => {
      const geometrie = leseKml(await kml.files[0].text());
      pruefeGrenze(b, geometrie);
      await geprueft(api.aendern('boegen', `id=eq.${b.id}`, { geometrie }));
    }, 'Grenze aus der Datei übernommen.'));
    const hat = !!b.geometrie?.features?.length, ha = grenzeHa(b.geometrie);
    const grenze = el('div', { class: 'grenzzeile' },
      el('span', { class: hat ? '' : 'fehlt' }, hat ? `Grenze ✓${ha ? ` ${Math.round(ha)} ha` : ''}` : 'Grenze fehlt (Pflicht)'),
      hat ? symbolKnopf('✎', 'Grenze ändern', () => zeichneGrenze(b), 'stift') : knopf('Einzeichnen', () => zeichneGrenze(b), 'pri klein'),
      knopf('Gemarkung', () => ausGemarkung(b), 'klein'), knopf('KML', () => kml.click(), 'klein'), kml);
    const chips = el('div', { class: 'teamchips' }, ...teams(b.id).map(t => {
      const c = knopf('', () => teamFenster(b, t), 'teamchip');
      const punkt = el('i'); punkt.style.background = teams(b.id).length > 1 ? t.farbe : '#f4c430';
      c.append(punkt, t.name);
      return c;
    }), knopf('+ Team', () => teamFenster(b, null), 'teamchip gestrichelt'));
    return [kopf, V.meldung ? el('p', { class: 'meldung', role: 'status' }, V.meldung) : '', grenze,
      el('div', { class: 'infozeile' }, el('h3', {}, 'Suchteams (Drohne)'), teamInfo()), el('p', { class: 'leer' }, 'Wer mitfliegt, meldet sich je Mähtag an.'), chips];
  }

  function teamInfo() {
    const b = knopf('ⓘ', () => hinweis('Eine eigene Farbe je Team brauchst du nur bei mehr als einem Drohnenteam. Mit nur einem Team entfällt das Zuteilen: Geplante Flächen sind gelb.'), 'klein icon');
    b.setAttribute('aria-label', 'Hinweis zu den Teamfarben');
    return b;
  }

  // Team anlegen oder ändern, in einem eigenen kleinen Fenster
  function teamFenster(b, t) {
    const d = el('dialog', { class: 'feedback frage' });
    const nr = teams(b.id).length + 1;
    const tn = el('input', { type: 'text', maxlength: 40, value: t ? t.name : `Team ${nr}`, 'aria-label': 'Name des Teams', required: '' });
    const tf = el('input', { type: 'color', value: t ? t.farbe : ['#ffa94d', '#7cc4f0', '#e67700', '#1f4fa3'][(nr - 1) % 4], 'aria-label': 'Teamfarbe' });
    const ab = symbolKnopf('✕', 'Abbrechen', () => d.close(), 'zux');
    const ok = el('button', { class: 'btn speichern', type: 'submit', 'aria-label': 'Speichern', title: 'Speichern' }, 'Speichern');
    const weg = t ? symbolKnopf('Löschen', 'Team löschen', async () => {
      d.close();
      if (await frage(`Team ${t.name} löschen?`, 'Löschen')) aktion(() => geprueft(api.loeschen('teams', `id=eq.${t.id}`)).catch(e => {
        throw e.code === '23503' ? new Error('Das Team hat noch Mitglieder oder Einsätze und kann nicht gelöscht werden.') : e; }), 'Team gelöscht.');
    }, 'loeschen') : '';
    const form = el('form', {}, el('p', { class: 'fragetext' }, 'Suchteam'), el('div', { class: 'vzeile' }, tn, tf), el('div', { class: 'acts' }, ab, weg, ok));
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      const werte = { name: tn.value.trim(), farbe: tf.value };
      if (!werte.name) return;
      d.close();
      aktion(() => (t ? geprueft(api.aendern('teams', `id=eq.${t.id}`, werte))
        : api.einfuegen('teams', { revier_id: S.revierId, bogen_id: b.id, ...werte })), 'Gespeichert.');
    });
    d.append(form); d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal(); tn.focus(); tn.select();
  }

  /* ---------- Einrichtungen: anlegen, Arten, gelöschte ---------- */
  // Planer ohne Verwaltungsrechte sehen nur diesen Reiter
  const nurEinrichtungen = () => !admin() && !meineBoegen().length;

  function einrichtungenReiter(ziel) {
    if (einrichtungen.darf()) ziel.append(knopf('＋ Neue Einrichtung auf der Karte setzen', () => { dialog.close(); einrichtungen.neu(); }, 'gestrichelt'));
    ziel.append(el('p', { class: 'leer' }, 'Ändern, versetzen oder löschen: Einrichtung auf der Jagdkarte antippen, dann ✎.'));
    // Nur Revieradmin: eigene Arten ergänzen oder entfernen, getrennt nach Ansitz (belegbar) und Sonstiges
    if (admin()) ziel.append(artenKasten('ansitz', 'Ansitzeinrichtungen', 'Neue Art, z. B. Drückjagdbock'), artenKasten('sonstiges', 'Sonstiges', 'Neue Art, z. B. Salzlecke'));
    if (V.geloeschte.length) ziel.append(el('details', { class: 'artenkasten' }, el('summary', {}, `Gelöschte Einrichtungen (${V.geloeschte.length})`),
      ...V.geloeschte.map(e => el('div', { class: 'vzeile' }, el('span', { class: 'artname' }, e.text, el('small', { class: 'leer' }, ` ${e.bogen}`)),
        knopf('Ansehen', () => { dialog.close(); einrichtungen.zeigeWeg(e.id); }, 'klein')))));
  }
  function artenKasten(kategorie, titel, beispiel) {
    const neu = el('input', { type: 'text', maxlength: 40, placeholder: beispiel, 'aria-label': `Neue Art: ${titel}` });
    const anlegen = knopf('Anlegen', () => {
      const name = neu.value.trim();
      if (name) aktion(() => api.einfuegen('einrichtungsarten', { revier_id: S.revierId, name, kurz: kategorie === 'ansitz' ? 'A' : 'S', kategorie })
        .catch(e => { throw e.code === '23505' ? new Error(`Die Art „${name}“ gibt es schon.`) : e; }), 'Art angelegt.');
    }, 'pri klein');
    const d = el('details', { class: 'artenkasten' }, el('summary', {}, titel),
      ...V.arten.filter(a => a.kategorie === kategorie).map(a => el('div', { class: 'vzeile' }, el('span', { class: 'artname' }, a.name),
        symbolKnopf('Löschen', `${a.name} entfernen`, async () => {
          if (await frage(`Art ${a.name} entfernen?`, 'Löschen')) aktion(() => geprueft(api.loeschen('einrichtungsarten', `id=eq.${a.id}`)).catch(e => {
            throw e.code === '23503' ? new Error(`„${a.name}“ wird noch verwendet und kann nicht entfernt werden.`) : e; }), 'Art entfernt.');
        }, 'loeschen'))),
      el('div', { class: 'vzeile' }, neu, anlegen));
    // Zugeklappt; was man geöffnet hat, bleibt nach dem Anlegen oder Entfernen offen
    d.open = V.bloecke.has(kategorie);
    d.addEventListener('toggle', () => { if (d.open) V.bloecke.add(kategorie); else V.bloecke.delete(kategorie); });
    return d;
  }

  /* ---------- Pflichtfelder beim Abschuss: Alter, Gewicht und Foto ---------- */
  // Haarwild und Federwild klappen auf; beim Schalenwild lässt sich je Wildart oder je Klasse anhaken
  function fotos(ziel) {
    ziel.append(el('p', { class: 'leer' }, 'Angehakt = Pflicht beim Melden eines Abschusses. Alter in Jahren, Gewicht aufgebrochen. Das Foto sehen nur der Erleger und der Admin des Bogens.'));
    const boegen = meineBoegen();
    const gilt = {
      alter_pflicht: (b, w, k) => alterPflicht(V.gewicht || [], b, w, k),
      pflicht: (b, w, k) => gewichtPflicht(V.gewicht || [], b, w, k),
      foto_pflicht: (b, w, k) => fotoPflicht(V.gewicht || [], V.regeln, b, w, k),
    };
    const namen = { alter_pflicht: 'Alter', pflicht: 'Gewicht', foto_pflicht: 'Foto' };
    // Für welche Klassen eine Spalte gefragt ist ('' = die Wildart hat keine Klassen)
    const klassen = (w, spalte) => (!istSchalen(w) ? (spalte === 'foto_pflicht' ? [''] : [])
      : SCHALEN[w].filter(k => spalte !== 'alter_pflicht' || (k[1] === 'männlich' && istTrophaee(k[0]))).map(k => k[0]));

    // klasse '' = für die ganze Wildart: dann fallen abweichende Angaben einzelner Klassen weg
    const setze = (b, w, klasse, spalte, an) => aktion(() => api.mitBogen(b.id, async () => {
      const basis = `bogen_id=eq.${b.id}&wildart=eq.${encodeURIComponent(w)}`;
      if (V.gewicht.some(r => r.bogen_id === b.id && r.wildart === w && (r.klasse || '') === klasse)) {
        await geprueft(api.aendern('gewicht_regeln', `${basis}&klasse=eq.${encodeURIComponent(klasse)}`, { [spalte]: an }));
      } else await api.einfuegen('gewicht_regeln', { bogen_id: b.id, revier_id: S.revierId, wildart: w, klasse, [spalte]: an });
      if (!klasse && V.gewicht.some(r => r.bogen_id === b.id && r.wildart === w && r.klasse && r[spalte] != null)) {
        await api.aendern('gewicht_regeln', `${basis}&klasse=neq.`, { [spalte]: null });
      }
    }), 'Gespeichert.');

    const haken = (b, w, klasse, spalte) => {
      const liste = klasse ? klassen(w, spalte).filter(k => k === klasse) : klassen(w, spalte);
      if (!liste.length) return el('span');
      const an = liste.filter(k => gilt[spalte](b.id, w, k)).length;
      const h = el('input', { type: 'checkbox', 'aria-label': `${w} ${klasse} ${namen[spalte]}` });
      h.checked = an === liste.length;
      h.indeterminate = an > 0 && an < liste.length;
      h.disabled = !V.gewicht;
      h.addEventListener('change', () => setze(b, w, klasse, spalte, h.checked));
      return el('label', {}, h);
    };
    const zellen = (b, w, klasse = '') => ['alter_pflicht', 'pflicht', 'foto_pflicht'].map(sp => haken(b, w, klasse, sp));

    // Aufgeklapptes bleibt nach dem Speichern offen
    V.pfOffen ||= new Set();
    const klappe = (schluessel, klasse, kopf, inhalt) => {
      const d = el('details', { class: klasse }, kopf, ...inhalt);
      d.open = V.pfOffen.has(schluessel);
      d.addEventListener('toggle', () => { if (d.open) V.pfOffen.add(schluessel); else V.pfOffen.delete(schluessel); });
      return d;
    };
    const art = (b, w) => (!istSchalen(w)
      ? el('div', { class: 'fotozeile' }, el('span', {}, w), ...zellen(b, w))
      : klappe(`${b.id} ${w}`, 'pfart', el('summary', { class: 'fotozeile' }, el('span', {}, w), ...zellen(b, w)),
        SCHALEN[w].map(k => el('div', { class: 'fotozeile pfklasse' }, el('span', {}, k[0]), ...zellen(b, w, k[0])))));

    for (const b of boegen) {
      const gruppe = (titel, arten) => klappe(`${b.id} ${titel}`, 'pfgruppe', el('summary', {}, titel), arten.map(w => art(b, w)));
      ziel.append(el('div', { class: 'msg fotoliste' },
        el('div', { class: 'fotozeile' }, el('b', {}, boegen.length > 1 ? b.name : 'Wildart'), el('b', {}, 'Alter'), el('b', {}, 'Gewicht'), el('b', {}, 'Foto')),
        gruppe('Haarwild', [...Object.keys(SCHALEN), ...HAARWILD]), gruppe('Federwild', FEDERWILD)));
    }
  }

  /* ---------- Abrechnung: Bestellung, Anschrift, Datenexport (nur Revieradmin) ---------- */
  // Vertrag auf ein anderes Mitglied übertragen; gültig erst, wenn es annimmt
  function uebergeben(ziel, s) {
    if (V.uebergabe) {
      return ziel.append(el('p', {}, `Wartet auf ${V.uebergabe.an_name}. Bis zur Annahme bleibt alles bei dir.`),
        knopf('Zurückziehen', () => aktion(() => api.aufrufen('uebergabe_zurueckziehen', { p_revier: S.revierId }), 'Anfrage zurückgezogen.'), 'klein'));
    }
    if (!admin()) return ziel.append(el('p', { class: 'leer' }, 'Zum Übertragen zuerst den Schalter „Revieradmin“ unter dem Benutzer-Knopf einschalten.'));
    const personen = [...new Map(V.mitglieder.filter(z => z.benutzer_id !== api.meineId()).map(z => [z.benutzer_id, z.name])).entries()];
    if (!personen.length) return ziel.append(el('p', { class: 'leer' }, 'Lade zuerst unter „Mitglieder“ die Person ein, die den Vertrag übernehmen soll.'));
    const wahl = el('select', {}, el('option', { value: '' }, 'Bitte wählen'), ...personen.map(([id, name]) => el('option', { value: id }, name)));
    const abgeben = el('input', { type: 'checkbox' });
    ziel.append(el('div', { class: 'tool' }, feld('An', wahl), el('label', { class: 'haken' }, abgeben, ' Danach meine Revieradmin-Rechte abgeben'),
      knopf('Vertrag übertragen', async () => {
        if (!wahl.value) return;
        const name = wahl.selectedOptions[0].textContent;
        if (!await frage(`${name} fragen, ob der Vertrag übernommen wird?`, 'Fragen')) return;
        aktion(() => api.aufrufen('uebergabe_anfragen', { p_revier: S.revierId, p_an: wahl.value, p_abgeben: abgeben.checked }), `Anfrage an ${name} gesendet. Sie erscheint beim Öffnen der App.`);
      })));
  }

  // Ein Themenblock zum Aufklappen; offen oder zu bleibt beim Neuzeichnen erhalten
  function block(ziel, id, titel, unter) {
    const d = el('details', { class: 'msg ablock' }, el('summary', {}, el('b', {}, titel), el('small', { class: 'leer' }, unter)));
    d.open = V.bloecke.has(id);
    d.addEventListener('toggle', () => { if (d.open) V.bloecke.add(id); else V.bloecke.delete(id); });
    ziel.append(d);
    return d;
  }

  function abrechnung(haupt) {
    const s = V.stand, d = V.rechnung || {};
    const tagText = t => new Date(t + 'T12:00:00').toLocaleDateString('de-DE');
    const ziel = block(haupt, 'paket', 'Paket und Rechnung', !s ? '' : s.kostenlos ? 'kostenlos' : s.gekuendigt_zum ? `gekündigt zum ${tagText(s.gekuendigt_zum)}`
      : s.paket ? `${abr.paket(s.paket).name}, ${s.jagd_anzahl || 0} Jagd-Nutzer` : 'noch kein Paket');
    let kuendigen = null;
    if (!s) ziel.append(el('p', { class: 'leer' }, 'Die Abrechnung ist noch nicht eingerichtet.'));
    else if (s.kostenlos) ziel.append(el('p', {}, el('b', {}, 'Dieses Revier ist kostenlos.'), ' Es wird keine Rechnung erstellt.'));
    else {
      const eingabe = (name, wert, typ = 'text') => el('input', { type: typ, value: wert || '', required: '', maxlength: name === 'plz' ? 10 : 120, autocomplete: name });
      const f = { name: eingabe('name', d.name), strasse: eingabe('street-address', d.strasse), plz: eingabe('plz', d.plz), ort: eingabe('address-level2', d.ort), email: eingabe('email', d.email || api.meineEmail(), 'email') };
      const offen = !V.rechnung || !s.paket || !!s.gekuendigt_zum;  // noch nie oder nach Kündigung: (neu) bestellen
      const ok = el('input', { type: 'checkbox' });
      ok.required = true;
      const paket = el('select', {}, ...abr.PAKETE.map(p => el('option', { value: p.id }, abr.paketText(p.id))));
      paket.value = s.paket_naechstes || s.paket || abr.passendesPaket(s.jagd_anzahl || 0);
      const tag = t => new Date(t + 'T12:00:00').toLocaleDateString('de-DE');
      const form = el('form', { class: 'tool' }, el('p', {}, abr.PREISTEXT), el('p', { class: 'leer' }, s.vertrag_bis ? `Laufendes Vertragsjahr bis ${tag(s.vertrag_bis)}.` : `Kostenpflichtig ab ${tag(s.pflichtig_ab)}.`),
        feld('Paket', paket), el('ul', { class: 'paketliste leer' }, ...abr.PAKETE.map(p => el('li', {}, el('b', {}, p.name), ': ' + p.text))),
        el('p', { class: 'leer' }, `Zurzeit ${s.jagd_anzahl || 0} Jagd-Nutzer.`
          + (s.paket_naechstes ? ` Ab ${tag(s.naechstes_ab)}: ${abr.paket(s.paket_naechstes).name}.` : '')),
        el('h3', {}, 'Rechnungsanschrift'),
        feld('Rechnung an (Name oder Verein)', f.name), feld('Straße und Hausnummer', f.strasse), feld('PLZ', f.plz), feld('Ort', f.ort), feld('E-Mail für die Rechnung', f.email),
        ...(!offen ? [el('p', { class: 'leer' }, `Bestellt am ${new Date(d.bestellt_am).toLocaleDateString('de-DE')} von ${d.bestellt_name}.`)]
          : [el('label', { class: 'zustimm' }, ok, el('span', {}, 'Ich bestelle zu den ', link('nutzung', 'Nutzungsbedingungen'), ' und habe die ', link('widerruf', 'Widerrufsbelehrung'), ' gelesen.'))]),
        el('button', { class: offen ? 'btn pri' : 'btn pri speichern', type: 'submit' }, offen ? 'Zahlungspflichtig bestellen' : 'Speichern'));
      form.addEventListener('submit', async ev => {
        ev.preventDefault();
        // Paketwechsel nach der Bestellung: die Folge vorher nennen
        const neu = abr.paket(paket.value), alt = abr.paket(s.paket);
        if (!offen && alt && neu.id !== alt.id && !await frage(neu.cent > alt.cent
          ? `Auf „${neu.name}“ wechseln? Gilt sofort.${s.vertrag_bis ? ` Du bekommst eine Rechnung über die Differenz ab diesem Monat: ${abr.euro(abr.anteil(alt.id, neu.id, new Date().toLocaleDateString('sv-SE'), s.vertrag_bis))} €.` : ''}`
          : `Auf „${neu.name}“ wechseln?${s.vertrag_bis ? ` Gilt ab dem nächsten Vertragsjahr.` : ' Gilt sofort.'}`, 'Wechseln')) return;
        aktion(() => api.aufrufen('bestellen', { p_revier: S.revierId, p: { ...Object.fromEntries(Object.entries(f).map(([k, i]) => [k, i.value.trim()])), paket: paket.value, preisstand: abr.PREISSTAND, neu: offen } }),
          offen ? 'Bestellt. Du kannst jetzt Jagd-Nutzer anlegen.' : 'Gespeichert.');
      });
      ziel.append(form);
      if (s.gekuendigt_zum) ziel.append(el('p', {}, el('b', {}, `Gekündigt zum ${tag(s.gekuendigt_zum)}.`), ' Eine neue Bestellung hebt das auf.'));
      // Der Kündigungsknopf bleibt ohne Aufklappen erreichbar
      else if (V.rechnung) kuendigen = knopf('Verträge hier kündigen', async () => {
        if (!await frage(`Die Bestellung ${s.vertrag_bis ? `zum Ende des Vertragsjahres (${tag(s.vertrag_bis)})` : 'zum Ende der kostenlosen Zeit'} kündigen? Ab sofort lassen sich keine neuen Jagd-Nutzer mehr anlegen.`, 'Kündigen')) return;
        aktion(async () => {
          const [k] = await api.aufrufen('kuendigen', { p_revier: S.revierId });
          await hinweis(`Kündigung eingegangen am ${new Date(k.eingegangen_am).toLocaleString('de-DE')}. Sie gilt zum ${tag(k.gilt_zum)}. Die Bestätigung per E-Mail folgt.`);
        }, 'Gekündigt.');
      }, 'gefahr');
    }
    const daten = block(haupt, 'daten', 'Fotos und Daten', 'Speicher, Fotos herunterladen, Revierdaten exportieren');
    if (V.speicher && abr.fastVoll(V.speicher) && !V.speicher.endet) daten.open = true;
    speicher(daten);
    daten.append(el('h3', {}, 'Export Revierdaten'), el('p', { class: 'leer' }, 'Alle Tabellen des Reviers als ZIP-Datei, ohne Fotos und persönliche Beobachtungen.'));
    if (!admin()) daten.append(el('p', { class: 'leer' }, 'Für den Export zuerst den Schalter „Revieradmin“ unter dem Benutzer-Knopf einschalten.'));
    else daten.append(knopf('Daten exportieren', ev => {
      ev.currentTarget.disabled = true;
      aktion(() => abr.revierExport(S.revierId, revierName()), 'Export gespeichert.');
    }));
    if (s && !s.gekuendigt_zum) uebergeben(block(haupt, 'wechsel', 'Revieradmin wechseln', 'Vertrag und Rechte an ein Mitglied übergeben'), s);
    if (kuendigen) haupt.append(kuendigen);
  }

  // Fotospeicher: 500 MB sind dabei, erweitern kann man erst, wenn es eng wird
  function speicher(ziel) {
    const s = V.speicher;
    if (!s) return;
    ziel.append(el('h3', {}, 'Fotospeicher'), el('p', {}, `${abr.mb(s.bytes)} MB von ${abr.mb(s.grenze)} MB belegt (Abschussfotos und Jagdscheine).`),
      el('progress', { class: 'speicherbalken', max: s.grenze, value: Math.min(s.bytes, s.grenze), 'aria-label': 'Belegter Fotospeicher' }));
    if (s.erweiterungen) ziel.append(el('p', { class: 'leer' }, `Zusatzspeicher: ${s.erweiterungen} × ${abr.ZUSATZ.mb} MB${s.kostenlos ? '' : `, ${abr.euro(s.erweiterungen * abr.ZUSATZ.cent)} € im Jahr`}.`));
    freiraeumen(ziel);
    if (s.endet) ziel.append(el('p', {}, `Ein Zusatzspeicher ist abbestellt und läuft noch bis ${new Date(s.endet + 'T12:00:00').toLocaleDateString('de-DE')}.`),
      knopf('Doch behalten', () => aktion(() => api.aufrufen('speicher_erweitern', { p_revier: S.revierId }), 'Der Zusatzspeicher bleibt.'), 'klein'));
    else if (s.erweiterungen && s.bytes <= s.grenze - abr.ZUSATZ.mb * 1048576) ziel.append(knopf('Zusatzspeicher abbestellen', async () => {
      if (!await frage(`${abr.ZUSATZ.mb} MB Zusatzspeicher abbestellen?${s.kostenlos ? '' : ' Gilt zum Ende des Vertragsjahres.'}`, 'Abbestellen')) return;
      aktion(() => api.aufrufen('speicher_abbestellen', { p_revier: S.revierId }), 'Abbestellt.');
    }, 'klein'));
    if (!abr.fastVoll(s) || s.endet) return;
    const preis = s.kostenlos ? 'Für dieses Revier kostenlos.'
      : `${abr.euro(abr.ZUSATZ.cent)} € je Vertragsjahr zusätzlich zum Paket, im laufenden Jahr anteilig ab diesem Monat. Verlängert sich mit dem Paket.`;
    ziel.append(el('p', {}, el('b', {}, s.bytes >= s.grenze ? 'Der Speicher ist voll.' : 'Der Speicher ist fast voll.'), ` Weitere ${abr.ZUSATZ.mb} MB: ${preis}`),
      knopf(s.kostenlos ? `Um ${abr.ZUSATZ.mb} MB erweitern` : 'Zahlungspflichtig erweitern', async () => {
        if (!await frage(`Speicher um ${abr.ZUSATZ.mb} MB erweitern? ${preis}`, s.kostenlos ? 'Erweitern' : 'Zahlungspflichtig erweitern')) return;
        aktion(() => api.aufrufen('speicher_erweitern', { p_revier: S.revierId }), 'Speicher erweitert.');
      }, 'pri'));
  }

  // Alte Abschussfotos herunterladen und löschen; die Abschüsse bleiben in der Streckenliste
  function freiraeumen(ziel) {
    if (!admin()) { ziel.append(el('p', { class: 'leer' }, 'Zum Freiräumen zuerst den Schalter „Revieradmin“ unter dem Benutzer-Knopf einschalten.')); return; }
    if (!V.jahre || !V.jahre.length) return;
    ziel.append(el('p', { class: 'leer' }, 'Abschussfotos je Jagdjahr. Beim Löschen bleiben die Abschüsse in der Streckenliste.'));
    for (const j of V.jahre) {
      const titel = abr.jagdjahrText(j.jahr);
      const laden = knopf('Herunterladen', () => aktion(() => abr.fotoExport(S.revierId, j.jahr, revierName()), 'Fotos gespeichert.'), 'klein');
      const zeile = el('div', { class: 'fotojahr' }, el('span', {}, el('b', {}, titel + (j.laufend ? ' (läuft)' : '')), el('small', {}, `${j.anzahl} Fotos · ${abr.mb(j.bytes)} MB`)), laden);
      if (!j.laufend) {
        const weg = knopf('Löschen', async () => {
          if (!await frage(`${j.anzahl} Fotos aus ${titel} endgültig löschen? Sie verschwinden auch bei den Erlegern. Die Abschüsse bleiben.`, 'Löschen')) return;
          aktion(async () => {
            const rest = await abr.fotoLoeschen(S.revierId, j.jahr);
            if (rest) throw new Error(`${rest} Fotos konnten noch nicht entfernt werden. Bitte später noch einmal öffnen.`);
          }, 'Fotos gelöscht.');
        }, 'loeschen');
        weg.title = 'Fotos löschen'; weg.setAttribute('aria-label', `Fotos ${titel} löschen`);
        zeile.append(weg);
      }
      ziel.append(zeile);
    }
  }

  function zeichne() {
    V.pruefe = null;
    const offen = V.reiter === 'boegen' && admin() && S.boegen.find(b => b.id === V.bogen);
    if (offen) { dialog.replaceChildren(...bogenDetail(offen)); return; }
    const einr = [['einrichtungen', 'Einrichtungen']];
    const reiter = nurEinrichtungen() ? einr : [['mitglieder', 'Mitglieder'], ['landwirte', 'Landwirte'], ['fotos', 'Pflichtfelder'], ...(admin() ? [['boegen', 'Revier']] : []), ...(admin() || einrichtungen.darf() ? einr : []), ...(revierAdmin() ? [['abrechnung', 'Abrechnung']] : [])];
    if (!reiter.some(r => r[0] === V.reiter)) V.reiter = reiter[0][0];
    const leiste = el('div', { class: 'acts' }, ...reiter.map(([id, text]) => knopf(text, () => verlassen(() => { V.reiter = id; V.meldung = ''; zeichne(); }), V.reiter === id ? 'pri klein' : 'klein')));
    const inhalt = el('div', { class: 'vinhalt' });
    ({ mitglieder, landwirte, fotos, boegen, einrichtungen: einrichtungenReiter, abrechnung })[V.reiter](inhalt);
    const oben = dialog.scrollTop;
    const zux = knopf('✕', () => verlassen(() => dialog.close()), 'zux'); zux.setAttribute('aria-label', 'Schließen');
    dialog.replaceChildren(el('div', { class: 'vkopf' }, el('h2', {}, 'Revier verwalten'), zux), leiste);
    // Admin Revierbogen in mehreren Bögen: hier wählt man, welchen man verwaltet
    if (!admin() && meineBoegen().length > 1) {
      const bogen = wahl(meineBoegen().map(b => [b.id, b.name]), jetzigerBogen());
      bogen.addEventListener('change', async () => {
        await waehleBogen(Number(bogen.value));
        try { await laden(); } catch (e) { V.meldung = e.message; }
        zeichne();
      });
      dialog.append(feld('Bogen', bogen));
    }
    if (V.meldung) dialog.append(el('p', { class: 'meldung', role: 'status' }, V.meldung));
    dialog.append(inhalt);
    dialog.scrollTop = oben;
  }

  async function oeffnen(start) {
    if (!dialog) { dialog = el('dialog', { class: 'feedback verwaltung' }); document.body.append(dialog);
      // Auch die Esc- bzw. Zurück-Taste fragt nach
      dialog.addEventListener('cancel', ev => { if (V.pruefe && V.pruefe.geaendert()) { ev.preventDefault(); verlassen(() => dialog.close()); } });
    }
    V.meldung = ''; V.link = null; V.offen = null; V.bogen = null;
    V.neu = start === 'einladen';
    V.bloecke.delete('ansitz'); V.bloecke.delete('sonstiges');
    if (typeof start === 'string') V.reiter = V.neu ? 'mitglieder' : start;
    if (!S.boegen.length) V.reiter = 'boegen';
    dialog.replaceChildren(el('p', { class: 'leer' }, 'Lädt …'));
    dialog.showModal();
    try { await laden(); } catch (e) { V.meldung = e.message; }
    zeichne();
  }

  // Aus dem Einrichtungsassistenten: ohne Umweg zur Gemarkung; bei mehreren Bögen erst den Bogen wählen
  async function gemarkung() {
    if (!admin()) return hinweis('Bitte zuerst oben rechts im Benutzermenü „Revieradmin“ einschalten.');
    if (S.boegen.length > 1) return oeffnen('boegen');
    try {
      if (!S.boegen.length) {
        await api.einfuegen('boegen', { revier_id: S.revierId, name: 'Gesamtrevier', farbe: '#e03131' });
        await neuLaden(false);
      }
    } catch (e) { return hinweis(e.message); }
    return ausGemarkung(S.boegen[0]);
  }

  return { oeffnen, gemarkung };
}
