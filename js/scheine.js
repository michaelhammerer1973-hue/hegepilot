// Jagdschein (2–3 Fotos in einem Bild, lädt jeder selbst hoch) und Begehungsschein (nur „gültig bis“, trägt der Admin Revierbogen ein;
// das Papier muss im Original mitgeführt werden), mit Ablauf-Warnungen. Sehen dürfen das nur die Person selbst und
// der Admin ihres Bogens (prüft die Datenbank).
import * as api from './api.js';

const SPEICHER = 'scheine';
const VORWARNUNG = 28; // Tage
const NAME = { begehung: 'Begehungsschein', jagdschein: 'Jagdschein' };
// Die Blätter des Jagdscheins; das Verlängerungsblatt gibt es nicht immer
const BLAETTER = [['Deckblatt', true], ['Blatt mit Foto', true], ['Verlängerungsblatt', false]];

// Alle Fotos untereinander, jeweils mit Titel, als ein Bild: so bleiben sie immer zusammen
async function zusammenfuegen(dateien) {
  const breite = 1400, kopf = 70, bilder = [];
  for (const [i, datei] of dateien.entries()) {
    if (!datei) continue;
    let bild;
    try { bild = await createImageBitmap(datei, { imageOrientation: 'from-image' }); }
    catch { throw new Error(`${BLAETTER[i][0]}: Das Foto konnte nicht gelesen werden.`); }
    const f = Math.min(breite / bild.width, 1900 / bild.height);
    bilder.push({ bild, titel: BLAETTER[i][0], w: Math.round(bild.width * f), h: Math.round(bild.height * f) });
  }
  const cv = document.createElement('canvas');
  cv.width = breite; cv.height = bilder.reduce((n, b) => n + kopf + b.h, 0);
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  g.font = 'bold 40px system-ui, sans-serif'; g.textBaseline = 'middle';
  let y = 0;
  for (const b of bilder) {
    g.fillStyle = '#14201a'; g.fillText(b.titel, 20, y + kopf / 2);
    g.drawImage(b.bild, (breite - b.w) / 2, y + kopf, b.w, b.h);
    y += kopf + b.h;
  }
  return new Promise((ok, nein) => cv.toBlob(x => (x ? ok(x) : nein(new Error('Die Fotos konnten nicht verarbeitet werden.'))), 'image/jpeg', 0.8));
}

