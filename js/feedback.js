// Rückmeldungen (Feedback): werden nur in der App gespeichert, der Betreiber bekommt eine Push-Nachricht.
// Die Übersicht über alle Reviere sieht nur der Betreiber, ohne Personennamen.
import * as api from './api.js';

const STATUS = [['ja', '✓', 'Wird umgesetzt'], ['nein', '✕', 'Wird nicht umgesetzt']];

export function erzeugeFeedback({ S, el, ansichtName }) {
  const dialog = el('dialog', { class: 'feedback fbfenster', 'aria-labelledby': 'fbtitel' });
  document.body.append(dialog);
  const datum = s => new Date(s).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
  const sort = { feld: 'datum', ab: true };
  const offen = new Set();
  let liste = null, fehler = '';

  async function laden() {
    fehler = '';
    if (!S.benutzer.ist_betreiber) return;
    try { liste = await api.aufrufen('feedback_liste'); } catch { liste = null; fehler = 'Die Übersicht ist noch nicht eingerichtet (SQL 54).'; }
  }

  function uebersicht() {
    const rang = { '': 0, ja: 1, nein: 2 };
    const felder = [['datum', 'Datum', f => f.erstellt_am], ['revier', 'Revier', f => f.revier], ['text', 'Text', f => f.text], ['status', 'Status', f => String(rang[f.status || ''])]];
    const wert = felder.find(f => f[0] === sort.feld)[2];
    const zeilen = [...liste].sort((x, y) => String(wert(x)).localeCompare(String(wert(y)), 'de') * (sort.ab ? -1 : 1));
    const kopf = el('tr', {}, ...felder.map(([k, name]) => {
      const b = el('button', { class: 'sortknopf', type: 'button' }, name + (sort.feld === k ? (sort.ab ? ' ▾' : ' ▴') : ''));
      b.addEventListener('click', () => { if (sort.feld === k) sort.ab = !sort.ab; else { sort.feld = k; sort.ab = k === 'datum'; } zeichne(); });
      return el('th', {}, b);
    }));
    const tb = el('tbody');
    for (const f of zeilen) {
      const tasten = el('td', { class: 'fbstatus' }, ...STATUS.map(([s, zeichen, titel]) => {
        const b = el('button', { class: 'fbwahl ' + s, type: 'button', title: titel, 'aria-label': titel, 'aria-pressed': String(f.status === s) }, zeichen);
        b.addEventListener('click', async ev => {
          ev.stopPropagation();
          const neu = f.status === s ? null : s;
          try {
            const r = await api.aendern('feedback', `id=eq.${f.id}`, { status: neu });
            if (!r.length) throw new Error('Nicht erlaubt.');
            f.status = neu;
          } catch (e) { fehler = e.message; }
          zeichne();
        });
        return b;
      }));
      const details = el('tr', { class: 'detail' }, el('td', { colspan: '4' }, el('p', { class: 'text' }, f.text), el('div', { class: 'leer' }, `${f.revier} · ${f.seite}`)));
      details.hidden = !offen.has(f.id);
      const tr = el('tr', {}, el('td', {}, datum(f.erstellt_am)), el('td', {}, f.revier), el('td', {}, f.text), tasten);
      tr.addEventListener('click', () => { details.hidden = !details.hidden; offen[details.hidden ? 'delete' : 'add'](f.id); });
      tb.append(tr, details);
    }
    return el('table', { class: 'kurz beob fbliste' }, el('thead', {}, kopf), tb);
  }

  function zeichne(meldung = '', entwurf = '') {
    const alt = dialog.querySelector('textarea');
    const text = el('textarea', { rows: 5, maxlength: 1500, placeholder: 'Was fällt dir auf? Was fehlt, was ist umständlich?', 'aria-label': 'Rückmeldung' });
    text.value = meldung ? entwurf : (alt ? alt.value : entwurf);
    const info = el('p', { class: 'meldung', role: 'status' }, meldung || fehler);
    info.hidden = !(meldung || fehler);
    const senden = el('button', { class: 'btn pri', type: 'button' }, 'Senden');
    const zu = el('button', { class: 'btn zux', type: 'button', 'aria-label': 'Schließen', title: 'Schließen' }, '✕');
    zu.addEventListener('click', () => dialog.close());
    senden.addEventListener('click', async () => {
      const t = text.value.trim();
      if (!t) { info.hidden = false; info.textContent = 'Bitte zuerst etwas schreiben.'; return; }
      senden.disabled = true;
      try {
        const [zeile] = await api.einfuegen('feedback', { revier_id: S.revierId, text: t, seite: `${ansichtName()}, ${window.innerWidth} px` });
        // Die Nachricht an den Betreiber ist Beiwerk: gespeichert ist das Feedback schon
        if (zeile) api.funktion('push', { aktion: 'feedback', id: zeile.id }).catch(() => {});
        await laden();
        zeichne('Danke! Deine Rückmeldung ist angekommen.');
      } catch (e) { senden.disabled = false; info.hidden = false; info.textContent = e.message; }
    });
    dialog.replaceChildren(el('div', { class: 'vkopf' }, el('h2', { id: 'fbtitel' }, 'Feedback'), zu),
      el('p', { class: 'leer' }, 'Geht an den Betreiber von HegePilot, mit dem Namen deines Reviers und ohne deinen Namen.'),
      text, info, el('div', { class: 'acts' }, senden));
    if (liste) dialog.append(el('h3', { style: 'margin-top:18px' }, `Rückmeldungen (${liste.filter(f => !f.status).length} offen)`),
      liste.length ? uebersicht() : el('p', { class: 'leer' }, 'Noch nichts eingegangen.'));
  }

  return {
    oeffnen: async () => {
      if (dialog.open) dialog.close();
      dialog.replaceChildren();
      await laden(); zeichne(); dialog.showModal();
    },
  };
}
