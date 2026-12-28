// „Revier verwalten → Mitglieder → Jagdgäste“: befristet einladen, neuen Link geben, beenden.
// Kontingent (14 Gasttage je Revierbogen und Jagdjahr) und Rechte prüft die Datenbank (SQL 80).
import * as api from './api.js';
import { frage, hinweis, namenFelder } from './dialog.js';
import { handyNummer } from './flaechen.js';

const pad = n => String(n).padStart(2, '0');
const heute = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const datum = s => new Date(s + 'T12:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
const G = { offen: false, auf: false, link: null, bogen: null };

export function gaesteAbschnitt(el, { revierId, revierName, boegen, bogenName }) {
  const box = el('div', { class: 'gaeste' });
  if (!boegen.length) return box;
  const knopf = (text, klick, klasse = '') => { const b = el('button', { class: 'btn ' + klasse, type: 'button' }, text); b.addEventListener('click', klick); return b; };
  if (!boegen.some(b => b.id === G.bogen)) G.bogen = boegen[0].id;

  const linkZeigen = (code, z) => {
    const link = `${location.origin}${location.pathname.replace(/[^/]*$/, '')}gast.html#g=${code}`;
    const text = `Waidmannsheil ${z.vorname}! 🦌\ndu bist als Jagdgast im Revier ${revierName} eingeladen, ${datum(z.von)} bis ${datum(z.bis)} Hochsitz belegen und Abschuss melden kannst du hier:\n${link}\nZum Aktivieren gibst du deine Handynummer ein. Der Link gilt nur auf dem ersten Gerät.`;
    G.link = { name: `${z.vorname} ${z.nachname}`, link, wa: `https://wa.me/${z.wa || ''}?text=${encodeURIComponent(text)}` };
  };

  async function zeichne() {
    let gaeste, verbraucht;
    try {
      gaeste = await api.abfragen('gast_zugaenge', `revier_id=eq.${revierId}&select=*&order=von.desc,id.desc`);
      verbraucht = await api.aufrufen('gast_kontingent', { p_revier: revierId, p_bogen: G.bogen, p_tag: heute() });
    } catch { box.replaceChildren(); return; }
    // null: kostenlos oder Probezeit, ohne Begrenzung
    const unbegrenzt = verbraucht == null, frei = unbegrenzt ? 14 : Math.max(0, 14 - verbraucht);
    const teile = [el('h3', {}, 'Jagdgäste')];
    if (boegen.length > 1) {
      const s = el('select', { 'aria-label': 'Bogen' }, ...boegen.map(b => el('option', { value: b.id }, bogenName(b.id))));
      s.value = String(G.bogen); s.addEventListener('change', () => { G.bogen = Number(s.value); zeichne(); });
      teile.push(el('label', { class: 'feld' }, 'Bogen', s));
    }
    if (!unbegrenzt) teile.push(el('p', { class: 'leer' }, `${verbraucht} von 14 Gasttagen in diesem Jagdjahr verbraucht.`));
    if (G.link) {
      const l = G.link;
      const kopieren = knopf('Link kopieren', async () => {
        try { await navigator.clipboard.writeText(l.link); kopieren.textContent = 'Kopiert ✓'; } catch { await hinweis(l.link); }
      });
      teile.push(el('div', { class: 'msg' }, el('b', {}, `Gast-Link für ${l.name}`), el('p', { class: 'leer' }, 'Den Link jetzt verschicken, er wird nicht noch einmal angezeigt.'),
        el('div', { class: 'acts' }, el('a', { class: 'btn wazeichen', title: 'Per WhatsApp senden', 'aria-label': 'Per WhatsApp senden', href: l.wa, target: '_blank', rel: 'noopener' }, 'Per WhatsApp senden'), kopieren)));
    }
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
          zeichne();
        }, 'klein loeschen');
        weg.title = 'Zugang beenden'; weg.setAttribute('aria-label', 'Zugang beenden');
        z.append(el('div', { class: 'acts' }, knopf('Neuer Link', async () => {
          try { linkZeigen(await api.aufrufen('gast_neuer_link', { p_id: g.id }), { ...g, wa: g.handy.replace(/^0/, '49') }); } catch (e) { await hinweis(e.message); }
          zeichne();
        }, 'klein'), weg));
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
      el('p', { class: 'leer' }, 'Der Gast sieht nur die Hochsitze dieses Bogens, kann sie belegen, Abschüsse melden und die Jagdzeiten lesen.'), los);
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
        G.offen = false; zeichne();
      } catch (e) { los.disabled = false; hinweis(e.message); }
    });
    return form;
  }
  zeichne();
  return box;
}
