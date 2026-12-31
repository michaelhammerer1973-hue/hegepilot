// „Info“ im Menü: die wichtigsten Funktionen je Bereich in wenigen Zeilen.
import { SCHRITTE } from './installieren.js';
const BEREICHE = [
  // Nur für alle, die ein Revier einrichten (Revieradmin und Admin Revierbogen)
  ['start', 'Erste Schritte: Revier einrichten', [
    ['Vorab', 'Hast du dein Revier selbst angelegt, führt dich die Karte „Einrichtung 1/4“ durch die ersten Schritte. Sonst oben rechts im Benutzermenü „Revieradmin“ einschalten.'],
    ['1. Revier', '„Revier verwalten“ → „Revier“: die Grenze einzeichnen. Wer Jagd und Kasse trennt, teilt es in Revierbögen auf; alle Bögen zusammen sind das Gesamtrevier. Flächen, Jagdeinrichtungen und Abschüsse gehen nach ihrer Lage in den Bogen, sobald die Grenzen gezeichnet sind; Mitglieder dem neuen Bogen unter „Mitglieder“ zuteilen. Bogengrenzen dürfen sich nicht überlappen. Wer in mehreren Bögen ist, sieht sie alle gleichzeitig.'],
    ['2. Grenzen', 'Beim Bogen „Gemarkung“ antippen: amtliche Grenze als Vorschlag wählen, „Übernehmen“, Ecken anpassen. Oder selbst einzeichnen bzw. eine KML-Datei laden. Gespeichert wird erst am Ende.'],
    ['3. Suchteams', 'Ebenfalls unter „Revier“: den Stift antippen und die Drohnenteams mit Farbe anlegen.'],
    ['4. Ansitz und Sonstiges', '„Revier verwalten“ → „Einrichtungen“ → „＋ Neue Einrichtung“: Platz auf der Karte antippen, dann Art wählen, Namen vergeben und speichern. Dort auch eigene Arten (Ansitz oder Sonstiges). Ändern, versetzen oder löschen: Einrichtung antippen, dann ✎.'],
    ['5. Flächen', 'Kitzsuche → unteres Fenster → Reiter „Flächen“: in Bayern die iBALIS-Datei je Landwirt importieren oder Fläche einzeichnen. Im nächsten Jahr einfach neu importieren und denselben Landwirt wählen: Weggefallene iBALIS-Flächen werden ausgeblendet, gezeichnete bleiben (bei Überschneidung weist die App darauf hin).'],
    ['6. Mitglieder', '„Revier verwalten“ → „Mitglieder“ → „＋ Neues Mitglied einladen“: Name, Revier und Rolle wählen (Jäger, Planer, Team-Mitglied), Link per WhatsApp oder anderem Messenger schicken.'],
    ['7. Landwirte', '„Revier verwalten“ → „Landwirte“: Handynummer eintragen, auf Wunsch eigenen Zugang einladen.'],
    ['8. Pflichtfelder', 'Unter „Revier verwalten → Pflichtfelder“ festlegen, für welches Wild beim Abschuss Alter, Gewicht oder Foto nötig sind: je Wildart oder, nach dem Aufklappen, je Klasse (Admin Revierbogen).'],
  ]],
  ['kitz', 'Kitzsuche', [
    ['(P)', 'Hinter dem Namen: Drohnenpilot.'],
    ['Drei Bereiche', 'Unten „Mahd“ (einplanen, Landwirt suchen, Übersicht), „Teams“ (anmelden, Uhrzeit, Einladen) und „Flächen“ (sperren, lösen, übertragen, einzeichnen; Planer und Admins). Helfer dürfen unter „Mahd“ und „Teams“ dasselbe wie Planer.'],
    ['Mähtag', 'Oben links auf der Karte das Datum antippen, dann die Fläche antippen und einplanen.'],
    ['Landwirt', 'Über die Suche wählen: seine Flächen werden pink, ein Tipp plant sie ein.'],
    ['Team-Anmeldung', 'Je Mähtag unter „Teams“ das Team antippen und „Bin am Start!“ anhaken. Der Planer legt Uhrzeit und Treffpunkt fest und lädt per Messenger ein (WhatsApp oder jeder andere). Die Nadel „T“ auf der Karte antippen: Uhrzeit, wer dabei ist und Navigieren. Dort lässt sich der Treffpunkt auch per WhatsApp an Helfer ohne App senden.'],
    ['Suche', 'Team übernimmt (ab zwei Drohnenteams), „abgesucht“ (Haken) oder Kitzfund (rotes K).'],
    ['Kitz-Statistik', 'Ein Blitz mit Prozentzahl auf einer geplanten Fläche, bis sie abgesucht ist: Bei früheren Absuchen im Umkreis von 300 m wurde in über 30 % der Fälle ein Kitz gefunden (schon ab der ersten Absuche, mit jeder Saison genauer). Kein Blitz heißt nicht, dass dort kein Kitz liegt: jede Fläche absuchen.'],
    ['Kitzbox', 'Standort speichern. Nach dem Freilassen das Schloss antippen, das Zeichen wird grün. Unter „Mahd“ stehen alle Boxen des Tages. Dort stellt der Planer ein, nach wie vielen Stunden (1 bis 5) bei belegter Box eine Benachrichtigung kommt.'],
    ['Flugkarte', 'Nur für Drohnenpiloten (P): das Flugzeug rechts auf der Karte unter der Legende öffnet die amtliche Drohnenkarte (dipul), an der angetippten Fläche, sonst in der Kartenmitte.'],
    ['Gemäht', 'Fläche antippen → „Gemäht“ (etwa nach dem Anruf des Landwirts; er kann es in seiner Ansicht auch selbst antippen). Steht dort noch eine belegte Kitzbox, bekommen Planer und Suchteam Bescheid („Kitze freilassen“), sonst keine Nachricht. Die Fläche ist dann strohfarben mit Doppelhaken.'],
    ['Mahd gemeldet', 'Meldet ein Landwirt in seiner Ansicht einen Mähtag, bekommen die Planer des Revierbogens eine Benachrichtigung (Glocke im Benutzermenü einschalten).'],
    ['Nachweis', 'Benutzermenü → Statistik → „Einsatznachweis“ (Admin Revierbogen, Revieradmin): je Tag und Landwirt ansehen, drucken, weiterschicken.'],
    ['Dank', 'Ab dem 1. Juli: wie viele Kitze in deinem Revierbogen gerettet wurden. „Gelesen“ blendet die Meldung aus.'],
    ['Landwirt benachrichtigen', 'Nachricht und Flächenkarte: am Handy unter „Nachrichten“, sonst unter der Karte.'],
    ['Drohne', 'Symbol mit dem Pfeil oben rechts auf der Karte: Flächen als KML-Dateien (Admin Revierbogen).'],
  ]],
  ['jagd', 'Jagd', [
    ['Arbeitseinsätze', 'Menü → „Reviermanagement“: ausschreiben (Planer), per Messenger einladen, mit „Bin am Start“ zusagen. In der Statistik stehen für Admins die Teilnahme je Person und die Ansitze je Einrichtung. In der To-do-Liste sammelt jeder, was zu tun ist; antippen ändert oder ergänzt den Text (Verfasser und Planer); der Planer nimmt Aufgaben in einen Einsatz. Die Statistik zählt alles im Jagdjahr (1.4. bis 31.3.). Admins sehen beim Antippen eines Sitzes die Erfolgsquote in Grün (ab 5 Ansitzen). Nach links wischen löscht (Planer).'],
    ['Benachrichtigungen', 'Mit der Glocke im Benutzermenü je Gerät ein- und ausschalten (iPhone: nur in der installierten App). Planer senden mit 🔔. Ein grünes Häkchen zeigt, dass schon eingeladen wurde.'],
    ['Karte', 'Grüne Nadel mit Hochsitz = Ansitz (rot belegt, orange von dir, grau gesperrt), brauner Kreis = Sonstiges.'],
    ['Rotfilter', 'Färbt die Jagd von Sonnenuntergang bis Sonnenaufgang rot. Mit dem Mond-Knopf rechts auf der Karte jederzeit aus- und einschalten.'],
    ['Mobile Einrichtung', 'An den kleinen Pfeilen an der Nadel zu erkennen. Jeder mit Jagd-Rolle im Bogen kann sie versetzen: antippen, dann „Versetzen“ (Planer und Admins: ✎ → „Versetzen“), neuen Platz antippen und mit ✓ übernehmen.'],
    ['Jagdgäste', 'Admin Revierbogen und Revieradmin laden unter „Revier verwalten → Mitglieder“ Gäste ein: Name, Handynummer, Dauer. Der Link gilt nur auf dem ersten Gerät. Der Gast sieht nur die Hochsitze, belegt sie, meldet Abschüsse und liest die Jagdzeiten. Bezahlte Reviere haben 14 Gasttage je Bogen und Jagdjahr; kostenlose Reviere und die Probezeit sind unbegrenzt.'],
    ['Blick vom Sitz', 'Sitz antippen, dann das Auge: Das Luftbild mit Entfernungsringen lässt sich mit zwei Fingern so drehen, wie du dort sitzt. Die Richtung merkt sich dein Gerät.'],
    ['Ansitzplanung', 'Der runde Knopf mit Hochsitz und Wind unten auf der Karte: Ein Tipp, und du siehst an jedem Sitz, wohin deine Witterung heute zieht: bis 12 Uhr für morgens, danach für abends (jeweils zum Sonnenauf- bzw. -untergang). Darüber wählst du abends bzw. morgen früh. Ein Tipp auf die Karte blendet es wieder aus.'],
    ['Entfernungsringe und Zugfahne', 'Hast du heute einen Sitz belegt, zeigt die Karte Ringe mit 50 bis 200 m und in Rot, wohin deine Witterung laut Wettervorhersage zieht: morgens von 0 bis 12 Uhr, abends von 12 bis 24 Uhr. Bitte nah heranzoomen.'],
    ['Antippen', 'Morgens oder abends belegen, Abschuss melden, Beobachtung notieren.'],
    ['Beobachtungen', 'Unter „Meine“: Überschrift antippen sortiert, nach links wischen löscht.'],
    ['Wind', 'Oben links. Antippen zeigt die nächsten Stunden. Vorhersage, vor Ort prüfen.'],
    ['Regenradar', 'Der Knopf mit der Regenwolke rechts auf der Jagdkarte: 1 Stunde zurück bis 2 Stunden voraus, mit dem Regler oder ▶ (Deutscher Wetterdienst). Nur mit Netz. Ein zweiter Tipp blendet es aus.'],
    ['Entfernung messen', 'Meterstab-Knopf auf der Jagdkarte: Startpunkt und Endpunkt antippen (ein Hochsitz zählt mit seinem Standort), die Strecke steht unten. Ein weiterer Tipp beginnt neu, der Knopf beendet die Messung.'],
    ['Jagduhr', 'Die runde Uhr oben in der Mitte, darunter Beginn und Ende des Büchsenlichts. Zeiger für jetzt, Mond mit Helligkeit in Prozent, außen wann er schwach, mittel oder am hellsten leuchtet (ohne Wolken). Antippen zeigt Büchsenlicht (Zielzeichen, Richtwert), Sonnen- und Mondzeiten; ein zweiter Tipp öffnet die große Uhr mit „Heute frei“.'],
    ['Knöpfe', 'Unten links die Kartenart, unten rechts anlegen und bearbeiten (Planer).'],
    ['Abschuss melden', 'Wildart antippen oder eintippen (die häufigsten stehen oben), dann die Klasse wie in der Streckenliste. Beim Rehbock ist das Alter Pflicht. Bei Hase, Fuchs, Ente und Co. genügt die Anzahl.'],
    ['Fallwild', 'Oben rechts auf der Jagdkarte, unter der Legende, der Knopf mit der Fährte und dem Kreuz: Ursache antippen, Fundort auf der Karte ist freiwillig. Fallwild zählt in der Strecke gesondert.'],
    ['Strecke als Datei', 'Unter „Strecke“ (Admin Revierbogen, Revieradmin): „Excel“ lädt die Liste samt Summen, „PDF“ öffnet die Druckansicht („Als PDF speichern“). Es gilt der gewählte Zeitraum.'],
    ['Abschussplan', 'Unter „Strecke“ (Admin Revierbogen, Revieradmin): Soll je Wildart oder Klasse für 1 bis 5 Jagdjahre eintragen, meist 3. Die App zeigt den Stand im laufenden Jagdjahr (Soll geteilt durch die Jahre) und gesamt. Ob Fallwild mitzählt, ist wählbar.'],
    ['Abschuss ändern', 'Unter „Meine“ mit ✎ eine Änderung beantragen oder die Meldung nach links wischen (Streichung beantragen); der Admin Revierbogen entscheidet.'],
    ['Fotospeicher', 'Je Revier sind 500 MB für Fotos dabei. Den Stand sieht der Revieradmin unter „Revier verwalten → Abrechnung“; wird es eng, kann er dort alte Abschussfotos je Jagdjahr herunterladen und löschen oder um 500 MB erweitern (5 € im Jahr).'],
    ['Jagdschein', 'Benutzer-Symbol → „Jagdschein“: Deckblatt, Blatt mit Foto und (falls vorhanden) Verlängerungsblatt fotografieren, „gültig bis“ angeben. Jeder mit Jagd-Rolle; vier Wochen vor Ablauf kommt eine Erinnerung. Ohne gültigen Jagdschein kein Begehungsschein. Der Admin Revierbogen erfährt in der App von neuen Jagdscheinen (bei unentgeltlichen Begehungsscheinen).'],
    ['Begehungsschein', 'Im Original mitführen. Der Admin Revierbogen trägt unter „Revier verwalten → Mitglieder“ ein, bis wann er gilt. Vier Wochen vor Ablauf kommt eine Erinnerung.'],
  ]],
  ['meldungen', 'Chat', [
    ['Schreiben', 'Menü → „Chat“: an den eigenen Revierbogen; der Schalter „Ganzes Revier“ schickt sie an alle. Auf Wunsch mit Ort auf der Karte.'],
    ['Sichtbar', '30 Tage lang. Löschen kann sie der Verfasser oder der Admin Revierbogen.'],
  ]],
  ['jagdzeiten', 'Jagdzeiten', [
    ['Farben', 'Grün frei, grau Schonzeit, gelb Sonderregel.'],
    ['Meldung', 'Beim Öffnen der App: eine Woche vor bis eine Woche nach Beginn und Ende einer Jagdzeit. „Gelesen“ blendet sie bis zum nächsten Jahr aus.'],
    ['Favoriten', 'Mit dem Stern nach oben holen.'],
    ['Wichtig', 'Alle Angaben ohne Gewähr. Vor der Jagd selbst prüfen.'],
  ]],
  ['kasse', 'Kasse', [
    ['Erfassen', 'Einnahmen und Ausgaben für deinen Revierbogen.'],
    ['Sehen', 'Ausgaben alle im Bogen, Einnahmen nur du und der Admin Revierbogen.'],
    ['Ändern', 'Per Antrag, der Admin Revierbogen bestätigt.'],
  ]],
  ['uvv', 'UVV', [
    ['Prüfen', 'Jede Ansitzeinrichtung einzeln: Geprüft, Mangel oder Sperren (Revieradmin und Admin Revierbogen).'],
    ['Fällig', 'Die erste Prüfung nach 3 Monaten, danach jährlich.'],
    ['Gesperrt', 'Lässt sich nicht belegen.'],
  ]],
];

