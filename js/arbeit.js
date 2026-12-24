// Arbeitseinsätze (Jagd): ausschreiben, per WhatsApp einladen, zusagen und sehen, wer noch fehlt.
// Die Datenbank prüft alle Rechte (supabase/37_arbeitseinsaetze.sql).
import * as api from './api.js';
import { kartenwahl } from './karten.js';
import { hinLink } from './teams.js';
import { sendeKnopf } from './push.js';

const tagText = d => new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
export const arbeitAusLink = (hash = location.hash) => hash === '#arbeit';

// Kurz, aber mit allem Wesentlichen (Wortlaut Auftraggeber)
export function einladungsText(e, bogen, link) {
  return ['Weidmannsheil! 🦌',
    `Am ${tagText(e.datum)}${e.uhrzeit ? `, ${e.uhrzeit} Uhr,` : ''} haben wir einen Revier-Arbeitseinsatz${bogen ? ` (${bogen})` : ''}: ${e.aufgabe}`,
    e.personen ? `Wir sollten mindestens ${e.personen} ${e.personen === 1 ? 'Person' : 'Personen'} sein.` : '',
    e.treffpunkt ? `Treffpunkt: ${e.treffpunkt}` : '',
    'Wäre schön, wenn wir ein schlagkräftiges Team wären. Bitte um Rückmeldung:',
    link].filter(Boolean).join('\n');
}

