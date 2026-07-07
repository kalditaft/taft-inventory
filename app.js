/* CaféStock — main application: routing, views, and interactions.
   Views render into #view. Navigation is hash-based (#/dashboard, …)
   so it works on GitHub Pages with zero configuration. */

const App = {
  routes: [
    { path: 'dashboard', label: 'Dashboard', icon: '📊' },
    { path: 'count', label: 'Count', icon: '📋' },
    { path: 'items', label: 'Items', icon: '📦' },
    { path: 'history', label: 'History', icon: '🕘' },
    { path: 'reports', label: 'Reports', icon: '📄' },
    { path: 'settings', label: 'Settings', icon: '⚙️' }
  ],

  // transient UI state (not persisted)
  ui: { search: '', catFilter: '', stockFilter: '', station: 'All', histFilter: '', countDate: U.today() },

  /* ================= boot ================= */
  init() {
    Store.load();
    this.applyTheme();
    this.renderNav();
    document.getElementById('brandName').textContent = Store.state.settings.shopName || 'CaféStock';
    window.addEventListener('hashchange', () => this.route());
    this.refreshEmployeeChip();
    this.refreshSyncDot();
    this.route();
    if (!Store.currentEmployee()) this.pickEmployee();
  },

  route() {
    const path = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('?')[0];
    const r = this.routes.find(x => x.path === path) || this.routes[0];
    document.querySelectorAll('#sideNav a, #tabbar a').forEach(a =>
      a.classList.toggle('active', a.dataset.path === r.path));
    document.getElementById('topbarTitle').textContent =
      r.path === 'dashboard' ? (Store.state.settings.shopName || 'Dashboard') : r.label;
    const fn = {
      dashboard: this.renderDashboard, count: this.renderCount, items: this.renderItems,
      history: this.renderHistory, reports: this.renderReports, settings: this.renderSettings
    }[r.path];
    document.getElementById('view').innerHTML = fn.call(this);
    const after = { count: this.afterCount, reports: this.afterReports }[r.path];
    if (after) after.call(this);
    window.scrollTo(0, 0);
  },

  rerender() { this.route(); },

  renderNav() {
    const links = p => this.routes.map(r =>
      `<a href="#/${r.path}" data-path="${r.path}"><span class="${p}">${r.icon}</span><span>${r.label}</span></a>`).join('');
    document.getElementById('sideNav').innerHTML = links('side-ico');
    document.getElementById('tabbar').innerHTML = links('tab-ico');
  },

  /* ================= theme / employee / sync ================= */
  applyTheme() {
    document.documentElement.dataset.theme = Store.state.settings.theme || 'light';
  },
  toggleTheme() {
    Store.state.settings.theme = Store.state.settings.theme === 'dark' ? 'light' : 'dark';
    Store.persist(false);
    this.applyTheme();
  },

  refreshEmployeeChip() {
    const name = Store.currentEmployee() || 'Who’s working?';
    document.getElementById('employeeChip').textContent = '👤 ' + name;
    document.getElementById('employeeChipTop').textContent = '👤 ' + (Store.currentEmployee() ? Store.currentEmployee().split(' ')[0] : '?');
  },

  refreshSyncDot() {
    const dot = document.getElementById('syncDot');
    if (dot) dot.classList.toggle('show', !!(Store.state.settings.dirty && Sheets.configured()));
  },

  pickEmployee() {
    const emps = Store.state.settings.employees;
    const cur = Store.currentEmployee();
    this.modal(`
      <h2>Who's working right now?</h2>
      <p class="muted small" style="margin-top:-8px">Every stock change is recorded under this name — like signing the sheet, but automatic.</p>
      <div class="emp-grid">
        ${emps.map(e => `<button class="${e === cur ? 'active' : ''}" onclick="App.setEmployee('${U.esc(e)}')">${U.esc(e)}</button>`).join('')}
      </div>
      <hr class="sep">
      <button class="btn block" onclick="App.closeModal(); location.hash='#/settings'">➕ Manage employees in Settings</button>
    `);
  },
  setEmployee(name) {
    Store.setEmployee(name);
    this.refreshEmployeeChip();
    this.closeModal();
    U.toast('Hi ' + name + '! Changes will be logged under your name.');
  },

  /* ================= modal & helpers ================= */
  modal(html) {
    document.getElementById('modalRoot').innerHTML = `
      <div class="modal-overlay" onclick="if(event.target===this)App.closeModal()">
        <div class="modal"><button class="modal-close" onclick="App.closeModal()">✕</button>${html}</div>
      </div>`;
  },
  closeModal() { document.getElementById('modalRoot').innerHTML = ''; },

  stockBadge(i) {
    if (i.currentStock <= 0) return '<span class="badge danger">Out</span>';
    if (i.currentStock <= i.minStock) return '<span class="badge warn">Low</span>';
    return '<span class="badge ok">OK</span>';
  },

  /* ================= DASHBOARD ================= */
  renderDashboard() {
    const s = Store.state;
    const low = Store.lowStock(), out = Store.outOfStock(), stale = Store.staleItems();
    const value = Store.inventoryValue();

    // usage over the last 7 days (from the transaction log)
    const days = [];
    for (let d = 6; d >= 0; d--) {
      const date = U.daysAgo(d);
      const totalOut = s.transactions.filter(t => t.date === date && t.action === 'usage')
        .reduce((sum, t) => sum + Math.abs(t.delta), 0);
      days.push({ label: new Date(date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short' }), value: Math.round(totalOut * 10) / 10 });
    }

    // most used items, last 30 days
    const usage = Store.usageBetween(U.daysAgo(30), U.today());
    const mostUsed = Object.entries(usage)
      .map(([id, u]) => ({ item: Store.getItem(id), out: u.out }))
      .filter(x => x.item && x.out > 0)
      .sort((a, b) => b.out - a.out).slice(0, 6)
      .map(x => ({ label: x.item.name, value: x.out, display: U.qty(x.out) + ' ' + x.item.unit }));

    // value by category
    const catVal = {};
    s.items.forEach(i => { catVal[i.category] = (catVal[i.category] || 0) + Math.max(0, i.currentStock) * (i.cost || 0); });
    const catBars = Object.entries(catVal).filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1]).slice(0, 8)
      .map(([label, v]) => ({ label, value: v, display: U.money(v) }));

    const recent = [...s.items].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
    const todayCount = Store.getCount(U.today());

    return `
      <div class="grid cols-4">
        <div class="card stat"><div class="stat-num">${s.items.length}</div><div class="stat-label">Items tracked</div></div>
        <div class="card stat ok"><div class="stat-num">${U.money(value)}</div><div class="stat-label">Inventory value</div></div>
        <div class="card stat warn"><div class="stat-num">${low.length}</div><div class="stat-label">Low stock</div></div>
        <div class="card stat danger"><div class="stat-num">${out.length}</div><div class="stat-label">Out of stock</div></div>
      </div>

      <div class="card">
        <h3>Today's count</h3>
        ${todayCount
          ? (todayCount.status === 'closed'
            ? `<div class="alert muted">✅ Closed by ${U.esc(todayCount.closedBy)} at ${U.fmtTime(todayCount.closedAt)}</div>`
            : `<div class="alert warn">📋 In progress — opened by ${U.esc(todayCount.openedBy)}</div>`)
          : `<div class="alert muted">No count started for today yet.</div>`}
        <a class="btn primary block" href="#/count">📋 ${todayCount ? (todayCount.status === 'closed' ? 'View today’s count' : 'Continue today’s count') : 'Start today’s count'}</a>
      </div>

      ${(out.length || low.length || stale.length) ? `<div class="card"><h3>Needs attention</h3>
        ${out.slice(0, 6).map(i => `<div class="alert danger" onclick="App.openItem('${i.id}')" style="cursor:pointer">🚨 <span style="flex:1">${U.esc(i.name)} is <b>out of stock</b></span></div>`).join('')}
        ${low.slice(0, 6).map(i => `<div class="alert warn" onclick="App.openItem('${i.id}')" style="cursor:pointer">⚠️ <span style="flex:1">${U.esc(i.name)} is low — ${U.qty(i.currentStock)} ${U.esc(i.unit)} left (min ${U.qty(i.minStock)})</span></div>`).join('')}
        ${stale.length ? `<div class="alert muted">🕘 ${stale.length} item${stale.length > 1 ? 's' : ''} not updated in ${Store.state.settings.staleDays}+ days</div>` : ''}
        ${(out.length + low.length) > 12 ? `<a class="btn small" href="#/items" onclick="App.ui.stockFilter='low'">See all →</a>` : ''}
      </div>` : ''}

      <div class="grid cols-2" style="align-items:start">
        <div class="card">
          <h3>Usage — last 7 days</h3>
          ${days.some(d => d.value) ? Charts.bars(days) : '<div class="empty small">Usage appears here after you close daily counts</div>'}
        </div>
        <div class="card">
          <h3>Most used — 30 days</h3>
          ${Charts.hbars(mostUsed)}
        </div>
      </div>

      <div class="grid cols-2" style="align-items:start">
        <div class="card">
          <h3>Value by category</h3>
          ${Charts.hbars(catBars)}
        </div>
        <div class="card">
          <h3>Recently updated</h3>
          ${recent.map(i => `
            <div class="item-row" style="margin-bottom:6px" onclick="App.openItem('${i.id}')">
              <div class="item-main"><div class="item-name">${U.esc(i.name)}</div>
              <div class="item-sub">${U.timeAgo(i.updatedAt)}</div></div>
              <div class="item-stock"><span class="qty">${U.qty(i.currentStock)}</span> <span class="unit">${U.esc(i.unit)}</span></div>
            </div>`).join('')}
        </div>
      </div>`;
  },

  /* ================= DAILY COUNT ================= */
  renderCount() {
    const date = this.ui.countDate;
    const count = Store.getCount(date);
    const cats = Store.state.settings.categories;
    const station = this.ui.station;

    let body;
    if (!count) {
      body = `
        <div class="card" style="text-align:center; padding:32px 20px">
          <div style="font-size:44px">📋</div>
          <p style="font-weight:700; font-size:17px; margin:8px 0 4px">Start the count for ${U.fmtDate(date)}</p>
          <p class="muted small" style="margin-top:0">Beginning stock is filled in automatically from current stock — no more copying yesterday's endings by hand.</p>
          <button class="btn primary block" onclick="App.startCount()">▶️ Start count</button>
        </div>`;
    } else {
      const closed = count.status === 'closed';
      const stations = station === 'All' ? ['Barista', 'Kitchen'] : [station];
      let rowsHtml = '';
      stations.forEach(st => {
        cats[st].forEach(cat => {
          const items = Store.state.items.filter(i => i.category === cat);
          if (!items.length) return;
          rowsHtml += `<div class="count-cat">${U.esc(cat)}</div>`;
          items.forEach(i => {
            const r = count.rows[i.id] || { beg: i.currentStock, in: '', out: '', spoil: '', end: '' };
            rowsHtml += this.countRowHtml(i, r, closed);
          });
        });
      });
      body = `
        <div class="count-bar">
          <div class="filters">
            ${['All', 'Barista', 'Kitchen'].map(s => `<button class="chip ${station === s ? 'active' : ''}" onclick="App.ui.station='${s}';App.rerender()">${s}</button>`).join('')}
          </div>
          ${closed
            ? `<div class="alert muted" style="margin:0">✅ Day closed by ${U.esc(count.closedBy)} at ${U.fmtTime(count.closedAt)} — stock levels updated.</div>`
            : `<button class="btn primary block" onclick="App.confirmCloseCount()">✅ Close the day &amp; update stock</button>`}
        </div>
        ${rowsHtml}
        ${!closed ? `<button class="btn primary block" onclick="App.confirmCloseCount()" style="margin-top:10px">✅ Close the day &amp; update stock</button>` : ''}`;
    }

    return `
      <div class="card" style="display:flex; gap:10px; align-items:center; flex-wrap:wrap">
        <label style="flex:1; min-width:170px"><input type="date" value="${date}" max="${U.today()}" onchange="App.ui.countDate=this.value;App.rerender()"></label>
        <span class="muted small">BEG auto-fills · MISSING auto-computes · leave OUT blank to derive usage from ending count</span>
      </div>
      ${body}`;
  },

  countRowHtml(item, r, closed) {
    const dis = closed ? 'disabled' : '';
    const inp = (field, val) => `
      <div class="ci"><span>${field}</span>
        <input type="number" inputmode="decimal" step="any" min="0" ${dis}
          value="${val === '' || val == null ? '' : val}"
          class="${val !== '' && val != null ? 'touched' : ''}"
          onchange="App.setCountCell('${item.id}','${field.toLowerCase()}',this.value)"></div>`;
    const v = this.countVariance(item, r);
    return `
      <div class="count-row" id="cr-${item.id}">
        <div class="cr-head">
          <span class="cr-name">${U.esc(item.name)}</span>
          <span class="cr-beg">BEG <b>${U.qty(parseFloat(r.beg) || 0)}</b> ${U.esc(item.unit)}</span>
        </div>
        <div class="count-inputs">
          ${inp('IN', r.in)}${inp('OUT', r.out)}${inp('SPOIL', r.spoil)}${inp('END', r.end)}
          <div class="cr-var ${v.cls}" id="var-${item.id}">${v.text}</div>
        </div>
      </div>`;
  },

  /* variance / expected-ending readout for a count row */
  countVariance(item, r) {
    const n = v => { const x = parseFloat(v); return isNaN(x) ? null : x; };
    const beg = n(r.beg) ?? item.currentStock;
    const inn = n(r.in) || 0, spoil = n(r.spoil) || 0;
    const out = n(r.out), end = n(r.end);
    if (end == null) {
      const exp = beg + inn - (out || 0) - spoil;
      return { text: 'exp ' + U.qty(exp), cls: '' };
    }
    if (out == null) {
      const used = beg + inn - spoil - end;
      return { text: used >= 0 ? 'used ' + U.qty(used) : '+' + U.qty(-used) + '?', cls: used >= 0 ? 'good' : 'bad' };
    }
    const missing = Math.round((beg + inn - out - spoil - end) * 100) / 100;
    if (missing === 0) return { text: '✓ 0', cls: 'good' };
    return { text: (missing > 0 ? '−' : '+') + U.qty(Math.abs(missing)) + ' var', cls: 'bad' };
  },

  afterCount() {},

  startCount() {
    if (!Store.currentEmployee()) return this.pickEmployee();
    Store.startCount(this.ui.countDate);
    this.rerender();
    U.toast('Count started — beginning stock auto-filled');
  },

  setCountCell(itemId, field, value) {
    const count = Store.getCount(this.ui.countDate);
    if (!count || count.status === 'closed') return;
    const r = count.rows[itemId] || (count.rows[itemId] = { beg: (Store.getItem(itemId) || {}).currentStock || 0, in: '', out: '', spoil: '', end: '' });
    r[field] = value === '' ? '' : parseFloat(value);
    Store.persist();
    // live-update the variance cell without a full rerender
    const item = Store.getItem(itemId);
    const v = this.countVariance(item, r);
    const el = document.getElementById('var-' + itemId);
    if (el) { el.textContent = v.text; el.className = 'cr-var ' + v.cls; }
  },

  confirmCloseCount() {
    if (!Store.currentEmployee()) return this.pickEmployee();
    const count = Store.getCount(this.ui.countDate);
    const touched = Object.values(count.rows).filter(r => [r.in, r.out, r.spoil, r.end].some(v => v !== '' && v != null)).length;
    this.modal(`
      <h2>Close the day?</h2>
      <p class="small">You entered numbers for <b>${touched}</b> item${touched === 1 ? '' : 's'}. Closing will:</p>
      <ul class="small">
        <li>Set each counted item's stock to its <b>ENDING</b> value</li>
        <li>Log deliveries, usage, spoilage and any <b>missing</b> variance</li>
        <li>Carry endings forward as tomorrow's <b>BEG</b> automatically</li>
      </ul>
      <p class="small muted">Items you left blank keep their current stock.</p>
      <div class="btn-row">
        <button class="btn" onclick="App.closeModal()">Keep counting</button>
        <button class="btn primary" style="flex:1" onclick="App.doCloseCount()">✅ Close day as ${U.esc(Store.currentEmployee())}</button>
      </div>`);
  },

  doCloseCount() {
    Store.closeCount(this.ui.countDate);
    this.closeModal();
    this.rerender();
    U.toast('Day closed — stock updated ✅');
  },

  /* ================= ITEMS ================= */
  renderItems() {
    const { search, catFilter, stockFilter } = this.ui;
    const q = search.trim().toLowerCase();
    let items = Store.state.items.filter(i => {
      if (q && !(i.name.toLowerCase().includes(q) || (i.supplier || '').toLowerCase().includes(q))) return false;
      if (catFilter && i.category !== catFilter) return false;
      if (stockFilter === 'low' && !(i.currentStock > 0 && i.currentStock <= i.minStock)) return false;
      if (stockFilter === 'out' && i.currentStock > 0) return false;
      return true;
    });
    this.sortByCategory(items);

    let html = `
      <div class="search-row">
        <input type="search" placeholder="🔍 Search items or suppliers…" value="${U.esc(search)}"
          oninput="App.ui.search=this.value;App.rerenderItemsList()">
        <button class="btn primary" onclick="App.openItem()">➕ Add</button>
      </div>
      <div class="filters">
        <button class="chip ${!stockFilter ? 'active' : ''}" onclick="App.ui.stockFilter='';App.rerender()">All</button>
        <button class="chip ${stockFilter === 'low' ? 'active' : ''}" onclick="App.ui.stockFilter='low';App.rerender()">⚠️ Low</button>
        <button class="chip ${stockFilter === 'out' ? 'active' : ''}" onclick="App.ui.stockFilter='out';App.rerender()">🚨 Out</button>
        <select style="width:auto; min-height:40px; border-radius:999px; padding:6px 14px" onchange="App.ui.catFilter=this.value;App.rerender()">
          <option value="">All categories</option>
          ${Store.allCategories().map(c => `<option ${catFilter === c ? 'selected' : ''}>${U.esc(c)}</option>`).join('')}
        </select>
      </div>
      <div id="itemsList">${this.itemsListHtml(items)}</div>`;
    return html;
  },

  /* keep the sheet's category order (Barista sections first, then Kitchen) */
  sortByCategory(items) {
    const order = Store.allCategories();
    items.sort((a, b) => {
      const ca = order.indexOf(a.category), cb = order.indexOf(b.category);
      return ca !== cb ? (ca === -1 ? 999 : ca) - (cb === -1 ? 999 : cb) : a.name.localeCompare(b.name);
    });
  },

  itemsListHtml(items) {
    if (!items.length) return '<div class="empty">No items match.</div>';
    let html = '', lastCat = '';
    items.forEach(i => {
      if (i.category !== lastCat) { html += `<div class="count-cat">${U.esc(i.category)}</div>`; lastCat = i.category; }
      html += `
        <div class="item-row">
          <div class="item-photo">${i.photo ? `<img src="${i.photo}" alt="">` : '📦'}</div>
          <div class="item-main" onclick="App.openItem('${i.id}')">
            <div class="item-name">${U.esc(i.name)} ${this.stockBadge(i)}</div>
            <div class="item-sub">${U.esc(i.unit)} · min ${U.qty(i.minStock)}${i.cost ? ' · ' + U.money(i.cost) + '/' + U.esc(i.unit).toLowerCase() : ''}${i.supplier ? ' · ' + U.esc(i.supplier) : ''}</div>
          </div>
          <div class="item-stock"><div class="qty">${U.qty(i.currentStock)}</div><div class="unit">${U.esc(i.unit)}</div></div>
          <div class="stepper">
            <button onclick="App.quickStep('${i.id}',-1)" title="Use 1">−</button>
            <button onclick="App.quickStep('${i.id}',1)" title="Add 1">+</button>
          </div>
        </div>`;
    });
    return html;
  },

  rerenderItemsList() {
    // fast path for typing in search: only refresh the list, keep input focus
    const q = this.ui.search.trim().toLowerCase();
    const { catFilter, stockFilter } = this.ui;
    let items = Store.state.items.filter(i => {
      if (q && !(i.name.toLowerCase().includes(q) || (i.supplier || '').toLowerCase().includes(q))) return false;
      if (catFilter && i.category !== catFilter) return false;
      if (stockFilter === 'low' && !(i.currentStock > 0 && i.currentStock <= i.minStock)) return false;
      if (stockFilter === 'out' && i.currentStock > 0) return false;
      return true;
    });
    this.sortByCategory(items);
    const el = document.getElementById('itemsList');
    if (el) el.innerHTML = this.itemsListHtml(items);
  },

  quickStep(id, dir) {
    if (!Store.currentEmployee()) return this.pickEmployee();
    Store.applyAction(id, dir > 0 ? 'delivery' : 'usage', 1, { reason: 'Quick ' + (dir > 0 ? '+1' : '−1') });
    this.rerenderItemsList();
    const i = Store.getItem(id);
    U.toast(`${i.name}: ${U.qty(i.currentStock)} ${i.unit}`);
  },

  /* ----- item editor + actions modal ----- */
  openItem(id) {
    const isNew = !id;
    const i = id ? Store.getItem(id) : {
      id: '', name: '', category: 'Coffee & Tea', unit: 'PACK',
      currentStock: 0, minStock: 1, cost: 0, supplier: '', notes: '', photo: ''
    };
    if (!i) return;
    const acts = ['delivery', 'usage', 'waste', 'spoiled', 'damaged', 'returned', 'transfer', 'adjust'];
    this.modal(`
      <h2>${isNew ? 'Add item' : U.esc(i.name)}</h2>
      ${!isNew ? `
        <div class="card" style="display:flex; align-items:center; gap:14px; margin-bottom:16px">
          <div class="item-photo" style="width:56px;height:56px;font-size:26px" onclick="document.getElementById('photoInput').click()" title="Tap to set photo">
            ${i.photo ? `<img src="${i.photo}">` : '📷'}
          </div>
          <div style="flex:1">
            <div style="font-size:26px; font-weight:800">${U.qty(i.currentStock)} <span class="muted" style="font-size:14px">${U.esc(i.unit)}</span> ${this.stockBadge(i)}</div>
            <div class="muted small">Updated ${U.timeAgo(i.updatedAt)}</div>
          </div>
        </div>
        <div class="btn-row" style="margin-bottom:16px">
          ${acts.map(a => `<button class="btn small" onclick="App.openAction('${i.id}','${a}')">${Store.ACTIONS[a].icon} ${Store.ACTIONS[a].label.split(' (')[0]}</button>`).join('')}
        </div>
        <input type="file" id="photoInput" accept="image/*" style="display:none" onchange="App.setPhoto('${i.id}', this.files[0])">
        <hr class="sep">` : ''}
      <form onsubmit="App.saveItemForm(event,'${i.id}')">
        <label class="field"><span>Item name</span><input type="text" name="name" required value="${U.esc(i.name)}"></label>
        <div class="grid cols-2">
          <label class="field"><span>Category</span>
            <select name="category">${Store.allCategories().map(c => `<option ${i.category === c ? 'selected' : ''}>${U.esc(c)}</option>`).join('')}</select></label>
          <label class="field"><span>Unit</span>
            <select name="unit">${Store.state.settings.units.map(u => `<option ${i.unit === u ? 'selected' : ''}>${U.esc(u)}</option>`).join('')}</select></label>
        </div>
        <div class="grid cols-2">
          ${isNew ? `<label class="field"><span>Starting stock</span><input type="number" step="any" min="0" name="currentStock" value="${i.currentStock}"></label>` : ''}
          <label class="field"><span>Min stock (low-stock alert)</span><input type="number" step="any" min="0" name="minStock" value="${i.minStock}"></label>
          <label class="field"><span>Cost per unit (${U.esc(Store.state.settings.currency)})</span><input type="number" step="any" min="0" name="cost" value="${i.cost || 0}"></label>
        </div>
        <label class="field"><span>Supplier</span><input type="text" name="supplier" value="${U.esc(i.supplier)}" list="supplierList">
          <datalist id="supplierList">${(Store.state.settings.suppliers || []).map(s => `<option>${U.esc(s)}</option>`).join('')}</datalist></label>
        <label class="field"><span>Notes</span><input type="text" name="notes" value="${U.esc(i.notes)}"></label>
        <div class="btn-row">
          ${!isNew ? `<button type="button" class="btn danger" onclick="App.deleteItemConfirm('${i.id}')">Delete</button>` : ''}
          <button type="submit" class="btn primary" style="flex:1">💾 Save</button>
        </div>
      </form>`);
  },

  saveItemForm(e, id) {
    e.preventDefault();
    const f = new FormData(e.target);
    const existing = id ? Store.getItem(id) : null;
    const item = existing || { id: U.id(), photo: '', currentStock: parseFloat(f.get('currentStock')) || 0, updatedAt: Date.now() };
    item.name = f.get('name').trim();
    item.category = f.get('category');
    item.unit = f.get('unit');
    item.minStock = parseFloat(f.get('minStock')) || 0;
    item.cost = parseFloat(f.get('cost')) || 0;
    item.supplier = (f.get('supplier') || '').trim();
    item.notes = (f.get('notes') || '').trim();
    if (item.supplier && !Store.state.settings.suppliers.includes(item.supplier)) {
      Store.state.settings.suppliers.push(item.supplier);
    }
    Store.saveItem(item);
    if (!existing) Store.logTx(item, 'adjust', item.currentStock, { reason: 'Item created' });
    Store.persist();
    this.closeModal();
    this.rerender();
    U.toast(existing ? 'Item saved' : 'Item added');
  },

  setPhoto(id, file) {
    if (!file) return;
    U.thumb(file, dataUrl => {
      const i = Store.getItem(id);
      i.photo = dataUrl;
      Store.persist();
      this.openItem(id);
    });
  },

  deleteItemConfirm(id) {
    const i = Store.getItem(id);
    this.modal(`
      <h2>Delete ${U.esc(i.name)}?</h2>
      <p class="small muted">The item is removed from the list. Its history stays in the log.</p>
      <div class="btn-row">
        <button class="btn" style="flex:1" onclick="App.openItem('${id}')">Cancel</button>
        <button class="btn danger" style="flex:1" onclick="Store.deleteItem('${id}');App.closeModal();App.rerender();U.toast('Deleted')">Delete</button>
      </div>`);
  },

  openAction(id, action) {
    if (!Store.currentEmployee()) return this.pickEmployee();
    const i = Store.getItem(id);
    const a = Store.ACTIONS[action];
    const isAdjust = action === 'adjust';
    this.modal(`
      <h2>${a.icon} ${a.label} — ${U.esc(i.name)}</h2>
      <p class="muted small" style="margin-top:-8px">Current stock: <b>${U.qty(i.currentStock)} ${U.esc(i.unit)}</b></p>
      <form onsubmit="App.submitAction(event,'${id}','${action}')">
        <label class="field"><span>${isAdjust ? 'New exact stock level' : 'Quantity (' + U.esc(i.unit) + ')'}</span>
          <input type="number" step="any" min="0" name="qty" required autofocus style="font-size:22px; font-weight:800; text-align:center"
            value="${isAdjust ? i.currentStock : ''}"></label>
        <label class="field"><span>Reason / note (optional)</span><input type="text" name="reason" placeholder="${isAdjust ? 'e.g. recount, correction' : 'e.g. delivery from supplier, spilled'}"></label>
        <button class="btn primary block" type="submit">Confirm as ${U.esc(Store.currentEmployee())}</button>
      </form>`);
  },

  submitAction(e, id, action) {
    e.preventDefault();
    const f = new FormData(e.target);
    const qty = parseFloat(f.get('qty'));
    if (isNaN(qty)) return;
    Store.applyAction(id, action, qty, { reason: (f.get('reason') || '').trim() });
    this.closeModal();
    this.rerender();
    const i = Store.getItem(id);
    U.toast(`${i.name}: now ${U.qty(i.currentStock)} ${i.unit}`);
  },

  /* ================= HISTORY ================= */
  renderHistory() {
    const q = this.ui.histFilter.trim().toLowerCase();
    let txs = Store.state.transactions;
    if (q) txs = txs.filter(t =>
      t.itemName.toLowerCase().includes(q) || t.employee.toLowerCase().includes(q) ||
      (Store.ACTIONS[t.action] || {}).label.toLowerCase().includes(q) || t.date.includes(q));
    const shown = txs.slice(0, 300);

    let html = `
      <div class="search-row">
        <input type="search" placeholder="🔍 Filter by item, employee, action, date…" value="${U.esc(this.ui.histFilter)}"
          oninput="App.ui.histFilter=this.value;App.rerender()">
        <button class="btn" onclick="Exporter.exportTxCSV()">⬇️ CSV</button>
      </div>
      <div class="card">`;
    if (!shown.length) html += '<div class="empty">No activity yet. Close a daily count or use item actions to build history.</div>';
    let lastDate = '';
    shown.forEach(t => {
      if (t.date !== lastDate) { html += `<div class="count-cat">${U.fmtDate(t.date)}</div>`; lastDate = t.date; }
      const a = Store.ACTIONS[t.action] || { icon: '•', label: t.action };
      html += `
        <div class="log-row">
          <div class="log-ico">${a.icon}</div>
          <div class="log-main">
            <div class="log-title">${U.esc(t.itemName)} — ${a.label}</div>
            <div class="log-sub">${U.fmtTime(t.ts)} · 👤 ${U.esc(t.employee)}${t.reason ? ' · ' + U.esc(t.reason) : ''}${t.note ? ' · ' + U.esc(t.note) : ''}</div>
          </div>
          <div class="log-qty ${t.delta > 0 ? 'pos' : t.delta < 0 ? 'neg' : ''}">${t.delta > 0 ? '+' : ''}${U.qty(t.delta)} ${U.esc(t.unit)}</div>
        </div>`;
    });
    if (txs.length > 300) html += `<div class="empty small">Showing latest 300 of ${txs.length} — export CSV for the full log.</div>`;
    html += '</div>';
    return html;
  },

  /* ================= REPORTS ================= */
  rpt: { from: U.daysAgo(6), to: U.today() },

  renderReports() {
    return `
      <div class="card no-print">
        <div class="filters">
          <button class="chip" onclick="App.setRange(0)">Today</button>
          <button class="chip" onclick="App.setRange(6)">7 days</button>
          <button class="chip" onclick="App.setRange(29)">30 days</button>
        </div>
        <div class="grid cols-2">
          <label class="field"><span>From</span><input type="date" id="rptFrom" value="${this.rpt.from}" onchange="App.rpt.from=this.value;App.rerender()"></label>
          <label class="field"><span>To</span><input type="date" id="rptTo" value="${this.rpt.to}" onchange="App.rpt.to=this.value;App.rerender()"></label>
        </div>
        <div class="btn-row">
          <button class="btn" onclick="App.downloadReport('csv')">⬇️ CSV</button>
          <button class="btn" onclick="App.downloadReport('xls')">⬇️ Excel</button>
          <button class="btn" onclick="window.print()">🖨️ Print / PDF</button>
        </div>
      </div>
      <div class="card">
        <h3>Stock movement — ${U.fmtDate(this.rpt.from)} to ${U.fmtDate(this.rpt.to)}</h3>
        <div class="table-wrap" id="rptTable"></div>
      </div>`;
  },

  setRange(days) {
    this.rpt.from = U.daysAgo(days);
    this.rpt.to = U.today();
    this.rerender();
  },

  /* Build the movement report: opening stock is reconstructed by
     subtracting all logged deltas since the report start date. */
  reportRows() {
    const { from, to } = this.rpt;
    const usage = Store.usageBetween(from, to);
    const sinceFrom = Store.netChangeSince(from);
    const head = ['Item', 'Unit', 'Opening', 'In', 'Out', 'Spoil/Waste', 'Missing', 'Current', 'Value'];
    const rows = [];
    Store.state.items.forEach(i => {
      const u = usage[i.id] || { in: 0, out: 0, spoil: 0, missing: 0 };
      const opening = Math.round((i.currentStock - (sinceFrom[i.id] || 0)) * 100) / 100;
      const active = u.in || u.out || u.spoil || u.missing;
      rows.push({
        active,
        cells: [i.name, i.unit, opening, r2(u.in), r2(u.out), r2(u.spoil), r2(u.missing),
          i.currentStock, r2(Math.max(0, i.currentStock) * (i.cost || 0))]
      });
    });
    rows.sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || b.cells[4] - a.cells[4]);
    return { head, rows };
    function r2(n) { return Math.round(n * 100) / 100; }
  },

  afterReports() {
    const { head, rows } = this.reportRows();
    const totalVal = rows.reduce((s, r) => s + r.cells[8], 0);
    document.getElementById('rptTable').innerHTML = `
      <table class="rpt">
        <thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead>
        <tbody>
          ${rows.map(r => `<tr style="${r.active ? '' : 'opacity:.45'}">${r.cells.map((c, idx) =>
            `<td>${idx === 0 ? U.esc(c) : idx === 8 ? U.money(c) : U.qty(c)}</td>`).join('')}</tr>`).join('')}
        </tbody>
        <tfoot><tr><th colspan="8" style="text-align:right">Total inventory value</th><th>${U.money(totalVal)}</th></tr></tfoot>
      </table>`;
  },

  downloadReport(kind) {
    const { head, rows } = this.reportRows();
    const data = [head, ...rows.map(r => r.cells)];
    const name = 'cafestock-report-' + this.rpt.from + '_to_' + this.rpt.to;
    if (kind === 'csv') U.download(name + '.csv', '﻿' + Exporter.toCSV(data), 'text/csv');
    else Exporter.exportExcel([{ name: 'Report', rows: data }], name + '.xls');
  },

  /* ================= SETTINGS ================= */
  renderSettings() {
    const s = Store.state.settings;
    const backups = Store.getBackups();
    return `
      <div class="card">
        <h3>Shop</h3>
        <label class="field"><span>Coffee shop name</span>
          <input type="text" value="${U.esc(s.shopName)}" onchange="App.setSetting('shopName', this.value)"></label>
        <div class="grid cols-2">
          <label class="field"><span>Currency symbol</span>
            <input type="text" value="${U.esc(s.currency)}" onchange="App.setSetting('currency', this.value)"></label>
          <label class="field"><span>"Not updated" alert after (days)</span>
            <input type="number" min="1" value="${s.staleDays}" onchange="App.setSetting('staleDays', parseInt(this.value)||3)"></label>
        </div>
        <button class="btn" onclick="App.toggleTheme()">🌓 Toggle dark / light mode</button>
      </div>

      <div class="card">
        <h3>Employees</h3>
        <p class="muted small">Staff tap their name when they start a shift — every change is logged under it.</p>
        <div class="btn-row" style="margin-bottom:10px">
          ${s.employees.map((e, i) => `<button class="chip" onclick="App.removeListItem('employees',${i})" title="Tap to remove">${U.esc(e)} ✕</button>`).join('')}
        </div>
        <form onsubmit="App.addListItem(event,'employees')" class="search-row" style="margin:0">
          <input type="text" name="v" placeholder="New employee name" required>
          <button class="btn primary">Add</button>
        </form>
      </div>

      <div class="card">
        <h3>Categories & units</h3>
        <p class="muted small"><b>Barista:</b> ${s.categories.Barista.map(U.esc).join(' · ')}</p>
        <p class="muted small"><b>Kitchen:</b> ${s.categories.Kitchen.map(U.esc).join(' · ')}</p>
        <div class="grid cols-2">
          <form onsubmit="App.addCategory(event,'Barista')" class="search-row" style="margin:0">
            <input type="text" name="v" placeholder="New barista category"><button class="btn small">Add</button>
          </form>
          <form onsubmit="App.addCategory(event,'Kitchen')" class="search-row" style="margin:0">
            <input type="text" name="v" placeholder="New kitchen category"><button class="btn small">Add</button>
          </form>
        </div>
        <hr class="sep">
        <p class="muted small"><b>Units:</b> ${s.units.map(U.esc).join(' · ')}</p>
        <form onsubmit="App.addListItem(event,'units')" class="search-row" style="margin:0">
          <input type="text" name="v" placeholder="New unit (e.g. BOX)"><button class="btn small">Add</button>
        </form>
      </div>

      <div class="card">
        <h3>Google Sheets sync</h3>
        <p class="muted small">Paste the web-app URL from the one-time Apps Script setup (see <b>GOOGLE_SHEETS_SETUP.md</b> in the project). Then push to back up, pull to restore on any device.</p>
        <label class="field"><span>Apps Script web app URL</span>
          <input type="url" placeholder="https://script.google.com/macros/s/…/exec" value="${U.esc(s.sheetsUrl)}"
            onchange="App.setSetting('sheetsUrl', this.value.trim())"></label>
        <div class="btn-row">
          <button class="btn" onclick="App.sheetsDo('test')">🔌 Test</button>
          <button class="btn primary" onclick="App.sheetsDo('push')">⬆️ Push to Sheets</button>
          <button class="btn" onclick="App.sheetsPullConfirm()">⬇️ Pull from Sheets</button>
        </div>
        <p class="muted small" style="margin-bottom:0">
          ${s.lastSync ? 'Last synced ' + U.timeAgo(s.lastSync) : 'Never synced'}
          ${s.dirty && s.sheetsUrl ? ' · <b style="color:var(--warn)">unsynced local changes</b>' : ''}
        </p>
      </div>

      <div class="card">
        <h3>Export & import</h3>
        <div class="btn-row">
          <button class="btn" onclick="Exporter.exportJSON()">⬇️ JSON (full backup)</button>
          <button class="btn" onclick="Exporter.exportItemsCSV()">⬇️ CSV (inventory)</button>
          <button class="btn" onclick="Exporter.exportFullExcel()">⬇️ Excel (.xls)</button>
        </div>
        <hr class="sep">
        <label class="field"><span>Import a .json backup or items .csv</span>
          <input type="file" accept=".json,.csv" onchange="App.importFile(this.files[0])"></label>
      </div>

      <div class="card">
        <h3>Automatic backups (kept in this browser)</h3>
        <p class="muted small">A snapshot is saved automatically as you work (max ${Store.MAX_BACKUPS}, one per 10 min).</p>
        ${backups.length ? backups.map(b => `
          <div class="log-row">
            <div class="log-main"><div class="log-title">${new Date(b.ts).toLocaleString()}</div>
            <div class="log-sub">${Math.round(b.data.length / 1024)} KB</div></div>
            <button class="btn small" onclick="App.downloadBackup(${b.ts})">⬇️</button>
            <button class="btn small" onclick="App.restoreBackupConfirm(${b.ts})">↩️ Restore</button>
          </div>`).join('') : '<div class="empty small">No automatic backups yet</div>'}
      </div>

      <div class="card">
        <h3>Danger zone</h3>
        <button class="btn danger" onclick="App.resetConfirm()">🗑️ Erase everything & reload sample data</button>
      </div>`;
  },

  setSetting(key, val) {
    Store.state.settings[key] = val;
    Store.persist();
    if (key === 'shopName') document.getElementById('brandName').textContent = val || 'CaféStock';
    U.toast('Saved');
  },

  addListItem(e, key) {
    e.preventDefault();
    const v = new FormData(e.target).get('v').trim();
    if (v && !Store.state.settings[key].includes(v)) {
      Store.state.settings[key].push(v);
      Store.persist();
    }
    this.rerender();
  },

  removeListItem(key, idx) {
    const v = Store.state.settings[key][idx];
    if (!confirm('Remove "' + v + '"?')) return;
    Store.state.settings[key].splice(idx, 1);
    Store.persist();
    this.rerender();
  },

  addCategory(e, station) {
    e.preventDefault();
    const v = new FormData(e.target).get('v').trim();
    if (v && !Store.allCategories().includes(v)) {
      Store.state.settings.categories[station].push(v);
      Store.persist();
    }
    this.rerender();
  },

  async sheetsDo(kind) {
    try {
      U.toast(kind === 'push' ? 'Pushing…' : kind === 'pull' ? 'Pulling…' : 'Testing…');
      if (kind === 'test') { await Sheets.test(); U.toast('✅ Connected to Google Sheets'); }
      if (kind === 'push') { await Sheets.push(); U.toast('✅ Pushed to Google Sheets'); }
      if (kind === 'pull') { await Sheets.pull(); U.toast('✅ Pulled from Google Sheets'); this.applyTheme(); }
      this.rerender();
    } catch (err) {
      U.toast('❌ ' + err.message);
    }
  },

  sheetsPullConfirm() {
    this.modal(`
      <h2>Pull from Google Sheets?</h2>
      <p class="small">This <b>replaces everything on this device</b> with the last data pushed to your sheet. An automatic backup of the current data is kept just in case.</p>
      <div class="btn-row">
        <button class="btn" style="flex:1" onclick="App.closeModal()">Cancel</button>
        <button class="btn primary" style="flex:1" onclick="App.closeModal();App.sheetsDo('pull')">⬇️ Pull</button>
      </div>`);
  },

  importFile(file) {
    if (!file) return;
    Exporter.importFile(file, (err, msg) => {
      if (err) return U.toast('❌ ' + err);
      this.applyTheme();
      this.rerender();
      U.toast('✅ ' + msg);
    });
  },

  downloadBackup(ts) {
    const b = Store.getBackups().find(x => x.ts === ts);
    if (b) U.download('cafestock-autobackup-' + new Date(ts).toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.json', b.data, 'application/json');
  },

  restoreBackupConfirm(ts) {
    this.modal(`
      <h2>Restore this backup?</h2>
      <p class="small">Data from <b>${new Date(ts).toLocaleString()}</b> will replace what's currently on this device.</p>
      <div class="btn-row">
        <button class="btn" style="flex:1" onclick="App.closeModal()">Cancel</button>
        <button class="btn primary" style="flex:1" onclick="App.closeModal();Store.restoreBackup(${ts});App.applyTheme();App.rerender();U.toast('Backup restored')">↩️ Restore</button>
      </div>`);
  },

  resetConfirm() {
    this.modal(`
      <h2>Erase everything?</h2>
      <p class="small">All items, history and settings on this device are deleted and replaced with the original sample data. Export a JSON backup first if you're not sure!</p>
      <div class="btn-row">
        <button class="btn" style="flex:1" onclick="App.closeModal()">Cancel</button>
        <button class="btn danger" style="flex:1" onclick="App.closeModal();Store.resetAll();App.applyTheme();App.rerender();U.toast('Reset to sample data')">Erase</button>
      </div>`);
  }
};

document.addEventListener('DOMContentLoaded', () => App.init());
