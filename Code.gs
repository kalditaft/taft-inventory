/**
 * CaféStock — Google Sheets sync backend (Google Apps Script).
 *
 * SETUP (one time, ~3 minutes — full guide in GOOGLE_SHEETS_SETUP.md):
 *  1. Create a new Google Sheet (this becomes your backup).
 *  2. Extensions → Apps Script, delete any code there, paste this whole file.
 *  3. Deploy → New deployment → type "Web app".
 *       - Execute as: Me
 *       - Who has access: Anyone with the link
 *  4. Copy the web app URL and paste it into CaféStock → Settings → Google Sheets.
 *
 * The full app state is stored losslessly in a hidden "_data" sheet
 * (chunked, because a cell holds max 50,000 characters). Readable
 * "Inventory" and "Transactions" sheets are also rendered so you can
 * view your data directly in Google Sheets.
 */

var CHUNK = 45000;

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) || 'pull';
  if (action === 'ping') return json_({ ok: true, app: 'cafestock' });
  return json_({ ok: true, data: readState_() });
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.action === 'push') {
      writeState_(body.data);
      renderReadableSheets_(body.data);
      return json_({ ok: true, savedAt: new Date().toISOString() });
    }
    if (body.action === 'pull') return json_({ ok: true, data: readState_() });
    return json_({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function sheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

/* ---- lossless JSON storage, chunked down column A of "_data" ---- */
function writeState_(data) {
  var s = sheet_('_data');
  s.clearContents();
  var str = JSON.stringify(data);
  var rows = [];
  for (var i = 0; i < str.length; i += CHUNK) rows.push([str.substr(i, CHUNK)]);
  s.getRange(1, 1, rows.length, 1).setValues(rows);
  s.hideSheet();
}

function readState_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var s = ss.getSheetByName('_data');
  if (!s || s.getLastRow() === 0) return null;
  var vals = s.getRange(1, 1, s.getLastRow(), 1).getValues();
  var str = vals.map(function (r) { return r[0]; }).join('');
  if (!str) return null;
  return JSON.parse(str);
}

/* ---- human-readable mirror sheets ---- */
function renderReadableSheets_(data) {
  var inv = sheet_('Inventory');
  inv.clearContents();
  var rows = [['Name', 'Category', 'Unit', 'Current Stock', 'Min Stock', 'Unit Cost', 'Stock Value', 'Supplier', 'Notes']];
  (data.items || []).forEach(function (i) {
    rows.push([i.name, i.category, i.unit, i.currentStock, i.minStock, i.cost || 0,
      Math.max(0, i.currentStock) * (i.cost || 0), i.supplier || '', i.notes || '']);
  });
  inv.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  inv.setFrozenRows(1);

  var tx = sheet_('Transactions');
  tx.clearContents();
  var trows = [['Date', 'Time', 'Employee', 'Item', 'Action', 'Change', 'Unit', 'Reason', 'Note']];
  (data.transactions || []).slice(0, 2000).forEach(function (t) {
    trows.push([t.date, new Date(t.ts).toLocaleTimeString(), t.employee, t.itemName,
      t.action, t.delta, t.unit, t.reason || '', t.note || '']);
  });
  tx.getRange(1, 1, trows.length, trows[0].length).setValues(trows);
  tx.setFrozenRows(1);
}
