/* Depop Resale Tracker. Local-first: saved on the phone, synced to a Google Sheet. */
(function () {
  'use strict';
  var K = 'depop.v1';
  var S = { items: [], payouts: [], pay: { type: 'profit', value: 0 }, queue: [], cfg: { url: '', key: '' }, role: '' };
  try { Object.assign(S, JSON.parse(localStorage.getItem(K)) || {}); } catch (e) { /* start fresh */ }
  var tab = 'listed', range = 'month', open = null, busy = false, retry = null;

  var $ = function (s) { return document.querySelector(s); };
  function el(t, p) { var e = Object.assign(document.createElement(t), p || {}); e.append.apply(e, [].slice.call(arguments, 2)); return e; }
  function n(v) { return Number(v) || 0; }
  function money(v) { return (v < -0.004 ? '-$' : '$') + Math.abs(v).toFixed(2); }
  function today() { var d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }
  function uid() { return window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function save() { try { localStorage.setItem(K, JSON.stringify(S)); } catch (e) { banner('This browser is not letting the app save on this phone.'); } }
  function banner(t) { $('#banner').textContent = t || ''; $('#banner').hidden = !t; }
  function status(t, kind) { $('#sync').textContent = t; $('#sync').className = 'sync ' + (kind || ''); }
  function owner() { return S.role !== 'seller'; }

  function net(i) { return n(i.soldPrice) - n(i.fees) - n(i.shipping) - n(i.cost); }
  function cut(i) {
    if (i.status !== 'sold') return 0;
    var r = n(i.payValue) ? { type: i.payType, value: n(i.payValue) } : S.pay;
    if (r.type === 'flat') return n(r.value);
    return Math.max(0, Math.round((r.type === 'profit' ? net(i) : n(i.soldPrice)) * n(r.value)) / 100);
  }

  /* ---------- sync ---------- */
  function listFor(t) { return t === 'Items' ? S.items : S.payouts; }
  function applyLocal(o) {
    if (o.tab === 'Settings') { S.pay = { type: o.row.type, value: n(o.row.value) }; return; }
    var list = listFor(o.tab), id = o.op === 'delete' ? o.id : o.row.id;
    var i = list.findIndex(function (r) { return r.id === id; });
    if (o.op === 'delete') { if (i >= 0) list.splice(i, 1); }
    else if (i >= 0) list[i] = o.row; else list.push(o.row);
  }
  function change(o) { applyLocal(o); S.queue.push(o); save(); render(); sync(); }
  function put(t, row) { change({ op: 'upsert', tab: t, row: row }); }
  function drop(t, id) { change({ op: 'delete', tab: t, id: id }); }

  function sync() {
    if (!S.cfg.url || !S.cfg.key) { status('Local only'); return; }
    if (busy) return;
    busy = true; clearTimeout(retry);
    var sent = S.queue.slice();
    status(sent.length ? 'Saving…' : 'Syncing…', 'wait');
    fetch(S.cfg.url, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow',
      body: JSON.stringify({ key: S.cfg.key, action: sent.length ? 'apply' : 'list', ops: sent })
    }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) {
      if (!j.ok) { var e = new Error(j.error); e.fatal = true; throw e; }
      S.queue = S.queue.filter(function (q) { return sent.indexOf(q) < 0; });
      S.role = j.role;
      banner(j.refused ? j.refused + ' change(s) were not allowed with this key and were undone.' : '');
      // Wipe guard: an empty sheet never silently replaces records held on this phone.
      if (!j.items.length && !j.payouts.length && S.items.length + S.payouts.length && !sent.length && !S.queue.length) {
        $('#push').hidden = false; status('Sheet is empty', 'bad'); save(); render(); return;
      }
      $('#push').hidden = true;
      S.items = j.items; S.payouts = j.payouts; S.pay = j.pay;
      S.queue.forEach(applyLocal);
      save(); if (!open) render();
      status(S.queue.length ? 'Saving…' : 'Synced', S.queue.length ? 'wait' : 'ok');
      if (S.queue.length) retry = setTimeout(sync, 0);
    }).catch(function (e) {
      if (e.fatal) { banner('Sheet error: ' + e.message); status('Sheet error', 'bad'); }
      else { status(S.queue.length ? S.queue.length + ' waiting' : 'Offline', 'wait'); retry = setTimeout(sync, 30000); }
    }).then(function () { busy = false; });
  }

  /* ---------- screens ---------- */
  function field(label, name, type, val, req) {
    var i = el('input', { name: name, type: type, value: val == null ? '' : val, required: !!req });
    if (type === 'number') { i.step = '0.01'; i.min = '0'; i.inputMode = 'decimal'; }
    return el('label', {}, label, i);
  }
  function data(f) { return Object.fromEntries(new FormData(f)); }
  function itemFields(i) {
    return el('div', { className: 'grid' }, field('Item', 'name', 'text', i.name, true), field('Brand', 'brand', 'text', i.brand),
      field('Size', 'size', 'text', i.size), field('What we paid', 'cost', 'number', i.cost),
      field('List price', 'listPrice', 'number', i.listPrice), field('Date listed', 'listedDate', 'date', i.listedDate || today()));
  }
  function soldFields(i) {
    return el('div', { className: 'grid' }, field('Sold for', 'soldPrice', 'number', i.soldPrice || i.listPrice, true),
      field('Date sold', 'soldDate', 'date', i.soldDate || today(), true),
      field('Depop fees', 'fees', 'number', i.fees), field('Shipping we paid', 'shipping', 'number', i.shipping));
  }
  function button(text, fn, cls) { return el('button', { type: 'button', textContent: text, onclick: fn, className: cls || '' }); }
  function form(body, label, onSave) {
    var f = el('form', {}, body, el('div', { className: 'row' }, el('button', { className: 'p', textContent: label }),
      button('Cancel', function () { open = null; render(); })));
    f.onsubmit = function (e) { e.preventDefault(); var d = data(f); open = null; onSave(d); };
    return f;
  }
  function card(i) {
    var sold = i.status === 'sold', c = el('div', { className: 'card' });
    c.append(el('div', { className: 'top' }, el('strong', { textContent: i.name }), el('span', { className: 'pill' + (sold ? ' sold' : ''), textContent: money(n(sold ? i.soldPrice : i.listPrice)) })),
      el('div', { className: 'mut', textContent: [i.brand, i.size, 'paid ' + money(n(i.cost)), sold ? 'sold ' + i.soldDate : 'listed ' + (i.listedDate || '')].filter(Boolean).join(' · ') }),
      el('div', { textContent: sold ? (owner() ? 'Seller ' + money(cut(i)) + ' · you keep ' + money(net(i) - cut(i)) : 'You earned ' + money(cut(i))) : '' }));
    function now() { return S.items.find(function (x) { return x.id === i.id; }) || i; }
    if (open && open.id === i.id) {
      if (open.mode === 'sell') c.append(form(soldFields(i), 'Save sale', function (d) { put('Items', Object.assign({}, now(), d, { status: 'sold' })); }));
      if (open.mode === 'edit') c.append(form(itemFields(i), 'Save changes', function (d) { put('Items', Object.assign({}, now(), d)); }));
      if (open.mode === 'del') c.append(form(el('p', { textContent: 'Delete this item for good?' }), 'Yes, delete', function () { drop('Items', i.id); }));
    } else {
      var go = function (mode) { return function () { open = { id: i.id, mode: mode }; render(); }; };
      var row = el('div', { className: 'row' }, button(sold ? 'Edit sale' : 'Mark sold', go('sell'), sold ? '' : 'p'), button('Edit item', go('edit')));
      if (sold) row.append(button('Undo sale', function () { put('Items', Object.assign({}, now(), { status: 'listed', payType: '', payValue: '' })); }));
      if (owner() || !sold) row.append(button('Delete', go('del')));
      c.append(row);
    }
    return c;
  }
  function chips(box, opts, cur, set) {
    $(box).replaceChildren.apply($(box), opts.map(function (o) { return button(o[1], function () { set(o[0]); render(); }, o[0] === cur ? 'p' : ''); }));
  }
  function fill(box, nodes) { $(box).replaceChildren.apply($(box), nodes); }
  function sum(a, f) { return a.reduce(function (t, x) { return t + f(x); }, 0); }
  function drawList() {
    var q = $('#q').value.toLowerCase(), key = tab === 'sold' ? 'soldDate' : 'listedDate';
    var rows = S.items.filter(function (i) { return (i.status === 'sold') === (tab === 'sold') && [i.name, i.brand, i.size].join(' ').toLowerCase().indexOf(q) >= 0; })
      .sort(function (a, b) { return String(b[key] || '').localeCompare(String(a[key] || '')); });
    fill('#list', rows.length ? rows.map(card) : [el('div', { className: 'card mut', textContent: tab === 'sold' ? 'No sales here yet.' : 'No listed items. Tap + Add item.' })]);
  }
  function render() {
    chips('#range', [['month', 'This month'], ['all', 'All time']], range, function (v) { range = v; });
    var sold = S.items.filter(function (i) { return i.status === 'sold'; }), listed = S.items.filter(function (i) { return i.status !== 'sold'; });
    var per = sold.filter(function (i) { return range === 'all' || String(i.soldDate).indexOf(today().slice(0, 7)) === 0; });
    var stats = [['Items sold', per.length], ['Sales', money(sum(per, function (i) { return n(i.soldPrice); }))],
      [owner() ? 'Seller earned' : 'You earned', money(sum(per, cut))],
      [owner() ? 'Still owed to seller' : 'Still owed to you', money(sum(sold, cut) - sum(S.payouts, function (p) { return n(p.amount); }))]];
    if (owner()) stats.push(['Your profit', money(sum(per, function (i) { return net(i) - cut(i); }))], ['Unsold (our cost)', listed.length + ' · ' + money(sum(listed, function (i) { return n(i.cost); }))]);
    fill('#stats', stats.map(function (s) { return el('div', { className: 'card stat' }, el('div', { className: 'mut', textContent: s[0] }), el('div', { className: 'num', textContent: s[1] })); }));
    chips('#tabs', [['listed', 'Listed (' + listed.length + ')'], ['sold', 'Sold (' + sold.length + ')']], tab, function (v) { tab = v; open = null; });
    drawList();
    $('#payForm').hidden = !owner(); $('#payoutForm').hidden = !owner();
    fill('#payouts', S.payouts.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).map(function (p) {
      var r = el('div', { className: 'row' }, el('span', { textContent: p.date + ' · ' + money(n(p.amount)) + ' ' + (p.note || '') }));
      if (owner()) { var b = button('Remove', function () { if (b.textContent === 'Remove') b.textContent = 'Tap again to remove'; else drop('Payouts', p.id); }); r.append(b); }
      return r;
    }));
    $('#payNow').textContent = !n(S.pay.value) ? 'Pay rate is not set yet.' : S.pay.type === 'flat' ? money(n(S.pay.value)) + ' per sale' : S.pay.value + '% of ' + (S.pay.type === 'sale' ? 'sale price' : 'profit');
    if (!$('#payForm').contains(document.activeElement)) { $('#payType').value = S.pay.type; $('#payValue').value = S.pay.value || ''; }
  }

  function clearAdd() { $('#addForm').reset(); $('#addForm').elements.listedDate.value = today(); }
  $('#addFields').append(itemFields({}));
  $('#addForm').onsubmit = function (e) {
    e.preventDefault(); var d = data(e.target); tab = 'listed'; clearAdd();
    put('Items', Object.assign({ id: uid(), status: 'listed' }, d));
  };
  $('#payoutFields').append(field('Amount paid', 'amount', 'number', '', true), field('Date', 'date', 'date', today(), true), field('Note', 'note', 'text'));
  $('#payoutForm').onsubmit = function (e) {
    e.preventDefault(); var d = data(e.target); e.target.reset(); e.target.elements.date.value = today();
    put('Payouts', Object.assign({ id: uid() }, d));
  };
  $('#payForm').onsubmit = function (e) {
    e.preventDefault(); document.activeElement.blur();
    put('Settings', { id: 'pay', type: $('#payType').value, value: n($('#payValue').value) });
  };
  $('#q').oninput = drawList;
  $('#gear').onclick = function () { $('#settings').hidden = !$('#settings').hidden; $('#url').value = S.cfg.url; $('#key').value = S.cfg.key; };
  $('#connect').onclick = function () { S.cfg = { url: $('#url').value.trim(), key: $('#key').value.trim() }; S.role = ''; banner(''); save(); $('#settings').hidden = true; sync(); };
  $('#push').onclick = function () {
    S.items.forEach(function (r) { S.queue.push({ op: 'upsert', tab: 'Items', row: r }); });
    S.payouts.forEach(function (r) { S.queue.push({ op: 'upsert', tab: 'Payouts', row: r }); });
    $('#push').hidden = true; save(); sync();
  };
  window.addEventListener('online', sync);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) sync(); });
  render(); sync();
  if (!S.cfg.url) $('#settings').hidden = false;
})();
