'use strict';
/*
 * A delete does not ask (#117) and answers at once: every rendered copy of the row shows an inert
 * deleting state until deleteTxn settles, including while the delete waits behind a write on the
 * same row.
 *
 * The page runs against a recording google.script.run, so "before any server call returns" is an
 * ordering the test controls: each response lands only when the test calls its handler. render() is
 * the real row markup (the list row and the editor over TXNS), captured per call, so the deleting
 * state is asserted on what would be on screen at that moment rather than on the intent map alone.
 * 復原 has its own fixture (dashboard_undo).
 *
 * NOT evidence of the live look: that needs the deployed dashboard.
 */
const assert = require('assert');
const { loadPage } = require('./extract_panel');

function row(overrides) {
  return Object.assign({
    id: 'msg-a|1000|120|1234|0', rowId: 'uuid-a', y: 2026, m: 8, d: 12, hm: '09:00', type: '支出',
    amount: 120, charged: 120, mine: null, cat: '飲食', merchant: '星巴克',
    bank: '富邦', last4: '1234', link: '', posted: false
  }, overrides);
}
function other(overrides) {
  return row(Object.assign({ id: 'msg-b|2000|350|5678|0', rowId: 'uuid-b', merchant: '全聯',
    amount: 350, charged: 350, last4: '5678' }, overrides));
}
function serverCopy(list) { return list.map(function (t) { return Object.assign({}, t); }); }

// A write is one updateTxns call; `id` / `patch` name its first item, and a success without
// `results` means every item succeeded. getRecentTxns' success takes a list and hands the page
// the JSON string the server returns.
function recordingRun(rec) {
  let pending = {};
  function take() { const p = pending; pending = {}; return p; }
  const run = {
    withSuccessHandler: function (f) { pending.success = f; return run; },
    withFailureHandler: function (f) { pending.failure = f; return run; },
    updateTxns: function (items) {
      const p = take();
      rec.calls.push({ items: items, id: items[0].id, patch: items[0].patch, failure: p.failure,
        success: function (res) {
          p.success(res && res.results ? res : { ok: true, results: items.map(function (i) { return { id: i.id, ok: true }; }) });
        } });
    },
    deleteTxn: function (arg) { const p = take(); rec.deletes.push({ arg: arg, success: p.success, failure: p.failure }); },
    addTxn: function (fields) { const p = take(); rec.adds.push({ fields: fields, success: p.success, failure: p.failure }); },
    getRecentTxns: function (fp) {
      const p = take();
      rec.reads.push({ fp: fp, failure: p.failure,
        success: function (list) { p.success(JSON.stringify({ ok: true, txns: list, olderFp: 'fp' })); } });
    }
  };
  return run;
}

// Every node records its class toggles, so a dialog opening would be observable.
function domStub() {
  const nodes = {};
  function node(id) {
    const n = { id: id, value: '', disabled: false, hidden: false, innerHTML: '', textContent: '', ops: [] };
    n.classList = { add: function (c) { n.ops.push('+' + c); }, remove: function (c) { n.ops.push('-' + c); }, contains: function () { return false; } };
    return n;
  }
  return {
    /** Ids of the nodes switched on so far. */
    opened: function () { return Object.keys(nodes).filter(function (id) { return nodes[id].ops.indexOf('+on') >= 0; }); },
    activeElement: null,
    getElementById: function (id) { if (!nodes[id]) nodes[id] = node(id); return nodes[id]; },
    querySelector: function () { return null; },
    querySelectorAll: function () { return []; }
  };
}


