// „Revier verwalten → Mitglieder → Jagdgäste“: befristet einladen, neuen Link geben, beenden.
// Kontingent (14 Gasttage je Revierbogen und Jagdjahr) und Rechte prüft die Datenbank (SQL 80).
import * as api from './api.js';
import { frage, hinweis, namenFelder, waLink, teilenKnopf } from './dialog.js';
import { handyNummer } from './flaechen.js';
import { kartenwahl } from './karten.js';
import { nadel } from './hochsitz.js';
import { kapselIcon } from './zeichen.js';

const pad = n => String(n).padStart(2, '0');
const heute = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const datum = s => new Date(s + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
const G = { offen: false, auf: false, link: null, bogen: null, plan: null };

export function gaesteAbschnitt(el, { revierId, revierName, boegen, bogenName }) {
  const box = el('div', { class: 'gaeste' });
  if (!boegen.length) return box;
  const knopf = (text, klick, klasse = '') => { const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text); b.addEventListener('click', klick); return b; };
  if (!boegen.some(b => b.id === G.bogen)) G.bogen = boegen[0].id;

  const linkZeigen = (code, z) => {
    const link = `${location.origin}${location.pathname.replace(/[^/]*$/, '')}gast.html#g=${code}`;
    const text = `Waidmannsheil ${z.vorname}! 🦌\ndu bist als Jagdgast im Revier ${revierName} eingeladen, ${z.von === z.bis ? `am ${datum(z.von)}` : `vom ${datum(z.von)} bis ${datum(z.bis)}`}\nAlle weiteren Infos zum Treffpunkt und zur Hochsitzbelegung findest du in nachfolgendem Link:\n${link}\nZum Aktivieren gibst du deine Handynummer ein. Der Link gilt nur auf dem ersten Gerät.`;
    G.link = { id: z.id ?? null, neu: true, name: `${z.vorname} ${z.nachname}`, link, text, wa: waLink(z.wa, text) };
  };

  const zuKnopf = klick => { const x = knopf('✕', klick, 'zux'); x.title = 'Schließen'; x.setAttribute('aria-label', 'Schließen'); return x; };

  async function zeichne() {
    let gaeste, verbraucht;
    try {
      gaeste = await api.abfragen('gast_zugaenge', `revier_id=eq.${revierId}&select=*&order=von.desc,id.desc`);
      verbraucht = await api.aufrufen('gast_kontingent', { p_revier: revierId, p_bogen: G.bogen, p_tag: heute() });
    } catch { box.replaceChildren(); return; }
    // Gleich nach dem Einladen steht der Tagesplan des neuen Gastes offen
    if (G.neuerGast) {
      G.neuerGast = false;
      const g = gaeste.filter(x => x.bogen_id === G.bogen).sort((a, b) => b.id - a.id)[0];
      if (g) G.plan = { id: g.id, datum: g.von > heute() ? g.von : heute() };
      if (g && G.link) G.link.id = g.id;
    }
    // null: kostenlos oder Probezeit, ohne Begrenzung
    const unbegrenzt = verbraucht == null, frei = unbegrenzt ? 14 : Math.max(0, 14 - verbraucht);
    const teile = [el('h3', {}, 'Jagdgäste')];
    if (boegen.length > 1) {
      const s = el('select', { 'aria-label': 'Bogen' }, ...boegen.map(b => el('option', { value: b.id }, bogenName(b.id))));
      s.value = String(G.bogen); s.addEventListener('change', () => { G.bogen = Number(s.value); zeichne(); });
      teile.push(el('label', { class: 'feld' }, 'Bogen', s));
    }
    if (!unbegrenzt) teile.push(el('p', { class: 'leer' }, `${verbraucht} von 14 Gasttagen in diesem Jagdjahr verbraucht.`));
    if (G.offen) teile.push(formular(frei));
    else teile.push(knopf('＋ Jagdgast einladen', () => {
      if (!frei) return hinweis('Gast-Kontingent ausgeschöpft, bitte als Benutzer einladen.');
      G.offen = true; G.link = null; zeichne();
    }));

    const zeile = g => {
      const vorbei = g.beendet_am || g.bis < heute();
      const stand = g.beendet_am ? 'beendet' : g.bis < heute() ? 'abgelaufen' : g.aktiviert_am ? 'aktiviert' : 'noch nicht aktiviert';
      const z = el('div', { class: 'msg' }, el('b', {}, `${g.vorname} ${g.nachname}`),
        el('div', { class: 'leer' }, `${datum(g.von)} bis ${datum(g.bis)} · ${stand}${boegen.length > 1 ? ' · ' + bogenName(g.bogen_id) : ''} · ${g.handy}`));
      if (!vorbei) {
        const weg = knopf('Beenden', async () => {
          if (!await frage(`Den Gast-Zugang von ${g.vorname} ${g.nachname} beenden? Künftige Belegungen werden frei.`, 'Beenden')) return;
          try { await api.aufrufen('gast_beenden', { p_id: g.id }); } catch (e) { await hinweis(e.message); }
          neueTreffen();
          zeichne();
        }, 'klein loeschen');
        weg.title = 'Zugang beenden'; weg.setAttribute('aria-label', 'Zugang beenden');
        const offen = G.plan?.id === g.id;
        const sichern = offen ? knopf('Speichern', () => {}, 'speichern') : null;
        if (sichern) { sichern.disabled = true; sichern.title = 'Tagesplan speichern'; sichern.setAttribute('aria-label', 'Tagesplan speichern'); }
        z.append(el('div', { class: 'acts' }, knopf('Tagesplan', () => {
          G.plan = G.plan?.id === g.id ? null : { id: g.id, datum: g.von > heute() ? g.von : heute() }; zeichne();
        }, 'klein'), knopf('Neuer Link', async () => {
          try { linkZeigen(await api.aufrufen('gast_neuer_link', { p_id: g.id }), { ...g, wa: g.handy.replace(/^0/, '49') }); } catch (e) { await hinweis(e.message); }
          zeichne();
        }, 'klein'), ...(sichern ? [sichern] : []), weg));
        if (G.link?.id === g.id) z.append(linkKasten());
        if (offen) z.append(tagesplan(g, sichern));
      }
      else {
        const weg = knopf('Löschen', async () => {
          if (!await frage(`${g.vorname} ${g.nachname} aus der Gästeliste löschen? Name und Handynummer werden entfernt. Ein gemeldeter Abschuss behält den Namen.`, 'Löschen')) return;
          try { await api.aufrufen('gast_loeschen', { p_id: g.id }); } catch (e) { await hinweis(e.message); }
          zeichne();
        }, 'klein loeschen');
        weg.title = 'Gast löschen'; weg.setAttribute('aria-label', 'Gast löschen');
        z.append(el('div', { class: 'acts' }, weg));
      }
      return z;
    };
    const meine = gaeste.filter(g => !g.geloescht_am && boegen.some(b => b.id === g.bogen_id));
    const laufend = meine.filter(g => !g.beendet_am && g.bis >= heute()), alte = meine.filter(g => !laufend.includes(g));
    teile.push(...laufend.map(zeile));
    if (alte.length) {
      const d = el('details', { class: 'mehr' }, el('summary', {}, `Frühere Gäste (${alte.length})`), ...alte.map(zeile));
      d.open = G.auf; d.addEventListener('toggle', () => { G.auf = d.open; });
      teile.push(d);
    }
    box.replaceChildren(...teile);
    // Ein frischer Link rückt einmal ins Bild
    if (G.link?.neu) { G.link.neu = false; box.querySelector('.gastlink')?.scrollIntoView({ block: 'center' }); }
  }

  function linkKasten() {
    const l = G.link;
    const kopieren = knopf('Link kopieren', async () => {
      try { await navigator.clipboard.writeText(l.link); kopieren.textContent = 'Kopiert ✓'; } catch { await hinweis(l.link); }
    });
    return el('div', { class: 'gastlink' }, el('div', { class: 'gastlinkkopf' }, el('b', {}, 'Einladung verschicken'), zuKnopf(() => { G.link = null; zeichne(); })),
      el('p', { class: 'leer' }, 'Jetzt senden, der Link wird nicht noch einmal angezeigt.'),
      el('div', { class: 'acts' }, el('a', { class: 'btn wazeichen', title: 'Per WhatsApp senden', 'aria-label': 'Per WhatsApp senden', href: l.wa, target: '_blank', rel: 'noopener' }, 'Per WhatsApp senden'), teilenKnopf(l.text), kopieren));
  }

  // Je Jagdtag morgens und abends: Treffpunkt (Uhrzeit, Ort, auf Wunsch Punkt auf der Karte) und Hochsitz
  function tagesplan(g, sichern) {
    const kasten = el('div', { class: 'gastplan' }, el('p', { class: 'leer' }, 'Wird geladen …'));
    const tage = [];
    for (let d = new Date((g.von > heute() ? g.von : heute()) + 'T12:00:00'); tage.length < 14; d.setDate(d.getDate() + 1)) {
      const t = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      if (t > g.bis) break;
      tage.push(t);
    }
    const fuellen = async () => {
      sichern.disabled = true;
      let stand;
      try { stand = await api.aufrufen('gast_plan_lesen', { p_gast: g.id, p_datum: G.plan.datum }); }
      catch (e) { kasten.replaceChildren(zuKnopf(() => { G.plan = null; zeichne(); }), el('p', { class: 'fehler' }, e.message)); return; }
      const wahl = el('select', { 'aria-label': 'Jagdtag' }, ...tage.map(t => el('option', { value: t }, datum(t))));
      wahl.value = G.plan.datum; wahl.addEventListener('change', () => { G.plan.datum = wahl.value; fuellen(); });
      const halbe = [['morgen', '☀️ Morgens'], ['abend', '🌙 Abends']].map(([slot, titel]) => halbtag(g, stand, slot, titel));
      sichern.disabled = false;
      sichern.onclick = async () => {
        sichern.disabled = true;
        try {
          for (const h of halbe) await h.speichern();
          neueTreffen();
          sichern.textContent = 'Gespeichert ✓';
          setTimeout(() => { sichern.textContent = 'Speichern'; }, 2000);
        } catch (e) { await hinweis(e.message); }
        sichern.disabled = false;
      };
      kasten.replaceChildren(el('div', { class: 'mkopf' }, el('b', {}, `Tagesplan ${g.vorname} ${g.nachname}`), zuKnopf(() => { G.plan = null; zeichne(); })),
        el('label', { class: 'feld' }, 'Jagdtag', wahl),
        ...halbe.map(h => h.knoten));
    };
    fuellen();
    return kasten;
  }

  function halbtag(g, stand, slot, titel) {
    const t = stand.plan.find(x => x.ansitz === slot) || {};
    let punkt = t.lat != null ? { lat: t.lat, lng: t.lng } : null;
    const uhr = el('input', { type: 'time' }); uhr.value = t.uhrzeit || '';
    const ort = el('input', { type: 'text', maxlength: 120, placeholder: 'z. B. Parkplatz am Waldeck' }); ort.value = t.ort || '';
    const meiner = stand.sitze.find(s => s[slot] === 'gast');
    const sitz = el('select', {}, el('option', { value: '' }, 'kein Hochsitz'), ...stand.sitze
      .filter(s => s === meiner || (!s[slot] && !s.gesperrt)).map(s => el('option', { value: s.id }, `${s.typ} ${s.name}`)));
    sitz.value = meiner ? String(meiner.id) : '';
    const feld = (n, x) => el('label', { class: 'feld' }, n, x);
    const flaeche = el('div', { class: 'gastkarte', hidden: '' });
    const text = () => (punkt ? '✓ Punkt auf der Karte' : 'Punkt auf der Karte (freiwillig)');
    let karte = null, nadelchen = null;
    const karteKnopf = knopf(text(), () => {
      flaeche.hidden = !flaeche.hidden;
      if (flaeche.hidden || karte) return;
      karte = L.map(flaeche, { zoomControl: false, maxZoom: 20 });
      kartenwahl(karte);
      // Zur Orientierung: die Reviergrenze im Sichtfenster und die Hochsitze mit Namen
      const b = boegen.find(x => x.id === g.bogen_id);
      const grenze = b?.geometrie ? L.geoJSON(b.geometrie, { style: { color: b.farbe, weight: 3, fill: false }, interactive: false }).addTo(karte) : null;
      for (const s of stand.sitze) {
        L.marker([s.lat, s.lng], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'gastsitz', html: nadel('#2f9e44', '#2f9e44', { breite: 18 }), iconSize: [30, 30], iconAnchor: [15, 26], tooltipAnchor: [0, 0] }) })
          .bindTooltip(Object.assign(document.createElement('span'), { textContent: s.name }), { permanent: true, direction: 'bottom', className: 'planname' }).addTo(karte);
      }
      const orte = stand.sitze.map(s => [s.lat, s.lng]);
      if (punkt) karte.setView([punkt.lat, punkt.lng], 16);
      else if (grenze?.getBounds().isValid()) karte.fitBounds(grenze.getBounds(), { padding: [10, 10] });
      else if (orte.length) karte.fitBounds(orte, { padding: [20, 20], maxZoom: 16 });
      else karte.setView([48.1, 10.16], 13);
      // Namen erst beim Heranzoomen, sonst überdecken sie sich
      const namen = () => flaeche.classList.toggle('mitnamen', karte.getZoom() >= 14);
      karte.on('zoomend', namen); namen();
      flaeche.scrollIntoView({ block: 'center' });
      const setze = () => { nadelchen?.remove(); if (punkt) nadelchen = L.circleMarker([punkt.lat, punkt.lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#1f4fa3', fillOpacity: 1 }).addTo(karte); karteKnopf.textContent = text(); };
      karte.on('click', ev => { punkt = { lat: ev.latlng.lat, lng: ev.latlng.lng }; setze(); });
      setze();
    }, 'klein');
    // Gespeichert wird nur ein Halbtag, an dem sich etwas geändert hat
    const werte = () => ({ p_uhrzeit: uhr.value, p_ort: ort.value, p_lat: punkt ? punkt.lat : null, p_lng: punkt ? punkt.lng : null, p_einr: Number(sitz.value) || null });
    let vorher = JSON.stringify(werte());
    const speichern = async () => {
      const w = werte(), neu = JSON.stringify(w);
      if (neu === vorher) return;
      await api.aufrufen('gast_plan_speichern', { p_gast: g.id, p_datum: G.plan.datum, p_ansitz: slot, ...w });
      vorher = neu;
    };
    return { speichern, knoten: el('div', { class: 'halbtag ' + slot }, el('h4', {}, titel), el('div', { class: 'hinhalt' },
      el('div', { class: 'gastzeit' }, feld('Uhrzeit', uhr), feld('Hochsitz', sitz)), feld('Treffpunkt', ort), karteKnopf, flaeche)) };
  }

  function formular(frei) {
    const namen = namenFelder(), handy = el('input', { type: 'tel', required: '', placeholder: 'z. B. 0151 2345678' });
    const von = el('input', { type: 'date', min: heute(), required: '' }); von.value = heute();
    const bis = el('input', { type: 'date', required: '' });
    // Höchstens 14 Tage je Einladung (bei bezahlten Revieren nur die noch freien), „Bis“ zählt mit
    const tagNach = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
    const grenzen = () => {
      if (!von.value) return;
      bis.min = von.value; bis.max = tagNach(von.value, Math.max(frei, 1) - 1);
      if (!bis.value || bis.value < bis.min) bis.value = bis.min;
      else if (bis.value > bis.max) bis.value = bis.max;
    };
    von.addEventListener('change', grenzen); grenzen();
    const feld = (t, n) => el('label', { class: 'feld' }, t, n);
    const zu = knopf('✕', () => { G.offen = false; zeichne(); }, 'zux'); zu.title = 'Abbrechen'; zu.setAttribute('aria-label', 'Abbrechen');
    const los = el('button', { class: 'btn pri', type: 'submit' }, 'Einladungslink erstellen');
    const form = el('form', { class: 'msg mitglied offen' }, el('div', { class: 'mkopf' }, el('b', {}, 'Neuer Jagdgast'), zu),
      ...namen.knoten, feld('Handynummer', handy), el('div', { class: 'gastzeit' }, feld('Von', von), feld('Bis', bis)),
      el('p', { class: 'leer' }, 'Der Gast sieht nur die Hochsitze dieses Bogens, kann sie belegen, Abschüsse melden und die Jagdzeiten lesen. Hochsitz und Treffpunkt trägst du gleich im nächsten Schritt ein.'), los);
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      let nr;
      try { nr = handyNummer(handy.value); } catch (e) { return hinweis(e.message); }
      if (!nr) return hinweis('Bitte die Handynummer eintragen.');
      los.disabled = true;
      try {
        const w = namen.werte(), n = Math.round((new Date(bis.value + 'T12:00:00') - new Date(von.value + 'T12:00:00')) / 864e5) + 1;
        const code = await api.aufrufen('gast_einladen', { p_revier: revierId, p_bogen: G.bogen, p_vorname: w.vorname, p_nachname: w.nachname, p_handy: handy.value, p_von: von.value, p_tage: n });
        linkZeigen(code, { ...w, von: von.value, bis: bis.value, wa: nr });
        G.offen = false; G.neuerGast = true; zeichne();
      } catch (e) { los.disabled = false; hinweis(e.message); }
    });
    return form;
  }
  zeichne();
  return box;
}

