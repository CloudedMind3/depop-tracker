/**
 * Depop Resale Tracker: Google Apps Script backend.
 * Script properties needed: OWNER_KEY and SELLER_KEY (two different long strings).
 * The seller key can add and edit items and sales. Only the owner key can change
 * pay, record payouts, or delete a sold item. Every change is copied to a Log tab.
 */
var TABS = {
  Items: ['id', 'name', 'brand', 'size', 'cost', 'listPrice', 'listedDate', 'status',
    'soldPrice', 'soldDate', 'fees', 'shipping', 'payType', 'payValue', 'updatedAt'],
  Payouts: ['id', 'date', 'amount', 'note', 'updatedAt'],
  Settings: ['id', 'type', 'value', 'updatedAt'],
  Log: ['when', 'who', 'op', 'tab', 'id', 'data']
};
var NUMS = ['cost', 'listPrice', 'soldPrice', 'fees', 'shipping', 'payValue', 'amount', 'value', 'updatedAt'];

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var props = PropertiesService.getScriptProperties();
    var owner = props.getProperty('OWNER_KEY'), seller = props.getProperty('SELLER_KEY');
    if (!owner || !seller || owner === seller) return json_({ ok: false, error: 'Set two different keys, OWNER_KEY and SELLER_KEY, in Script properties.' });
    var role = body.key === owner ? 'owner' : body.key === seller ? 'seller' : '';
    if (!role) return json_({ ok: false, error: 'unauthorized' });
    var refused = 0;
    if (body.action === 'apply') {
      (body.ops || []).forEach(function (op) { if (!apply_(op, role)) refused++; });
    } else if (body.action !== 'list') {
      return json_({ ok: false, error: 'unknown action' });
    }
    return json_({ ok: true, role: role, refused: refused, items: read_('Items'), payouts: read_('Payouts'), pay: pay_() });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (x) { /* not held */ }
  }
}

function doGet() { return json_({ ok: true, message: 'Resale tracker backend is running.' }); }

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function apply_(op, role) {
  var tab = op.tab;
  if (tab !== 'Items' && tab !== 'Payouts' && tab !== 'Settings') return false;
  if (tab !== 'Items' && role !== 'owner') return false;
  var id = String(op.op === 'delete' ? op.id || '' : (op.row && op.row.id) || '');
  if (!id) return false;
  var old = read_(tab).filter(function (r) { return r.id === id; })[0];
  if (op.op === 'delete') {
    if (tab === 'Items' && role !== 'owner' && old && old.status === 'sold') return false;
    if (old) sheet_(tab).deleteRow(find_(tab, id));
  } else if (op.op === 'upsert') {
    var row = {};
    TABS[tab].forEach(function (h) { row[h] = op.row[h]; });
    if (tab === 'Items') {
      // The server, not the phone, decides the pay rate attached to a sale.
      var rate = old && old.status === 'sold' && old.payValue ? { type: old.payType, value: old.payValue } : pay_();
      var locked = row.status === 'sold' && rate.value > 0;
      row.payType = locked ? rate.type : '';
      row.payValue = locked ? rate.value : '';
    }
    row.updatedAt = Date.now();
    write_(tab, row);
  } else return false;
  var log = sheet_('Log');
  put_(log, log.getLastRow() + 1, 'Log', [new Date().toISOString(), role, op.op, tab, id, JSON.stringify(op.op === 'delete' ? old || {} : op.row)]);
  return true;
}

function sheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, TABS[name].length).setValues([TABS[name]]);
    sh.setFrozenRows(1);
  }
  return sh;
}

// Text cells are formatted as plain text first, so "=..." is never read as a formula.
function put_(sh, at, tab, vals) {
  if (at > sh.getMaxRows()) sh.insertRowAfter(sh.getMaxRows());
  var range = sh.getRange(at, 1, 1, vals.length);
  range.setNumberFormats([TABS[tab].map(function (h) { return NUMS.indexOf(h) >= 0 ? '0.##' : '@'; })]);
  range.setValues([vals]);
}

function find_(tab, id) {
  var sh = sheet_(tab), last = sh.getLastRow();
  if (last < 2) return -1;
  var ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === id) return i + 2;
  return -1;
}

function write_(tab, row) {
  var sh = sheet_(tab);
  var vals = TABS[tab].map(function (h) {
    var v = row[h];
    if (v === undefined || v === null || v === '') return '';
    return NUMS.indexOf(h) >= 0 ? Number(v) || 0 : String(v);
  });
  var at = find_(tab, String(row.id));
  put_(sh, at > 0 ? at : sh.getLastRow() + 1, tab, vals);
}

function read_(tab) {
  var sh = sheet_(tab), last = sh.getLastRow();
  if (last < 2) return [];
  var tz = Session.getScriptTimeZone();
  return sh.getRange(2, 1, last - 1, TABS[tab].length).getValues().filter(function (r) { return r[0]; }).map(function (r) {
    var o = {};
    TABS[tab].forEach(function (h, i) {
      var v = r[i];
      if (v instanceof Date) v = Utilities.formatDate(v, tz, 'yyyy-MM-dd');
      o[h] = NUMS.indexOf(h) >= 0 ? Number(v) || 0 : String(v == null ? '' : v);
    });
    return o;
  });
}

function pay_() {
  var p = read_('Settings').filter(function (r) { return r.id === 'pay'; })[0];
  return p ? { type: p.type, value: p.value } : { type: 'profit', value: 0 };
}
