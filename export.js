/* Export / import: JSON (full backup), CSV, and Excel.
   Excel export uses the SpreadsheetML XML format — a real multi-sheet
   workbook that Excel/Numbers/Google Sheets open, with zero libraries. */

const Exporter = {
  stamp() { return U.today() + '_' + new Date().toTimeString().slice(0, 5).replace(':', '') ; },

  /* ---------- JSON (lossless full backup) ---------- */
  exportJSON() {
    U.download('cafestock-backup-' + this.stamp() + '.json', JSON.stringify(Store.exportData(), null, 2), 'application/json');
  },

  /* ---------- CSV ---------- */
  csvEscape(v) {
    v = String(v == null ? '' : v);
    return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  },

  toCSV(rows) {
    return rows.map(r => r.map(this.csvEscape).join(',')).join('\r\n');
  },

  itemRows() {
    const head = ['Name', 'Category', 'Station', 'Unit', 'Current Stock', 'Min Stock', 'Unit Cost', 'Stock Value', 'Supplier', 'Notes'];
    const rows = Store.state.items.map(i => [
      i.name, i.category, Store.stationOf(i.category), i.unit, i.currentStock, i.minStock,
      i.cost || 0, Math.round(Math.max(0, i.currentStock) * (i.cost || 0) * 100) / 100, i.supplier || '', i.notes || ''
    ]);
    return [head, ...rows];
  },

  txRows(txs) {
    txs = txs || Store.state.transactions;
    const head = ['Date', 'Time', 'Employee', 'Item', 'Action', 'Change', 'Unit', 'Reason', 'Note'];
    const rows = txs.map(t => [
      t.date, new Date(t.ts).toTimeString().slice(0, 8), t.employee, t.itemName,
      (Store.ACTIONS[t.action] || {}).label || t.action, t.delta, t.unit, t.reason, t.note
    ]);
    return [head, ...rows];
  },

  exportItemsCSV() {
    U.download('cafestock-inventory-' + this.stamp() + '.csv', '﻿' + this.toCSV(this.itemRows()), 'text/csv');
  },

  exportTxCSV(txs, name) {
    U.download((name || 'cafestock-transactions-') + this.stamp() + '.csv', '﻿' + this.toCSV(this.txRows(txs)), 'text/csv');
  },

  /* ---------- Excel (.xls, SpreadsheetML — no libraries needed) ---------- */
  exportExcel(sheets, filename) {
    // sheets: [{name, rows: [[...],[...]]}]
    const x = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const cell = v => {
      const t = (typeof v === 'number' && isFinite(v)) ? 'Number' : 'String';
      return '<Cell><Data ss:Type="' + t + '">' + x(v) + '</Data></Cell>';
    };
    const ws = s =>
      '<Worksheet ss:Name="' + x(s.name).slice(0, 31) + '"><Table>' +
      s.rows.map(r => '<Row>' + r.map(cell).join('') + '</Row>').join('') +
      '</Table></Worksheet>';
    const xml =
      '<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?>' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
      sheets.map(ws).join('') + '</Workbook>';
    U.download(filename || 'cafestock-' + this.stamp() + '.xls', xml, 'application/vnd.ms-excel');
  },

  exportFullExcel() {
    this.exportExcel([
      { name: 'Inventory', rows: this.itemRows() },
      { name: 'Transactions', rows: this.txRows() }
    ], 'cafestock-full-' + this.stamp() + '.xls');
  },

  /* ---------- Import ---------- */
  importFile(file, cb) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = reader.result;
        if (file.name.endsWith('.json')) {
          Store.importData(JSON.parse(text));
          cb(null, 'Full backup restored — ' + Store.state.items.length + ' items');
        } else if (file.name.endsWith('.csv')) {
          const n = this.importItemsCSV(text);
          cb(null, n + ' items imported from CSV');
        } else {
          cb('Please choose a .json backup or .csv file');
        }
      } catch (e) {
        cb('Import failed: ' + e.message);
      }
    };
    reader.readAsText(file);
  },

  /* CSV import: matches items by name; updates stock/cost/min, creates new items */
  importItemsCSV(text) {
    const rows = this.parseCSV(text);
    if (!rows.length) throw new Error('Empty CSV');
    const head = rows[0].map(h => h.trim().toLowerCase());
    const col = name => head.findIndex(h => h.includes(name));
    const cName = col('name'), cCat = col('categ'), cUnit = col('unit'),
          cStock = col('current'), cMin = col('min'), cCost = col('cost'),
          cSup = col('supplier'), cNotes = col('note');
    if (cName < 0) throw new Error('CSV needs a "Name" column');
    let n = 0;
    rows.slice(1).forEach(r => {
      const name = (r[cName] || '').trim();
      if (!name) return;
      let item = Store.state.items.find(i => i.name.toLowerCase() === name.toLowerCase());
      if (!item) {
        item = { id: U.id(), name, category: 'Dry Goods', unit: 'PCS', currentStock: 0, minStock: 1, cost: 0, supplier: '', notes: '', photo: '', updatedAt: Date.now() };
        Store.state.items.push(item);
      }
      if (cCat >= 0 && r[cCat]) item.category = r[cCat].trim();
      if (cUnit >= 0 && r[cUnit]) item.unit = r[cUnit].trim();
      if (cStock >= 0 && r[cStock] !== '') item.currentStock = parseFloat(r[cStock]) || 0;
      if (cMin >= 0 && r[cMin] !== '') item.minStock = parseFloat(r[cMin]) || 0;
      if (cCost >= 0 && r[cCost] !== '') item.cost = parseFloat(r[cCost]) || 0;
      if (cSup >= 0) item.supplier = (r[cSup] || '').trim();
      if (cNotes >= 0) item.notes = (r[cNotes] || '').trim();
      item.updatedAt = Date.now();
      n++;
    });
    Store.persist();
    return n;
  },

  parseCSV(text) {
    const rows = []; let row = [], cur = '', inQ = false;
    text = text.replace(/^﻿/, '');
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQ) {
        if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') inQ = false;
        else cur += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cur); cur = '';
        if (row.some(c => c !== '')) rows.push(row);
        row = [];
      } else cur += ch;
    }
    row.push(cur);
    if (row.some(c => c !== '')) rows.push(row);
    return rows;
  }
};
