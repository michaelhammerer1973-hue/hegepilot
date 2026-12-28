// Verwaltungsseite der Gesamt-App: nur für den Betreiber. Reviere anlegen und ihre Admins einladen.
// Revierdaten sind hier nicht sichtbar.
import * as api from './api.js';
import './darstellung.js';
import { linkKasten } from './einladung.js';
import { handyNummer } from './flaechen.js';
import * as abr from './abrechnung.js';
import { frage, namenFelder } from './dialog.js';
import { aufgabenTeil } from './aufgaben.js';

const el = (tag, attrs = {}, ...kinder) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else e.setAttribute(k, v); }
  for (const c of kinder) e.append(c);
  return e;
};
const inhalt = document.querySelector('#inhalt');
const melde = t => { document.querySelector('#meldung').textContent = t; };
let link = null, offen = null;
const aufgabenOffen = {};

function einladen(revier) {
  const namen = namenFelder(), handy = el('input', { type: 'tel', placeholder: 'z. B. 0151 2345678' });
  const form = el('form', { class: 'tool' }, ...namen.knoten, el('label', { class: 'feld' }, 'Handynummer (freiwillig, für WhatsApp)', handy),
    el('button', { class: 'btn pri', type: 'submit' }, 'Einladungslink erstellen'));
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    try {
      const nr = handyNummer(handy.value), wer = namen.name();
      const code = await api.aufrufen('einladung_anlegen', { p_revier: revier.id, p_name: wer, p_revier_admin: true });
      await api.aufrufen('einladung_namen', { p_code: code, p_vorname: namen.werte().vorname, p_nachname: namen.werte().nachname }).catch(() => {});
      link = { code, name: wer, revier: revier.name, handy: nr, admin: true }; offen = null; melde('');
      await zeichne();
      // Der Kasten mit dem WhatsApp-Knopf steht oben: hinscrollen, sonst übersieht man ihn
      inhalt.querySelector('.msg')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (e) { melde(e.message); }
  });
  return form;
}

const tag = s => new Date(s.length === 10 ? s + 'T12:00:00' : s).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' });

// Eine Zeile je Revier; ein Tipp auf die Zeile öffnet darunter Einladen, Probeabo und Sperre
const SPALTEN = ['Revier', 'Admin', 'Probeabo seit', 'Abo seit', 'Löschbar ab', 'Paket gebucht', 'Jagd-Nutzer', 'nur Kitzsuche', 'Landwirte', 'Paket berechnet', 'Bestätigt am'];
let auswahl = null, suche = '', sortNach = 0, sortAb = false;

const schluessel = [r => r.name, r => r.admins || '', r => r.angelegt_am || '', r => (r.kostenlos ? '' : r.pflichtig_ab || ''),
  r => r.loesch_ab || '', r => (r.kostenlos ? 'kostenlos' : abr.paket(r.paket)?.cent || 0), r => r.jagd ?? -1, r => r.kitz ?? -1, r => r.landwirte ?? -1,
  r => (r.kostenlos || !('jagd' in r) ? 0 : abr.paket(abr.passendesPaket(r.jagd)).cent), r => r.gelesen_am || ''];
// Leeres steht immer am Ende
function vergleich(a, b) {
  const x = schluessel[sortNach](a), y = schluessel[sortNach](b);
  if (x === y) return a.name.localeCompare(b.name, 'de');
  if (x === '' || y === '') return x === '' ? 1 : -1;
  const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'de', { numeric: true });
  return sortAb ? -d : d;
}
const faellig = r => !!r.loesch_ab && r.loesch_ab <= new Date().toLocaleDateString('sv-SE');

