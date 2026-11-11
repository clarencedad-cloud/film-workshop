# Film-Workshop

Begleiter für den Workshop über KI-Film. Claude führt Regie und schlägt Fragen und Prompts vor, das Publikum stimmt per Handy ab.

- `/` ist die Handy-Seite. Die Teilnehmenden kommen über den QR-Code dorthin.
- `/regie` ist die Ansicht für den Beamer. Sie ist mit einer PIN geschützt.

## Lokal starten

```
npm install
npm start
```

Vorher `.env.example` nach `.env` kopieren und ausfüllen. Die App läuft dann auf `http://localhost:3350`.

## SiteGround

Die App läuft als eigenes Node.js-Projekt, so wie der Latein-Trainer.

1. Auf `login.siteground.com` unter Websites → NODE.JS-PROJEKTE ein neues Projekt anlegen und mit dem GitHub-Repository verbinden (Branch `main`).
2. Build-Befehl: `npm install`. Startbefehl: `npm start`.
3. In den Site Tools des Projekts unter Node.js → Bereitstellungsoptionen diese Umgebungsvariablen eintragen:
   - `REGIE_PIN`: frei gewählte PIN für die Regie-Ansicht
   - `ANTHROPIC_API_KEY`: Schlüssel für Claude
   - `ANTHROPIC_WORKSPACE_ID`: nur, wenn der Schlüssel keinem festen Workspace gehört
   - `PUBLIC_URL`: die Adresse des Projekts, zum Beispiel `https://beispiel.sg-host.com`. Sie steht dann im QR-Code.

Den Port gibt SiteGround über `PORT` vor. Eine `.env`-Datei gibt es auf dem Server nicht.

## Daten

Der Stand des Films liegt in `data/session.json`. Der Ordner muss beschreibbar sein. Geht er bei einer neuen Bereitstellung verloren, beginnt die App mit einem leeren Film. Während des Workshops deshalb nichts Neues ausliefern.