function harness(initial) {
  const snaps = [];
  const toasts = [];
  const rec = { calls: [], deletes: [], adds: [], reads: [] };
  const doc = domStub();
  let fns = null;
  fns = loadPage({
    TXNS: serverCopy(initial),
    MUTATION_SEQ: 0, INFLIGHT: 0, STALE_DROPPED: false, REFRESHING: false, OLDER_FP: null,
    HISTORY: { complete: true, before: null, loadedFp: null, loading: false, failed: null },
    TEXT_DRAFTS: {}, TEXT_DRAFT_REVISIONS: {}, TEXT_REQUEST_TOKENS: {}, TEXT_WRITE_QUEUES: {},
    TEXT_CANCEL_BLURS: {}, ROW_COMMIT_INTENTS: {}, ACTIVE_COMPOSITIONS: {}, PENDING_REPAINT: false,
    COMPOSITION_FLUSH_SCHEDULED: false, TEXT_ROW_SERIAL: 0, TEXT_REMOVED_ROW_KEYS: {},
    PENDING_ADD_ROWS: {}, ROW_ACTIVE_WRITES: {}, ROW_DELETE_INTENTS: {}, ROW_WRITE_QUEUE: { active: null, items: [] },
    CATEGORY_LIST: ['飲食', '交通'],
    google: { script: { run: recordingRun(rec) } },
    // The real row markup, as every view mounts it: the list row, and the editor sheet.
    render: function () {
      snaps.push(fns.TXNS.map(function (t) { return fns.rowItem(t, { post: true }) + fns.editRow(t); }).join('\n'));
    },
    toast: function (msg, isErr) { toasts.push({ msg: msg, err: !!isErr }); },
    setTimeout: function (fn, ms) { if (!ms) fn(); return 1; },
    document: doc,
    window: { pageXOffset: 0, pageYOffset: 0, scrollTo: function () {} }
  });
  fns.snaps = snaps;
  fns.toasts = toasts;
  fns.calls = rec.calls;
  fns.deletes = rec.deletes;
  fns.reads = rec.reads;
  fns.doc = doc;
  fns.last = function () { return snaps[snaps.length - 1] || ''; };
  // The markup of one row (its editRow), picked out of the last render by its data-erow id.
  fns.rowHtml = function (id) {
    const t = fns.textTxn(id);
    return t ? fns.editRow(t) : '';
  };
  fns.remove = function (id) {
    fns.deleteTxnRow(id);
  };
  return fns;
}

/** The list row and the editor both show it. */
function isDeletingMarkup(html, id) {
  const rowId = id.indexOf('msg-a') === 0 ? 'uuid-a' : 'uuid-b';
  if (html.indexOf('data-row="') >= 0 && html.indexOf('class="trow deleting" data-row="' + rowId + '" aria-busy="true"') < 0) return false;
  return html.indexOf('class="erow deleting" data-erow="' + id + '"') >= 0
    || html.indexOf('class="erow done deleting" data-erow="' + id + '"') >= 0;
}

