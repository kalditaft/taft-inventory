/* Central data store. Persists everything to localStorage and keeps
   rolling automatic backups. All mutations go through Store so that
   saving + backups + sync-dirty flags happen in one place. */

const Store = {
  KEY: 'cafestock.data',
  BACKUP_KEY: 'cafestock.backups',
  EMP_KEY: 'cafestock.currentEmployee',
  MAX_BACKUPS: 12,
  BACKUP_MIN_INTERVAL: 10 * 60 * 1000, // at most one auto-backup per 10 min

  state: null,

  load() {
    let saved = null;
    try {
      const raw = localStorage.getItem(this.KEY);
      saved = raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.error('Failed to load saved data, starting fresh', e);
    }
    if (saved && Array.isArray(saved.items) && saved.settings) {
      this.state = saved;
    } else {
      this.state = buildSeedState();
      localStorage.setItem(this.KEY, JSON.stringify(this.state));
    }
  },

  persist(markDirty = true) {
    if (markDirty) this.state.settings.dirty = true;
    localStorage.setItem(this.KEY, JSON.stringify(this.state));
    this.autoBackup();
    if (window.App) App.refreshSyncDot();
  },

  /* ---------- Items ---------- */
  getItem(id) { return this.state.items.find(i => i.id === id); },

  allCategories() {
    const c = this.state.settings.categories;
    return [...c.Barista, ...c.Kitchen];
  },

  stationOf(category) {
    return this.state.settings.categories.Barista.includes(category) ? 'Barista' : 'Kitchen';
  },

  saveItem(item) {
    const idx = this.state.items.findIndex(i => i.id === item.id);
    item.updatedAt = Date.now();
    if (idx >= 0) this.state.items[idx] = item;
    else this.state.items.push(item);
    this.persist();
  },

  deleteItem(id) {
    this.state.items = this.state.items.filter(i => i.id !== id);
    this.persist();
  },

  /* ---------- Stock actions ----------
     Every stock change is applied through here so a transaction with a
     signed `delta` is always logged. That signed delta lets reports
     reconstruct stock levels at any past date. */
  ACTIONS: {
    delivery:  { label: 'Delivery (Stock In)', sign: +1, icon: '📥' },
    usage:     { label: 'Usage (Stock Out)',   sign: -1, icon: '📤' },
    waste:     { label: 'Waste',               sign: -1, icon: '🗑️' },
    spoiled:   { label: 'Spoiled',             sign: -1, icon: '🦠' },
    damaged:   { label: 'Damaged',             sign: -1, icon: '💔' },
    missing:   { label: 'Missing',             sign: -1, icon: '❓' },
    returned:  { label: 'Returned to supplier', sign: -1, icon: '↩️' },
    transfer:  { label: 'Transfer out',        sign: -1, icon: '🔄' },
    adjust:    { label: 'Adjustment',          sign: 0,  icon: '✏️' },
    count:     { label: 'Daily count',         sign: 0,  icon: '📋' }
  },

  applyAction(itemId, action, qty, opts = {}) {
    const item = this.getItem(itemId);
    if (!item || !qty && action !== 'adjust') return;
    let delta;
    if (action === 'adjust') {
      delta = qty - item.currentStock; // qty = the new absolute stock level
    } else {
      delta = this.ACTIONS[action].sign * Math.abs(qty);
    }
    item.currentStock = Math.round((item.currentStock + delta) * 100) / 100;
    item.updatedAt = Date.now();
    this.logTx(item, action, delta, opts);
    this.persist();
    return item;
  },

  logTx(item, action, delta, opts = {}) {
    this.state.transactions.unshift({
      id: U.id(),
      ts: opts.ts || Date.now(),
      date: opts.date || U.today(),
      employee: opts.employee || Store.currentEmployee() || '—',
      itemId: item.id,
      itemName: item.name,
      unit: item.unit,
      action,
      delta: Math.round(delta * 100) / 100,
      reason: opts.reason || '',
      note: opts.note || ''
    });
    // Keep the log from growing unbounded (~1 year of heavy use)
    if (this.state.transactions.length > 8000) this.state.transactions.length = 8000;
  },

  /* ---------- Daily counts ---------- */
  getCount(date) { return this.state.counts.find(c => c.date === date); },

  startCount(date) {
    let c = this.getCount(date);
    if (c) return c;
    const rows = {};
    this.state.items.forEach(i => { rows[i.id] = { beg: i.currentStock, in: '', out: '', spoil: '', end: '', note: '' }; });
    c = {
      id: U.id(), date, status: 'open',
      openedBy: this.currentEmployee() || '—', openedAt: Date.now(),
      closedBy: '', closedAt: 0, rows
    };
    this.state.counts.unshift(c);
    if (this.state.counts.length > 120) this.state.counts.length = 120;
    this.persist();
    return c;
  },

  /* Close the day: ending stock becomes current stock, and every movement
     (deliveries, usage, spoilage, variance) is logged as a transaction. */
  closeCount(date) {
    const c = this.getCount(date);
    if (!c || c.status === 'closed') return c;
    const emp = this.currentEmployee() || '—';
    this.state.items.forEach(item => {
      const r = c.rows[item.id];
      if (!r) return;
      const beg = num(r.beg, item.currentStock);
      const inn = num(r.in, 0), spoil = num(r.spoil, 0);
      const hasEnd = r.end !== '' && r.end != null;
      const hasOut = r.out !== '' && r.out != null;
      let out = num(r.out, 0);
      let end;
      if (hasEnd) {
        end = num(r.end, beg);
        if (!hasOut) out = Math.max(0, beg + inn - spoil - end); // derive usage from the count
      } else {
        end = beg + inn - out - spoil; // no physical count entered
      }
      const missing = hasEnd && hasOut ? round2(beg + inn - out - spoil - end) : 0;
      const opts = { employee: emp, date, note: r.note || '' };
      if (inn) this.logTx(item, 'delivery', inn, opts);
      if (out) this.logTx(item, 'usage', -out, opts);
      if (spoil) this.logTx(item, 'spoiled', -spoil, opts);
      if (missing) this.logTx(item, 'missing', -missing, { ...opts, reason: 'Count variance' });
      if (inn || out || spoil || missing || hasEnd) {
        item.currentStock = round2(end);
        item.updatedAt = Date.now();
      }
      r.computed = { out: round2(out), end: round2(end), missing };
    });
    c.status = 'closed';
    c.closedBy = emp;
    c.closedAt = Date.now();
    this.persist();
    return c;

    function num(v, d) { const n = parseFloat(v); return isNaN(n) ? d : n; }
    function round2(n) { return Math.round(n * 100) / 100; }
  },

  /* ---------- Employees ---------- */
  currentEmployee() { return localStorage.getItem(this.EMP_KEY) || ''; },
  setEmployee(name) { localStorage.setItem(this.EMP_KEY, name); },

  /* ---------- Derived stats ---------- */
  lowStock() { return this.state.items.filter(i => i.currentStock > 0 && i.currentStock <= i.minStock); },
  outOfStock() { return this.state.items.filter(i => i.currentStock <= 0); },
  staleItems() {
    const cutoff = Date.now() - this.state.settings.staleDays * 86400000;
    return this.state.items.filter(i => i.updatedAt < cutoff);
  },
  inventoryValue() {
    return this.state.items.reduce((s, i) => s + Math.max(0, i.currentStock) * (i.cost || 0), 0);
  },

  /* Usage totals per item between two dates (inclusive), from the log */
  usageBetween(from, to) {
    const map = {};
    this.state.transactions.forEach(t => {
      if (t.date < from || t.date > to) return;
      const m = map[t.itemId] || (map[t.itemId] = { in: 0, out: 0, spoil: 0, missing: 0 });
      if (t.action === 'delivery') m.in += t.delta;
      else if (t.action === 'usage') m.out += -t.delta;
      else if (t.action === 'spoiled' || t.action === 'waste' || t.action === 'damaged') m.spoil += -t.delta;
      else if (t.action === 'missing') m.missing += -t.delta;
    });
    return map;
  },

  /* Net stock change per item since a date — used to reconstruct opening stock */
  netChangeSince(from) {
    const map = {};
    this.state.transactions.forEach(t => {
      if (t.date < from) return;
      map[t.itemId] = (map[t.itemId] || 0) + t.delta;
    });
    return map;
  },

  /* ---------- Backups ---------- */
  autoBackup() {
    try {
      const backups = this.getBackups();
      const last = backups[0];
      if (last && Date.now() - last.ts < this.BACKUP_MIN_INTERVAL) return;
      backups.unshift({ ts: Date.now(), data: JSON.stringify(this.state) });
      if (backups.length > this.MAX_BACKUPS) backups.length = this.MAX_BACKUPS;
      localStorage.setItem(this.BACKUP_KEY, JSON.stringify(backups));
    } catch (e) { /* storage full — skip backup rather than crash */ }
  },

  getBackups() {
    try { return JSON.parse(localStorage.getItem(this.BACKUP_KEY)) || []; }
    catch (e) { return []; }
  },

  restoreBackup(ts) {
    const b = this.getBackups().find(x => x.ts === ts);
    if (!b) return false;
    this.state = JSON.parse(b.data);
    localStorage.setItem(this.KEY, JSON.stringify(this.state));
    return true;
  },

  /* ---------- Full import / export ---------- */
  exportData() { return JSON.parse(JSON.stringify(this.state)); },

  importData(data) {
    if (!data || !Array.isArray(data.items) || !data.settings) {
      throw new Error('Not a valid CaféStock backup file');
    }
    this.state = data;
    this.persist(false);
  },

  resetAll() {
    this.state = buildSeedState();
    this.persist(false);
  }
};
