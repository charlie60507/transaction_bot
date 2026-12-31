'use strict';
/*
 * 復原 (#117): five seconds to take back a post (one row or a whole day), an add or a delete, and
 * restoreTxn, the server half of a delete's 復原.
 *
 * The whole page runs against the real server functions over a fake sheet, one answer at a time, so a
 * press lands exactly before, during or after the write it takes back, and that write or the 復原
 * itself can fail. Whatever the order, the page and the sheet must end up the same (AC14).
 *
 * The fake sheet parses a value written with setValues again, as Google Sheets does ("0123" becomes
 * 123, "7-11" a date) and carries copyTo as it is, so moving a row by values would show up here.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadPanel } = require('./extract_panel');
const { loadServer, EditableSheet, txnRow, HEADERS, wire } = require('./dashboard_recent_ack');

const BOT = path.resolve(__dirname, '..', 'sidebar', 'cards_transaction_bot.js');

/** What Google Sheets makes of a value a script writes into an ordinary cell. */
function parsed(v) {
  if (typeof v !== 'string') return v;
  if (/^\d+$/.test(v)) return Number(v);
  if (/^\d{1,2}-\d{1,2}$/.test(v)) return new Date('2026-07-11T04:00:00Z');
  return v;
}
class ParsingSheet extends EditableSheet {
  getRange(row, col, numRows, numCols) {
    const sheet = this, range = super.getRange(row, col, numRows, numCols), write = range.setValues;
    range.setValues = function (values) { write.call(range, values.map(line => line.map(parsed))); return range; };
    range.setValue = function (v) { return range.setValues([[v]]); };
    range.paste = function (values) { write.call(range, values); };
    range.copyTo = function (target) { if (sheet.onCopy) sheet.onCopy(); target.paste(range.getValues()); };
    return range;
  }
}

function rows() {
  return [
    HEADERS.slice(),
    txnRow('r1', new Date('2026-09-20T04:00:00Z'), 'm1', 100, '1111', '早餐', { 0: true }),
    txnRow('r2', new Date('2026-09-25T04:30:00Z'), 'm2', 200, '0123', '7-11', { 7: 'https://mail/m2', 11: 150 }),
    txnRow('r3', new Date('2026-09-25T09:00:00Z'), 'm3', 300, '3333', '晚餐', { 10: '' }),
    txnRow('r4', new Date('2026-10-01T05:00:00Z'), 'm4', 400, '4444', '加油')
  ];
}
function setup() {
  const sheet = new ParsingSheet(rows()), server = loadServer(sheet);
  const deleted = server.sheets.Deleted = new ParsingSheet([HEADERS.slice()]);
  return { sheet, deleted, server };
}
function ids(sheet) { return sheet.rows.slice(1).map(r => r[12]); }
function cells(sheet, id) { return sheet.rows.find(r => r[12] === id); }