export function erzeugeScheine({ S, el, adminModus, bogenAdminVon, bogenName, jetzigerBogen, heute }) {
  let liste = [];
  const datum = d => new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const tage = d => Math.round((new Date(d + 'T12:00:00') - new Date(heute() + 'T12:00:00')) / 86400000);
  const stand = s => (!s ? 'fehlt' : tage(s.gueltig_bis) < 0 ? `abgelaufen seit ${datum(s.gueltig_bis)}` : `gültig bis ${datum(s.gueltig_bis)}`);
  // Den Jagdschein braucht jeder mit Jagd-Rolle; den Haken (unentgeltlicher Begehungsschein) setzt der Admin Revierbogen
  const jagdRolle = () => S.rollen.some(r => r.revier_id === S.revierId && r.bereich === 'jagd');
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
    jagdschein.hidden = !(jagdRolle() || meine('jagdschein'));
  }

  async function eintragen(person, art, bogen, pfad, bis) {
    return api.aufrufen('schein_speichern', { p_revier: S.revierId, p_benutzer: person, p_art: art, p_bogen: bogen, p_pfad: pfad, p_gueltig_bis: bis });
  }

  async function jagdscheinSpeichern(dateien, bis) {
    const fehlt = BLAETTER.filter(([, pflichtblatt], i) => pflichtblatt && !dateien[i]).map(([t]) => t);
    if (fehlt.length) throw new Error(`Bitte noch fotografieren: ${fehlt.join(' und ')}.`);
    const person = api.meineId(), inhalt = await zusammenfuegen(dateien);
    const pfad = `${S.revierId}/${person}/${crypto.randomUUID()}.jpg`;
    await api.dateiHochladen(SPEICHER, pfad, inhalt);
    let alt;
    try { alt = await eintragen(person, 'jagdschein', null, pfad, bis); }
    catch (e) { await api.dateiLoeschen(SPEICHER, pfad); throw e; }
    if (alt) await api.dateiLoeschen(SPEICHER, alt); // der alte Jagdschein wird nicht aufbewahrt
  }

  // Mit Fotos (Jagdschein) oder nur mit Datum (Begehungsschein)
  function formular(mitFotos, speichern, fertig) {
    const fotos = mitFotos ? BLAETTER.map(([titel, pflichtblatt]) => el('input', { type: 'file', accept: 'image/*', 'aria-label': `Foto ${titel}` })) : [];
    const felder = fotos.map((f, i) => el('label', { class: 'feld' }, `${i + 1}. ${BLAETTER[i][0]}${BLAETTER[i][1] ? '' : ' (falls vorhanden)'}`, f));
    const bis = el('input', { type: 'date' });
    const meldung = el('p', { class: 'meldung', role: 'status' }); meldung.hidden = true;
    const los = el('button', { class: 'btn pri speichern', type: 'submit', title: 'Speichern' }, 'Speichern');
    const form = el('form', { class: 'setzblock' }, ...felder, el('label', { class: 'feld' }, 'Gültig bis', bis), meldung, los);
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      los.disabled = true; meldung.hidden = false; meldung.textContent = 'Wird gespeichert …';
      try {
        if (!bis.value) throw new Error('Bitte „gültig bis“ angeben.');
        await speichern(fotos.map(f => f.files[0]), bis.value); await laden(); await fertig();
      } catch (e) { meldung.textContent = e.message; los.disabled = false; }
    });
    return form;
  }

  // Datei über einen kurz gültigen Link: Fotos direkt anzeigen, PDF zum Öffnen
  function ansicht(s) {
    const box = el('div', {}, el('p', { class: 'leer' }, 'Wird geladen …'));
    api.dateiLink(SPEICHER, s.pfad).then(url => box.replaceChildren(s.pfad.endsWith('.pdf')
      ? el('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener' }, 'PDF öffnen')
      : el('a', { href: url, target: '_blank', rel: 'noopener', title: 'In voller Größe öffnen' }, el('img', { src: url, alt: NAME[s.art], class: 'scheinfoto' }))))
      .catch(e => box.replaceChildren(el('p', { class: 'meldung' }, e.message)));
    return box;
  }

  const zux = fn => { const b = knopf('✕', fn, 'zux'); b.setAttribute('aria-label', 'Schließen'); return b; };
  function fenster(titel) {
    const dlg = el('dialog', { class: 'feedback foto', 'aria-label': titel });
    dlg.addEventListener('close', () => { dlg.remove(); });
    const inhalt = el('div', { class: 'setzblock' });
    dlg.append(el('div', { class: 'vkopf' }, el('h2', {}, titel), zux(() => dlg.close())), inhalt);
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
      if (art === 'jagdschein') inhalt.append(el('h3', {}, s ? 'Neuen Jagdschein hochladen' : 'Jagdschein fotografieren'),
        formular(true, jagdscheinSpeichern, async () => zeige()));
    };
    zeige();
  }

  // In „Revier verwalten → Mitglieder“: je Mitglied Jagdschein prüfen und je Bogen „gültig bis“ des Begehungsscheins eintragen
  function kasten(person, name, boegen, offen, merke, fertig) {
    const noetig = boegen.filter(b => pflicht(person, b));
    const js = finde(person, 'jagdschein'), gueltig = js && tage(js.gueltig_bis) >= 0;
    const d = el('details', { class: 'mehr' }, el('summary', {}, `Jagdschein: ${stand(js)}`));
    d.open = offen;
    d.addEventListener('toggle', () => merke(d.open));
    if (js) d.append(el('div', { class: 'acts' }, knopf('Jagdschein ansehen', () => {
      const f = fenster(`Jagdschein – ${name}`); f.inhalt.append(el('p', {}, stand(js)), ansicht(js));
    }, 'klein')));
    for (const b of boegen) {
      const h = el('input', { type: 'checkbox' }); h.checked = pflicht(person, b);
      h.addEventListener('change', async () => {
        h.disabled = true;
        try { await api.aufrufen('schein_pflicht_setzen', { p_revier: S.revierId, p_benutzer: person, p_bogen: b, p_an: h.checked }); await laden(); await fertig(); }
        catch (e) { h.checked = !h.checked; h.disabled = false; d.append(el('p', { class: 'meldung' }, e.message)); }
      });
      d.append(el('label', { class: 'haken' }, h, ` Unentgeltlicher Begehungsschein ${boegen.length > 1 ? bogenName(b) + ' ' : ''}`));
    }
    if (!noetig.length) return d;
    for (const b of noetig) {
      d.append(el('div', {}, `Begehungsschein ${bogenName(b)}: ${stand(finde(person, 'begehung', b))}`));
      if (gueltig) d.append(formular(false, (_, bis) => eintragen(person, 'begehung', b, null, bis), fertig));
    }
    if (!gueltig) d.append(el('p', { class: 'leer' }, 'Eintragen geht erst, wenn ein gültiger Jagdschein hochgeladen ist.'));
    return d;
  }

  // Beim Öffnen der App: der eigene Jagdschein (alle mit Jagd-Rolle) und Begehungsschein (mit Haken), vier Wochen vorher.
  // Der Admin erfährt außerdem, was bei den Angehakten ausläuft und wer einen neuen Jagdschein hochgeladen hat.
  const gezeigt = new Set(); // neue Jagdscheine, die in dieser Sitzung schon gemeldet wurden
  function erinnern(nurNeue = false) {
    const ichId = api.meineId(), chef = adminModus() || bogenAdminVon();
    const bald = liste.filter(s => s.art !== 'pflicht' && tage(s.gueltig_bis) <= VORWARNUNG);
    const ich = nurNeue ? [] : bald.filter(s => s.benutzer_id === ichId && (s.art === 'jagdschein' || pflicht(ichId, s.bogen_id)));
    const andere = nurNeue ? [] : bald.filter(s => s.benutzer_id !== ichId && chef && pflicht(s.benutzer_id, s.bogen_id));
    const neue = liste.filter(s => s.neu && chef && pflicht(s.benutzer_id) && !(nurNeue && gezeigt.has(s.id)));
    const fehlt = !nurNeue && jagdRolle() && !meine('jagdschein');
    if (!ich.length && !andere.length && !neue.length && !fehlt) return;
    const wann = s => { const t = tage(s.gueltig_bis); return t < 0 ? `ist abgelaufen (seit ${datum(s.gueltig_bis)})` : `läuft am ${datum(s.gueltig_bis)} aus`; };
    const { dlg, inhalt } = fenster('Achtung');
    for (const s of neue) {
      gezeigt.add(s.id);
      inhalt.append(el('p', { class: 'meldung' }, `Neuer Jagdschein von ${s.name} hochgeladen, gültig bis ${datum(s.gueltig_bis)}.`));
    }
    if (neue.length) inhalt.append(el('div', { class: 'acts' }, knopf('Gelesen', async () => {
      try { await api.aufrufen('schein_gesehen', { p_ids: neue.map(s => s.id) }); neue.forEach(s => { s.neu = false; }); dlg.close(); }
      catch (e) { inhalt.append(el('p', { class: 'meldung' }, e.message)); }
    }, 'pri klein')));
    if (fehlt) inhalt.append(el('p', { class: 'meldung' }, 'Bitte lade deinen Jagdschein hoch (Benutzer-Symbol → „Jagdschein“).'));
    for (const s of ich) inhalt.append(el('p', { class: 'meldung' }, tage(s.gueltig_bis) < 0
      ? `Achtung, ${NAME[s.art]} ist abgelaufen (seit ${datum(s.gueltig_bis)}).`
      : `Dein ${NAME[s.art]} ${wann(s)}.${s.art === 'jagdschein' ? ' Bitte rechtzeitig verlängern.' : ''}`));
    for (const s of andere) {
      const js = s.art === 'begehung' && finde(s.benutzer_id, 'jagdschein');
      const ohne = s.art === 'begehung' && !(js && tage(js.gueltig_bis) >= 0);
      inhalt.append(el('p', {}, `${NAME[s.art]} ${s.name} ${wann(s)}.${ohne ? ' Neu ausstellen erst mit gültigem Jagdschein.' : ''}`));
    }
  }

  // Die installierte App bleibt oft offen: beim Zurückkehren nach neuen Jagdscheinen sehen
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !api.eingeloggt() || !(adminModus() || bogenAdminVon())) return;
    await laden();
    if (!document.querySelector('dialog[open]')) erinnern(true);
  });

  return { laden, knoepfe, oeffnen, kasten, erinnern };
}
