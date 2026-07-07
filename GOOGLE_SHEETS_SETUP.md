# Google Sheets Sync — Step-by-Step Setup

This connects CaféStock to your own Google Sheet so you can back up ("Push")
and restore ("Pull") your entire inventory from any device. It uses a free
Google Apps Script — no API keys, no billing, nothing to install.

**Time needed: about 3 minutes. You only do this once.**

---

## Step 1 — Create the Google Sheet

1. Go to [sheets.new](https://sheets.new) (while logged into your Google account).
2. Name it something like **CaféStock Backup**.

## Step 2 — Add the script

1. In the sheet's menu, click **Extensions → Apps Script**.
2. A code editor opens with a file called `Code.gs`. **Delete** everything in it.
3. Open `apps-script/Code.gs` from this project, copy **all** of it, and paste it in.
4. Press the 💾 save icon (or Ctrl/Cmd+S).

## Step 3 — Deploy as a web app

1. Click the blue **Deploy** button (top right) → **New deployment**.
2. Click the ⚙️ gear next to "Select type" → choose **Web app**.
3. Fill in:
   - **Description:** CaféStock (anything)
   - **Execute as:** **Me** (your account)
   - **Who has access:** **Anyone with the link** ⚠️ *(required — the app calls it from the browser)*
4. Click **Deploy**.
5. Google asks for authorization: click **Authorize access** → choose your
   account → if you see "Google hasn't verified this app", click
   **Advanced → Go to … (unsafe)** → **Allow**.
   *(This is your own script accessing your own sheet — that warning appears
   for every personal Apps Script.)*
6. Copy the **Web app URL** — it looks like:
   `https://script.google.com/macros/s/AKfycb.../exec`

## Step 4 — Connect CaféStock

1. Open CaféStock → **Settings → Google Sheets sync**.
2. Paste the URL into the field.
3. Tap **🔌 Test** — you should see "✅ Connected to Google Sheets".
4. Tap **⬆️ Push to Sheets** to make your first backup.

Open your Google Sheet: you'll now see **Inventory** and **Transactions** tabs
with your data, plus a hidden `_data` tab holding the exact full backup.

---

## Daily use

| Button | What it does | When to use it |
|---|---|---|
| **⬆️ Push** | Sends everything on this device to the sheet (overwrites the sheet) | End of day, or after big changes |
| **⬇️ Pull** | Replaces this device's data with what's in the sheet | Setting up a new phone/tablet, or restoring after a wipe |
| **🔌 Test** | Checks the connection | After setup or if sync errors |

An **orange dot** in the top bar means you have local changes not yet pushed.

### Multiple devices

The sync is a simple backup/restore — **last push wins**. The safe pattern:
do daily counts on one device (e.g. the shop tablet) and Push at close;
other devices Pull to read the latest numbers. Avoid editing on two devices
at once without pushing/pulling in between.

---

## Troubleshooting

- **"❌ Failed to fetch"** — check the URL ends in `/exec`, and that you're online.
- **"Google hasn't verified this app"** during setup — expected; use Advanced → Allow (it's your own script).
- **Pushed but the sheet looks empty** — check the *Inventory* tab (bottom tabs of the sheet), not Sheet1.
- **Changed the script code?** You must create a **new deployment** (Deploy → Manage deployments → edit → new version) for changes to take effect.
- **"No backup found in the sheet yet"** when pulling — Push at least once first.
