// Arbeitseinsätze (Jagd): ausschreiben, per WhatsApp einladen, zusagen und sehen, wer noch fehlt.
// Die Datenbank prüft alle Rechte (supabase/37_arbeitseinsaetze.sql).
import { kapselIcon, ARBEIT } from './zeichen.js';
import * as api from './api.js';
import { kartenwahl } from './karten.js';
import { hinLink, symbol, HIN } from './teams.js';
import { einladenZeile } from './push.js';
import { frage, hinweis, vorgabeBogen, merkeBogen, waLink } from './dialog.js';

const tagText = d => new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
export const arbeitAusLink = (hash = location.hash) => hash === '#arbeit';

// Kurz, aber mit allem Wesentlichen (Wortlaut Auftraggeber)
export function einladungsText(e, bogen, link) {
  return ['Waidmannsheil! 🦌',
    `Am ${tagText(e.datum)}${e.uhrzeit ? `, ${e.uhrzeit} Uhr,` : ''} haben wir einen Revier-Arbeitseinsatz${bogen ? ` (${bogen})` : ''}: ${e.aufgabe}`,
    ...(e.aufgaben || []).filter(t => !t.erledigt).map(t => `• ${t.text}`),
    e.personen ? `Wir sollten mindestens ${e.personen} ${e.personen === 1 ? 'Person' : 'Personen'} sein.` : '',
    e.treffpunkt ? `Treffpunkt: ${e.treffpunkt}` : '',
    'Wäre schön, wenn wir ein schlagkräftiges Team wären. Bitte um Rückmeldung:',
    link].filter(Boolean).join('\n');
}

