# Casa Offgrid - Tool Vizualizare

Tool web pentru planificarea proiectelor la o casa offgrid: incarcare schite/poze de pe teren, masuratori calibrate, overlay obiecte (panouri, rezervor, foraj, etc.) si un asistent AI (Claude) care joaca rol de arhitect personal.

## Functii

- **Upload imagini** (schite arhitecturale, poze de pe teren) cu zoom / pan
- **Calibrare scara** (deseneaza un segment de lungime cunoscuta -> toate masuratorile devin in metri)
- **Masuratori** linie + dreptunghi/cerc cu dimensiuni reale
- **Proiecte multiple** cu nume, status, note - persistente in browser
- **Export PNG si PDF** cu adnotari si legenda
- **Asistent AI Claude** ca arhitect personal:
  - chat liber despre proiectul activ (cu context)
  - `Checklist` - genereaza pasii de urmat
  - `Analizeaza imaginea` - vision pe schita ta
  - `Estimeaza costuri` - in RON, pe baza shape-urilor calibrate
  - `Cauta materiale` - recomandari cu magazine din Romania

## Cum se ruleaza

Web app static, fara backend. Doua optiuni:

```bash
# direct (pentru chat AI fara vision e suficient)
xdg-open offgrid/index.html

# sau cu un server static (recomandat, pentru analiza vizuala)
cd offgrid && python -m http.server 8000
# apoi deschide http://localhost:8000
```

Hostabil pe GitHub Pages la `https://andreislu991.github.io/offgrid/`.

## Setarea cheii API Claude

Pentru asistentul AI ai nevoie de o cheie Anthropic API:

1. Obtine o cheie de la https://console.anthropic.com/
2. In tool, click pe **Setari AI** in toolbar-ul de sus
3. Lipeste cheia (`sk-ant-...`)
4. Alege modelul (default: `claude-opus-4-6` pentru calitate maxima)
5. Click **Test conexiune** -> trebuie sa primesti "OK"
6. **Salveaza**

### Securitate

- Cheia API se salveaza **doar in browserul tau** (`localStorage`).
- Apelurile pleaca **direct** din browser catre `api.anthropic.com`, fara vreun proxy intermediar.
- **Nu folosi tool-ul pe device-uri partajate** - oricine cu acces la browserul tau poate vedea cheia.
- Cu prompt caching activ, costul conversatiilor lungi pe acelasi proiect e redus semnificativ.

## Date locale

- **Imaginile** se salveaza in IndexedDB (suporta MB-uri).
- **Proiectele**, notele, shape-urile, calibrarea, istoricul chat-ului - in `localStorage` sub cheile `offgrid.projects`, `offgrid.settings`, `offgrid.chat.<projectId>`.
- Daca golesti datele browserului, **pierzi tot**. Foloseste exportul PDF/PNG ca backup periodic.

## Structura cod

```
offgrid/
  index.html
  css/app.css
  js/
    app.js        - bootstrap + glue
    storage.js    - IndexedDB (imagini) + localStorage (metadata, setari, chat)
    canvas.js     - render canvas, pan/zoom, hit testing
    tools.js      - controller unelte (select, pan, calibrare, masuratoare, rect, circle, text)
    projects.js   - CRUD proiecte + serializare context pentru AI
    export.js     - export PNG (canvas.toBlob) + PDF (jsPDF)
    ai.js         - client Anthropic API (chat, checklist, vision, costuri, search)
    ai-ui.js      - panel chat + actiuni rapide
```

Zero npm install, zero build step, doar 2 librarii de la CDN: `jsPDF` (export PDF) si `marked` (randare markdown).