function zellen(r) {
  const heute = new Date().toLocaleDateString('sv-SE');
  const abo = r.kostenlos ? '–' : !r.pflichtig_ab ? '–' : r.pflichtig_ab > heute ? 'ab ' + tag(r.pflichtig_ab) : tag(r.pflichtig_ab);
  const gebucht = r.kostenlos ? 'kostenlos' : abr.paket(r.paket)?.name || '–';
  const jagd = 'jagd' in r ? String(r.jagd) : '–';
  // Datum nur, wenn das Ende feststeht (Probe ohne Bestellung oder Kündigung); „jetzt“, wenn die Frist um ist
  const weg = !r.loesch_ab ? '–' : faellig(r) ? `jetzt (seit ${tag(r.loesch_ab)})` : tag(r.loesch_ab);
  return [r.admins || '–', r.angelegt_am ? tag(r.angelegt_am) : '–', abo, weg, gebucht, jagd, r.kitz ?? '–', r.landwirte ?? '–',
    r.kostenlos || !('jagd' in r) ? '–' : abr.paket(abr.passendesPaket(r.jagd)).name,
    r.gelesen_am ? tag(r.gelesen_am) : '–'];
}

const probeOffen = r => !!r.probe_verdacht_zu && !r.probe_geprueft_am && !r.kostenlos;

// Nach „Probeabo beenden“: fertige E-Mail an den Revieradmin, abgeschickt wird sie aus dem eigenen Mailprogramm
function probeMail(r) {
  const kasten = el('div', { class: 'acts' });
  if (r.kostenlos || !(r.pflichtig_ab > new Date().toLocaleDateString('sv-SE'))) return kasten;
  api.aufrufen('probe_mail', { p_revier: r.id }).then(m => {
    if (!m || !m.emails) return;
    const p = abr.paket(m.paket);
    const bis = new Date(m.ab + 'T12:00:00'); bis.setDate(bis.getDate() - 1);
    const ende = tag(bis.toLocaleDateString('sv-SE')), ab = tag(m.ab);
    const folge = m.bestellt
      ? `Ab dem ${ab} gilt dein Paket${p ? ` ${p.name} für ${abr.euro(p.cent)} € im Jahr` : ''}. Möchtest du das nicht, kündige bis zum ${ende} in der App unter „Revier verwalten → Abrechnung“.`
      : `Du hast noch nichts bestellt, es entstehen keine Kosten. Ab dem ${ab} ist der Zugang gesperrt. Möchtest du weitermachen, bestelle ein Paket unter „Revier verwalten → Abrechnung“.`;
    const text = `Hallo ${(m.vornamen || []).join(' und ')},\n\nfür das Gebiet deines Reviers „${m.revier}“ gab es in den letzten drei Jahren schon ein Probeabo. Ein weiteres ist deshalb nicht möglich. Dein Probeabo endet am ${ende}.\n\n${folge}\n\nFalls das ein Irrtum ist, antworte einfach auf diese E-Mail.\n\nViele Grüße\nMichael Hammerer`;
    kasten.append(el('a', { class: 'btn pri', href: `mailto:${m.emails.join(',')}?subject=${encodeURIComponent(`Dein Probeabo für „${m.revier}“`)}&body=${encodeURIComponent(text)}` }, 'E-Mail an den Revieradmin'));
  }).catch(e => kasten.append(el('p', { class: 'leer' }, e.message)));
  return kasten;
}

// Letzter Tag des Probeabos; dasselbe Datum steht in der E-Mail an den Revieradmin
function probeEnde(r) {
  if (!r.pflichtig_ab) return `Probeabo beendet am ${tag(r.probe_beendet_am)}.`;
  const d = new Date(r.pflichtig_ab + 'T12:00:00'); d.setDate(d.getDate() - 1);
  const ende = d.toLocaleDateString('sv-SE');
  return `Probeabo ${ende < new Date().toLocaleDateString('sv-SE') ? 'endete' : 'endet'} am ${tag(ende)} (entschieden am ${tag(r.probe_beendet_am)}).`;
}

