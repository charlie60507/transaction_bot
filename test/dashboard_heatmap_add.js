'use strict';
const assert = require('assert');
const { loadFns, loadPanel } = require('./extract_panel');

function node(value) {
  return {
    value: value === undefined ? '' : value,
    innerHTML: '',
    classList: { add: function () {}, remove: function () {} }
  };
}

function form(values) {
  const nodes = {};
  Object.keys(values || {}).forEach(function (id) { nodes[id] = node(values[id]); });
  nodes.addOverlay = nodes.addOverlay || node();
  return {
    nodes: nodes,
    getElementById: function (id) { if (!nodes[id]) nodes[id] = node(); return nodes[id]; }
  };
}

function recordingRun(calls) {
  let success, failure;
  const run = {
    withSuccessHandler: function (fn) { success = fn; return run; },
    withFailureHandler: function (fn) { failure = fn; return run; },
    addTxn: function (fields) { calls.push({ fields: fields, success: success, failure: failure }); }
  };
  return run;
}

const FIELDS = {
  'a-date': '2026-08-18', 'a-time': '', 'a-amt': '80', 'a-type': '支出',
  'a-source': '現金', 'a-mer': '午餐', 'a-cat': '飲食'
};

function submitHarness(opts) {
  opts = opts || {};
  const calls = [], renders = [], toasts = [], bars = [], dropped = [];
  const doc = form(Object.assign({}, FIELDS, opts.fields || {}));
  const fns = loadFns(['ensureTextRowKey', 'submitAdd', 'monthScope', 'ymKey', 'txnName', 'fmt'], {
    document: doc, NOW: { year: 2026, month: 12, day: 31 }, closeAddModal: function () {},
    offerUndo: function (text) { bars.push(text); return { text: text }; }, dropUndo: function (bar) { dropped.push(bar.text); }, undoAdd: function () {},
    addHeatDate: opts.contextual === false ? null : '2026-08-12',
    state: Object.assign({ scope: '2026-07', selYear: 2026, selMonth: 7 }, opts.state || {}),
    openHeatDay: opts.openHeatDay === undefined ? '2026-7-5' : opts.openHeatDay,
    TXNS: [], MUTATION_SEQ: 0, TEXT_ROW_SERIAL: 0, PENDING_ADD_ROWS: {}, ROW_DELETE_INTENTS: {},
    nextMutation: function () { return ++fns.MUTATION_SEQ; },
    txnById: function (id) { return fns.TXNS.filter(function (t) { return t.id === id; })[0] || null; },
    settle: function () {},
    drainTextWrite: function () {}, dropTextRowState: function () {}, trySendDelete: function () {},
    resumeRowWrites: function () {}, cancelRowWrites: function () {},
    render: function () { renders.push(true); },
    repaint: function () { renders.push(true); },
    toast: function (message, error) { toasts.push({ message: message, error: !!error }); },
    google: { script: { run: recordingRun(calls) } }
  });
  fns.calls = calls; fns.renders = renders; fns.toasts = toasts; fns.doc = doc; fns.bars = bars; fns.dropped = dropped;
  return fns;
}

