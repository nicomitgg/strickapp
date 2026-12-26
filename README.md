# Strickapp

Eine Web-App für Handy und PC mit diesen Helfern:

- **Umrechnen:** Anleitung als Text oder PDF einfügen, eigene Maschenprobe und Größe wählen, unsichere Stellen prüfen, fertige Anleitung als PDF herunterladen.
- **Von Drops übernehmen:** am PC per Lesezeichen „An Strickapp senden“, auf Android über Teilen, auf dem iPhone über die Zwischenablage. Die App ruft die Drops-Seite nicht selbst ab, denn dort sind automatische Zugriffe gesperrt.
- **Muster:** Herz, Stern, Norwegerstern, Schneeflocke, Tanne, Karo, ein eigenes Bild oder eine eigene Zeichnung. Ergebnis sind Strickschrift und ausgeschriebene Anleitung, mehrfarbig oder rechts-links, auch als PDF.
- **Zähler:** Projekte mit mehreren Zählern, Zielzahl, Notizen und Markierung der aktuellen Musterreihe.

Alles bleibt auf dem Gerät. Zwischen Handy und PC wird nichts automatisch abgeglichen; dafür gibt es unter „Zähler“ eine Sicherungsdatei zum Herunterladen und Einlesen.

## Was die App nicht kann

- Diagramme und eingescannte PDF-Seiten lesen
- Zahlen in Worten umrechnen („zwei Maschen“)
- Raglan, Passen und Muster ohne Nachprüfen umrechnen; dafür zeigt sie Hinweise

## Veröffentlichen

1. Den Branch in `main` übernehmen.
2. Auf GitHub unter **Settings → Pages → Source** „GitHub Actions“ auswählen.
3. Unter **Actions** den Lauf „App veröffentlichen“ starten oder neu starten. Danach steht dort die Adresse.

Auf dem Handy die Adresse öffnen und im Browsermenü „Zum Startbildschirm hinzufügen“ wählen. Danach läuft die App auch offline.

## Entwicklung

```
npm install
npm run dev      # Entwicklungsserver
npm test         # Tests
npm run build    # Typprüfung und fertige App in dist/
```

Die Rechenlogik liegt in `src/core`, unabhängig von der Oberfläche.
