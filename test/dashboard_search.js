'use strict';
const assert = require('assert');
const fs = require('fs');
const { loadPanel, PANEL } = require('./extract_panel');

function T(partial) {
  return Object.assign({
    id: 'id', y: 2026, m: 8, d: 10, hm: '10:00', merchant: 'x', cat: '其他',
    type: '支出', amount: 1, charged: 1, bank: '富邦'
  }, partial);
}

function ids(hits) { return hits.map(function (t) { return t.id; }); }

function run() {
  const src = fs.readFileSync(PANEL, 'utf8');
  assert.ok(src.indexOf('id="q" type="search" placeholder="店家、類別或金額" aria-label="搜尋交易"') >= 0, 'one field, on the 搜尋 page');

  const txns = [
    T({ id: 'starbucks-aug', merchant: '星巴克 信義', cat: '飲食', amount: 1350, charged: 1350, y: 2026, m: 8, d: 12, hm: '09:00' }),
    T({ id: 'starbucks-jul', merchant: '星巴克 南京', cat: '飲食', amount: 120, charged: 120, y: 2026, m: 7, d: 3, hm: '18:00' }),
    T({ id: 'exact-350', merchant: '全聯', cat: '日用', amount: 350, charged: 350, y: 2026, m: 8, d: 1 }),
    T({ id: 'charged-350', merchant: '聚餐', cat: '飲食', amount: 200, charged: 350, y: 2026, m: 6, d: 20 }),
    T({ id: 'income-pay', merchant: '薪水', cat: '薪資', type: '收入', amount: 80000, charged: 80000, y: 2026, m: 5, d: 5 }),
    T({ id: 'bank-only', merchant: '無名店', cat: '其他', bank: '國泰', amount: 99, charged: 99, y: 2026, m: 3, d: 1 })
  ];
  const fns = page(txns);

  assert.deepStrictEqual(ids(fns.searchHits(txns, '星巴克')).sort(), ['starbucks-aug', 'starbucks-jul'].sort());
  assert.deepStrictEqual(ids(fns.searchHits(txns, '薪資')), ['income-pay']);
  assert.deepStrictEqual(ids(fns.searchHits(txns, '飲食')).sort(), ['starbucks-aug', 'starbucks-jul', 'charged-350'].sort());

  const amt = ids(fns.searchHits(txns, '350')).sort();
  assert.deepStrictEqual(amt, ['charged-350', 'exact-350'].sort());
  assert.ok(amt.indexOf('starbucks-aug') < 0, '350 must not match amount 1350');
  assert.deepStrictEqual(ids(fns.searchHits(txns, '$350')).sort(), amt);
  assert.deepStrictEqual(ids(fns.searchHits(txns, '1,350')), ['starbucks-aug']);

  assert.deepStrictEqual(ids(fns.searchHits(txns, '國泰')), [], 'bank is not a search field');
  assert.deepStrictEqual(ids(fns.searchHits(txns, '2026')), [], 'date is not a search field');

  const ordered = ids(fns.searchHits(txns, '飲食'));
  assert.deepStrictEqual(ordered, ['starbucks-aug', 'starbucks-jul', 'charged-350'], 'newest date first');

  const many = [];
  for (let i = 0; i < 45; i++) many.push(T({ id: 'm' + i, merchant: '連鎖店', amount: 10 + i, charged: 10 + i, d: 1 + (i % 28) }));
  const capFns = page(many);
  assert.strictEqual(capFns.searchHits(many, '連鎖店').length, 45);
  const html = capFns.searchPanel('連鎖店');
  assert.strictEqual((html.match(/class="trow"/g) || []).length, 40);
  assert.ok(html.indexOf('45 筆 · 還有 5 筆') >= 0, 'the count says how many are not shown');
  assert.ok(html.indexOf('class="erow"') < 0, 'results are rows; a tap opens the one editor');

  // An empty field lists the newest rows, so the page is useful before a word is typed.
  const blank = capFns.searchPanel('  ');
  assert.ok(blank.indexOf('最新的 40 筆') >= 0);
  assert.strictEqual((blank.match(/class="trow"/g) || []).length, 40);
  assert.ok(blank.indexOf('data-row="m27"') >= 0 && blank.indexOf('data-row="m28"') < 0, 'the newest days, not the first rows of the sheet');
  assert.ok(fns.searchPanel('沒有這家').indexOf('找不到「沒有這家」的交易') >= 0);
  assert.ok(fns.searchPanel('<b>').indexOf('<b>') < 0, 'the query is escaped');

  runRows();
  runIme();
}