// ---------------------------------------------------------------- server: restoreTxn
function testRestoreServer() {
  const { sheet, deleted, server } = setup();
  const before = rows();
  const bot = fs.readFileSync(BOT, 'utf8');
  server.TZ = 'Asia/Taipei';
  vm.runInContext(['readDeletedRows_', 'makeDedupKey_', 'makeDedupKeyFromRow_', 'makeLooseDedupKey_', 'makeLooseDedupKeyFromRow_']
    .map(n => new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}\\n').exec(bot)[0]).join('\n'), server);
  /** The import's three dedup sets, built as appendLast7DaysToSheet builds them. */
  function dedupHasR2(when) {
    const ss = { getSheetByName: n => server.sheets[n] };
    const existing = sheet.rows.slice(1).concat(server.readDeletedRows_(ss, 13));
    const row = before[2];
    assert.ok(existing.some(r => server.makeDedupKeyFromRow_(r) === server.makeDedupKeyFromRow_(row)), when + ': strict key');
    assert.ok(existing.some(r => server.makeLooseDedupKeyFromRow_(r) === server.makeLooseDedupKeyFromRow_(row)), when + ': loose key');
    assert.ok(existing.some(r => String(r[8]) === 'm2'), when + ': MessageId');
  }
  let steps = 0;
  const hook = s => { const del = s.deleteRow.bind(s); s.deleteRow = n => { del(n); steps++; dedupHasR2('after a row left a sheet'); }; };
  hook(sheet); hook(deleted);
  server.SpreadsheetApp.flush = () => { steps++; dedupHasR2('at a flush'); };

  assert.deepStrictEqual(wire(server.deleteTxn({ id: 'r2' })), { ok: true });
  assert.deepStrictEqual([ids(sheet), ids(deleted)], [['r1', 'r3', 'r4'], ['r2']]);
  assert.deepStrictEqual(cells(deleted, 'r2'), before[2], 'the copy in Deleted keeps every cell as it was ("0123" and "7-11" stay text)');

  assert.deepStrictEqual(wire(server.restoreTxn({ id: 'r2' })), { ok: true });
  assert.deepStrictEqual(sheet.rows, before, 'the row is back at its date, every cell and its 交易 ID the same');
  assert.deepStrictEqual(ids(deleted), [], 'and gone from Deleted');
  assert.ok(steps >= 3, 'the dedup index was checked in between');

  // Again: nothing to do, nothing changes.
  assert.deepStrictEqual(wire(server.restoreTxn({ id: 'r2' })), { ok: true });
  assert.deepStrictEqual(sheet.rows, before, 'repeating it changes nothing');
  assert.throws(() => server.restoreTxn({ id: 'nope' }), /找不到該筆交易/);

  // A crash after the row was written and before it left Deleted: a retry finishes the move.
  server.deleteTxn({ id: 'r2' });
  const real = deleted.deleteRow;
  deleted.deleteRow = () => { throw new Error('crash'); };
  assert.throws(() => server.restoreTxn({ id: 'r2' }), /crash/);
  assert.deepStrictEqual([ids(sheet), ids(deleted)], [['r1', 'r2', 'r3', 'r4'], ['r2']], 'a crash leaves it in both sheets, never in neither');
  deleted.deleteRow = real;
  server.restoreTxn({ id: 'r2' });
  assert.deepStrictEqual([sheet.rows, ids(deleted)], [before, []], 'and a retry finishes it, once');

  // A crash before anything was written leaves it in Deleted only.
  server.deleteTxn({ id: 'r2' });
  deleted.onCopy = () => { throw new Error('crash'); };
  assert.throws(() => server.restoreTxn({ id: 'r2' }), /crash/);
  deleted.onCopy = null;
  assert.deepStrictEqual(ids(deleted), ['r2'], 'still in Deleted');

  // Columns that no longer line up are refused rather than written into the wrong ones.
  const odd = setup();
  odd.server.deleteTxn({ id: 'r2' });
  odd.deleted.rows.forEach(r => r.splice(11, 1));
  assert.throws(() => odd.server.restoreTxn({ id: 'r2' }), /欄位不一致/);
  assert.deepStrictEqual(ids(odd.sheet), ['r1', 'r3', 'r4'], 'and nothing is written');

  // The LINE bot's undo goes through the same copy.
  const held = setup();
  const lined = held.server.deleteTxn({ id: 'r2' }, { ss: { getSheetByName: n => held.server.sheets[n] }, sh: held.sheet });
  assert.strictEqual(lined, 'deleted');
  assert.deepStrictEqual(cells(held.deleted, 'r2'), before[2], 'the LINE path keeps the cells too');
}

// ---------------------------------------------------------------- the page on that server
function connect() {
  const s = setup();
  const p = loadPanel({ now: { year: 2026, month: 10, day: 2 } });
  let at = 0;
  /** Answer the oldest call still out: 'ok' runs it, 'fail' refuses it before anything is written. */
  s.answer = function (how) {
    const c = p.calls[at++];
    if (how === 'fail') { c.failure(new Error('斷線')); return c; }
    let res;
    try { res = s.server[c.fn](...wire(c.args)); } catch (e) { c.failure(e); return c; }
    c.success(typeof res === 'string' ? res : wire(res));
    return c;
  };
  s.out = () => p.calls.length - at;
  s.next = () => p.calls[at] && p.calls[at].fn;
  s.server.saveHomeSnapshot = () => ({ ok: true });
  s.server.createAccountSource = () => { throw new Error('unused'); };
  s.drain = () => { while (s.out()) s.answer('ok'); };
  s.p = p;
  s.drain();
  assert.ok(p.dataReady() && p.HISTORY.complete, 'precondition: the page is loaded');
  return s;
}
const FIELDS = ['rowId', 'y', 'm', 'd', 'hm', 'type', 'amount', 'charged', 'mine', 'cat', 'merchant', 'bank', 'last4', 'posted'];
function view(list) {
  // A row just added has no `charged` yet; the page reads that as its amount (chargedOf).
  return wire(list).map(t => Object.assign({ charged: t.amount }, t)).map(t => FIELDS.map(f => String(t[f] == null ? '' : t[f])).join('|')).sort();
}
function bar(p) { return p.nodes.undoBar.classes.has('on') ? p.nodes.undoText.textContent : null; }

const ACTIONS = {
  post: { run: p => p.commitRow('r4', true), text: '已記帳 加油' },
  putBack: { run: p => p.commitRow('r1', false), text: '已放回待記帳 早餐' },
  day: { run: p => p.bulkPost(['r2', 'r3'], '9/25 週五的 '), text: '9/25 週五的 2 筆已記帳' },
  delete: { run: p => p.deleteTxnRow('r2'), text: '已刪除 7-11' },
  add: { text: '已記下 咖啡 $85', run: p => {
    Object.entries({ 'a-date': '2026-09-28', 'a-time': '08:15', 'a-amt': '85', 'a-type': '支出', 'a-source': '國泰', 'a-mer': '咖啡', 'a-cat': '飲食' })
      .forEach(([id, v]) => { p.nodes[id].value = v; });
    p.submitAdd();
  } }
};

/** Every action × pressed before, during or after its write × that write × the 復原 itself. */
function testOrders() {
  let n = 0;
  Object.keys(ACTIONS).forEach(name => ['queued', 'running', 'landed'].forEach(when => ['ok', 'fail'].forEach(first => ['ok', 'fail'].forEach(second => {
    if (name === 'add' && when === 'queued') return;             // an add never waits in the queue
    const label = [name, when, 'write ' + first, '復原 ' + second].join(' / ');
    const s = connect(), p = s.p, act = ACTIONS[name], start = view(p.TXNS);
    if (when === 'queued') p.applyEdit('r1', 'cat', '交通');      // something else is already on its way
    act.run(p);
    assert.strictEqual(bar(p), act.text, label + ': 復原 is offered at the tap');
    assert.notDeepStrictEqual(view(p.TXNS.filter(t => !p.isRowDeleting(t))), start, label + ': the page shows the action at once');
    if (when === 'landed') s.answer(first);
    const offered = bar(p) !== null;
    assert.strictEqual(offered, !(when === 'landed' && first === 'fail'), label + ': no 復原 for a write that failed');
    p.nodes.undoBtn.onclick();
    assert.strictEqual(bar(p), null, label + ': a press takes the bar away');
    if (when === 'queued') s.answer('ok');
    if (when === 'running') s.answer(first);
    if (when === 'queued' && p.INFLIGHT) s.answer(first);
    // What is left is the 復原 itself, and a read or two around it.
    while (p.INFLIGHT) s.answer(s.next() === 'getRecentTxns' ? 'ok' : second);
    const sheetNow = view(s.server.getAllTxns());
    assert.deepStrictEqual(view(p.TXNS), sheetNow, label + ': the page agrees with the sheet before any refresh');
    s.drain();
    assert.deepStrictEqual(view(p.TXNS), sheetNow, label + ': and after it');
    if (second === 'ok') {
      const expected = when === 'queued' ? start.map(x => x.replace(/^(r1\|.*)\|飲食\|/, '$1|交通|')) : start;
      assert.deepStrictEqual(sheetNow, expected, label + ': the sheet is back to its earlier state');
    }
    const both = ids(s.sheet).filter(id => ids(s.deleted).indexOf(id) >= 0);
    assert.deepStrictEqual(both, [], label + ': no row is in both sheets');
    assert.ok(Object.keys(p.PENDING_ADD_ROWS).length === 0 && Object.keys(p.ROW_DELETE_INTENTS).length === 0, label + ': no state is left behind');
    n++;
  }))));
  assert.strictEqual(n, 56);
}

/** A delete whose answer was lost (it landed, the page heard a failure) is taken back all the same. */
function testLostAnswer() {
  const s = connect(), p = s.p, before = s.sheet.rows.map(r => r.slice());
  p.deleteTxnRow('r2');
  const call = p.last('deleteTxn');
  p.nodes.undoBtn.onclick();
  s.server.deleteTxn(wire(call.args[0]));
  s.answer('fail');
  assert.strictEqual(s.next(), 'restoreTxn', 'the restore follows the delete');
  s.drain();
  assert.deepStrictEqual(s.sheet.rows, before, 'the sheet is as it was');
  assert.ok(p.textTxn('r2'), 'and so is the page');
}

// ---------------------------------------------------------------- the five seconds
function testBar() {
  const s = connect(), p = s.p;
  p.commitRow('r4', true);
  const timer = p.timers.filter(t => t.live && t.ms === 5000);
  assert.strictEqual(timer.length, 1, 'one five-second timer');
  // A second action takes the bar over, with five seconds of its own.
  p.commitRow('r2', true);
  assert.strictEqual(bar(p), '已記帳 7-11');
  assert.ok(!timer[0].live && p.timers.filter(t => t.live && t.ms === 5000).length === 1, 'the first timer cannot take the new bar away');
  p.fire(5000);
  assert.strictEqual(bar(p), null, 'the bar leaves after five seconds');
  const sent = p.calls.length;
  p.nodes.undoBtn.onclick();
  assert.strictEqual(p.calls.length, sent, 'and nothing can be taken back any more');
  s.drain();
  assert.ok(cells(s.sheet, 'r4')[0] === true && cells(s.sheet, 'r2')[0] === true, 'both posts stand');

  // An edit is not one of the four actions.
  p.applyEdit('r4', 'cat', '交通');
  assert.strictEqual(bar(p), null, 'an edit offers none');
}

/** Delete does not ask: the 刪除 button sends it and closes the editor. */
function testDeleteDoesNotAsk() {
  const s = connect(), p = s.p, key = p.ensureTextRowKey(p.textTxn('r2'));
  p.openEditor(key);
  const btn = { getAttribute: k => (k === 'data-trow' ? key : p.textTxn(key).id) };
  p.fakes['[data-del]'] = [btn];
  p.attach();
  btn.onclick({ stopPropagation() {} });
  assert.strictEqual(p.sent('deleteTxn').length, 1, 'one tap deletes');
  assert.strictEqual(p.nodes['sheet-edit'].innerHTML, '', 'and the editor closes');
  assert.strictEqual(bar(p), '已刪除 7-11', 'with 復原 on offer');
}

/** 復原 of a post also takes back the merchant and the amount that press committed. */
function testPostWithDrafts() {
  const s = connect(), p = s.p, key = p.ensureTextRowKey(p.textTxn('r4')), start = view(p.TXNS);
  p.captureDraft(key, 'merchant', '加油站');
  p.commitRow(key, true, 450);
  assert.deepStrictEqual(wire(p.last('updateTxns').args[0]), [{ id: 'r4', patch: { posted: true, amount: 450, merchant: '加油站' } }], 'one write carries all three');
  s.drain();
  assert.deepStrictEqual([cells(s.sheet, 'r4')[4], cells(s.sheet, 'r4')[5]], [450, '加油站']);
  p.nodes.undoBtn.onclick();
  assert.strictEqual(p.draftValue(p.textTxn(key), 'merchant'), '加油', 'the field shows the earlier name again');
  s.drain();
  assert.deepStrictEqual(view(s.server.getAllTxns()), start, 'the sheet has all three back');
  assert.deepStrictEqual(view(p.TXNS), start);
}

/** 完成並記帳 in the editor, with an amount (and a name) typed and not saved yet. */
function finishInEditor(p, id, amount, merchant) {
  const key = p.ensureTextRowKey(p.textTxn(id));
  p.openEditor(key);
  p.document.querySelector = sel => (sel === '[data-ef="amount"]' ? { value: String(amount) } : null);
  if (merchant) p.captureDraft(key, 'merchant', merchant);
  p.finishEdit(key);
  p.document.querySelector = () => null;
}
function row(p, id) { const t = p.textTxn(id); return [t.posted, t.amount, t.merchant]; }
function atRest(s, label) {
  const p = s.p, sheetNow = view(s.server.getAllTxns());
  // An amount edited here keeps its old `charged` until the refresh, so that field is left out before it.
  const own = list => list.map(line => line.split('|').filter((v, i) => FIELDS[i] !== 'charged').join('|'));
  assert.deepStrictEqual(own(view(p.TXNS)), own(sheetNow), label + ': the page agrees with the sheet before any refresh');
  s.drain();
  assert.deepStrictEqual(view(p.TXNS), sheetNow, label + ': and after it');
  assert.deepStrictEqual(Object.keys(p.ROW_COMMIT_INTENTS), [], label + ': no state is left behind');
}

/** Post, 復原, and post again with a typed amount before the first answer: the second post counts,
 *  whichever of the writes fail and whether the first was running, queued or landed. */
function testPostAgain() {
  const firsts = { row: p => p.commitRow('r4', true), 'with drafts': p => finishInEditor(p, 'r4', 450, '加油站'), day: p => p.bulkPost(['r4'], '') };
  Object.keys(firsts).forEach(name => ['running', 'queued', 'landed'].forEach(when => ['', '中油'].forEach(merchant => {
    for (let n = 0; n < 8; n++) {
      const how = [0, 1, 2].map(i => (n >> i & 1 ? 'fail' : 'ok'));
      const label = [name, when, merchant || 'same name', how.join(' ')].join(' / ');
      const s = connect(), p = s.p;
      if (when === 'queued') p.applyEdit('r1', 'cat', '交通');
      firsts[name](p);
      if (when === 'landed') s.answer('ok');
      p.nodes.undoBtn.onclick();
      assert.deepStrictEqual(row(p, 'r4'), [false, 400, '加油'], label + ': 復原 shows at once');
      finishInEditor(p, 'r4', 250, merchant);
      const wanted = [true, 250, merchant || '加油'];
      assert.deepStrictEqual(row(p, 'r4'), wanted, label + ': the second post and its amount show at once');
      assert.strictEqual(bar(p), '已記帳 ' + wanted[2], label + ': with a 復原 of its own');
      let i = 0;
      while (p.INFLIGHT) s.answer(s.next() === 'getRecentTxns' ? 'ok' : how[i++] || 'ok');
      if (how.indexOf('fail') < 0) assert.deepStrictEqual(row(p, 'r4'), wanted, label + ': and stand');
      atRest(s, label);
    }
  })));

  // The list's ✓, and 復原 of the second post, still before the first answer.
  const s = connect(), p = s.p, start = view(p.TXNS);
  p.commitRow('r4', true); p.nodes.undoBtn.onclick();
  p.commitRow('r4', true);
  assert.strictEqual(row(p, 'r4')[0], true, '✓ posts it again');
  p.nodes.undoBtn.onclick();
  assert.strictEqual(row(p, 'r4')[0], false);
  while (p.INFLIGHT) s.answer('ok');
  atRest(s, 'taken back twice');
  assert.deepStrictEqual(view(p.TXNS), start, 'the sheet is back to its earlier state');
}

/** 放回待記帳 while the post is still on its way follows it too; the same press twice is sent once. */
function testPutBackWhilePosting() {
  ['ok', 'fail'].forEach(first => ['ok', 'fail'].forEach(second => {
    const s = connect(), p = s.p, label = ['put back', first, second].join(' / ');
    p.commitRow('r4', true); p.commitRow('r4', true);
    assert.strictEqual(p.ROW_WRITE_QUEUE.items.length, 0, label + ': a repeated press adds no write');
    p.commitRow('r4', false);
    assert.strictEqual(row(p, 'r4')[0], false, label + ': it shows at once');
    s.answer(first); s.answer(second);
    atRest(s, label);
    assert.strictEqual(cells(s.sheet, 'r4')[0] === true, first === 'ok' && second === 'fail', label);
  }));

  // The post fails, and so does 復原 of the put-back behind it: the row was never posted.
  const lost = connect();
  lost.p.commitRow('r4', true); lost.p.commitRow('r4', false); lost.p.nodes.undoBtn.onclick();
  assert.strictEqual(row(lost.p, 'r4')[0], true, 'posted again at once');
  while (lost.p.INFLIGHT) lost.answer(lost.next() === 'getRecentTxns' ? 'ok' : 'fail');
  assert.strictEqual(row(lost.p, 'r4')[0], false);
  atRest(lost, 'all of it fails');

  // The post itself still waits for an earlier save of the name: nothing typed after it is lost.
  const s = connect(), p = s.p, key = p.ensureTextRowKey(p.textTxn('r4'));
  p.captureDraft(key, 'merchant', '加油站'); p.saveTextDraft(key, 'merchant');
  p.commitRow(key, true);
  p.commitRow(key, false);
  finishInEditor(p, 'r4', 250);
  while (p.INFLIGHT) s.answer('ok');
  atRest(s, 'behind a name');
  assert.deepStrictEqual(row(p, 'r4'), [true, 250, '加油站']);
}

const CASES = { testRestoreServer, testOrders, testLostAnswer, testBar, testDeleteDoesNotAsk, testPostWithDrafts, testPostAgain, testPutBackWhilePosting };
function run() { Object.keys(CASES).forEach(n => CASES[n]()); }

if (require.main === module) {
  run();
  console.log('✓ dashboard_undo');
} else {
  module.exports = { run, CASES };
}