function run() {
  const modal = loadPanel({ now: { year: 2026, month: 8, day: 14 } });
  const field = modal.nodes;
  Object.assign(modal.FIRST_LOAD, { state: 'done' });
  modal.ACCOUNT_SOURCES = ['現金'];
  field['a-time'].value = '19:40'; field['a-amt'].value = '9'; field['a-mer'].value = 'old';
  modal.openAddModal('2026-08-20');
  assert.strictEqual(field['a-date'].value, '2026-08-20', 'opening from a day uses its date');
  assert.deepStrictEqual([field['a-time'].value, field['a-amt'].value, field['a-mer'].value], ['', '', ''], 'and clears what was typed before');
  assert.strictEqual(modal.addHeatDate, '2026-08-20', 'the day context is explicit');
  field['a-time'].value = '08:15';
  modal.openAddModal(null);
  assert.strictEqual(field['a-date'].value, '2026-08-14', 'the page ＋ returns to today');
  assert.strictEqual(field['a-time'].value, '', 'and also clears a stale time');
  assert.strictEqual(modal.addHeatDate, null, 'and replaces the day context');

  const same = submitHarness();
  same.submitAdd();
  assert.strictEqual(same.calls.length, 1, 'contextual add writes once');
  assert.deepStrictEqual(
    { scope: same.state.scope, year: same.state.selYear, month: same.state.selMonth, day: same.openHeatDay },
    { scope: '2026-08', year: 2026, month: 8, day: '2026-8-18' },
    'optimistic render targets the final editable date'
  );
  assert.strictEqual(same.TXNS[0].d, 18, 'optimistic row is visible under the final date');
  same.calls[0].success({ id: 'manual-1', hm: '09:05', y: 2026, m: 8, d: 19 });
  assert.deepStrictEqual(
    { id: same.TXNS[0].id, hm: same.TXNS[0].hm, d: same.TXNS[0].d, day: same.openHeatDay },
    { id: 'manual-1', hm: '09:05', d: 19, day: '2026-8-19' },
    'server identity, time, date, and selected detail are reconciled together'
  );

  assert.deepStrictEqual([same.bars, same.toasts], [['已記下 午餐 $80'], []], 'the bar with 復原 replaces the success toast');

  const moved = submitHarness();
  moved.submitAdd();
  moved.openHeatDay = null;
  moved.calls[0].success({ id: 'manual-1', hm: '', y: 2026, m: 8, d: 19 });
  assert.strictEqual(moved.openHeatDay, null, 'a day closed meanwhile is not opened again by the answer');

  const otherMonth = submitHarness({ fields: { 'a-date': '2026-09-02' } });
  otherMonth.submitAdd();
  assert.deepStrictEqual(
    { scope: otherMonth.state.scope, year: otherMonth.state.selYear, month: otherMonth.state.selMonth, day: otherMonth.openHeatDay },
    { scope: '2026-09', year: 2026, month: 9, day: '2026-9-2' },
    'edited date in another month switches the heatmap before the optimistic render'
  );

  const failed = submitHarness();
  failed.submitAdd();
  failed.calls[0].failure(new Error('offline'));
  assert.strictEqual(failed.TXNS.length, 0, 'failed add removes its optimistic row');
  assert.deepStrictEqual(
    { scope: failed.state.scope, year: failed.state.selYear, month: failed.state.selMonth, day: failed.openHeatDay },
    { scope: '2026-07', year: 2026, month: 7, day: '2026-7-5' },
    'failed add restores the previous month and detail selection'
  );
  assert.ok(failed.toasts[0].error && failed.toasts[0].message.indexOf('新增失敗:') === 0,
    'failed add keeps the existing visible error toast');

  assert.deepStrictEqual(failed.dropped, ['已記下 午餐 $80'], 'and takes the 復原 bar away');

  const page = submitHarness({ contextual: false });
  page.submitAdd();
  assert.deepStrictEqual(
    { scope: page.state.scope, year: page.state.selYear, month: page.state.selMonth, day: page.openHeatDay },
    { scope: '2026-07', year: 2026, month: 7, day: '2026-7-5' },
    'page-level add does not acquire heatmap navigation effects'
  );

  // A day cell opens that day; its button opens the add form on the same date.
  let stopped = 0, opened = null;
  const p = loadPanel({ now: { year: 2026, month: 8, day: 28 } });
  Object.assign(p.FIRST_LOAD, { state: 'done' });
  const button = { getAttribute: () => '2026-08-20' }, cell = { getAttribute: () => '2026-8-20' };
  p.fakes['[data-dayadd]'] = [button]; p.fakes['[data-hday]'] = [cell];
  p.attach();
  cell.onclick.call(cell);
  assert.strictEqual(p.openHeatDay, '2026-8-20', 'a day cell opens its day');
  const day = p.nodes['sheet-list'].innerHTML;
  assert.ok(day.includes('data-dayadd="2026-08-20">＋ 在這天新增</button>') && day.includes('這天沒有交易'), 'an empty day says so and can still be added to');
  p.openAddModal = date => { opened = date; };
  button.onclick.call(button, { stopPropagation() { stopped++; } });
  assert.deepStrictEqual([stopped, opened], [1, '2026-08-20'], 'the button opens the matching date');
}

if (require.main === module) {
  run();
  console.log('✓ dashboard_heatmap_add');
} else {
  module.exports = { run };
}