export function erzeugeArbeit({ S, el, bogenName, heute }) {
  let dlg = null, daten = null, form = null, meldung = '', karte = null;
  const offen = new Set(), klappe = new Map();   // offen: „Planen“; klappe: auf- und zugeklappte Einsätze

  const knopf = (text, fn, klasse = '') => {
    const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text);
    b.addEventListener('click', fn);
    return b;
  };
  const feld = (text, kind) => el('label', { class: 'feld' }, text, kind);
  const link = () => location.origin + location.pathname.replace(/[^/]*$/, '') + '#arbeit';

  async function laden() {
    try { daten = await api.aufrufen('arbeit_stand', { p_revier: S.revierId }); if (!daten || !daten.einsaetze) throw new Error('Noch nicht eingerichtet.'); }
    catch (e) { daten = { planen: [], einsaetze: [] }; meldung = e.message; }
  }
  async function aktion(fn) {
    meldung = '';
    try { await fn(); await laden(); } catch (e) { meldung = e.message; }
    zeichne();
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
    const aufgabe = el('textarea', { rows: '3', maxlength: '600', required: '', placeholder: 'z. B. Kanzeln ausbessern, Akkuschrauber mitbringen' });
    aufgabe.value = e.aufgabe || '';
    const datum = el('input', { type: 'date', required: '', min: heute() }), uhr = el('input', { type: 'time' });
    const personen = el('input', { type: 'number', min: '1', max: '200', inputmode: 'numeric' });
    const ort = el('input', { type: 'text', maxlength: '120', placeholder: 'z. B. Jagdhütte' });
    datum.value = e.datum || ''; uhr.value = e.uhrzeit || ''; personen.value = e.personen || ''; ort.value = e.treffpunkt || '';
    const merke = () => Object.assign(e, { bogen_id: Number(bogen.value), aufgabe: aufgabe.value, datum: datum.value, uhrzeit: uhr.value, personen: personen.value, treffpunkt: ort.value });
    const platz = el('div', { class: 'arbeitkarte' });
    const kartenKnopf = knopf(e.karteOffen || e.lat != null ? 'Karte ausblenden' : 'Treffpunkt auf der Karte wählen', () => {
      merke(); e.karteOffen = !(e.karteOffen || e.lat != null); if (!e.karteOffen) { e.lat = e.lng = null; } zeichne();
    });
    const f = el('form', { class: 'tool' },
      ...(boegen.length > 1 ? [feld('Revierbogen', bogen)] : []),
      feld('Was ist zu tun?', aufgabe), feld('Datum', datum), feld('Uhrzeit', uhr), feld('Wie viele Personen?', personen), feld('Treffpunkt', ort),
      kartenKnopf, ...(e.karteOffen || e.lat != null ? [platz] : []),
      el('button', { class: 'btn pri speichern', type: 'submit' }, 'Speichern'));
    f.addEventListener('submit', ev => {
      ev.preventDefault(); merke();
      aktion(async () => {
        await api.aufrufen('arbeit_speichern', { p_id: e.id || null, p_revier: S.revierId, p_bogen: e.bogen_id, p_datum: e.datum, p_uhrzeit: e.uhrzeit || null,
          p_aufgabe: e.aufgabe, p_personen: e.personen ? Number(e.personen) : null, p_treffpunkt: e.treffpunkt, p_lat: e.lat ?? null, p_lng: e.lng ?? null });
        form = null;
      });
    });
    return { node: f, danach: () => { if (platz.isConnected) ortKarte(platz, e); } };
  }

  function einsatz(e) {
    const planen = daten.planen.includes(e.bogen_id), ichId = api.meineId();
    const dabei = e.leute.filter(l => l.dabei), ohne = e.leute.filter(l => !l.dabei), ich = e.leute.find(l => l.benutzer_id === ichId);
    // Über das Datum auf- und zuklappen; ein einzelner Einsatz ist gleich offen
    const kasten = el('details', { class: 'msg einsatz' },
      el('summary', {}, el('b', {}, `${tagText(e.datum)}${e.uhrzeit ? `, ${e.uhrzeit} Uhr` : ''}${S.boegen.length > 1 ? ` · ${bogenName(e.bogen_id)}` : ''}`),
        el('span', { class: 'leer' }, e.personen ? `${dabei.length} von ${e.personen} dabei` : `${dabei.length} dabei`)),
      el('p', { class: 'aufgabe' }, e.aufgabe));
    kasten.open = klappe.has(e.id) ? klappe.get(e.id) : daten.einsaetze.length === 1;
    kasten.addEventListener('toggle', () => { if (kasten.isConnected) klappe.set(e.id, kasten.open); });
    if (e.treffpunkt || e.lat != null) kasten.append(el('p', {}, `Treffpunkt: ${e.treffpunkt || 'siehe Karte'} `,
      ...(e.lat != null ? [el('a', { href: hinLink(e), target: '_blank', rel: 'noopener' }, 'Navigieren')] : [])));
    if (dabei.length) kasten.append(el('div', { class: 'namen' }, el('b', {}, 'Dabei:'), ...dabei.map(l => {
      if (!planen) return el('span', {}, l.name);
      const b = knopf(`${l.name} ✕`, () => { if (confirm(`${l.name} wieder austragen?`)) aktion(() => api.aufrufen('arbeit_zusagen', { p_id: e.id, p_an: false, p_benutzer: l.benutzer_id })); }, 'klein');
      b.setAttribute('aria-label', `${l.name} austragen`);
      return b;
    })));
    if (ohne.length) kasten.append(el('p', { class: 'leer' }, `${ohne.length} ohne Antwort: ${ohne.map(l => l.name).join(', ')}`));
    if (ich) {
      const haken = el('input', { type: 'checkbox' });
      haken.checked = ich.dabei;
      haken.addEventListener('change', () => aktion(() => api.aufrufen('arbeit_zusagen', { p_id: e.id, p_an: haken.checked })));
      kasten.append(el('label', { class: 'haken zusage' }, haken, ' Bin am Start! 🦌'));
    }
    if (planen) {
      const mehr = el('details', { class: 'mehr' }, el('summary', {}, 'Planen'));
      mehr.open = offen.has(e.id);
      mehr.addEventListener('toggle', () => { if (mehr.open) offen.add(e.id); else offen.delete(e.id); });
      const wahl = el('select', { 'aria-label': 'Person eintragen' }, el('option', { value: '' }, 'Person eintragen …'),
        ...ohne.map(l => el('option', { value: l.benutzer_id }, l.name)));
      wahl.addEventListener('change', () => { if (wahl.value) aktion(() => api.aufrufen('arbeit_zusagen', { p_id: e.id, p_an: true, p_benutzer: wahl.value })); });
      mehr.append(wahl, el('div', { class: 'acts' },
        knopf('Ändern', () => { form = { ...e }; meldung = ''; zeichne(); }, 'klein'),
        knopf('Löschen', () => { if (confirm('Diesen Arbeitseinsatz löschen?')) aktion(() => api.aufrufen('arbeit_loeschen', { p_id: e.id })); }, 'klein gefahr')));
      kasten.append(el('div', { class: 'acts' }, el('a', { class: 'btn whatsapp', target: '_blank', rel: 'noopener',
        href: `https://wa.me/?text=${encodeURIComponent(einladungsText(e, S.boegen.length > 1 ? bogenName(e.bogen_id) : '', link()))}` }, 'Einladung per WhatsApp'),
        sendeKnopf(el, 'alle Jäger in diesem Bogen', { art: 'arbeit', revier_id: S.revierId, einsatz_id: e.id })), mehr);
    }
    return kasten;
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
    if (daten.planen.length) dlg.append(knopf('＋ Arbeitseinsatz', () => {
      const bogen = S.boegen.map(b => b.id).find(id => daten.planen.includes(id));
      form = { bogen_id: bogen, lat: null, lng: null }; meldung = ''; zeichne();
    }, 'pri'));
    if (!daten.einsaetze.length) dlg.append(el('p', { class: 'leer' }, 'Zurzeit ist kein Arbeitseinsatz geplant.'));
    for (const e of daten.einsaetze) dlg.append(einsatz(e));
  }

  async function oeffnen() {
    if (dlg) dlg.close();
    dlg = el('dialog', { class: 'feedback arbeit', 'aria-label': 'Arbeitseinsätze' });
    const dieser = dlg;
    dlg.addEventListener('close', () => { if (dlg === dieser) { karteWeg(); dlg = null; } dieser.remove(); });
    daten = null; form = null; meldung = ''; offen.clear(); klappe.clear();
    document.body.append(dlg);
    zeichne();
    dlg.showModal();
    await laden();
    zeichne();
  }

  return { oeffnen };
}
