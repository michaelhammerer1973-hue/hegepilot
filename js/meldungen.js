// „Meldungen“: kurze Nachrichten an einen Revierbogen oder das ganze Revier, auf Wunsch mit Punkt auf der Karte.
// Wer lesen, schreiben und löschen darf, entscheidet die Datenbank (supabase/69_meldungen.sql).
import * as api from './api.js';
import { frage, hinweis } from './dialog.js';
import { ausgang } from './push.js';
import { hinLink } from './teams.js';

const wann = t => new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function erzeugeMeldungen(c) {
  const { S, el } = c;
  // Der Entwurf bleibt stehen, während man den Ort auf der Karte wählt
  const M = { liste: [], revier: null, an: undefined, text: '', ort: null, dlg: null, nadel: null };
  const ablage = () => `hegepilot.meldungen.${api.meineId()}.${S.revierId}`;
  const gelesen = () => Number(localStorage.getItem(ablage())) || 0;
  const neu = () => (M.revier === S.revierId ? M.liste.filter(m => m.id > gelesen() && m.benutzer_id !== api.meineId()).length : 0);
  const merkeGelesen = () => { if (M.liste.length) localStorage.setItem(ablage(), String(Math.max(...M.liste.map(m => m.id)))); c.zaehlerNeu(); };
  const bogenText = id => (id ? c.bogenName(id) : 'ganzes Revier');

  async function laden() {
    const revier = S.revierId;
    if (!revier) return;
    let liste;
    try { liste = await api.abfragen('meldungen', `revier_id=eq.${revier}&select=*&order=id.desc&limit=100`); }
    catch { return; }   // ohne Netz oder ohne SQL 69
    if (revier !== S.revierId || !Array.isArray(liste)) return;
    const anders = M.revier !== revier || JSON.stringify(liste) !== JSON.stringify(M.liste);
    M.liste = liste; M.revier = revier;
    if (anders && M.dlg) { zeichneListe(); merkeGelesen(); }
    c.zaehlerNeu();
  }

  const darfLoeschen = m => m.benutzer_id === api.meineId() || c.adminModus() || c.istBogenAdmin(m.bogen_id);

  function zeichneListe() {
    const box = M.dlg && M.dlg.querySelector('.meldliste');
    if (!box) return;
    box.replaceChildren(...(M.liste.length ? M.liste.map(eintrag) : [el('p', { class: 'leer' }, 'Noch keine Meldungen.')]));
  }
  function eintrag(m) {
    const fuss = el('div', { class: 'meldfuss' });
    if (m.benutzer_id === api.meineId()) fuss.append(el('span', { class: 'gesendet' }, '✓ gesendet'));
    if (m.lat != null) {
      const zeige = el('button', { type: 'button', class: 'btn klein' }, '📍 Auf der Karte');
      zeige.addEventListener('click', () => zeigeOrt(m));
      fuss.append(zeige);
    }
    if (darfLoeschen(m)) {
      const weg = el('button', { type: 'button', class: 'btn klein loeschen', 'aria-label': 'Meldung löschen', title: 'Meldung löschen' }, '✕');
      weg.addEventListener('click', async () => {
        if (!await frage('Diese Meldung für alle löschen?', 'Löschen')) return;
        try { await api.aufrufen('meldung_loeschen', { p_id: m.id }); } catch (e) { return hinweis(e.message); }
        M.liste = M.liste.filter(x => x.id !== m.id); zeichneListe();
      });
      fuss.append(weg);
    }
    return el('article', { class: 'meldung' + (m.id > gelesen() && m.benutzer_id !== api.meineId() ? ' ungelesen' : '') },
      el('div', { class: 'meldkopf' }, el('b', {}, m.name || '–'), el('span', {}, `${wann(m.erstellt_am)} · ${bogenText(m.bogen_id)}`)),
      el('p', {}, m.text), ...(fuss.children.length ? [fuss] : []));
  }

  // An wen: zuerst der eigene Bogen (der kleinere Kreis), „ganzes Revier“ muss man bewusst wählen
  function formular() {
    const boegen = c.boegen();
    const ziele = [...boegen, null];
    if (!ziele.includes(M.an)) M.an = ziele[0];
    const an = el('div', { class: 'meldziel', role: 'group', 'aria-label': 'Wer soll die Meldung sehen?' }, ...ziele.map(id => {
      const b = el('button', { type: 'button', class: 'btn', 'aria-pressed': String(M.an === id) }, id ? c.bogenName(id) : 'Ganzes Revier');
      b.addEventListener('click', () => { M.an = id; for (const x of an.children) x.setAttribute('aria-pressed', String(x === b)); });
      return b;
    }));
    const text = el('textarea', { rows: 3, maxlength: 1000, placeholder: 'z. B. Zaun an der Wiese beim Hochsitz', 'aria-label': 'Meldung' });
    text.value = M.text;
    text.addEventListener('input', () => { M.text = text.value; });
    const ort = el('button', { type: 'button', class: 'btn' }, M.ort ? '📍 Ort gesetzt ✕' : '📍 Ort');
    ort.addEventListener('click', () => { if (M.ort) { M.ort = null; ort.textContent = '📍 Ort'; } else waehleOrt(); });
    const senden = el('button', { type: 'button', class: 'btn pri' }, 'Senden');
    senden.addEventListener('click', async () => {
      if (!M.text.trim()) return text.focus();
      senden.disabled = true;
      try {
        await api.aufrufen('meldung_schreiben', { p_revier: S.revierId, p_bogen: M.an, p_text: M.text, p_lat: M.ort ? M.ort.lat : null, p_lng: M.ort ? M.ort.lng : null });
        M.text = ''; M.ort = null; text.value = ''; ort.textContent = '📍 Ort';
        ausgang(500);   // Benachrichtigung anstoßen
        await laden(); merkeGelesen(); zeichneListe();
      } catch (e) { await hinweis(e.message); }
      senden.disabled = false;
    });
    return el('div', { class: 'meldform' }, an, text, el('div', { class: 'acts' }, ort, senden));
  }

  // ✕ heißt abbrechen: Entwurf und Ort sind dann weg
  const verwerfen = () => { M.text = ''; M.ort = null; };

  function oeffnen() {
    if (wahlEnde) wahlEnde();
    if (M.dlg || !S.revierId) return;
    const dlg = el('dialog', { class: 'feedback meldfenster', 'aria-label': 'Meldungen' });
    const zu = el('button', { type: 'button', class: 'btn zux', 'aria-label': 'Schließen' }, '✕');
    zu.addEventListener('click', () => { verwerfen(); dlg.close(); });
    dlg.addEventListener('cancel', verwerfen);
    dlg.addEventListener('close', () => { if (M.dlg === dlg) M.dlg = null; dlg.remove(); });
    dlg.append(el('div', { class: 'windkopf' }, el('h3', {}, 'Meldungen'), zu), formular(), el('div', { class: 'meldliste' }));
    document.body.append(dlg);
    M.dlg = dlg;
    zeichneListe();
    dlg.showModal();
    laden().then(merkeGelesen);
  }

  // Ein Tipp auf die Karte setzt den Ort (wie beim Treffpunkt). Ein Tipp außerhalb der Karte bricht die Wahl ab.
  let wahlEnde = null;
  function waehleOrt() {
    const karte = c.karte();
    if (!karte) return;
    M.dlg.close(); M.dlg = null; c.fensterZu();
    const box = karte.getContainer().parentElement;
    const abbrechen = el('button', { type: 'button', class: 'btn zux', 'aria-label': 'Ohne Ort zurück' }, '✕');
    const hinweisBox = el('div', { class: 'zielhinweis' }, el('span', {}, 'Auf die Stelle tippen'), abbrechen);
    let start = null;
    const runter = ev => { start = [ev.clientX, ev.clientY]; };
    const tipp = ev => {
      // Knöpfe und Regler auf der Karte (Zoom, Luftbild, Legende) bleiben bedienbar
      if (ev.target.closest('.leaflet-control, .zielhinweis, button, input, summary, label')) return;
      ev.stopPropagation(); ev.preventDefault();   // die Fläche darunter soll nicht aufgehen
      if (start && Math.hypot(ev.clientX - start[0], ev.clientY - start[1]) > 10) return;   // nur verschoben
      const o = karte.mouseEventToLatLng(ev);
      M.ort = { lat: o.lat, lng: o.lng };
      wahlEnde(); oeffnen();
    };
    const daneben = ev => { if (!box.contains(ev.target)) wahlEnde(); };
    wahlEnde = () => {
      box.removeEventListener('pointerdown', runter, true); box.removeEventListener('click', tipp, true);
      document.removeEventListener('click', daneben, true);
      hinweisBox.remove(); box.classList.remove('setzen'); document.body.classList.remove('zielwahl');
      wahlEnde = null;
    };
    abbrechen.addEventListener('click', ev => { ev.stopPropagation(); wahlEnde(); oeffnen(); });
    box.append(hinweisBox); box.classList.add('setzen'); document.body.classList.add('zielwahl');
    box.addEventListener('pointerdown', runter, true); box.addEventListener('click', tipp, true);
    setTimeout(() => { if (wahlEnde) document.addEventListener('click', daneben, true); });
  }

  function zeigeOrt(m) {
    const karte = c.karte();
    if (!karte) return;
    M.dlg.close(); c.fensterZu();
    if (M.nadel) M.nadel.remove();
    const nadel = M.nadel = L.marker([m.lat, m.lng], { zIndexOffset: 900, title: 'Meldung' }).addTo(karte)
      .bindPopup(() => el('div', { class: 'ortpopup' }, el('b', {}, m.name || 'Meldung'), el('span', {}, wann(m.erstellt_am)), el('div', {}, m.text),
        el('a', { class: 'btn nav', href: hinLink(m), target: '_blank', rel: 'noopener' }, 'Navigieren')), { minWidth: 200 });
    nadel.on('popupclose', () => nadel.remove());
    karte.setView([m.lat, m.lng], Math.max(karte.getZoom(), 16));
    nadel.openPopup();
  }

  return { laden, neu, oeffnen };
}
