// Rückmeldungen (Feedback): Der Benutzer schreibt, die Nachricht geht als WhatsApp von seinem Handy an den
// Revier-Admin (Absenden von Hand). Zusätzlich wird sie gespeichert; der Admin liest sie im Admin-Modus.
import * as api from './api.js';

// Empfänger der Rückmeldungen (Betreiber), vom Auftraggeber zur Veröffentlichung freigegeben
const EMPFAENGER = '4915112483483';

export function erzeugeFeedback({ S, el, adminModus, ansichtName }) {
  const dialog = el('dialog', { class: 'feedback', 'aria-labelledby': 'fbtitel' });
  document.body.append(dialog);
  const datum = s => new Date(s).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
  const revierName = () => (S.reviere.find(r => r.id === S.revierId) || {}).name || '?';
  let nummer = null;

  async function zeichne(meldung = '') {
    dialog.replaceChildren();
    const text = el('textarea', { rows: 5, maxlength: 1500, placeholder: 'Was fällt dir auf? Was fehlt, was ist umständlich?', 'aria-label': 'Rückmeldung' });
    const info = el('p', { class: 'meldung', role: 'status' }, meldung);
    const senden = el('button', { class: 'btn pri', type: 'button' }, 'Per WhatsApp senden');
    const zu = el('button', { class: 'btn zux', type: 'button', 'aria-label': 'Schließen', title: 'Schließen' }, '✕');
    zu.addEventListener('click', () => dialog.close());
    senden.addEventListener('click', () => {
      const t = text.value.trim();
      if (!t) { info.textContent = 'Bitte zuerst etwas schreiben.'; return; }
      const nachricht = `HegePilot-Feedback\nVon: ${S.benutzer.name}\nRevier: ${revierName()}\nAnsicht: ${ansichtName()}\n\n${t}`;
      // WhatsApp sofort öffnen (sonst blockiert der Browser das Fenster), die Kopie wird nebenbei gespeichert
      window.open(`https://wa.me/${nummer || ''}?text=${encodeURIComponent(nachricht)}`, '_blank', 'noopener');
      api.einfuegen('feedback', { revier_id: S.revierId, name: S.benutzer.name, text: t, seite: `${ansichtName()}, ${window.innerWidth} px` }).catch(() => {});
      text.value = ''; info.textContent = 'WhatsApp wurde geöffnet. Bitte dort noch auf „Senden“ tippen.';
    });
    dialog.append(el('div', { class: 'vkopf' }, el('h2', { id: 'fbtitel' }, 'Feedback'), zu),
      el('p', { class: 'leer' }, `Die Nachricht geht als WhatsApp von dir an den Betreiber. Absender „${S.benutzer.name}“ und Revier „${revierName()}“ stehen im Text.`),
      text, info, el('div', { class: 'acts' }, senden));
    if (!nummer) dialog.append(el('p', { class: 'leer' }, 'Es ist noch keine Nummer hinterlegt. In WhatsApp wählst du den Empfänger selbst.'));

    // Der Admin sieht zusätzlich die gespeicherten Kopien
    if (adminModus()) {
      try {
        const liste = await api.abfragen('feedback', `revier_id=eq.${S.revierId}&select=id,name,text,seite,erstellt_am&order=erstellt_am.desc&limit=50`);
        dialog.append(el('h3', { style: 'margin-top:18px' }, `Gespeicherte Rückmeldungen (${liste.length})`));
        if (!liste.length) dialog.append(el('p', { class: 'leer' }, 'Noch nichts gespeichert.'));
        for (const f of liste) {
          const weg = el('button', { class: 'btn klein', type: 'button' }, 'Erledigt');
          weg.addEventListener('click', async () => { weg.disabled = true; try { await api.loeschen('feedback', `id=eq.${f.id}`); } catch { /* egal */ } zeichne(); });
          dialog.append(el('div', { class: 'msg' }, el('b', {}, `${f.name || 'Unbekannt'} · ${datum(f.erstellt_am)} · ${f.seite}`), el('p', { class: 'text' }, f.text), el('div', { class: 'acts' }, weg)));
        }
      } catch { /* Tabelle fehlt noch (SQL 09) */ }
    }
  }

  return {
    oeffnen: async () => {
      nummer = EMPFAENGER;
      if (!nummer) try { const n = await api.aufrufen('feedback_empfaenger', { p_revier: S.revierId }); nummer = /^[0-9]{6,15}$/.test(n || '') ? n : null; } catch { /* ohne Nummer */ }
      await zeichne(); dialog.showModal();
    },
  };
}
