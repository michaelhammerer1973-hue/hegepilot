// Feldstücke selbst einzeichnen, ändern und entfernen (Admin und Admin Revierbogen).
import * as api from './api.js';
import { bogenAn } from './jagd.js';
import { hektar, polygon, ecken } from './zeichnen.js';
import { frage, namenFelder } from './dialog.js';

// Nummer in die Form für wa.me bringen: 0151… -> 49151…
export function handyNummer(text) {
  if (!text.trim()) return null;
  const nr = text.replace(/[^0-9+]/g, '').replace(/^\+|^00/, '').replace(/^0/, '49');
  if (!/^[0-9]{6,15}$/.test(nr)) throw new Error('Die Handynummer ist nicht gültig.');
  return nr;
}

export function erzeugeFlaechen({ S, el, zeichner, adminModus, adminBogenIds, fertig }) {
  const darf = f => adminModus() || (f ? adminBogenIds().includes(f.bogen_id) : adminBogenIds().length > 0);

  function bogenFuer(punkte) {
    const lat = punkte.reduce((s, p) => s + p[0], 0) / punkte.length, lng = punkte.reduce((s, p) => s + p[1], 0) / punkte.length;
    const b = bogenAn(S.boegen, lng, lat);
    if (!b) throw new Error('Die Fläche liegt außerhalb aller Revierbögen.');
    if (!darf({ bogen_id: b.id })) throw new Error(`Die Fläche liegt im Bogen ${b.name}. Du kannst nur in deinem Bogen zeichnen.`);
    return b;
  }

  // Formular nach dem Zeichnen: alt = vorhandene Fläche beim Ändern
  function formular(alt) {
    return (punkte, ende, zurueck) => {
      const nummer = el('input', { type: 'text', maxlength: 20, required: '', value: alt ? alt.nummer : '' });
      const name = el('input', { type: 'text', maxlength: 60, value: alt ? alt.name : '' });
      const wahl = el('select', {}, el('option', { value: '' }, 'Neuer Landwirt …'));
      for (const l of S.landwirte) wahl.append(el('option', { value: l.id }, l.name));
      wahl.value = alt && alt.landwirt_id ? String(alt.landwirt_id) : '';
      const lname = namenFelder({}, 'Nachname oder Betrieb'), handy = el('input', { type: 'tel', placeholder: 'z. B. 0151 2345678' });
      const neu = el('div', { class: 'setzblock' },
        ...lname.knoten, el('label', { class: 'feld' }, 'Handynummer (freiwillig)', handy));
      // Ausgeblendete Felder auch abschalten: Sonst hält das unsichtbare Pflichtfeld „Nachname“ das Speichern stumm auf
      const zeigeNeu = () => { neu.hidden = !!wahl.value; for (const i of neu.querySelectorAll('input')) i.disabled = neu.hidden; };
      zeigeNeu();
      wahl.addEventListener('change', zeigeNeu);
      const meldung = el('p', { class: 'meldung', role: 'status' });
      const speichern = el('button', { class: 'btn pri speichern', type: 'submit', title: 'Speichern' }, 'Speichern');
      const ecke = el('button', { class: 'btn aendern', type: 'button', title: 'Ecken ändern' }, 'Ecken ändern');
      ecke.addEventListener('click', zurueck);
      const form = el('form', { class: 'tool' },
        el('p', { class: 'leer' }, `${hektar(punkte).toLocaleString('de-DE', { maximumFractionDigits: 2 })} ha`),
        el('label', { class: 'feld' }, 'Feldstücksnummer', nummer), el('label', { class: 'feld' }, 'Name (freiwillig)', name),
        el('label', { class: 'feld' }, 'Landwirt', wahl), neu, meldung, el('div', { class: 'acts zwei' }, ecke, speichern));
      form.addEventListener('submit', async ev => {
        ev.preventDefault();
        speichern.disabled = true; meldung.textContent = '';
        try {
          const bogen = bogenFuer(punkte);
          let landwirt = Number(wahl.value);
          if (!landwirt) {
            if (lname.fehlt()) throw new Error('Bitte Nachname oder Betrieb des Landwirts eingeben.');
            const [l] = await api.einfuegen('landwirte', { revier_id: S.revierId, ...lname.werte(), name: lname.name(), handy: handyNummer(handy.value) });
            landwirt = l.id; S.landwirte.push(l);
            wahl.append(el('option', { value: l.id }, l.name)); wahl.value = l.id; neu.hidden = true;
          }
          const zeile = { nummer: nummer.value.trim(), name: name.value.trim(), landwirt_id: landwirt, bogen_id: bogen.id,
            ha: Math.round(hektar(punkte) * 100) / 100, geometrie: polygon(punkte) };
          const antwort = alt
            ? await api.mitBogen(alt.bogen_id, () => api.aendern('feldstuecke', `id=eq.${alt.id}`, zeile))
            : await api.einfuegen('feldstuecke', { ...zeile, revier_id: S.revierId });
          if (!antwort.length) throw new Error('Nicht gespeichert. Ist „Revieradmin“ noch eingeschaltet?');
          ende(); await fertig();
        } catch (e) { meldung.textContent = e.message; speichern.disabled = false; }
      });
      return form;
    };
  }

  // Auswahl „neuer Landwirt“ für den Wechsel: wert() legt einen neuen Landwirt bei Bedarf an (null = lösen)
  function landwirtWahl(ohne, ohneLoesen) {
    const wahl = el('select', {}, el('option', { value: '' }, 'Bitte wählen …'));
    // Oben die beiden Sonderfälle, darunter die Landwirte nach Nachnamen
    if (!ohneLoesen) wahl.append(el('option', { value: 'keiner' }, 'keinem (Zuordnung lösen)'));
    wahl.append(el('option', { value: 'neu' }, 'Neuer Landwirt …'));
    for (const l of S.landwirte) if (l.id !== ohne) wahl.append(el('option', { value: l.id }, l.name));
    if (ohneLoesen) wahl.setAttribute('aria-label', 'Neuer Bewirtschafter');
    const name = namenFelder({}, 'Nachname oder Betrieb'), handy = el('input', { type: 'tel', placeholder: 'z. B. 0151 2345678' });
    const neu = el('div', { class: 'setzblock' },
      ...name.knoten, el('label', { class: 'feld' }, 'Handynummer (freiwillig)', handy));
    neu.hidden = true;
    wahl.addEventListener('change', () => { neu.hidden = wahl.value !== 'neu'; });
    return {
      node: el('div', { class: 'setzblock' }, ohneLoesen ? wahl : el('label', { class: 'feld' }, 'Übertragen an', wahl), neu),
      async wert() {
        if (!wahl.value) throw new Error('Bitte wählen, an wen die Fläche geht.');
        if (wahl.value === 'keiner') return null;
        if (wahl.value !== 'neu') return Number(wahl.value);
        if (name.fehlt()) throw new Error('Bitte den Nachnamen oder Betrieb eingeben.');
        const [l] = await api.einfuegen('landwirte', { revier_id: S.revierId, ...name.werte(), name: name.name(), handy: handyNummer(handy.value) });
        S.landwirte.push(l);
        return l.id;
      },
    };
  }

  // Flächen einem anderen Landwirt geben (landwirt = null löst die Zuordnung)
  async function zuordnen(felder, landwirt) {
    // Je Bogen ein Aufruf: die Datenbank prüft die Rechte immer für einen Bogen
    let geaendert = 0;
    for (const bogen of new Set(felder.map(f => f.bogen_id))) {
      const ids = felder.filter(f => f.bogen_id === bogen).map(f => f.id).join(',');
      geaendert += (await api.mitBogen(bogen, () => api.aendern('feldstuecke', `id=in.(${ids})`, { landwirt_id: landwirt }))).length;
    }
    if (geaendert !== felder.length) throw new Error('Nicht alle Flächen geändert. Ist „Revieradmin“ eingeschaltet?');
    await fertig();
  }

  return {
    darf,
    landwirtWahl,
    zuordnen,
    neu: () => zeichner.starte({ titel: 'Neue Fläche einzeichnen', formular: formular(null) }),
    // Nur selbst gezeichnete Flächen lassen sich umzeichnen, iBALIS-Flächen kommen mit dem nächsten Import neu
    aenderbar: f => !f.fid && !!ecken(f.geometrie),
    aendern: f => zeichner.starte({ titel: `Fs. ${f.nummer} ändern`, punkte: ecken(f.geometrie), formular: formular(f) }),
    async entfernen(f) {
      if (!await frage(`Fs. ${f.nummer} ${f.name} aus dem Revier entfernen? Frühere Einsätze bleiben in der Statistik.`, 'Entfernen')) return false;
      const antwort = await api.mitBogen(f.bogen_id, () => api.aendern('feldstuecke', `id=eq.${f.id}`, { aktiv: false }));
      if (!antwort.length) throw new Error('Nicht entfernt. Ist „Revieradmin“ noch eingeschaltet?');
      await fertig();
      return true;
    },
  };
}