// Treffpunkte mit Jagdgästen auf der Jagdkarte des Gastgebers, am gewählten Tag.
// Nur wer Gäste einladen darf, bekommt die Zeilen von der Datenbank.
const neueTreffen = () => document.dispatchEvent(new Event('treffen-neu'));
const GASTFARBE = '#1f4fa3';

export function erzeugeTreffen({ S, el }) {
  let punkte = [], ebene = null;

  async function laden() {
    const revier = S.revierId;
    try {
      const zeilen = await api.jeBogen(S.boegen.map(b => b.id), () => api.abfragen('gast_plan',
        `revier_id=eq.${revier}&datum=gte.${heute()}&select=gast_id,datum,ansitz,uhrzeit,ort,lat,lng,gast_zugaenge(vorname,nachname,beendet_am,geloescht_am)`),
        z => `${z.gast_id}|${z.datum}|${z.ansitz}`);
      punkte = zeilen.filter(z => z.lat != null && z.gast_zugaenge && !z.gast_zugaenge.beendet_am && !z.gast_zugaenge.geloescht_am);
    } catch { /* ohne Netz oder noch nicht eingerichtet: nichts Neues */ }
  }

  function zeigeKarte(landkarte, an) {
    const L = window.L;
    if (!ebene) ebene = L.layerGroup();
    ebene.clearLayers();
    if (!an) return ebene.remove();
    ebene.addTo(landkarte);
    // Liegen morgens und abends (oder zwei Gäste) am selben Ort, teilen sie sich ein Zeichen
    const orte = new Map();
    for (const p of punkte.filter(p => p.datum === S.datum)) {
      const k = `${p.lat.toFixed(4)}|${p.lng.toFixed(4)}`;
      orte.set(k, [...(orte.get(k) || []), p]);
    }
    for (const liste of orte.values()) {
      liste.sort((a, b) => (b.ansitz === 'morgen') - (a.ansitz === 'morgen'));
      const zeit = liste.map(p => (p.uhrzeit || '').slice(0, 5)).filter(Boolean).join(' · ');
      L.marker([liste[0].lat, liste[0].lng], { keyboard: false, zIndexOffset: 600, title: 'Treffpunkt Jagdgast',
        icon: kapselIcon(L, 'leute', GASTFARBE, zeit) })
        .bindPopup(() => {
          const nav = el('a', { class: 'btn', href: `https://www.google.com/maps/dir/?api=1&destination=${liste[0].lat},${liste[0].lng}`, target: '_blank', rel: 'noopener' }, 'Navigieren');
          return el('div', { class: 'ortpopup' }, el('b', {}, 'Treffpunkt Jagdgast'),
            ...liste.map(p => el('span', {}, [`${p.gast_zugaenge.vorname} ${p.gast_zugaenge.nachname}`,
              p.ansitz === 'morgen' ? 'morgens' : 'abends', p.uhrzeit ? `${p.uhrzeit.slice(0, 5)} Uhr` : '', p.ort || ''].filter(Boolean).join(' · '))), nav);
        }, { minWidth: 200 })
        .addTo(ebene);
    }
  }

  return { laden, zeigeKarte };
}
