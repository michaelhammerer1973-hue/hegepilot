// „Info“ im Menü: die wichtigsten Funktionen je Bereich in wenigen Zeilen.
const BEREICHE = [
  ['kitz', 'Kitzsuche', [
    ['Mähtag', 'Oben das Datum wählen, dann die Fläche antippen und einplanen.'],
    ['Landwirt', 'Über die Suche wählen: seine Flächen werden pink, ein Tipp plant sie ein.'],
    ['Team-Anmeldung', 'Je Mähtag im unteren Fenster „Ich bin dabei“. Der Planer legt Uhrzeit und Treffpunkt fest und lädt per WhatsApp ein.'],
    ['Suche', 'Team übernimmt, „abgesucht“ (schraffiert) oder Kitzfund (rotes K).'],
    ['Kitzbox', 'Standort speichern. Nach dem Freilassen das Schloss antippen, der Stecknadelkopf wird grün.'],
    ['Landwirt benachrichtigen', 'Nachricht und Flächenkarte: am Handy unter „Nachrichten“, sonst unter der Karte.'],
    ['Drohne', 'Symbol mit dem Pfeil oben rechts auf der Karte: Flächen als KML-Dateien (Admin Revierbogen).'],
  ]],
  ['jagd', 'Jagd', [
    ['Karte', 'Grüne Nadel mit Hochsitz = Ansitz (rot belegt, orange von dir, grau gesperrt), brauner Kreis = Sonstiges.'],
    ['Antippen', 'Morgen oder Abend belegen, Abschuss melden, Beobachtung notieren.'],
    ['Wind', 'Oben links. Antippen zeigt die nächsten Stunden. Vorhersage, vor Ort prüfen.'],
    ['Jagduhr', 'Knopf über der Karte: Sonne, Mond, Nachtzeit, „Heute frei“.'],
    ['Knöpfe', 'Unten links die Kartenart, unten rechts anlegen und bearbeiten (Planer).'],
    ['Abschuss ändern', 'Unter „Meine“ eine Änderung beantragen, der Planer entscheidet.'],
  ]],
  ['jagdzeiten', 'Jagdzeiten', [
    ['Farben', 'Grün frei, grau Schonzeit, gelb Sonderregel.'],
    ['Favoriten', 'Mit dem Stern nach oben holen.'],
    ['Wichtig', 'Alle Angaben ohne Gewähr. Vor der Jagd selbst prüfen.'],
  ]],
  ['kasse', 'Kasse', [
    ['Erfassen', 'Einnahmen und Ausgaben für deinen Revierbogen.'],
    ['Sehen', 'Ausgaben alle im Bogen, Einnahmen nur du und der Admin Revierbogen.'],
    ['Ändern', 'Per Antrag, der Admin Revierbogen bestätigt.'],
  ]],
  ['uvv', 'UVV', [
    ['Prüfen', 'Jede Ansitzeinrichtung einzeln: Geprüft, Mangel oder Sperren (Admin Revierbogen).'],
    ['Fällig', 'Die erste Prüfung nach 3 Monaten, danach jährlich.'],
    ['Gesperrt', 'Lässt sich nicht belegen.'],
  ]],
];

export function zeigeInfo(el, sichtbar, aktuell) {
  const dlg = el('dialog', { class: 'feedback infofenster', 'aria-label': 'Info' });
  dlg.addEventListener('close', () => dlg.remove());
  const zu = el('button', { type: 'button', class: 'btn klein icon', 'aria-label': 'Schließen' }, '✕');
  zu.addEventListener('click', () => dlg.close());
  dlg.append(el('div', { class: 'windkopf' }, el('h3', {}, 'So geht’s'), zu));
  for (const [schluessel, titel, punkte] of BEREICHE) {
    if (!sichtbar[schluessel]) continue;
    const d = el('details', {}, el('summary', {}, titel), el('dl', {}, ...punkte.flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)])));
    d.open = schluessel === aktuell;
    dlg.append(d);
  }
  dlg.append(el('p', { class: 'leer' }, 'Ohne Netz zeigt die App den zuletzt geladenen Stand, ändern geht dann nicht. Fragen und Wünsche: Benutzer-Symbol → „Feedback geben“.'));
  document.body.append(dlg);
  dlg.showModal();
}