function probeTeil(r) {
  if (!r.probe_verdacht_zu) return [];
  if (!probeOffen(r)) {
    if (r.probe_beendet_am) return [el('p', { class: 'leer' }, probeEnde(r)), probeMail(r)];
    return [el('p', { class: 'leer' }, r.probe_geprueft_am ? 'Wiederholtes Gebiet geprüft, in Ordnung.' : '')];
  }
  const entscheiden = beenden => async () => {
    if (beenden && !await frage(`Das Probeabo von „${r.name}“ beenden? Berechnet wird dann frühestens in 3 Wochen.`, 'Beenden')) return;
    try { await api.aufrufen('probe_entscheiden', { p_revier: r.id, p_beenden: beenden }); melde('Gespeichert.'); } catch (e) { melde(e.message); }
    await zeichne();
  };
  const ok = el('button', { class: 'btn pri', type: 'button' }, 'In Ordnung'), ende = el('button', { class: 'btn', type: 'button' }, 'Probeabo beenden');
  ok.addEventListener('click', entscheiden(false)); ende.addEventListener('click', entscheiden(true));
  return [el('p', {}, el('b', {}, 'Probeabo prüfen: '), `Gleiches Gebiet wie ${r.probe_verdacht_zu}.`), el('div', { class: 'acts' }, ok, ende)];
}

function loeschTeil(r) {
  const auf = el('button', { class: 'btn loeschen', type: 'button', title: 'Revier löschen', 'aria-label': 'Revier löschen' }, 'Revier löschen');
  const feld = el('input', { type: 'text', autocomplete: 'off', required: '', 'aria-label': 'Name des Reviers zur Bestätigung', placeholder: r.name });
  const merken = el('input', { type: 'checkbox' });
  const zu = el('button', { class: 'btn zux', type: 'button', 'aria-label': 'Abbrechen' }, '✕');
  const weg = el('button', { class: 'btn loeschen', type: 'submit', title: 'Weiter zum Löschen', 'aria-label': 'Weiter zum Löschen' }, 'Weiter zum Löschen');
  const form = el('form', { class: 'tool' },
    el('p', {}, el('b', {}, `„${r.name}“ mit allen Daten endgültig löschen?`), ' Das lässt sich nicht rückgängig machen. Konten, die sonst zu keinem Revier gehören, werden mitgelöscht. Gab es eine Bestellung, bleiben Rechnungen und die Konten der Revieradmins aufbewahrt.'),
    el('label', { class: 'feld' }, 'Zur Bestätigung den Namen des Reviers eintippen', feld),
    el('label', { class: 'haken' }, merken, ' Testrevier: Gebiet nicht für das Probeabo merken'),
    el('div', { class: 'acts enden' }, zu, weg));
  form.hidden = true;
  auf.addEventListener('click', () => { form.hidden = false; auf.hidden = true; feld.focus(); });
  zu.addEventListener('click', () => { form.hidden = true; auf.hidden = false; feld.value = ''; });
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (feld.value.trim() !== r.name.trim()) return melde('Der Name stimmt nicht.');
    // Dritte Stufe: noch einmal ausdrücklich nachfragen
    if (!await frage(`Willst du das Revier „${r.name}“ wirklich löschen? Alle Daten sind danach weg.`, 'Löschen')) return;
    weg.disabled = true;
    try {
      await api.aufrufen('revier_loeschen', { p_revier: r.id, p_name: feld.value, p_gebiet_vergessen: merken.checked });
      const rest = await dateienAufraeumen();
      auswahl = null;
      melde(rest ? `Revier gelöscht. ${rest} Datei(en) ließen sich noch nicht entfernen.` : `„${r.name}“ ist gelöscht.`);
      await zeichne();
    } catch (e) { melde(e.message); weg.disabled = false; }
  });
  // Nach einem beendeten Probeabo bleiben 6 Monate zum Aufwecken oder Sichern: so lange ausgegraut.
  // Der Haken ist für Testreviere und für Kunden, die selbst um Löschung bitten.
  const sperre = [];
  if (r.probe_beendet_am && !r.kostenlos && r.loesch_ab > new Date().toLocaleDateString('sv-SE')) {
    auf.disabled = true;
    const trotzdem = el('input', { type: 'checkbox' });
    trotzdem.addEventListener('change', () => { auf.disabled = !trotzdem.checked; if (!trotzdem.checked) zu.click(); });
    sperre.push(el('p', { class: 'leer' }, `Löschbar ab ${tag(r.loesch_ab)} (6 Monate nach dem Ende, falls bis dahin nicht gebucht wird).`),
      el('label', { class: 'haken' }, trotzdem, ' Trotzdem freischalten (Testrevier oder Wunsch des Kunden)'));
  }
  return el('div', {}, ...(faellig(r) ? [el('p', {}, el('b', {}, `Löschfrist seit ${tag(r.loesch_ab)} abgelaufen.`))] : []), auf, ...sperre, form);
}