function page(rows) {
  const p = loadPanel({ now: { year: 2026, month: 8, day: 31 } });
  p.FIRST_LOAD.state = 'done';
  p.HISTORY = { complete: true, before: null, loadedFp: null, loading: false, failed: null };
  p.TXNS = rows;
  return p;
}

function count(html, part) { return html.split(part).length - 1; }

// Each result says when, where and whether it is still 待記帳: a search spans every month.
function runRows() {
  const rows = [
    T({ id: 'timed', merchant: '咖啡 信義', y: 2026, m: 8, d: 28, hm: '08:42', posted: true }),
    T({ id: 'untimed', merchant: '咖啡 南京', y: 2026, m: 3, d: 1, hm: '', type: '轉帳', posted: false }),
    T({ id: 'lastyear', merchant: '咖啡 板橋', y: 2025, m: 1, d: 5, hm: '23:59', type: '收入', posted: true, cat: '' })
  ];
  const p = page(rows), html = p.searchPanel('咖啡');
  const metas = html.match(/<span class="tmeta">.*?<\/span>/g).map(function (m) { return m.replace(/<[^>]*>/g, ''); });
  assert.deepStrictEqual(metas, ['其他 · 8/28 週五 · 富邦 08:42', '其他 · 待記帳 · 3/1 週日 · 富邦 · 轉帳', '選類別 · 2025/1/5 週日 · 富邦 23:59 · 收入']);
  assert.strictEqual(count(html, 'data-edit="'), 3, 'every result opens the editor');
  assert.strictEqual(count(html, 'class="tpost"'), 0, 'and none is posted by a stray tap');
}

