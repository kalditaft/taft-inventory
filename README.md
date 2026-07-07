# ☕ CaféStock — Coffee Shop Inventory

A fast, offline-first inventory system for a coffee shop, rebuilt from the paper
"Barista Inventory" clipboard sheets. 100% static — runs free on GitHub Pages,
no backend, no accounts, no paid services.

## How it maps to the paper sheets

| Paper workflow | CaféStock |
|---|---|
| BEG copied by hand from yesterday's ENDING | **Auto-carried** when you start a count |
| IN / OUT / SPOIL / ENDING columns | Same four inputs per item on the **Count** page |
| MISSING = BEG + IN − OUT − SPOIL − END | **Auto-computed live**, flagged red |
| OUT often left blank | Leave OUT blank → **usage is derived** from the ending count |
| RECEIVER signature + OPENING/CLOSING names | Tap-to-select **employee**; every change logged under their name |
| Two clipboards (Barista / Kitchen) | **Station tabs** on the Count page |

Daily routine for staff:
1. Tap your name (top-left chip).
2. Open **Count** → *Start count* (BEG fills itself).
3. Walk the shelves, type IN / SPOIL / END (and OUT if you track it).
4. Tap **Close the day** — stock updates, history is logged, tomorrow's BEG is ready.

## Features

- **Dashboard** — inventory value, low/out-of-stock alerts, 7-day usage chart, most-used items, value by category, stale-item warnings
- **Daily Count** — the digital version of the paper sheet (see above)
- **Items** — instant search, category / low / out filters, ±1 quick buttons, photos, cost, supplier, min-stock alerts, full action menu (delivery, usage, waste, spoiled, damaged, returned, transfer, adjust)
- **History** — every change logged with date, time, employee, quantity, reason
- **Reports** — any date range; opening / in / out / spoil / missing / current / value per item; download as CSV, Excel, or Print→PDF
- **Backups** — automatic rolling snapshots + one-click JSON/CSV/Excel export + import/restore
- **Google Sheets sync** — push/pull your entire database to a Google Sheet (see below)
- **Offline-first PWA** — installable on phones/tablets, works with no internet
- **Dark mode**, large touch targets, mobile / tablet / desktop layouts

## Run it locally

No build step. Either just open `index.html` in a browser, or serve the folder:

```bash
cd coffee-shop-inventory
python3 -m http.server 8080
# open http://localhost:8080
```

(Serving over http enables the service worker / offline mode.)

## Deploy to GitHub Pages (free hosting)

1. Create a new repository on GitHub (e.g. `cafestock`), **Public**.
2. Upload everything in this folder (or push with git):
   ```bash
   cd coffee-shop-inventory
   git init && git add -A && git commit -m "CaféStock"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/cafestock.git
   git push -u origin main
   ```
3. On GitHub: **Settings → Pages → Source: Deploy from a branch → Branch: `main` / root → Save**.
4. Wait ~1 minute. Your app is live at `https://YOUR_USERNAME.github.io/cafestock/`.
5. On your phone/tablet, open that URL and use **Add to Home Screen** — it installs like an app and works offline.

### Updating the app later

Edit the files, then commit + push (or re-upload on github.com). GitHub Pages
redeploys automatically. Bump `CACHE_VERSION` in `sw.js` (e.g. `cafestock-v2`)
so devices pick up the new version.

## Where your data lives

All data is stored **in the browser** (`localStorage`) on each device.
That means:

- Refreshing / closing the browser is safe — data persists.
- Each device (phone, tablet, laptop) has its **own** copy. Use Google Sheets
  push/pull (or JSON export/import) to move data between devices.
- Clearing browser data erases it — which is why there are four safety nets:

### Backups & restore

| Method | Where | How |
|---|---|---|
| Automatic snapshots | In the browser | Saved as you work (max 12, one per 10 min). Settings → *Automatic backups* → Restore or download. |
| JSON export | A file you keep | Settings → *Export & import* → **JSON (full backup)**. Restore by importing the same file. |
| CSV / Excel export | A file you keep | Inventory or full workbook, openable in Excel/Google Sheets. CSV can be re-imported (matches items by name). |
| Google Sheets | Your Google account | Push = backup, Pull = restore on any device. See below. |

**Recommended habit:** push to Google Sheets (or export JSON) at the end of each day.

## Google Sheets sync

One-time setup (~3 minutes), full walkthrough with screenshots-level detail in
[GOOGLE_SHEETS_SETUP.md](GOOGLE_SHEETS_SETUP.md). Short version:

1. Create a Google Sheet → **Extensions → Apps Script** → paste `apps-script/Code.gs` → Deploy as **Web app** (Execute as *Me*, access *Anyone with the link*).
2. Copy the web-app URL and paste it into **Settings → Google Sheets sync**.
3. Use **Push** to back up, **Pull** to restore. The sheet also gets readable *Inventory* and *Transactions* tabs.

An orange dot appears in the top bar whenever you have local changes not yet pushed.

## Customizing

- **Shop name, currency, employees, categories, units** — all editable in **Settings**, no code needed.
- **Sample data** — the app ships pre-loaded with the items from the paper sheets. Edit costs/suppliers per item, or Settings → *Danger zone* to start over.
- **Colors/theme** — edit the CSS variables at the top of `css/styles.css`.
- A standalone sample dataset is in [sample-data/sample-inventory.json](sample-data/sample-inventory.json) (importable via Settings).

## Project structure

```
coffee-shop-inventory/
├── index.html              # app shell
├── manifest.json           # PWA install metadata
├── sw.js                   # service worker (offline cache)
├── css/styles.css          # all styling, light/dark themes
├── js/
│   ├── utils.js            # helpers (format, download, toast…)
│   ├── seed.js             # sample data from the paper sheets
│   ├── store.js            # state, persistence, actions, counts, backups
│   ├── export.js           # CSV / Excel / JSON export + import
│   ├── sheets.js           # Google Sheets push/pull client
│   ├── charts.js           # dependency-free SVG charts
│   └── app.js              # views, routing, interactions
├── apps-script/Code.gs     # Google Sheets backend (paste into Apps Script)
├── sample-data/sample-inventory.json
├── GOOGLE_SHEETS_SETUP.md  # step-by-step sync guide
└── README.md
```

## Tech notes

- Vanilla HTML/CSS/JS, zero runtime dependencies, no build step. Hand-written
  CSS instead of a Tailwind CDN so the app is tiny (~60 KB total) and works
  fully offline.
- Excel export uses the SpreadsheetML format (real multi-sheet workbook, no
  library). PDF reports use the browser's print dialog with print styles.
- Every stock change stores a signed `delta`, so reports can reconstruct the
  opening stock for any past date from the transaction log.
