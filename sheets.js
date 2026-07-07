/* Google Sheets sync via a Google Apps Script web app.
   Setup: the user deploys apps-script/Code.gs as a web app and pastes
   its URL into Settings. Push sends the entire state; Pull retrieves it.
   POST uses Content-Type text/plain so no CORS preflight is needed. */

const Sheets = {
  url() { return (Store.state.settings.sheetsUrl || '').trim(); },

  configured() { return !!this.url(); },

  async push() {
    if (!this.configured()) throw new Error('Add your Apps Script URL in Settings first');
    const res = await fetch(this.url(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'push', data: Store.exportData() })
    });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || 'Push failed');
    Store.state.settings.lastSync = Date.now();
    Store.state.settings.dirty = false;
    Store.persist(false);
    return out;
  },

  async pull() {
    if (!this.configured()) throw new Error('Add your Apps Script URL in Settings first');
    const res = await fetch(this.url() + (this.url().includes('?') ? '&' : '?') + 'action=pull');
    const out = await res.json();
    if (out.error) throw new Error(out.error);
    if (!out.data) throw new Error('No backup found in the sheet yet — push first');
    // Keep the local Sheets URL so pulling never disconnects us
    const url = Store.state.settings.sheetsUrl;
    Store.importData(out.data);
    Store.state.settings.sheetsUrl = url;
    Store.state.settings.lastSync = Date.now();
    Store.state.settings.dirty = false;
    Store.persist(false);
    return out;
  },

  async test() {
    const res = await fetch(this.url() + (this.url().includes('?') ? '&' : '?') + 'action=ping');
    const out = await res.json();
    if (!out.ok) throw new Error('Unexpected response');
    return true;
  }
};

/* When we come back online with unsynced changes, remind the user */
window.addEventListener('online', () => {
  if (Store.state && Store.state.settings.dirty && Sheets.configured()) {
    U.toast('Back online — remember to sync to Google Sheets');
  }
});