function run() {
  const base = [row(), other()];
  const A = base[0].id, B = base[1].id;

  // ---- direct path: nothing is asked and the row repaints deleting before deleteTxn returns ----
  const direct = harness(base);
  direct.remove(B);
  assert.strictEqual(direct.deletes.length, 1, 'the delete is sent');
  assert.ok(direct.doc.opened().every(function (id) { return id === 'undoBar'; }), 'no dialog opens; only the 復原 bar does');
  assert.ok(isDeletingMarkup(direct.last(), B), 'the row is rendered deleting before any response lands');
  assert.ok(direct.last().indexOf('刪除中…') >= 0, '刪除中… stands in for its details');
  assert.ok(!isDeletingMarkup(direct.last(), A), 'the other row is untouched');

  // ---- queued path: same state from the moment it is pressed; the edit still goes first ----
  const queued = harness(base);
  const qKey = queued.textRowKey(B);
  queued.captureDraft(qKey, 'merchant', '改名後刪除');
  queued.saveTextDraft(qKey, 'merchant');
  queued.remove(B);
  assert.strictEqual(queued.deletes.length, 0, 'the delete waits behind the merchant write');
  assert.ok(isDeletingMarkup(queued.last(), B), 'a queued delete shows the same deleting state');
  queued.calls[0].success({ ok: true });
  assert.strictEqual(queued.deletes.length, 1, 'the delete is sent after the edit lands');
  assert.strictEqual(queued.deletes[0].arg.id, 'uuid-b');
  assert.ok(isDeletingMarkup(queued.last(), B), 'the edit acknowledgement repaint keeps the deleting state');

  // ---- every control of a deleting row is inert, in the editor and in the list ----
  const inert = harness(base);
  const iKey = inert.textRowKey(B);
  inert.openSplit = iKey;
  const normal = inert.rowHtml(B);
  assert.ok(normal.indexOf(' disabled') < 0, 'a normal row renders nothing disabled');
  assert.ok(normal.indexOf('data-del=') >= 0 && normal.indexOf('data-amt=') >= 0, 'and keeps its 刪除 and split controls');
  inert.ROW_DELETE_INTENTS[iKey] = { sent: true };
  const html = inert.rowHtml(B);
  [/<input class="merin"[^>]* disabled>/, /<input class="num" type="text"[^>]* data-ef="amount"[^>]* disabled>/,
    /<button type="button" data-cat-edit="飲食"[^>]* disabled>/, /<button type="button" data-etype="收入"[^>]* disabled>/,
    /<button type="button" class="edone"[^>]* disabled>/, /<input class="sin[^>]* disabled>/,
    /<button type="button" class="sbtn ok"[^>]* disabled>/].forEach(function (re) {
    assert.ok(re.test(html), 'deleting row renders disabled: ' + re);
  });
  assert.ok(html.indexOf('data-del=') < 0, 'the 刪除 button is gone');
  assert.ok(html.indexOf('data-amt=') < 0, 'and so is the split button');
  assert.ok(html.indexOf('<span class="txdeleting" role="status">刪除中…</span>') >= 0, 'the 刪除中… label replaces it');
  assert.ok(html.indexOf('aria-busy="true"') >= 0, 'the row announces itself busy');
  const t = inert.textTxn(B);
  const listed = inert.rowItem(t, { post: true });
  assert.ok(/<button type="button" class="tmain"[^>]* disabled>/.test(listed), 'the list row does not open its editor');
  assert.ok(listed.indexOf('data-erec') < 0, 'and offers no ✓');
  t.posted = true;
  assert.ok(isDeletingMarkup(inert.editRow(t), B), 'a recorded row being deleted is marked deleting as well');

  // ---- repaints and list adoptions keep the state; it is derived, not stored on the row ----
  const adopt = harness(base);
  adopt.remove(B);
  const sameList = serverCopy(base); sameList[0].cat = '交通';
  adopt.adoptTxns(sameList); adopt.repaint();
  assert.notStrictEqual(adopt.textTxn(B), null);
  assert.ok(isDeletingMarkup(adopt.last(), B), 'an adopted list keeps the deleting state');

  // ---- success: the row leaves at once and never comes back, even with a tick queued behind it ----
  const ok = harness(base);
  ok.remove(B);
  ok.applyEdit(A, 'posted', true);                        // waits behind the delete (a barrier)
  assert.strictEqual(ok.calls.length, 0, 'the tick waits behind the delete');
  ok.deletes[0].success({ ok: true });
  assert.strictEqual(ok.txnById(B), null, 'the delete response removes the row locally');
  assert.ok(ok.last().indexOf('data-erow="' + B + '"') < 0, 'the deleted row is not on screen');
  assert.deepStrictEqual(ok.toasts, [], 'no toast: the 復原 bar already said it');
  assert.strictEqual(ok.calls.length, 1, 'the tick goes out after the delete');
  ok.calls[0].success({ ok: true });
  assert.strictEqual(ok.reads.length, 1, 'one read after the drain');
  const acked = serverCopy([base[0]]); acked[0].posted = true;
  ok.reads[0].success(acked);
  assert.strictEqual(ok.txnById(B), null, 'and the read does not resurrect it');
  assert.strictEqual(ok.txnById(A).posted, true, 'and keeps the tick');

  // ---- failure: the row returns to normal and editable, and its 復原 goes ----
  const fail = harness(base);
  fail.remove(B);
  fail.deletes[0].failure(new Error('找不到該筆交易'));
  assert.strictEqual(fail.ROW_DELETE_INTENTS[fail.textRowKey(B)], undefined, 'the deleting state is cleared');
  assert.ok(fail.txnById(B), 'the row is still listed');
  assert.ok(!isDeletingMarkup(fail.last(), B), 'it repaints normal');
  assert.ok(fail.rowHtml(B).indexOf('data-del=') >= 0 && fail.rowHtml(B).indexOf(' disabled') < 0, 'and editable');
  assert.deepStrictEqual(fail.toasts.slice(-1)[0], { msg: '刪除失敗:找不到該筆交易', err: true });
  assert.strictEqual(fail.UNDO, null, 'there is nothing left to take back');

  // ---- a write failure cancels the queued delete and leaves a later action's 復原 alone ----
  const cancel = harness(base);
  cancel.applyEdit(B, 'amount', 999);
  cancel.remove(B);
  assert.strictEqual(cancel.deletes.length, 0);
  cancel.commitRow(A, true);                              // the owner moves on to another row
  const bar = cancel.UNDO;
  cancel.calls[0].failure(new Error('寫入失敗'));
  assert.strictEqual(cancel.ROW_DELETE_INTENTS[cancel.textRowKey(B)], undefined, 'the queued delete is cancelled');
  assert.strictEqual(cancel.deletes.length, 0, 'and never sent');
  assert.ok(!isDeletingMarkup(cancel.last(), B), 'the row returns to normal');
  assert.ok(bar && cancel.UNDO === bar, 'the other row\'s 復原 is still offered');

  // ---- two deletes in a row: the second is not dropped ----
  // Both join the page-wide write queue: the second is sent once the first is acknowledged.
  const two = harness(base);
  two.remove(B);
  two.remove(A);
  assert.strictEqual(two.deletes.length, 1, 'the first delete is sent; the second waits behind it');
  assert.ok(isDeletingMarkup(two.last(), A) && isDeletingMarkup(two.last(), B), 'both rows show the deleting state');
  two.deletes[0].success({ ok: true });
  assert.ok(isDeletingMarkup(two.last(), A), 'the first success leaves the second still deleting');
  assert.strictEqual(two.deletes.length, 2, 'and then sends it, not drops it');
  two.deletes[1].success({ ok: true });
  assert.strictEqual(two.TXNS.length, 0, 'both complete');
  assert.strictEqual(two.reads.length, 1, 'one read after both deletes');

  // ---- 整天記帳 leaves a deleting row out before its optimistic tick ----
  const bulk = harness(base);
  bulk.applyEdit(B, 'cat', '交通');
  bulk.remove(B);                                        // queued behind the category write
  const callsBefore = bulk.calls.length;
  bulk.bulkPost([A, B]);
  assert.strictEqual(bulk.textTxn(B).posted, false, 'the deleting row is not ticked optimistically');
  assert.strictEqual(bulk.textTxn(A).posted, true, 'the other row is');
  // The bulk row waits in the page-wide write queue behind the category write in flight.
  assert.strictEqual(bulk.calls.length, callsBefore, 'the bulk row waits behind the write in flight');
  bulk.calls[callsBefore - 1].success({ ok: true });
  assert.strictEqual(bulk.calls.length, callsBefore + 1, 'only the other row is written');
  assert.strictEqual(bulk.calls[bulk.calls.length - 1].patch.posted, true);
}

if (require.main === module) {
  run();
  console.log('✓ dashboard_delete_feedback');
} else {
  module.exports = { run };
}