// Fotos und Jagdscheine gelöschter Reviere aus dem Speicher nehmen; gibt zurück, wie viele übrig sind
async function dateienAufraeumen() {
  const offen = await api.aufrufen('loeschdateien_offen').catch(() => []);
  let rest = 0;
  for (const d of offen) {
    if (await api.dateiEntfernen(d.bucket, d.pfad)) await api.aufrufen('loeschdatei_erledigt', { p_bucket: d.bucket, p_pfad: d.pfad });
    else rest++;
  }
  return rest;
}

// Offene Einladungen zum Revieradmin (ohne SQL 57 nur ihre Zahl)
function offeneTeil(r) {
  if (!r.einladungen) return r.offen ? [el('p', { class: 'leer' }, `${r.offen} Einladung(en) noch offen`)] : [];
  if (!r.einladungen.length) return [];
  return [el('p', { class: 'leer' }, 'Offene Einladungen'), ...r.einladungen.map(e => {
    const abgelaufen = new Date(e.gueltig_bis) < new Date();
    const neu = el('button', { class: 'btn', type: 'button' }, 'Neuer Link');
    neu.addEventListener('click', async () => {
      try {
        const code = await api.aufrufen('admin_einladung_erneuern', { p_id: e.id });
        link = { code, name: e.name, revier: r.name, handy: '', admin: true }; melde('');
        await zeichne();
        inhalt.querySelector('.msg')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (f) { melde(f.message); }
    });
    const weg = el('button', { class: 'btn loeschen', type: 'button', title: 'Einladung löschen', 'aria-label': `Einladung für ${e.name} löschen` }, 'Löschen');
    weg.addEventListener('click', async () => {
      if (!await frage(`Die Einladung für ${e.name} löschen? Ihr Link gilt dann nicht mehr.`, 'Löschen')) return;
      try { await api.aufrufen('admin_einladung_loeschen', { p_id: e.id }); link = null; await zeichne(); } catch (f) { melde(f.message); }
    });
    return el('div', { class: 'gzeile' }, el('div', {}, el('b', {}, e.name),
      el('div', { class: 'leer' }, abgelaufen ? `Abgelaufen am ${tag(e.gueltig_bis)}` : `Gültig bis ${tag(e.gueltig_bis)}`)), neu, weg);
  })];
}

// Wer beim Einrichten Hilfe möchte (49 €)
function anfragenTeil(liste) {
  if (!liste.length) return [];
  return [el('h2', {}, 'Bitte um Einrichtung'), ...liste.map(a => {
    const fertig = el('button', { class: 'btn', type: 'button' }, 'Erledigt');
    fertig.addEventListener('click', async () => {
      try { await api.aufrufen('einrichtung_anfrage_erledigt', { p_id: a.id }); await zeichne(); } catch (e) { melde(e.message); }
    });
    return el('div', { class: 'gzeile' }, el('div', {}, el('b', {}, `${a.revier}: ${a.name}`),
      el('div', { class: 'leer' }, el('a', { href: `mailto:${a.email}` }, a.email), a.telefon ? ` · ${a.telefon}` : '')), fertig);
  })];
}

function schalterTeil(offen) {
  if (offen === null) return [];
  const h = el('input', { type: 'checkbox' });
  h.checked = !!offen;
  h.addEventListener('change', async () => {
    try { await api.aufrufen('selbstanmeldung_setzen', { p_an: h.checked }); melde(h.checked ? 'Die Selbst-Anmeldung ist offen.' : 'Die Selbst-Anmeldung ist geschlossen.'); }
    catch (e) { h.checked = !h.checked; melde(e.message); }
  });
  return [el('label', { class: 'haken' }, h, ' Selbst-Anmeldung offen (neue Reviere melden sich ohne Einladung an)')];
}

function details(r) {
  const knopf = el('button', { class: offen === r.id ? 'btn zux' : 'btn', type: 'button' }, offen === r.id ? '✕' : r.admins ? 'Weiteren Revier-Admin einladen' : 'Revier-Admin einladen');
  if (offen === r.id) knopf.setAttribute('aria-label', 'Abbrechen');
  knopf.addEventListener('click', () => { offen = offen === r.id ? null : r.id; zeichne(); });
  return el('div', { class: 'msg' }, el('b', {}, r.name),
    ...probeTeil(r),
    ...offeneTeil(r),
    ...(r.bestellt && r.bestellt_am ? [el('p', { class: 'leer' }, `Bestellt am ${tag(r.bestellt_am)}`)] : []),
    ...(r.speicher ? [el('p', { class: 'leer' }, `Fotos: ${abr.mb(r.speicher.bytes)} MB${r.speicher.erweiterungen ? `, Zusatzspeicher ${r.speicher.erweiterungen} × ${abr.ZUSATZ.mb} MB` : ''}`)] : []),
    frei(r), el('div', { class: 'acts' }, knopf), ...(offen === r.id ? [einladen(r)] : []), ...('loesch_ab' in r ? [loeschTeil(r)] : []));
}

function tabelle(reviere) {
  const rumpf = el('tbody', {}), kopf = el('tr', {});
  const fuellen = () => {
    const worte = suche.toLocaleLowerCase('de').split(/\s+/).filter(Boolean);
    const passt = r => { const text = [r.name, ...zellen(r), ...(r.einladungen || []).map(e => e.name)].join(' ').toLocaleLowerCase('de'); return worte.every(w => text.includes(w)); };
    const liste = reviere.filter(passt).sort(vergleich);
    rumpf.replaceChildren(...liste.map(r => {
      const name = el('button', { class: 'zeilenknopf', type: 'button', 'aria-expanded': String(auswahl === r.id) }, (probeOffen(r) || faellig(r) ? '⚠ ' : '') + r.name);
      const zeile = el('tr', auswahl === r.id ? { class: 'gewaehlt' } : {}, el('th', { scope: 'row' }, name), ...zellen(r).map(w => el('td', {}, String(w))));
      zeile.addEventListener('click', () => { auswahl = auswahl === r.id ? null : r.id; offen = null; zeichne(); });
      return zeile;
    }));
    if (!liste.length) rumpf.append(el('tr', {}, el('td', { colspan: SPALTEN.length }, 'Nichts gefunden.')));
    kopf.replaceChildren(...SPALTEN.map((t, i) => {
      const k = el('button', { class: 'zeilenknopf', type: 'button' }, t + (i === sortNach ? (sortAb ? ' ▼' : ' ▲') : ''));
      k.addEventListener('click', () => { sortAb = i === sortNach ? !sortAb : false; sortNach = i; fuellen(); });
      return el('th', i === sortNach ? { scope: 'col', 'aria-sort': sortAb ? 'descending' : 'ascending' } : { scope: 'col' }, k);
    }));
  };
  const feld = el('input', { type: 'search', class: 'rsuche', placeholder: 'Suchen …', 'aria-label': 'In allen Spalten suchen' });
  feld.value = suche;
  feld.addEventListener('input', () => { suche = feld.value; fuellen(); });
  fuellen();
  const blatt = el('div', { class: 'rtabelle' }, el('table', {}, el('thead', {}, kopf), rumpf));
  const r = reviere.find(x => x.id === auswahl);
  return [feld, blatt, ...(r ? [details(r)] : [])];
}

function frei(r) {
  if (!('kostenlos' in r)) return '';
  const box = el('input', { type: 'checkbox' });
  box.checked = r.kostenlos;
  box.addEventListener('change', async () => {
    try { await api.aufrufen('revier_kostenlos_setzen', { p_revier: r.id, p_an: box.checked }); melde('Gespeichert.'); }
    catch (e) { melde(e.message); }
    await zeichne();
  });
  return el('div', {}, el('label', { class: 'haken' }, box, ' Probeabo kostenlos (keine Rechnung)'),
    ...('zahlsperre' in r && !r.kostenlos ? [sperre(r)] : []),
    ...(r.hinweis_gelesen ? [el('p', { class: 'leer' }, 'Kostenhinweis gelesen: ' + r.hinweis_gelesen)] : []));
}

function sperre(r) {
  const box = el('input', { type: 'checkbox' });
  box.checked = r.zahlsperre;
  box.addEventListener('change', async () => {
    if (box.checked && !await frage(`Jagd, Kasse, UVV und Nachweise für „${r.name}“ wegen Zahlungsverzugs sperren?`, 'Sperren')) { box.checked = false; return; }
    try { await api.aufrufen('revier_sperren', { p_revier: r.id, p_an: box.checked }); melde('Gespeichert.'); } catch (e) { melde(e.message); }
    await zeichne();
  });
  return el('label', { class: 'haken' }, box, ' Gesperrt wegen Zahlungsverzugs');
}

// Geschrieben, aber noch nicht bezahlt
function zahlungsTeil(liste) {
  if (!liste || !liste.length) return '';
  const tag = t => new Date(t + 'T12:00:00').toLocaleDateString('de-DE'), heute = new Date().toLocaleDateString('sv-SE');
  const teil = el('div', {}, el('h2', {}, 'Offene Zahlungen'));
  for (const z of liste) {
    const da = el('button', { class: 'btn', type: 'button' }, 'Zahlung eingegangen');
    da.addEventListener('click', async () => {
      try { await api.aufrufen('zahlung_erhalten', { p_id: z.id }); melde('Gespeichert.'); } catch (e) { melde(e.message); }
      await zeichne();
    });
    teil.append(el('div', { class: 'msg' }, el('b', {}, `${z.revier} · ${abr.euro(z.cent)} €`),
      el('p', { class: z.faellig < heute ? 'fehler' : 'leer' }, `${z.rechnung_name || ''}, Rechnung vom ${tag(z.erstellt_am)}, ${z.faellig < heute ? 'überfällig seit' : 'fällig bis'} ${tag(z.faellig)}`),
      el('div', { class: 'acts' }, da)));
  }
  return teil;
}

// Offene Rechnungen: fällig zu Beginn eines Vertragsjahres oder als Differenz nach einem Paketwechsel
function abrechnungsTeil(liste) {
  const teil = el('div', {}, el('h2', {}, 'Offene Rechnungen'));
  if (!liste) { teil.append(el('p', { class: 'leer' }, 'Die Pakete sind noch nicht eingerichtet (SQL 35).')); return teil; }
  if (!liste.length) { teil.append(el('p', { class: 'leer' }, 'Zurzeit ist nichts in Rechnung zu stellen.')); return teil; }
  const tag = t => new Date(t + 'T12:00:00').toLocaleDateString('de-DE');
  for (const r of liste) {
    const fertig = el('button', { class: 'btn', type: 'button' }, 'Als berechnet abhaken');
    fertig.addEventListener('click', async () => {
      if (!await frage(`Rechnung über ${abr.euro(r.cent)} € an ${r.rechnung_name} als geschrieben abhaken?`, 'Abhaken')) return;
      try { await api.aufrufen('rechnung_buchen', { p_revier: r.revier_id, p_jahr_ab: r.jahr_ab }); melde('Gespeichert.'); }
      catch (e) { melde(e.message); }
      await zeichne();
    });
    teil.append(el('div', { class: 'msg' }, el('b', {}, r.revier),
      el('div', {}, `${abr.paket(r.paket).name} · ${tag(r.jahr_ab)} bis ${tag(r.jahr_bis)} · ${abr.euro(r.cent)} €${r.nachberechnung ? ' (Nachberechnung)' : ''}${r.speicher ? ` · inkl. Zusatzspeicher ${r.speicher} × ${abr.ZUSATZ.mb} MB` : ''}`),
      el('p', { class: 'leer' }, `${r.rechnung_name}, ${r.strasse}, ${r.plz} ${r.ort}, ${r.email}`), el('div', { class: 'acts' }, fertig)));
  }
  const csv = el('button', { class: 'btn pri', type: 'button' }, 'Rechnungsliste (CSV)');
  csv.addEventListener('click', () => abr.speichern(`HegePilot_Rechnungen_${new Date().toISOString().slice(0, 10)}.csv`, abr.rechnungsliste(liste)));
  teil.append(el('div', { class: 'acts' }, csv));
  return teil;
}

// Kündigungen: die ohne Anmeldung eingegangenen einem Revier zuordnen; Bestätigung per E-Mail vorbereitet
function kuendigungsTeil(liste, reviere) {
  if (!liste.length) return '';
  const zeit = t => new Date(t).toLocaleString('de-DE'), tag = t => new Date(t + 'T12:00:00').toLocaleDateString('de-DE');
  const tun = async (fn, p) => { try { await api.aufrufen(fn, p); melde('Gespeichert.'); } catch (e) { melde(e.message); } await zeichne(); };
  const teil = el('div', {}, el('h2', {}, 'Kündigungen'));
  for (const k of liste) {
    const karte = el('div', { class: 'msg' }, el('b', {}, `${k.revier} · ${k.name}`),
      el('p', { class: 'leer' }, `Eingegangen ${zeit(k.eingegangen_am)}, ${k.email}${k.art === 'ausserordentlich' ? ', außerordentlich' : ''}${k.grund ? ': ' + k.grund : ''}`),
      el('div', {}, k.gilt_zum ? `Gilt zum ${tag(k.gilt_zum)}${k.aufgehoben_am ? ' (durch neue Bestellung aufgehoben)' : ''}` : 'Noch nicht zugeordnet.'));
    const acts = el('div', { class: 'acts' });
    if (!k.gilt_zum) {
      const wahl = el('select', { 'aria-label': 'Revier' }, ...reviere.map(r => el('option', { value: r.id }, r.name)));
      const ja = el('button', { class: 'btn pri', type: 'button' }, 'Annehmen'), nein = el('button', { class: 'btn loeschen', type: 'button', title: 'Verwerfen' }, 'Verwerfen');
      ja.addEventListener('click', () => tun('kuendigung_annehmen', { p_id: k.id, p_revier: Number(wahl.value) }));
      nein.addEventListener('click', async () => { if (await frage('Diese Meldung löschen? Nur bei Unsinn oder Doppelungen.', 'Löschen')) tun('kuendigung_verwerfen', { p_id: k.id }); });
      acts.append(wahl, ja, nein);
    } else {
      const text = `Hallo ${k.name},\n\ndeine Kündigung von HegePilot für das Revier „${k.revier}“ ist am ${zeit(k.eingegangen_am)} eingegangen und gilt zum ${tag(k.gilt_zum)}.\n\nViele Grüße\nMichael Hammerer`;
      acts.append(el('a', { class: 'btn', href: `mailto:${k.email}?subject=${encodeURIComponent('Bestätigung deiner Kündigung')}&body=${encodeURIComponent(text)}` }, 'Bestätigung per E-Mail'));
    }
    karte.append(acts);
    teil.append(karte);
  }
  return teil;
}

// Von gelöschten Revieren bleiben nur Vertragsdaten; die Mülltonne wird erst nach der Frist aktiv
function geloeschtTeil(liste) {
  if (!liste.length) return [];
  const heute = new Date().toLocaleDateString('sv-SE');
  return [el('h2', {}, 'Gelöschte Reviere'), ...liste.map(g => {
    const reif = g.frist_bis < heute;
    const weg = el('button', { class: 'btn loeschen', type: 'button', title: 'Benutzerdaten löschen', 'aria-label': `Benutzerdaten von ${g.name} löschen` }, 'Löschen');
    weg.disabled = !reif;
    weg.addEventListener('click', async () => {
      if (!await frage(`Benutzerdaten zu „${g.name}“ und die Rechnungen endgültig löschen?`, 'Löschen')) return;
      try { await api.aufrufen('benutzerdaten_loeschen', { p_revier: g.revier_id }); melde('Vertragsdaten gelöscht.'); await zeichne(); }
      catch (e) { melde(e.message); }
    });
    return el('div', { class: 'gzeile' },
      el('div', {}, el('b', {}, (reif ? '⚠ ' : '') + g.name),
        el('div', {}, `Gelöscht am ${tag(g.geloescht_am)}. Nur noch Vertragsdaten gespeichert${g.personen ? ': ' + g.personen : ''}.`),
        el('div', { class: 'leer' }, reif ? `Aufbewahrungsfrist seit ${tag(g.frist_bis)} abgelaufen.` : `Aufbewahrung bis ${tag(g.frist_bis)}, danach löschbar.`)),
      weg);
  })];
}

async function zeichne() {
  const kuendigungen = await api.aufrufen('kuendigungen_liste').catch(() => []);
  const reviere = await api.aufrufen('reviere_uebersicht');
  const speicher = await api.aufrufen('speicher_uebersicht').catch(() => []);
  for (const r of reviere) r.speicher = speicher.find(x => x.revier_id === r.id) || null;
  const einladungen = await api.aufrufen('admin_einladungen').catch(() => null);
  for (const r of reviere) r.einladungen = einladungen && einladungen.filter(e => e.revier_id === r.id);
  const geloeschte = await api.aufrufen('geloeschte_liste').catch(() => []);
  const rechnungen = await api.aufrufen('rechnungen_offen').catch(() => null);
  const zahlungen = await api.aufrufen('zahlungen_offen').catch(() => null);
  const anmeldungOffen = await api.anonym('selbstanmeldung_offen').catch(() => null);
  const anfragen = await api.aufrufen('einrichtung_anfragen_liste').catch(() => []);
  const aufgaben = await api.abfragen('betreiber_aufgaben', 'select=*').catch(() => null);
  inhalt.replaceChildren();
  if (link) inhalt.append(linkKasten(el, link));
  inhalt.append(...anfragenTeil(anfragen));
  if (aufgaben) inhalt.append(...aufgabenTeil({ el, liste: aufgaben, melde, neuZeichnen: zeichne, offen: aufgabenOffen }));
  else inhalt.append(el('p', { class: 'leer' }, 'To-Dos und Ideenspeicher sind noch nicht eingerichtet (SQL 78).'));
  inhalt.append(...schalterTeil(anmeldungOffen));
  inhalt.append(...tabelle(reviere), ...geloeschtTeil(geloeschte));
  const name = el('input', { type: 'text', maxlength: 60, required: '', 'aria-label': 'Name des neuen Reviers', placeholder: 'z. B. GJR Musterdorf' });
  const form = el('form', { class: 'vzeile' }, name, el('button', { class: 'btn speichern', type: 'submit', title: 'Anlegen', 'aria-label': 'Revier anlegen' }, 'Anlegen'));
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    try { await api.aufrufen('revier_anlegen', { p_name: name.value.trim() }); melde('Revier angelegt. Jetzt den Admin einladen.'); await zeichne(); }
    catch (e) { melde(e.message); }
  });
  inhalt.append(el('h2', {}, 'Neues Revier'), form, abrechnungsTeil(rechnungen), zahlungsTeil(zahlungen), kuendigungsTeil(kuendigungen, reviere));
}

async function start() {
  if (!api.eingeloggt()) return melde('Bitte zuerst in der App anmelden, dann diese Seite neu laden.');
  try {
    const [ich] = await api.abfragen('benutzer', `id=eq.${api.meineId()}&select=ist_betreiber`);
    if (!ich || !ich.ist_betreiber) return melde('Diese Seite ist nur für den Betreiber von HegePilot.');
    await zeichne();
  } catch (e) { melde(e.message); }
}
start();