// Häufige Fragen: je Gruppe nur für die, die es betrifft; jede Frage klappt einzeln auf
const FRAGEN = [
  [s => s.start || s.kitz, 'Flächen und iBALIS-Import', [
    ['Wie kommen die Flächen in die App?', 'In Bayern als iBALIS-Export des Betriebs (ZIP-Datei): Kitzsuche → „Flächen“ → „iBALIS-Datei importieren“, dann den Landwirt wählen. Oder die Fläche selbst einzeichnen. In Baden-Württemberg wird bisher eingezeichnet. Importieren dürfen Revieradmin und Admin Revierbogen (nur für den eigenen Bogen).'],
    ['Was wird aus der Datei gespeichert?', 'Je Feldstück die Kennung (FID), Nummer, Name, Größe und Umriss. Die Datei selbst wird nicht hochgeladen. Flächen außerhalb aller Revierbögen werden weggelassen; maßgeblich ist die Mitte der Fläche.'],
    ['Nächstes Jahr haben sich Flächen geändert. Muss ich den Landwirt löschen?', 'Nein. Einfach die neue Datei importieren und denselben Landwirt wählen, nicht „Neuer Landwirt“. Vorhandene Flächen werden aktualisiert (eine Sperre bleibt), neue angelegt.'],
    ['Was passiert mit Flächen, die nicht mehr in der Datei sind?', 'Sie verschwinden von der Karte, werden aber nicht gelöscht: Frühere Einsätze bleiben in der Statistik. Die Datei muss deshalb alle Flächen des Betriebs enthalten. Kommt eine Fläche später wieder, ist sie wieder da.'],
    ['Was passiert mit selbst eingezeichneten Flächen?', 'Sie bleiben beim Import unverändert. Liegt eine zu mindestens 30 % auf einer importierten, weist die App nach dem Import darauf hin und du kannst die gezeichnete mit der Mülltonne entfernen. Nutzt der Landwirt sie nicht mehr: Fläche antippen → „Flächen“ → „Fläche entfernen“.'],
    ['Eine Fläche hat den Bewirtschafter gewechselt.', 'Der Import des neuen Betriebs übernimmt sie von selbst. Von Hand: Fläche antippen → „Flächen“ → übertragen, oder unter „Revier verwalten → Landwirte“. „Fläche lösen“ trennt sie nur vom bisherigen.'],
    ['Was passiert, wenn ich einen Landwirt lösche?', 'Seine Flächen werden mit ihm aus dem Revier entfernt, Zugang und offene Einladungen verfallen. Frühere Einsätze bleiben in der Statistik. Flächen, die bleiben sollen, vorher übertragen.'],
  ]],
  [s => s.start, 'Daten und Zeitraum', [
    ['Für welchen Zeitraum zählt die Statistik?', 'Für das Jagdjahr, 1. April bis 31. März: Kitzsuche, Strecke, Ansitze und Teilnahme. Von Januar bis März öffnet sie mit dem laufenden Jagdjahr.'],
    ['Wie komme ich an die Daten meines Reviers?', 'Der Revieradmin lädt unter „Revier verwalten → Abrechnung“ die Revierdaten als ZIP herunter (ohne Fotos). Abschussfotos gibt es dort je Jagdjahr gesondert.'],
  ]],
];

