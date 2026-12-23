// Jagdschein (Foto/PDF, lädt jeder selbst hoch) und Begehungsschein (nur „gültig bis“, trägt der Admin Revierbogen ein;
// das Papier muss im Original mitgeführt werden), mit Ablauf-Warnungen. Sehen dürfen das nur die Person selbst und
// der Admin ihres Bogens (prüft die Datenbank).
import * as api from './api.js';
import { verkleinere } from './fotos.js';

const SPEICHER = 'scheine';
const VORWARNUNG = 28; // Tage
const NAME = { begehung: 'Begehungsschein', jagdschein: 'Jagdschein' };

export function erzeugeScheine({ S, el, adminModus, bogenAdminVon, bogenName, jetzigerBogen, heute }) {
  let liste = [];
  const datum = d => new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const tage = d => Math.round((new Date(d + 'T12:00:00') - new Date(heute() + 'T12:00:00')) / 86400000);
  const stand = s => (!s ? 'fehlt' : tage(s.gueltig_bis) < 0 ? `abgelaufen seit ${datum(s.gueltig_bis)}` : `gültig bis ${datum(s.gueltig_bis)}`);
  // Kontrolliert wird nur, wer den Haken hat (ohne Bogen: in irgendeinem Bogen)
  const pflicht = (person, bogen) => liste.some(s => s.art === 'pflicht' && s.benutzer_id === person && (!bogen || s.bogen_id === bogen));
  const finde = (person, art, bogen) => liste.find(s => s.benutzer_id === person && s.art === art && (art !== 'begehung' || s.bogen_id === bogen));
  const meine = art => {
    const alle = liste.filter(s => s.benutzer_id === api.meineId() && s.art === art);
    return alle.find(s => s.bogen_id === jetzigerBogen()) || alle[0];
  };
  const knopf = (text, fn, klasse = '') => {
    const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text);
    b.addEventListener('click', fn);
    return b;
  };

  // Ohne das SQL-Skript 26 bleibt die Liste einfach leer
  async function laden() {
    liste = S.revierId ? await api.aufrufen('scheine_liste', { p_revier: S.revierId }).catch(() => []) : [];
  }

  // Knöpfe im Benutzermenü: Begehungsschein nur, wenn einer hinterlegt ist
  function knoepfe(begehung, jagdschein) {
    const ich = api.meineId(), b = meine('begehung');
    begehung.hidden = !(b && pflicht(ich, b.bogen_id));
    jagdschein.hidden = !(pflicht(ich) || meine('jagdschein'));
  }

  async function eintragen(person, art, bogen, pfad, bis) {
    return api.aufrufen('schein_speichern', { p_revier: S.revierId, p_benutzer: person, p_art: art, p_bogen: bogen, p_pfad: pfad, p_gueltig_bis: bis });
  }

  async function jagdscheinSpeichern(datei, bis) {
    if (!datei) throw new Error('Bitte zuerst ein Foto oder eine Datei wählen.');
    if (!bis) throw new Error('Bitte „gültig bis“ angeben.');
    const person = api.meineId(), pdf = datei.type === 'application/pdf';
    if (pdf && datei.size > 5 * 1024 * 1024) throw new Error('Das PDF ist größer als 5 MB.');
    const inhalt = pdf ? datei : await verkleinere(datei, 2000);
    const pfad = `${S.revierId}/${person}/${crypto.randomUUID()}.${pdf ? 'pdf' : 'jpg'}`;
    await api.dateiHochladen(SPEICHER, pfad, inhalt);
    let alt;
    try { alt = await eintragen(person, 'jagdschein', null, pfad, bis); }
    catch (e) { await api.dateiLoeschen(SPEICHER, pfad); throw e; }
    if (alt) await api.dateiLoeschen(SPEICHER, alt); // der alte Jagdschein wird nicht aufbewahrt
  }

  // Mit Dateiwahl (Jagdschein) oder nur mit Datum (Begehungsschein)
  function formular(mitDatei, speichern, fertig) {
    const datei = mitDatei && el('input', { type: 'file', accept: 'image/*,application/pdf', 'aria-label': 'Jagdschein als Foto oder PDF' });
    const bis = el('input', { type: 'date' });
    const meldung = el('p', { class: 'meldung', role: 'status' }); meldung.hidden = true;
    const los = el('button', { class: 'btn pri', type: 'submit' }, 'Speichern');
    const form = el('form', { class: 'setzblock' }, datei || '', el('label', { class: 'feld' }, 'Gültig bis', bis), meldung, los);
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      los.disabled = true; meldung.hidden = false; meldung.textContent = 'Wird gespeichert …';
      try {
        if (!bis.value) throw new Error('Bitte „gültig bis“ angeben.');
        await speichern(datei && datei.files[0], bis.value); await laden(); await fertig();
      } catch (e) { meldung.textContent = e.message; los.disabled = false; }
    });
    return form;
  }

  // Datei über einen kurz gültigen Link: Fotos direkt anzeigen, PDF zum Öffnen
  function ansicht(s) {
    const box = el('div', {}, el('p', { class: 'leer' }, 'Wird geladen …'));
    api.dateiLink(SPEICHER, s.pfad).then(url => box.replaceChildren(s.pfad.endsWith('.pdf')
      ? el('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener' }, 'PDF öffnen')
      : el('img', { src: url, alt: NAME[s.art], class: 'abschussfoto' })))
      .catch(e => box.replaceChildren(el('p', { class: 'meldung' }, e.message)));
    return box;
  }

  function fenster(titel) {
    const dlg = el('dialog', { class: 'feedback foto', 'aria-label': titel });
    dlg.addEventListener('close', () => { dlg.remove(); });
    const inhalt = el('div', { class: 'setzblock' });
    dlg.append(el('div', { class: 'vkopf' }, el('h2', {}, titel), knopf('Schließen', () => dlg.close(), 'klein')), inhalt);
    document.body.append(dlg);
    dlg.showModal();
    return { dlg, inhalt };
  }

  function oeffnen(art) {
    const { inhalt } = fenster(NAME[art]);
    const zeige = () => {
      const s = meine(art);
      inhalt.replaceChildren();
      if (s) {
        if (tage(s.gueltig_bis) < 0) inhalt.append(el('p', { class: 'meldung' }, `Achtung, ${NAME[art]} ist abgelaufen.`));
        inhalt.append(el('p', {}, `${art === 'begehung' ? 'Revierbogen ' + bogenName(s.bogen_id) + ', ' : ''}${stand(s)}`),
          art === 'begehung' ? el('p', { class: 'leer' }, 'Den Begehungsschein im Original mitführen.') : ansicht(s));
      } else inhalt.append(el('p', { class: 'leer' }, 'Noch nicht hinterlegt.'));
      if (art === 'jagdschein') inhalt.append(el('h3', {}, s ? 'Neuen Jagdschein hochladen' : 'Jagdschein fotografieren oder hochladen'),
        formular(true, jagdscheinSpeichern, async () => zeige()));
    };
    zeige();
  }

  // In „Revier verwalten → Mitglieder“: je Mitglied Jagdschein prüfen und je Bogen „gültig bis“ des Begehungsscheins eintragen
  function kasten(person, name, boegen, offen, merke, fertig) {
    const noetig = boegen.filter(b => pflicht(person, b));
    const d = el('details', { class: 'mehr' }, el('summary', {}, noetig.length
      ? `Begehungsschein: ${noetig.map(b => stand(finde(person, 'begehung', b))).join(' / ')}`
      : 'Begehungsschein: keine Kontrolle'));
    d.open = offen;
    d.addEventListener('toggle', () => merke(d.open));
    for (const b of boegen) {
      const h = el('input', { type: 'checkbox' }); h.checked = pflicht(person, b);
      h.addEventListener('change', async () => {
        h.disabled = true;
        try { await api.aufrufen('schein_pflicht_setzen', { p_revier: S.revierId, p_benutzer: person, p_bogen: b, p_an: h.checked }); await laden(); await fertig(); }
        catch (e) { h.checked = !h.checked; h.disabled = false; d.append(el('p', { class: 'meldung' }, e.message)); }
      });
      d.append(el('label', { class: 'haken' }, h, ` Unentgeltlicher Begehungsschein ${boegen.length > 1 ? bogenName(b) + ' ' : ''}– Nachweise kontrollieren`));
    }
    if (!noetig.length) return d;
    const js = finde(person, 'jagdschein'), gueltig = js && tage(js.gueltig_bis) >= 0;
    d.append(el('div', {}, `Jagdschein: ${stand(js)}`));
    if (js) d.append(el('div', { class: 'acts' }, knopf('Jagdschein ansehen', () => {
      const f = fenster(`Jagdschein – ${name}`); f.inhalt.append(el('p', {}, stand(js)), ansicht(js));
    }, 'klein')));
    for (const b of noetig) {
      d.append(el('div', {}, `Begehungsschein ${bogenName(b)}: ${stand(finde(person, 'begehung', b))}`));
      if (gueltig) d.append(formular(false, (_, bis) => eintragen(person, 'begehung', b, null, bis), fertig));
    }
    if (!gueltig) d.append(el('p', { class: 'leer' }, 'Eintragen geht erst, wenn ein gültiger Jagdschein hochgeladen ist.'));
    return d;
  }

  // Beim Öffnen der App: eigene Scheine und (für den Admin) die der Mitglieder, vier Wochen vorher
  function erinnern() {
    const bald = liste.filter(s => s.art !== 'pflicht' && pflicht(s.benutzer_id, s.bogen_id) && tage(s.gueltig_bis) <= VORWARNUNG);
    const ich = bald.filter(s => s.benutzer_id === api.meineId());
    const andere = bald.filter(s => s.benutzer_id !== api.meineId() && (adminModus() || bogenAdminVon()));
    const fehlt = pflicht(api.meineId()) && !meine('jagdschein');
    if (!ich.length && !andere.length && !fehlt) return;
    const wann = s => { const t = tage(s.gueltig_bis); return t < 0 ? `ist abgelaufen (seit ${datum(s.gueltig_bis)})` : `läuft am ${datum(s.gueltig_bis)} aus`; };
    const { inhalt } = fenster('Achtung');
    if (fehlt) inhalt.append(el('p', { class: 'meldung' }, 'Bitte lade deinen Jagdschein hoch (Benutzer-Symbol → „Jagdschein“).'));
    for (const s of ich) inhalt.append(el('p', { class: 'meldung' }, tage(s.gueltig_bis) < 0
      ? `Achtung, ${NAME[s.art]} ist abgelaufen (seit ${datum(s.gueltig_bis)}).` : `Dein ${NAME[s.art]} ${wann(s)}.`));
    for (const s of andere) inhalt.append(el('p', {}, `${NAME[s.art]} ${s.name} ${wann(s)}.`));
  }

  return { laden, knoepfe, oeffnen, kasten, erinnern };
}