// Model the render targets and make writes to the #app shell detach its descendants.
function runIme() {
  const nodes = {};
  const timers = [];
  const txn = T({ id: 'match', merchant: '全聯' });
  // Everything but the shell's own two landmarks is there from the start: mountShell() makes those.
  function target(id) {
    return { id: id, innerHTML: '', textContent: '', value: '', style: {}, setAttribute: function () {}, querySelectorAll: function () { return []; },
      querySelector: function () { return null; }, focus: function () {}, appendChild: function () {},
      classList: { add: function () {}, remove: function () {}, contains: function () { return false; } } };
  }
  const doc = {
    activeElement: null, body: target('body'),
    getElementById: function (id) {
      if (!nodes[id] && id !== 'q' && id !== 'dashboard-content') nodes[id] = target(id);
      return nodes[id] || null;
    },
    querySelector: function () { return null; },
    querySelectorAll: function () { return []; }
  };
  nodes.app = {
    setAttribute: function () {},
    querySelector: function () { return null; },
    querySelectorAll: function () { return []; },
    set innerHTML(html) {
      if (nodes.q) nodes.q.isConnected = false;
      doc.activeElement = null;
      assert.ok(html.includes('id="q"'));
      assert.ok(html.includes('id="dashboard-controls"'));
      assert.ok(html.includes('id="dashboard-content"'));
      nodes.q = { tagName: 'INPUT', id: 'q', value: '', isConnected: true, attributes: [],
        selectionStart: 0, selectionEnd: 0,
        setSelectionRange: function () { throw new Error('search owns its selection'); },
        focus: function () { doc.activeElement = this; } };
      nodes['dashboard-content'] = target('dashboard-content');
    }
  };
  const h = page([txn]);
  h.document = doc;
  h.setTimeout = function (fn, ms) { if (!ms) timers.push(fn); return timers.length; };
  h.state.tab = 'search';
  h.render();
  const q = nodes.q;
  q.focus();
  function fire(type, value, ev) {
    if (value !== undefined) q.value = value;
    q['on' + type].call(q, ev || {});
    assert.strictEqual(nodes.q, q, 'render retains the mounted search input');
    assert.strictEqual(q.isConnected, true);
    assert.strictEqual(doc.activeElement, q, 'search retains focus');
  }
  function flush() { while (timers.length) timers.shift()(); }
  function content() { return nodes['dashboard-content'].innerHTML; }

  fire('compositionstart');
  fire('input', 'ㄑ', { isComposing: true });
  assert.strictEqual(h.state.q, 'ㄑ', 'composing input refreshes the results without replacing the field');
  h.repaint();
  h.render();
  assert.strictEqual(nodes.q, q);
  assert.strictEqual(doc.activeElement, q);
  assert.strictEqual(q.value, 'ㄑ');
  assert.ok(!content().includes('最新的'));
  fire('compositionend', '全');
  flush();
  assert.strictEqual(h.state.q, '全');
  assert.ok(content().includes('data-row="match"'));

  fire('compositionstart');
  fire('input', '全ㄌ');
  assert.strictEqual(h.state.q, '全ㄌ');
  // Reproduce the observed failure: the selected characters are visible while
  // the native input still reports composition and no compositionend has arrived.
  fire('input', '全聯', { isComposing: true });
  assert.strictEqual(h.state.q, '全聯');
  assert.ok(content().includes('data-row="match"'), 'candidate selection shows results before composition ends');
  fire('compositionend', '全ㄌ');
  fire('input', '全聯');
  flush();
  assert.strictEqual(h.state.q, '全聯', 'the final input wins over the queued composition callback');

  fire('input', '全聯ㄉ', { isComposing: true });
  assert.strictEqual(h.state.q, '全聯ㄉ', 'input remains synchronized even without a start event');
  fire('compositionend', '全聯');
  fire('input', 'latin');
  assert.strictEqual(h.state.q, 'latin');
  assert.ok(!content().includes('data-row="match"'));
  // Some composition updates precede the changed DOM value and deliver no input.
  fire('compositionstart');
  fire('compositionupdate', '全ㄌ');
  q.value = '全聯';
  flush();
  assert.strictEqual(h.state.q, '全聯');
  assert.ok(content().includes('data-row="match"'));
  fire('blur', '');
  flush();
  assert.strictEqual(h.state.q, '', 'blur reconciles a native value change without input');

  fire('change', '全聯');
  assert.strictEqual(h.state.q, '全聯', 'native change synchronizes the text');
  fire('input', 'latin');
  fire('input', '');
  assert.ok(content().includes('最新的'));

  fire('input', '全聯');
  fire('search', '');
  assert.ok(content().includes('最新的'), 'the native clear event brings the newest rows back');
  fire('input', '全聯');
  let prevented = 0;
  const escape = { key: 'Escape', preventDefault: function () { prevented++; } };
  fire('compositionstart');
  fire('keydown', '全聯ㄉ', escape);
  assert.strictEqual(prevented, 0);
  assert.strictEqual(q.value, '全聯ㄉ');
  fire('compositionend', '全聯');
  fire('keydown', undefined, Object.assign({ keyCode: 229 }, escape));
  assert.strictEqual(prevented, 0);
  fire('keydown', undefined, escape);
  assert.strictEqual(prevented, 1);
  assert.strictEqual(q.value, '');
  assert.ok(content().includes('最新的'));
}

if (require.main === module) {
  run();
  console.log('✓ dashboard_search');
} else {
  module.exports = { run };
}
