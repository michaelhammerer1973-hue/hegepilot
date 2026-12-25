import { LAENDER, setzeLand } from './karten.js';
// „Revier verwalten“: Mitglieder und ihre Rechte, Einladungen, Foto-Pflicht, Revierbögen und Teams.
// Die Datenbank prüft jede Änderung; der Admin Revierbogen sieht nur seinen Bogen.
import * as api from './api.js';
import * as abr from './abrechnung.js';
import { link } from './recht.js';
import { linkKasten, rolleText, ROLLENTEXT } from './einladung.js';
import { handyNummer } from './flaechen.js';
import { WILDARTEN } from './jagd.js';
import { polygon, ecken, hektar } from './zeichnen.js';
import { frage, hinweis, namenFelder } from './dialog.js';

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

export function erzeugeVerwaltung({ S, el, adminModus, bogenName, jetzigerBogen, revierName, zeichner, flaechen, scheine, wechsleRevier, karteZeigen, neuLaden }) {
  const V = { reiter: 'mitglieder', mitglieder: [], einladungen: [], konten: [], archiv: [], regeln: [], stand: null, rechnung: null, uebergabe: null, archivOffen: false, meldung: '', link: null, offen: null, landwirt: null, suche: '' };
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
    V.stand = (await api.aufrufen('abrechnung_stand', { p_revier: S.revierId }).catch(() => []))[0] || null;
    V.rechnung = revierAdmin() ? (await api.abfragen('rechnungsdaten', `revier_id=eq.${S.revierId}&select=*`).catch(() => []))[0] || null : null;
    V.speicher = revierAdmin() ? (await api.aufrufen('speicher_stand', { p_revier: S.revierId }).catch(() => []))[0] || null : null;
    // Reste eines abgebrochenen Löschens entfernen, dann die Fotos je Jagdjahr
    if (V.speicher && admin()) await abr.fotoLoeschen(S.revierId, null).catch(() => {});
    V.jahre = V.speicher && admin() ? await api.aufrufen('fotos_jahre', { p_revier: S.revierId }).catch(() => []) : [];
    V.uebergabe = revierAdmin() ? (await api.aufrufen('uebergaben_offen').catch(() => [])).find(u => u.revier_id === S.revierId && !u.an_mich) || null : null;
    [V.mitglieder, V.einladungen, V.konten, V.archiv, V.regeln] = await Promise.all([
      api.aufrufen('mitglieder', { p_revier: S.revierId }),
      api.abfragen('einladungen', `revier_id=eq.${S.revierId}&eingeloest_am=is.null&revier_admin=is.false&order=erstellt_am.desc`
        + '&select=id,name,bogen_id,kitz_rolle,team_id,jagd_rolle,revier_admin,gueltig_bis,landwirt_id,drohnenpilot'),
      api.aufrufen('landwirt_konten', { p_revier: S.revierId }),
      api.aufrufen('archiv_liste', { p_revier: S.revierId }).catch(() => []),
      api.abfragen('foto_regeln', `revier_id=eq.${S.revierId}&select=*`).catch(() => []),
    ]);
  }
  async function aktion(fn, erfolg = '') {
    V.meldung = '';
    try { await fn(); V.meldung = erfolg; await neuLaden(); await laden(); } catch (e) { V.meldung = e.message; }
    zeichne();
  }
  // Schreiben ohne Treffer heißt: die Datenbank hat es nicht erlaubt
  const geprueft = async versprechen => { if (!(await versprechen).length) throw new Error('Nicht gespeichert. Ist „Revieradmin“ eingeschaltet?'); };

  // Auswahl der Rechte in einem Bogen; vorbelegt(bogenId) liefert den jetzigen Stand
  function rechteFelder(vorbelegt = () => ({}), start = jetzigerBogen()) {
    const boegen = meineBoegen();
    const bogen = wahl(boegen.map(b => [b.id, b.name]), (boegen.find(b => b.id === start) || boegen[0] || {}).id);
    const chef = el('input', { type: 'checkbox' });
    const rest = el('div', { class: 'setzblock' });
    let kitz, jagd;
    const chefZeile = el('label', { class: 'haken' }, chef, ' Bogen-Admin (alle Rechte im Bogen)');
    chef.addEventListener('change', () => { if (chef.checked) hinweis(ROLLENTEXT.bogenadmin); });
    // Immer sichtbar; ohne das Recht ausgegraut und mit Hinweis, warum
    chef.disabled = !admin();
    if (chef.disabled) chefZeile.classList.add('grau');
    function fuellen() {
      const id = Number(bogen.value), w = vorbelegt(id);
      chef.checked = w.kitz === 'bogenadmin' || w.jagd === 'bogenadmin';
      kitz = wahl([['', 'keine'], ['planer', 'Planer'], ['team', 'Team-Mitglied']], w.kitz === 'team' ? 'team' : w.kitz === 'planer' ? 'planer' : '');
      jagd = wahl([['', 'keine'], ['planer', 'Planer'], ['jaeger', 'Jäger']], w.jagd === 'bogenadmin' ? '' : w.jagd || '');
      for (const [bereich, auswahl] of [['kitz', kitz], ['jagd', jagd]]) {
        auswahl.addEventListener('change', () => { if (auswahl.value) hinweis(ROLLENTEXT[`${bereich}_${auswahl.value}`]); });
      }
      rest.replaceChildren(feld('Kitzsuche', kitz), feld('Jagd', jagd));
      rest.hidden = chef.checked;
    }
    bogen.addEventListener('change', fuellen);
    chef.addEventListener('change', () => { rest.hidden = chef.checked; });
    fuellen();
    const node = el('div', { class: 'setzblock' }, feld('Revierbogen', bogen));
    node.append(chefZeile);
    if (!admin()) node.append(el('p', { class: 'leer' }, revierAdmin()
      ? 'Für Bogen-Admin zuerst den Schalter „Revieradmin“ unter dem Benutzer-Knopf einschalten.'
      : 'Bogen-Admins ernennt nur der Revieradmin.'));
    node.append(rest);
    return {
      node,
      werte() {
        const team = null;
        return { p_bogen: Number(bogen.value),
          p_kitz: chef.checked ? 'bogenadmin' : kitz.value || null, p_team: team,
          p_jagd: chef.checked ? 'bogenadmin' : jagd.value || null };
      },
    };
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
    if (!personen.size) ziel.append(el('p', { class: 'leer' }, 'Noch keine Mitglieder.'));
    for (const p of personen.values()) {
      // Kopfzeile je Mitglied: Name links, beim Ändern rechts das ✕
      const kopf = el('div', { class: 'mkopf' }, el('b', {}, p.name + (S.piloten.has(p.id) ? ' (P)' : '') + (p.revierAdmin ? ' · Revieradmin' : '')));
      const karte = el('div', { class: V.offen === p.id ? 'msg mitglied offen' : 'msg mitglied' }, kopf);
      for (const [id, w] of p.boegen) {
        const team = (S.teams.find(t => t.id === w.team) || {}).name;
        karte.append(el('div', {}, `${bogenName(id)}: ${rolleText({ kitz_rolle: w.kitz, jagd_rolle: w.jagd, team })}`));
      }
      // Den Admin eines Bogens ändert nur der Admin Gesamt
      const gesperrt = !admin() && meineBoegen().every(b => { const w = p.boegen.get(b.id); return w && (w.kitz === 'bogenadmin' || w.jagd === 'bogenadmin'); });
      if (!gesperrt && meineBoegen().length) {
        const acts = el('div', { class: 'acts' });
        if (V.offen === p.id) {
          const zu = knopf('✕', () => { V.offen = null; zeichne(); }, 'zux'); zu.setAttribute('aria-label', 'Schließen'); kopf.append(zu);
        } else acts.append(knopf('Rechte ändern', () => { V.offen = p.id; zeichne(); }, 'klein aendern'));
        // Sich selbst und Revieradmins kann man nicht archivieren
        if (p.id !== api.meineId() && !p.revierAdmin) acts.append(knopf('Archivieren und Rechte entziehen', async () => {
          const nur = admin() ? '' : ' in deinem Revierbogen';
          if (!await frage(`${p.name} archivieren und alle Rechte${nur} entziehen? Künftige Hochsitz-Belegungen werden frei. Abschüsse und Buchungen bleiben erhalten.`, 'Archivieren')) return;
          aktion(() => api.aufrufen('mitglied_archivieren', { p_revier: S.revierId, p_benutzer: p.id }), `${p.name} ist archiviert.`);
        }, 'klein archivknopf'));
        if (acts.children.length) karte.append(acts);
      }
      if (V.offen === p.id) {
        const pilot = el('input', { type: 'checkbox' });
        pilot.checked = S.piloten.has(p.id);
        pilot.addEventListener('change', () => aktion(() => api.aufrufen('drohnenpilot_setzen', { p_revier: S.revierId, p_benutzer: p.id, p_an: pilot.checked }), 'Gespeichert.'));
        karte.append(el('label', { class: 'haken' }, pilot, ' Drohnenpilot (P)'));
        const felder = rechteFelder(id => { const w = p.boegen.get(id) || {}; return { kitz: w.kitz, jagd: w.jagd, team: w.team }; }, [...p.boegen.keys()][0]);
        karte.append(felder.node, el('p', { class: 'leer' }, '„keine“ bei beiden entfernt die Person aus diesem Bogen.'),
          knopf('Rechte speichern', () => aktion(() => api.aufrufen('rechte_setzen', { p_revier: S.revierId, p_benutzer: p.id, ...felder.werte() }), 'Rechte gespeichert.'), 'pri speichern'));
      }
      const jagdBoegen = meineBoegen().filter(b => (p.boegen.get(b.id) || {}).jagd).map(b => b.id);
      if (jagdBoegen.length) karte.append(scheine.kasten(p.id, p.name, jagdBoegen, V.schein === p.id,
        auf => { V.schein = auf ? p.id : (V.schein === p.id ? null : V.schein); },
        async () => { V.meldung = `Nachweise für ${p.name} gespeichert.`; await neuLaden(); zeichne(); }));
      ziel.append(karte);
    }
    archiv(ziel);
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
        el('div', { class: 'acts' }, knopf('Zurückholen', () => aktion(() => api.aufrufen('mitglied_zurueckholen', { p_revier: S.revierId, p_benutzer: a.benutzer_id, p_bogen: a.bogen_id }), `${a.name} hat wieder die früheren Rechte.`), 'klein'))));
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

  function einladen(ziel) {
    if (!meineBoegen().length) return ziel.append(el('p', { class: 'leer' }, revierAdmin() && !admin()
      ? 'Zum Einladen zuerst den Schalter „Revieradmin“ unter dem Benutzer-Knopf einschalten.'
      : 'Lege zuerst unter „Bögen“ einen Revierbogen an.'));
    if (V.link) ziel.append(linkKasten(el, V.link));
    const namen = namenFelder(), handy = el('input', { type: 'tel', placeholder: 'z. B. 0151 2345678' });
    const felder = rechteFelder();
    const pilot = el('input', { type: 'checkbox' });
    const form = el('form', { class: 'tool' }, ...namen.knoten, feld('Handynummer (freiwillig, für WhatsApp)', handy), felder.node,
      el('label', { class: 'haken' }, pilot, ' Drohnenpilot (P)'),
      el('button', { class: 'btn pri', type: 'submit' }, 'Einladungslink erstellen'));
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      // Ein Jagd-Nutzer mehr: Fehlt das Paket oder ist es voll, erst bestätigen lassen, welches jetzt aktiv wird
      if (felder.werte().p_jagd && !await paketGesichert()) return;
      aktion(async () => {
        const nr = handyNummer(handy.value), w = felder.werte(), wer = namen.name();
        if (!w.p_kitz && !w.p_jagd) throw new Error('Bitte eine Rolle für Kitzsuche oder Jagd wählen.');
        const code = await api.aufrufen('einladung_anlegen', { p_revier: S.revierId, p_name: wer, ...w });
        await api.aufrufen('einladung_namen', { p_code: code, p_vorname: namen.werte().vorname, p_nachname: namen.werte().nachname }).catch(() => {});
        // Fehlt das Kennzeichen, bleibt die Einladung gültig; es lässt sich unter „Mitglieder“ nachholen
        if (pilot.checked) await api.aufrufen('einladung_drohnenpilot', { p_code: code }).catch(() => {});
        V.link = { code, name: wer, revier: revierName(), handy: nr, kitz: w.p_kitz, jagd: w.p_jagd };
      });
    });
    if (V.stand && !V.stand.kostenlos) {
      const offeneLinks = offeneJagdLinks;
      const p = abr.paket(V.stand.paket);
      ziel.append(el('p', { class: 'leer' }, !p ? revierAdmin() ? 'Beim ersten Jagd-Nutzer bestätigst du dein Paket. Berechnet wird erst nach den 6 kostenlosen Monaten.' : 'Für Jagd-Nutzer muss der Revieradmin zuerst ein Paket bestellen.'
        : p.nutzer === Infinity ? 'Paket: Unlimited.' : `Paket ${p.name}: ${V.stand.jagd_anzahl} von ${p.nutzer} Plätzen vergeben${offeneLinks() ? `, davon ${offeneLinks() === 1 ? 'ein versendeter Einladungslink' : `${offeneLinks()} versendete Einladungslinks`}` : ''}. Ein Link hält seinen Platz 7 Tage frei.`));
      // Paket voll: der Revieradmin kommt von hier direkt zum größeren Paket
      if (p && V.stand.jagd_anzahl >= p.nutzer) ziel.append(revierAdmin()
        ? knopf('Größeres Paket buchen', () => { V.reiter = 'abrechnung'; V.meldung = ''; zeichne(); }, 'pri')
        : el('p', {}, 'Höchstzahl der Nutzer erreicht. Der Revieradmin kann ein größeres Paket buchen.'));
    }
    ziel.append(form, el('p', { class: 'leer' }, 'Landwirte lädst du unter „Landwirte“ ein: Namen antippen.'));
    if (V.einladungen.length) ziel.append(el('h3', {}, 'Offene Einladungen'));
    for (const e of V.einladungen) {
      const team = (S.teams.find(t => t.id === e.team_id) || {}).name;
      const bis = new Date(e.gueltig_bis);
      ziel.append(el('div', { class: 'msg' }, el('b', {}, e.name + (e.drohnenpilot ? ' (P)' : '')),
        el('div', {}, `${e.bogen_id ? bogenName(e.bogen_id) + ': ' : ''}${rolleText({ ...e, team })}`),
        el('p', { class: 'leer' }, bis < new Date() ? 'abgelaufen' : `gültig bis ${bis.toLocaleDateString('de-DE')}`),
        el('div', { class: 'acts' }, knopf('Zurückziehen', () => aktion(() => geprueft(api.loeschen('einladungen', `id=eq.${e.id}`)), 'Einladung zurückgezogen.'), 'klein'))));
    }
  }

  /* ---------- Landwirte: Flächen übertragen oder lösen, Ansicht freigeben ---------- */
  function landwirtKarte(l) {
    const darfFlaeche = f => flaechen.darf(f);
    const seine = S.feldstuecke.filter(f => f.landwirt_id === (l ? l.id : null))
      .sort((a, b) => a.nummer.localeCompare(b.nummer, 'de', { numeric: true }));
    const meine = seine.filter(darfFlaeche);
    const offen = V.landwirt === (l ? l.id : 0);
    const konten = l ? V.konten.filter(k => k.landwirt_id === l.id) : [];
    const titel = knopf(`${offen ? '▾' : '▸'} ${l ? l.name : 'Ohne Landwirt'} · ${seine.length} Fläche${seine.length === 1 ? '' : 'n'}${konten.length ? ' · hat Zugang' : ''}`,
      () => { V.landwirt = offen ? null : l ? l.id : 0; V.meldung = ''; V.link = null; zeichne(); }, 'breit');
    titel.setAttribute('aria-expanded', String(offen));
    const karte = el('div', { class: 'msg' }, titel);
    if (!offen) return karte;

    if (meine.length) {
      const haken = meine.map(f => ({ f, box: el('input', { type: 'checkbox' }) }));
      const alle = el('input', { type: 'checkbox' });
      alle.addEventListener('change', () => haken.forEach(h => { h.box.checked = alle.checked; }));
      const wechsel = flaechen.landwirtWahl(l ? l.id : null);
      karte.append(el('label', { class: 'haken' }, alle, el('b', {}, ' alle auswählen')),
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

    const namen = namenFelder(l.nachname ? l : { nachname: l.name }, 'Nachname oder Betrieb');
    const handy = el('input', { type: 'tel', value: l.handy || '', placeholder: 'z. B. 0151 2345678' });
    karte.append(el('b', {}, 'Daten'), ...namen.knoten, feld('Handynummer', handy),
      knopf('Speichern', () => aktion(async () => {
        if (namen.fehlt()) throw new Error('Bitte den Nachnamen oder Betrieb eingeben.');
        await geprueft(api.aendern('landwirte', `id=eq.${l.id}`, { ...namen.werte(), name: namen.name(), handy: handyNummer(handy.value) }));
      }, 'Gespeichert.'), 'klein speichern'));

    karte.append(el('b', {}, 'Ansicht für den Landwirt'));
    for (const k of konten) {
      karte.append(el('div', { class: 'vzeile' }, el('span', {}, `Zugang: ${k.name}`),
        knopf('Entfernen', async () => { if (await frage(`Zugang von ${k.name} entfernen?`, 'Entfernen')) aktion(() => geprueft(api.loeschen('landwirt_zugaenge', `benutzer_id=eq.${k.benutzer_id}&landwirt_id=eq.${l.id}`)), 'Zugang entfernt.'); }, 'klein loeschen')));
    }
    if (V.link && V.link.landwirt === l.id) karte.append(linkKasten(el, V.link));
    karte.append(knopf('Einladungslink erstellen', () => aktion(async () => {
      const code = await api.aufrufen('einladung_landwirt', { p_revier: S.revierId, p_landwirt: l.id });
      V.link = { code, name: l.name, revier: revierName(), handy: l.handy, landwirt: l.id };
    }), 'klein'));

    if (!seine.length) karte.append(knopf('Landwirt löschen', async () => {
      if (!await frage(`${l.name} löschen? Zugang und offene Einladungen verfallen.`, 'Löschen')) return;
      aktion(async () => {
        // Auch früher entfernte Flächen dürfen nicht mehr auf ihn zeigen
        await api.aendern('feldstuecke', `landwirt_id=eq.${l.id}&aktiv=eq.false`, { landwirt_id: null });
        await geprueft(api.loeschen('landwirte', `id=eq.${l.id}`)).catch(e => {
          throw e.code === '23503' ? new Error('Es gibt noch Flächen dieses Landwirts in einem anderen Bogen.') : e;
        });
        V.landwirt = null;
      }, 'Landwirt gelöscht.');
    }, 'klein loeschen'));
    return karte;
  }

  function landwirte(ziel) {
    const suche = el('input', { type: 'search', placeholder: 'Landwirt suchen', 'aria-label': 'Landwirt suchen', value: V.suche });
    const karten = [...S.landwirte].sort((a, b) => a.name.localeCompare(b.name, 'de')).map(l => ({ text: l.name.toLowerCase(), node: landwirtKarte(l) }));
    const filtern = () => { V.suche = suche.value; const q = suche.value.trim().toLowerCase(); karten.forEach(k => { k.node.hidden = !k.text.includes(q); }); };
    suche.addEventListener('input', filtern); filtern();
    ziel.append(el('div', { class: 'tool' }, suche), ...karten.map(k => k.node));
    if (S.feldstuecke.some(f => !f.landwirt_id)) ziel.append(landwirtKarte(null));
    if (!S.landwirte.length) ziel.append(el('p', { class: 'leer' }, 'Noch keine Landwirte. Sie entstehen beim Import oder beim Einzeichnen.'));
  }

  /* ---------- Bögen und Teams ---------- */
  function zeichneGrenze(b) {
    dialog.close(); karteZeigen();
    zeichner.starte({
      titel: `Grenze Revierbogen ${b.name}`,
      punkte: ecken(b.geometrie) || [],
      formular: (punkte, ende, zurueck) => {
        const meldung = el('p', { class: 'meldung', role: 'status' });
        return el('div', { class: 'tool' }, el('p', { class: 'leer' }, `${Math.round(hektar(punkte))} ha. Die bisherige Grenze wird ersetzt.`), meldung,
          el('div', { class: 'acts zwei' }, knopf('Ecken ändern', zurueck, 'aendern'), knopf('Grenze speichern', async () => {
            try {
              await geprueft(api.aendern('boegen', `id=eq.${b.id}`, { geometrie: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: polygon(punkte) }] } }));
              ende(); await neuLaden(true);
            } catch (e) { meldung.textContent = e.message; }
          }, 'pri speichern')));
      },
    });
  }

  function boegen(ziel) {
    const hier = S.reviere.find(r => r.id === S.revierId) || {};
    const bl = el('select', { 'aria-label': 'Bundesland' }, ...Object.entries(LAENDER).map(([k, l]) => el('option', { value: k }, l.name)));
    bl.value = hier.bundesland || 'BY';
    bl.addEventListener('change', () => aktion(async () => {
      await api.aufrufen('revier_bundesland', { p_revier: S.revierId, p_land: bl.value });
      hier.bundesland = bl.value; setzeLand(bl.value);
    }, 'Gespeichert.'));
    ziel.append(feld('Bundesland (Karten und Jagdzeiten)', bl));
    for (const b of S.boegen) {
      const name = el('input', { type: 'text', maxlength: 40, value: b.name, 'aria-label': 'Name des Bogens' });
      const farbe = el('input', { type: 'color', value: b.farbe, 'aria-label': 'Farbe' });
      const kml = el('input', { type: 'file', accept: '.kml' });
      kml.addEventListener('change', () => kml.files[0] && aktion(async () => {
        const geometrie = leseKml(await kml.files[0].text());
        await geprueft(api.aendern('boegen', `id=eq.${b.id}`, { geometrie }));
      }, 'Grenze aus der Datei übernommen.'));
      const karte = el('div', { class: 'msg' },
        el('div', { class: 'vzeile' }, name, farbe, knopf('Speichern', () => aktion(() => geprueft(api.aendern('boegen', `id=eq.${b.id}`, { name: name.value.trim(), farbe: farbe.value })), 'Gespeichert.'), 'klein speichern')),
        el('p', { class: 'leer' }, b.geometrie.features && b.geometrie.features.length ? 'Grenze vorhanden.' : 'Noch keine Grenze.'),
        el('div', { class: 'acts' }, knopf(ecken(b.geometrie) ? 'Grenze ändern' : 'Grenze zeichnen', () => zeichneGrenze(b), ecken(b.geometrie) ? 'klein aendern' : 'klein')),
        feld('oder Grenze aus KML-Datei', kml),
        el('b', {}, 'Teams'));
      for (const t of [...teams(b.id), null]) {
        const tn = el('input', { type: 'text', maxlength: 40, value: t ? t.name : '', placeholder: 'Neues Team', 'aria-label': 'Name des Teams' });
        const tf = el('input', { type: 'color', value: t ? t.farbe : b.farbe, 'aria-label': 'Teamfarbe' });
        const zeile = el('div', { class: 'vzeile' }, tn, tf);
        if (t) {
          zeile.append(knopf('Speichern', () => aktion(() => geprueft(api.aendern('teams', `id=eq.${t.id}`, { name: tn.value.trim(), farbe: tf.value })), 'Gespeichert.'), 'klein speichern'));
          const weg = knopf('✕', async () => { if (await frage(`Team ${t.name} löschen?`, 'Löschen')) aktion(() => geprueft(api.loeschen('teams', `id=eq.${t.id}`)).catch(e => {
            throw e.code === '23503' ? new Error('Das Team hat noch Mitglieder oder Einsätze und kann nicht gelöscht werden.') : e; }), 'Team gelöscht.'); }, 'klein loeschen');
          weg.setAttribute('aria-label', 'Team löschen'); zeile.append(weg);
        } else zeile.append(knopf('Anlegen', () => { if (tn.value.trim()) aktion(() => api.einfuegen('teams', { revier_id: S.revierId, bogen_id: b.id, name: tn.value.trim(), farbe: tf.value }), 'Team angelegt.'); }, 'klein'));
        karte.append(zeile);
      }
      ziel.append(karte);
    }
    const name = el('input', { type: 'text', maxlength: 40, placeholder: 'z. B. Nord', 'aria-label': 'Name des neuen Bogens' });
    const farbe = el('input', { type: 'color', value: '#e8590c', 'aria-label': 'Farbe' });
    ziel.append(el('h3', {}, 'Neuer Revierbogen'), el('div', { class: 'vzeile' }, name, farbe,
      knopf('Anlegen', () => { if (name.value.trim()) aktion(() => api.einfuegen('boegen', { revier_id: S.revierId, name: name.value.trim(), farbe: farbe.value }), 'Revierbogen angelegt. Jetzt die Grenze zeichnen.'); }, 'pri')));
  }

  /* ---------- Foto-Pflicht beim Abschuss ---------- */
  function fotos(ziel) {
    ziel.append(el('p', { class: 'leer' }, 'Angehakt = Abschuss lässt sich nur mit Foto speichern. Das Foto sehen nur der Erleger und der Admin des Bogens.'));
    const boegen = meineBoegen();
    for (const b of boegen) {
      const zeilen = WILDARTEN.map(w => el('div', { class: 'fotozeile' }, el('span', {}, w), ...['männlich', 'weiblich'].map(g => {
        const h = el('input', { type: 'checkbox', 'aria-label': `${w} ${g}` });
        h.checked = V.regeln.some(r => r.bogen_id === b.id && r.wildart === w && r.geschlecht === g);
        h.addEventListener('change', () => aktion(async () => {
          if (h.checked) await api.einfuegen('foto_regeln', { bogen_id: b.id, revier_id: S.revierId, wildart: w, geschlecht: g });
          else await api.loeschen('foto_regeln', `bogen_id=eq.${b.id}&wildart=eq.${encodeURIComponent(w)}&geschlecht=eq.${encodeURIComponent(g)}`);
        }, 'Gespeichert.'));
        return el('label', {}, h);
      })));
      ziel.append(el('div', { class: 'msg fotoliste' }, el('div', { class: 'fotozeile' }, el('b', {}, boegen.length > 1 ? b.name : 'Wildart'), el('b', {}, 'männl.'), el('b', {}, 'weibl.')), ...zeilen));
    }
  }

  /* ---------- Abrechnung: Bestellung, Anschrift, Datenexport (nur Revieradmin) ---------- */
  // Vertrag auf ein anderes Mitglied übertragen; gültig erst, wenn es annimmt
  function uebergeben(ziel, s) {
    if (!s || s.gekuendigt_zum) return;
    ziel.append(el('h3', {}, 'Vertrag auf neuen Admin übertragen'));
    if (V.uebergabe) {
      return ziel.append(el('p', {}, `Wartet auf ${V.uebergabe.an_name}. Bis zur Annahme bleibt alles bei dir.`),
        knopf('Zurückziehen', () => aktion(() => api.aufrufen('uebergabe_zurueckziehen', { p_revier: S.revierId }), 'Anfrage zurückgezogen.'), 'klein'));
    }
    if (!admin()) return ziel.append(el('p', { class: 'leer' }, 'Zum Übertragen zuerst den Schalter „Revieradmin“ unter dem Benutzer-Knopf einschalten.'));
    const personen = [...new Map(V.mitglieder.filter(z => z.benutzer_id !== api.meineId()).map(z => [z.benutzer_id, z.name])).entries()];
    if (!personen.length) return ziel.append(el('p', { class: 'leer' }, 'Lade zuerst unter „Einladen“ die Person ein, die den Vertrag übernehmen soll.'));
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

  function abrechnung(ziel) {
    const s = V.stand, d = V.rechnung || {};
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
      else if (V.rechnung) ziel.append(knopf('Verträge hier kündigen', async () => {
        if (!await frage(`Die Bestellung ${s.vertrag_bis ? `zum Ende des Vertragsjahres (${tag(s.vertrag_bis)})` : 'zum Ende der kostenlosen Zeit'} kündigen? Ab sofort lassen sich keine neuen Jagd-Nutzer mehr anlegen.`, 'Kündigen')) return;
        aktion(async () => {
          const [k] = await api.aufrufen('kuendigen', { p_revier: S.revierId });
          await hinweis(`Kündigung eingegangen am ${new Date(k.eingegangen_am).toLocaleString('de-DE')}. Sie gilt zum ${tag(k.gilt_zum)}. Die Bestätigung per E-Mail folgt.`);
        }, 'Gekündigt.');
      }, 'gefahr'));
    }
    speicher(ziel);
    uebergeben(ziel, s);
    ziel.append(el('h3', {}, 'Export Revierdaten'), el('p', { class: 'leer' }, 'Alle Tabellen des Reviers als ZIP-Datei, ohne Fotos und persönliche Beobachtungen.'));
    if (!admin()) ziel.append(el('p', { class: 'leer' }, 'Für den Export zuerst den Schalter „Revieradmin“ unter dem Benutzer-Knopf einschalten.'));
    else ziel.append(knopf('Daten exportieren', ev => {
      ev.currentTarget.disabled = true;
      aktion(() => abr.revierExport(S.revierId, revierName()), 'Export gespeichert.');
    }));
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
    const reiter = [['mitglieder', 'Mitglieder'], ['einladen', 'Einladen'], ['landwirte', 'Landwirte'], ['fotos', 'Foto-Pflicht'], ...(admin() ? [['boegen', 'Bögen']] : []), ...(revierAdmin() ? [['abrechnung', 'Abrechnung']] : [])];
    if (!reiter.some(r => r[0] === V.reiter)) V.reiter = 'mitglieder';
    const leiste = el('div', { class: 'acts' }, ...reiter.map(([id, text]) => knopf(text, () => { V.reiter = id; V.meldung = ''; zeichne(); }, V.reiter === id ? 'pri klein' : 'klein')));
    const inhalt = el('div', { class: 'vinhalt' });
    ({ mitglieder, einladen, landwirte, fotos, boegen, abrechnung })[V.reiter](inhalt);
    const oben = dialog.scrollTop;
    const zux = knopf('✕', () => dialog.close(), 'zux'); zux.setAttribute('aria-label', 'Schließen');
    dialog.replaceChildren(el('div', { class: 'vkopf' }, el('h2', {}, 'Revier verwalten'), zux), leiste);
    if (S.reviere.length > 1) {
      const revier = wahl(S.reviere.map(r => [r.id, r.name]), S.revierId);
      revier.addEventListener('change', async () => { dialog.close(); await wechsleRevier(Number(revier.value)); });
      dialog.append(feld('Revier wechseln', revier));
    }
    if (V.meldung) dialog.append(el('p', { class: 'meldung', role: 'status' }, V.meldung));
    dialog.append(inhalt);
    dialog.scrollTop = oben;
  }

  async function oeffnen(start) {
    if (!dialog) { dialog = el('dialog', { class: 'feedback verwaltung' }); document.body.append(dialog); }
    V.meldung = ''; V.link = null; V.offen = null;
    if (typeof start === 'string') V.reiter = start;
    if (!S.boegen.length) V.reiter = 'boegen';
    dialog.replaceChildren(el('p', { class: 'leer' }, 'Lädt …'));
    dialog.showModal();
    try { await laden(); } catch (e) { V.meldung = e.message; }
    zeichne();
  }

  return { oeffnen };
}