export function zeigeInfo(el, sichtbar, aktuell) {
  const dlg = el('dialog', { class: 'feedback infofenster', 'aria-label': 'Info' });
  dlg.addEventListener('close', () => dlg.remove());
  const zu = el('button', { type: 'button', class: 'btn zux', 'aria-label': 'Schließen' }, '✕');
  zu.addEventListener('click', () => dlg.close());
  dlg.append(el('div', { class: 'windkopf' }, el('h3', {}, 'So geht’s'), zu));
  dlg.append(el('details', {}, el('summary', {}, 'Als App installieren'), el('dl', {}, ...SCHRITTE.flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)]))));
  for (const [schluessel, titel, punkte] of BEREICHE) {
    if (!sichtbar[schluessel]) continue;
    const d = el('details', {}, el('summary', {}, titel), el('dl', {}, ...punkte.flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)])));
    dlg.append(d);
  }
  const gruppen = FRAGEN.filter(([fuer]) => fuer(sichtbar));
  if (gruppen.length) dlg.append(el('details', { class: 'fragen' }, el('summary', {}, 'FAQ'),
    ...gruppen.flatMap(([, titel, liste]) => [el('h4', {}, titel),
      ...liste.map(([frageText, antwort]) => el('details', {}, el('summary', {}, frageText), el('p', {}, antwort)))])));
  dlg.append(el('details', {}, el('summary', {}, 'Sonstiges'), el('dl', {},
    el('dt', {}, 'Ohne Netz'), el('dd', {}, 'Ohne Netz zeigt die App den zuletzt geladenen Stand. Übernehmen, Abgesucht, Kitzfund, Kitzbox sowie neue Abschuss- und Fallwildmeldungen werden gemerkt und später übertragen („wartet auf Übertragung“); alles andere braucht Netz. Einen Hochsitz belegen geht nur mit Netz.'),
    el('dt', {}, 'Fragen und Wünsche'), el('dd', {}, 'Benutzer-Symbol → „Feedback geben“.'))));
  document.body.append(dlg);
  dlg.showModal();
}