export function erzeugeArbeit({ S, el, bogenName, bogenIds = () => [], heute, neuZeichnen, zaehlerNeu = () => {} }) {
  let dlg = null, daten = null, form = null, meldung = '', karte = null, punkte = [], ebene = null;
  const klappe = new Map();   // auf- und zugeklappte Einsätze
  let listeOffen = false;
  let bearbeite = null;   // To-do, dessen Text gerade geändert wird: { id, text }

  // Welche Einsätze diese Person schon aufgeklappt hat, merkt sich das Gerät
  const ablage = () => 'hegewerk.arbeit.gesehen.' + api.meineId();
  function gesehen() {
    try { return new Set(JSON.parse(localStorage.getItem(ablage()) || '[]')); } catch { return new Set(); }
  }
  function merkeGesehen(id) {
    const alle = gesehen();
    if (id == null || alle.has(id)) return;
    try { localStorage.setItem(ablage(), JSON.stringify([...alle.add(id)].slice(-200))); } catch { /* egal */ }
    zaehlerNeu();
  }
  // Anstehende Einsätze, die weder angesehen noch zugesagt sind
  function neu() {
    const alle = gesehen(), ich = api.meineId();
    return punkte.filter(e => e.datum >= heute() && !alle.has(e.id) && !e.leute.some(l => l.benutzer_id === ich && l.dabei)).length;
  }

  const knopf = (text, fn, klasse = '') => {
    const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text);
    b.addEventListener('click', fn);
    return b;
  };
  const feld = (text, kind) => el('label', { class: 'feld' }, text, kind);
  const link = () => location.origin + location.pathname.replace(/[^/]*$/, '') + '#arbeit';

  // Stand aus allen eigenen Bögen
  async function stand() {
    const boegen = bogenIds('jagd');
    const alle = await Promise.all((boegen.length > 1 ? boegen : [null]).map(b => api.mitBogen(b, () => api.aufrufen('arbeit_stand', { p_revier: S.revierId }))));
    if (!alle.every(d => d && d.einsaetze)) throw new Error('Noch nicht eingerichtet.');
    const einsaetze = [...new Map(alle.flatMap(d => d.einsaetze).map(e => [e.id, e])).values()];
    einsaetze.sort((a, b) => a.datum.localeCompare(b.datum) || String(a.uhrzeit || '~').localeCompare(String(b.uhrzeit || '~')) || a.id - b.id);
    const aufgaben = [...new Map(alle.flatMap(d => d.aufgaben || []).map(t => [t.id, t])).values()].sort((a, b) => a.id - b.id);
    // „mitListe“: erst mit SQL 86 liefert die Datenbank die To-do-Liste
    return { planen: [...new Set(alle.flatMap(d => d.planen))], einsaetze, aufgaben, mitListe: alle.every(d => d.aufgaben) };
  }

  async function laden() {
    try { daten = await stand(); }
    catch (e) { daten = { planen: [], einsaetze: [], aufgaben: [] }; meldung = e.message; }
    daten.einsaetze.reverse();   // spätestes Datum zuoberst (Auftraggeber)
    punkte = daten.einsaetze;
    zaehlerNeu();
  }
  async function aktion(fn) {
    meldung = '';
    let fehler = '';
    try { await fn(); await laden(); } catch (e) { fehler = e.message; }
    zeichne();
    neuZeichnen();
    if (fehler) await hinweis(fehler);   // als Fenster, sonst bleibt es weiter unten unbemerkt
  }

  function karteWeg() { if (karte) { karte.remove(); karte = null; } }

  // Treffpunkt auf einer kleinen Karte antippen (freiwillig)
  function ortKarte(box, e) {
    const L = window.L, b = S.boegen.find(x => x.id === Number(e.bogen_id));
    karte = L.map(box, { zoomControl: true, attributionControl: false });
    let grenze = null;
    try { grenze = b && b.geometrie && L.geoJSON(b.geometrie, { style: { color: b.farbe, weight: 2, fill: false }, interactive: false }).addTo(karte); } catch { grenze = null; }
    if (e.lat != null) karte.setView([e.lat, e.lng], 16);
    else if (grenze && grenze.getBounds().isValid()) karte.fitBounds(grenze.getBounds());
    else karte.setView([48.09, 10.15], 13);
    kartenwahl(karte);
    let nadel = e.lat != null ? L.circleMarker([e.lat, e.lng], { radius: 9, color: '#c92a2a', fillOpacity: 0.8 }).addTo(karte) : null;
    karte.on('click', ev => {
      e.lat = ev.latlng.lat; e.lng = ev.latlng.lng;
      if (nadel) nadel.setLatLng(ev.latlng); else nadel = L.circleMarker(ev.latlng, { radius: 9, color: '#c92a2a', fillOpacity: 0.8 }).addTo(karte);
    });
    setTimeout(() => karte && karte.invalidateSize(), 50);
  }

  function formular() {
    const e = form;
    const boegen = daten.planen;
    const bogen = el('select', {}, ...boegen.map(id => el('option', { value: id }, bogenName(id))));
    bogen.value = String(e.bogen_id);
    bogen.disabled = !!e.id;
    bogen.addEventListener('change', () => merkeBogen(S.revierId, Number(bogen.value)));
    const aufgabe = el('textarea', { rows: '3', maxlength: '600', required: '', placeholder: 'z. B. Kanzeln ausbessern, Akkuschrauber mitbringen' });
    aufgabe.value = e.aufgabe || '';
    const datum = el('input', { type: 'date', required: '', min: heute() }), uhr = el('input', { type: 'time' });
    const personen = el('input', { type: 'number', min: '1', max: '200', inputmode: 'numeric' });
    const ort = el('input', { type: 'text', maxlength: '120', placeholder: 'z. B. Jagdhütte' });
    datum.value = e.datum || ''; uhr.value = e.uhrzeit || ''; personen.value = e.personen || ''; ort.value = e.treffpunkt || '';
    // Arbeitspaket: offene Aufgaben dieses Bogens und die schon zugeordneten
    const schon = (e.aufgaben || []).map(t => t.id);
    if (!e.paket) e.paket = new Set(schon);
    const moeglich = [...(e.aufgaben || []), ...daten.aufgaben.filter(t => t.bogen_id === Number(bogen.value) && !schon.includes(t.id))];
    const pflicht = () => { aufgabe.required = !e.paket.size; };
    const paket = moeglich.length ? el('fieldset', { class: 'paket' }, el('legend', {}, 'Aus der To-do-Liste'), ...moeglich.map(t => {
      const h = el('input', { type: 'checkbox' });
      h.checked = e.paket.has(t.id);
      h.addEventListener('change', () => { if (h.checked) e.paket.add(t.id); else e.paket.delete(t.id); pflicht(); });
      return el('label', { class: 'haken' }, h, ' ' + t.text);
    })) : null;
    pflicht();
    bogen.addEventListener('change', () => { merke(); e.paket = new Set(); zeichne(); });
    const merke = () => Object.assign(e, { bogen_id: Number(bogen.value), aufgabe: aufgabe.value, datum: datum.value, uhrzeit: uhr.value, personen: personen.value, treffpunkt: ort.value });
    const platz = el('div', { class: 'arbeitkarte' });
    const kartenKnopf = knopf(e.karteOffen || e.lat != null ? 'Karte ausblenden' : 'Treffpunkt auf der Karte wählen', () => {
      merke(); e.karteOffen = !(e.karteOffen || e.lat != null); if (!e.karteOffen) { e.lat = e.lng = null; } zeichne();
    });
    const f = el('form', { class: 'tool' },
      ...(boegen.length > 1 ? [feld('Revierbogen', bogen)] : []),
      ...(paket ? [paket] : []), feld(paket ? 'Was ist sonst zu tun?' : 'Was ist zu tun?', aufgabe), feld('Datum', datum), feld('Uhrzeit', uhr), feld('Wie viele Personen?', personen), feld('Treffpunkt', ort),
      kartenKnopf, ...(e.karteOffen || e.lat != null ? [platz] : []),
      el('button', { class: 'btn pri speichern', type: 'submit' }, 'Speichern'));
    f.addEventListener('submit', ev => {
      ev.preventDefault(); merke();
      aktion(async () => {
        const id = await api.aufrufen('arbeit_speichern', { p_id: e.id || null, p_revier: S.revierId, p_bogen: e.bogen_id, p_datum: e.datum, p_uhrzeit: e.uhrzeit || null,
          p_aufgabe: e.aufgabe.trim() || 'Arbeitspaket', p_personen: e.personen ? Number(e.personen) : null, p_treffpunkt: e.treffpunkt, p_lat: e.lat ?? null, p_lng: e.lng ?? null });
        const einsatzId = typeof id === 'number' ? id : e.id;
        merkeGesehen(einsatzId);   // eigene Einträge zählen nicht als neu
        const setze = (t, ziel, erledigt) => api.mitBogen(e.bogen_id, () => api.aufrufen('arbeit_aufgabe_setzen', { p_id: t, p_einsatz: ziel, p_erledigt: erledigt }));
        for (const t of e.paket) if (!schon.includes(t)) await setze(t, einsatzId, false);
        for (const t of schon) if (!e.paket.has(t)) await setze(t, null, false);
        form = null;
      });
    });
    return { node: f, danach: () => { if (platz.isConnected) ortKarte(platz, e); } };
  }

  const navKnopf = e => {
    const a = el('a', { class: 'btn symbol', href: hinLink(e), target: '_blank', rel: 'noopener', 'aria-label': 'Zum Treffpunkt navigieren', title: 'Navigieren' });
    a.append(symbol(HIN));
    return a;
  };

  const loeschen = async e => { if (await frage('Diesen Arbeitseinsatz löschen?', 'Löschen')) aktion(() => api.mitBogen(e.bogen_id, () => api.aufrufen('arbeit_loeschen', { p_id: e.id }))); };

  // Nach links wischen löscht (nach Rückfrage); dazu die Mülltonne neben dem Stift
  function wischen(kasten, weg) {
    let start = null, dx = 0;
    const zurueck = () => { start = null; dx = 0; kasten.style.transform = ''; kasten.classList.remove('wischt'); };
    kasten.addEventListener('touchstart', ev => { start = ev.touches.length === 1 ? ev.touches[0] : null; dx = 0; }, { passive: true });
    kasten.addEventListener('touchmove', ev => {
      if (!start) return;
      const x = ev.touches[0].clientX - start.clientX, y = ev.touches[0].clientY - start.clientY;
      if (!dx && Math.abs(y) > Math.abs(x)) { start = null; return; }   // senkrecht: scrollen
      if (!dx && x > -12) return;
      dx = Math.min(0, x);
      kasten.classList.add('wischt'); kasten.style.transform = `translateX(${Math.max(dx, -120)}px)`;
    }, { passive: true });
    kasten.addEventListener('touchend', () => { const genug = dx < -90; zurueck(); if (genug) weg(); });
    kasten.addEventListener('touchcancel', zurueck);
  }

  function einsatz(e) {
    const planen = daten.planen.includes(e.bogen_id), ichId = api.meineId();
    const dabei = e.leute.filter(l => l.dabei), ohne = e.leute.filter(l => !l.dabei), ich = e.leute.find(l => l.benutzer_id === ichId);
    // Über das Datum auf- und zuklappen; ein einzelner Einsatz ist gleich offen
    const kasten = el('details', { class: 'msg einsatz' },
      el('summary', {}, el('b', {}, `${tagText(e.datum)}${e.uhrzeit ? `, ${e.uhrzeit} Uhr` : ''}${S.boegen.length > 1 ? ` · ${bogenName(e.bogen_id)}` : ''}`),
        el('span', { class: 'leer' }, e.personen ? `${dabei.length} von ${e.personen} dabei` : `${dabei.length} dabei`)),
      el('p', { class: 'aufgabe' }, e.aufgabe));
    if (planen) {
      // Stift schon in der Überschriftenzeile, auch wenn der Einsatz zugeklappt ist
      const stift = knopf('✎', ev => { ev.preventDefault(); ev.stopPropagation(); form = { ...e }; meldung = ''; zeichne(); }, 'klein icon stift');
      stift.setAttribute('aria-label', 'Einsatz ändern'); stift.title = 'Ändern';
      const tonne = knopf('Löschen', ev => { ev.preventDefault(); ev.stopPropagation(); loeschen(e); }, 'klein loeschen');
      tonne.setAttribute('aria-label', 'Einsatz löschen'); tonne.title = 'Löschen';
      kasten.querySelector('summary').append(stift, tonne);
      wischen(kasten, () => loeschen(e));
    }
    kasten.open = klappe.has(e.id) ? klappe.get(e.id) : daten.einsaetze.length === 1;
    kasten.addEventListener('toggle', () => {
      if (!kasten.isConnected) return;
      klappe.set(e.id, kasten.open);
      if (kasten.open) merkeGesehen(e.id);
    });
    const setze = (t, ziel, erledigt) => aktion(() => api.mitBogen(e.bogen_id, () => api.aufrufen('arbeit_aufgabe_setzen', { p_id: t.id, p_einsatz: ziel, p_erledigt: erledigt })));
    for (const t of e.aufgaben || []) {
      if (!planen) { kasten.append(el('p', { class: 'todo todotext' + (t.erledigt ? ' fertig' : '') }, (t.erledigt ? '✓ ' : '• ') + t.text)); continue; }
      const h = el('input', { type: 'checkbox', 'aria-label': `${t.text} erledigt` });
      h.checked = t.erledigt;
      h.addEventListener('change', () => setze(t, e.id, h.checked));
      const zurueck = knopf('✕', () => setze(t, null, false), 'klein icon');
      zurueck.title = 'Zurück auf die To-do-Liste'; zurueck.setAttribute('aria-label', `${t.text} zurück auf die To-do-Liste`);
      kasten.append(el('div', { class: 'todozeile haekchen' }, el('label', { class: 'haken' }, h),
        todoText(t, e.bogen_id, true, t.text, 'todo' + (t.erledigt ? ' fertig' : '')), bearbeite?.id === t.id ? '' : zurueck));
    }
    const frei = daten.aufgaben.filter(t => t.bogen_id === e.bogen_id);
    if (planen && frei.length) {
      const dazu = el('select', { 'aria-label': 'Aufgabe dazunehmen' }, el('option', { value: '' }, 'Aufgabe von der Liste dazunehmen …'),
        ...frei.map(t => el('option', { value: t.id }, t.text)));
      dazu.addEventListener('change', () => { if (dazu.value) setze({ id: Number(dazu.value) }, e.id, false); });
      kasten.append(dazu);
    }
    if (e.treffpunkt || e.lat != null) kasten.append(el('p', {}, `Treffpunkt: ${e.treffpunkt || 'siehe Karte'} `,
      ...(e.lat != null ? [navKnopf(e)] : [])));
    if (dabei.length) kasten.append(el('div', { class: 'namen' }, el('b', {}, 'Dabei:'), ...dabei.map((l, i) => {
      const komma = i < dabei.length - 1 ? ',' : '';
      if (!planen) return el('span', {}, l.name + komma);
      const b = knopf(`${l.name} ✕`, async () => { if (await frage(`${l.name} wieder austragen?`, 'Austragen')) aktion(() => api.mitBogen(e.bogen_id, () => api.aufrufen('arbeit_zusagen', { p_id: e.id, p_an: false, p_benutzer: l.benutzer_id }))); }, 'klein');
      b.setAttribute('aria-label', `${l.name} austragen`);
      return el('span', {}, b, komma);
    })));
    if (ohne.length) kasten.append(el('p', { class: 'leer' }, `${ohne.length} ohne Antwort: ${ohne.map(l => l.name).join(', ')}`));
    if (ich) {
      const haken = el('input', { type: 'checkbox' });
      haken.checked = ich.dabei;
      haken.addEventListener('change', () => aktion(() => api.mitBogen(e.bogen_id, () => api.aufrufen('arbeit_zusagen', { p_id: e.id, p_an: haken.checked }))));
      kasten.append(el('label', { class: 'haken zusage' }, haken, ' Bin am Start! 🦌'));
    }
    if (planen) {
      const wahl = el('select', { 'aria-label': 'Person eintragen' }, el('option', { value: '' }, 'Person eintragen …'),
        ...ohne.map(l => el('option', { value: l.benutzer_id }, l.name)));
      wahl.addEventListener('change', () => { if (wahl.value) aktion(() => api.mitBogen(e.bogen_id, () => api.aufrufen('arbeit_zusagen', { p_id: e.id, p_an: true, p_benutzer: wahl.value }))); });
      kasten.append(einladenZeile(el, 'Einladen',
        waLink('', einladungsText(e, S.boegen.length > 1 ? bogenName(e.bogen_id) : '', link())),
        'alle Jäger in diesem Bogen', { art: 'arbeit', revier_id: S.revierId, einsatz_id: e.id }, e.datum), ...(ohne.length ? [wahl] : []));
    }
    return kasten;
  }

  // Text eines To-dos: antippen öffnet ihn zum Weiterschreiben
  function todoText(t, bogen, darf, anzeige = t.text, klasse = '') {
    if (!darf) return el('span', { class: 'todotext ' + klasse }, anzeige);
    if (bearbeite?.id !== t.id) {
      const b = knopf(anzeige, () => { bearbeite = { id: t.id, text: t.text }; zeichne(); dlg.querySelector('.todofeld')?.focus(); }, 'todotext aenderbar ' + klasse);
      b.title = 'Antippen zum Ändern';
      return b;
    }
    const feldText = el('textarea', { class: 'todofeld', rows: '3', maxlength: '1000', 'aria-label': 'Aufgabe ändern' });
    feldText.value = bearbeite.text;
    feldText.addEventListener('input', () => { bearbeite.text = feldText.value; });
    const sichern = knopf('Speichern', () => {
      const text = bearbeite.text.trim();
      if (!text) return;
      aktion(async () => {
        await api.mitBogen(bogen, () => api.aufrufen('arbeit_aufgabe_aendern', { p_id: t.id, p_text: text }));
        bearbeite = null;
      });
    }, 'speichern');
    sichern.title = 'Speichern'; sichern.setAttribute('aria-label', 'Speichern');
    const lassen = knopf('✕', () => { bearbeite = null; zeichne(); }, 'zux');
    lassen.title = 'Abbrechen'; lassen.setAttribute('aria-label', 'Abbrechen');
    return el('div', { class: 'todobearbeiten' }, feldText, el('div', {}, sichern, lassen));
  }

  // To-do-Liste: sammeln, was noch keinem Einsatz zugeordnet ist
  function todoListe() {
    const eigene = bogenIds('jagd');
    const boegen = S.boegen.map(b => b.id).filter(id => eigene.includes(id) || daten.planen.includes(id));
    const liste = el('details', { class: 'mehr todoliste' }, el('summary', {}, `To-do-Liste (${daten.aufgaben.length})`));
    liste.open = listeOffen;
    liste.addEventListener('toggle', () => { if (liste.isConnected) listeOffen = liste.open; });
    for (const t of daten.aufgaben) {
      const darf = t.meine || daten.planen.includes(t.bogen_id);
      const zeile = el('div', { class: 'todozeile' }, todoText(t, t.bogen_id, darf, t.text + (boegen.length > 1 ? ` · ${bogenName(t.bogen_id)}` : '')));
      if (darf && bearbeite?.id !== t.id) {
        const weg = knopf('Löschen', async () => {
          if (await frage(`„${t.text}“ von der Liste löschen?`, 'Löschen')) aktion(() => api.mitBogen(t.bogen_id, () => api.aufrufen('arbeit_aufgabe_loeschen', { p_id: t.id })));
        }, 'klein loeschen');
        weg.title = 'Löschen'; weg.setAttribute('aria-label', `${t.text} löschen`);
        zeile.append(weg);
      }
      liste.append(zeile);
    }
    if (boegen.length) {
      const text = el('input', { type: 'text', maxlength: '1000', required: '', placeholder: 'z. B. Leiter am Weiher ausbessern', 'aria-label': 'Neue Aufgabe' });
      const wahl = el('select', { 'aria-label': 'Revierbogen' }, ...boegen.map(id => el('option', { value: id }, bogenName(id))));
      wahl.value = String(vorgabeBogen(S.revierId, boegen));
      const neuForm = el('form', { class: 'todoneu' }, ...(boegen.length > 1 ? [wahl] : []), text, el('button', { class: 'btn pri', type: 'submit', title: 'Aufschreiben', 'aria-label': 'Aufschreiben' }, '＋'));
      neuForm.addEventListener('submit', ev => {
        ev.preventDefault();
        if (!text.value.trim()) return;
        const bogen = Number(wahl.value);
        listeOffen = true; merkeBogen(S.revierId, bogen);
        aktion(() => api.mitBogen(bogen, () => api.aufrufen('arbeit_aufgabe_neu', { p_revier: S.revierId, p_bogen: bogen, p_text: text.value })));
      });
      liste.append(neuForm);
    }
    return liste;
  }

  function zeichne() {
    if (!dlg) return;
    karteWeg();
    const zu = knopf('✕', () => dlg.close(), 'zux');
    zu.setAttribute('aria-label', 'Schließen');
    dlg.replaceChildren(el('div', { class: 'vkopf' }, el('h3', {}, form ? (form.id ? 'Einsatz ändern' : 'Neuer Arbeitseinsatz') : 'Arbeitseinsätze'), zu));
    if (meldung) dlg.append(el('p', { class: 'meldung', role: 'alert' }, meldung));
    if (!daten) return dlg.append(el('p', { class: 'leer' }, 'Lädt …'));
    if (form) {
      const f = formular();
      dlg.append(f.node, knopf('‹ Zurück', () => { form = null; meldung = ''; zeichne(); }));
      return f.danach();
    }
    if (daten.mitListe) dlg.append(todoListe());
    if (daten.planen.length) dlg.append(knopf('＋ Arbeitseinsatz', () => {
      const bogen = vorgabeBogen(S.revierId, S.boegen.map(b => b.id).filter(id => daten.planen.includes(id)));
      form = { bogen_id: bogen, lat: null, lng: null }; meldung = ''; zeichne();
    }, 'pri'));
    if (!daten.einsaetze.length) dlg.append(el('p', { class: 'leer' }, 'Zurzeit ist kein Arbeitseinsatz geplant.'));
    for (const e of daten.einsaetze) dlg.append(einsatz(e));
  }

  async function ladeKarte() {
    try { punkte = (await stand()).einsaetze; } catch { /* ohne Netz oder noch nicht eingerichtet: nichts Neues */ }
  }
  function zeigeKarte(landkarte, an) {
    const L = window.L;
    if (!ebene) ebene = L.layerGroup();
    ebene.clearLayers();
    if (!an) return ebene.remove();
    ebene.addTo(landkarte);
    for (const e of punkte) {
      if (e.lat == null || e.datum !== S.datum) continue;   // nur am Tag des Einsatzes
      L.marker([e.lat, e.lng], { keyboard: false, zIndexOffset: 500, title: 'Arbeitseinsatz',
        icon: kapselIcon(L, 'werk', ARBEIT, e.uhrzeit) })
        .bindPopup(() => el('div', { class: 'ortpopup' }, el('b', {}, 'Arbeitseinsatz'),
          el('span', {}, `${tagText(e.datum)}${e.uhrzeit ? `, ${e.uhrzeit} Uhr` : ''}`), el('span', {}, e.aufgabe),
          ...(e.treffpunkt ? [el('span', {}, e.treffpunkt)] : []),
          el('span', {}, e.leute.some(l => l.dabei) ? `Dabei: ${e.leute.filter(l => l.dabei).map(l => l.name).join(', ')}` : 'Noch niemand dabei'), navKnopf(e)), { minWidth: 200 })
        .addTo(ebene);
    }
  }

  async function oeffnen() {
    if (dlg) dlg.close();
    dlg = el('dialog', { class: 'feedback arbeit', 'aria-label': 'Arbeitseinsätze' });
    const dieser = dlg;
    dlg.addEventListener('close', () => { if (dlg === dieser) { karteWeg(); dlg = null; } dieser.remove(); });
    daten = null; form = null; meldung = ''; klappe.clear();
    document.body.append(dlg);
    zeichne();
    dlg.showModal();
    await laden();
    zeichne();
  }

  return { oeffnen, ladeKarte, zeigeKarte, neu };
}
