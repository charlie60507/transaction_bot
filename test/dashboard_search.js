'use strict';
const assert = require('assert');
const fs = require('fs');
const { loadFns, extractFunction, extractInlineScript, PANEL } = require('./extract_panel');

function T(partial) {
  return Object.assign({
    id: 'id', y: 2026, m: 8, d: 10, hm: '10:00', merchant: 'x', cat: '其他',
    type: '支出', amount: 1, charged: 1, bank: '富邦'
  }, partial);
}

function ids(hits) { return hits.map(function (t) { return t.id; }); }

function run() {
  const src = fs.readFileSync(PANEL, 'utf8');
  assert.ok(src.indexOf('placeholder="搜尋…"') >= 0);
  assert.strictEqual(src.indexOf('搜尋商店'), -1);
  assert.ok(/tabs button[\s\S]*?openHeatDay=null; render\(\);/.test(src), 'tab switch keeps state.q');
  assert.ok(/id="q"/.test(src));

  const txns = [
    T({ id: 'starbucks-aug', merchant: '星巴克 信義', cat: '飲食', amount: 1350, charged: 1350, y: 2026, m: 8, d: 12, hm: '09:00' }),
    T({ id: 'starbucks-jul', merchant: '星巴克 南京', cat: '飲食', amount: 120, charged: 120, y: 2026, m: 7, d: 3, hm: '18:00' }),
    T({ id: 'exact-350', merchant: '全聯', cat: '日用', amount: 350, charged: 350, y: 2026, m: 8, d: 1 }),
    T({ id: 'charged-350', merchant: '聚餐', cat: '飲食', amount: 200, charged: 350, y: 2026, m: 6, d: 20 }),
    T({ id: 'income-pay', merchant: '薪水', cat: '薪資', type: '收入', amount: 80000, charged: 80000, y: 2026, m: 5, d: 5 }),
    T({ id: 'bank-only', merchant: '無名店', cat: '其他', bank: '國泰', amount: 99, charged: 99, y: 2026, m: 3, d: 1 })
  ];
  const fns = loadFns(['numericQuery', 'txnMatchesQuery', 'searchHits', 'searchPanel'], {
    TXNS: txns,
    SEARCH_CAP: 40,
    HISTORY: { complete: true },
    state: { q: '' },
    esc: function (s) { return String(s); },
    editRow: function (t) { return '<div class="erow" data-erow="' + t.id + '"></div>'; }
  });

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
  const capFns = loadFns(['numericQuery', 'txnMatchesQuery', 'searchHits', 'searchPanel'], {
    TXNS: many,
    SEARCH_CAP: 40,
    HISTORY: { complete: true },
    state: { q: '連鎖' },
    esc: function (s) { return String(s); },
    editRow: function (t) { return '<div class="erow" data-erow="' + t.id + '"></div>'; }
  });
  assert.strictEqual(capFns.searchHits(many, '連鎖店').length, 45);
  const html = capFns.searchPanel('連鎖店');
  assert.strictEqual((html.match(/class="erow"/g) || []).length, 40);
  assert.ok(html.indexOf('還有 5 筆') >= 0);
  assert.ok(html.indexOf('class="erow"') >= 0, 'results are editRow, not txnRow');

  runIme();
}


// ---- search box IME (#105): the box joins the shared composition guard ----
const SEARCH_KEY = 'search\u001fq';
const IME_FNS = ['hasActiveComposition', 'markComposition', 'releaseComposition', 'isImeKeyEvent',
  'focusKey', 'focusMatches', 'focusIndex', 'repaint',
  'onSearchInput', 'onSearchCompositionStart', 'onSearchCompositionEnd', 'onSearchBlur', 'onSearchKeydown',
  'resetSearchComposition', 'attach'];

/** A counting render() and a queued setTimeout, in the style of dashboard_paid_tick_repaint.js.
 *  render() ends in attach(), as the real one does, with a stub document whose #app has no
 *  controls and whose #q is a fresh fake input each time. */
function imeHarness() {
  const renders = { n: 0 };
  const timers = [];
  const qs = [];
  const app = { querySelectorAll: function () { return []; }, querySelector: function () { return null; } };
  const doc = {
    activeElement: null,
    getElementById: function (id) {
      if (id === 'app') return app;
      if (id === 'q') { const q = fakeQ(); qs.push(q); return q; }
      return null;
    },
    querySelectorAll: function () { return []; }
  };
  const h = loadFns(IME_FNS, {
    state: { q: '' },
    ACTIVE_COMPOSITIONS: {}, PENDING_REPAINT: false, COMPOSITION_FLUSH_SCHEDULED: false,
    SEARCH_COMPOSITION_KEY: SEARCH_KEY,
    TEXT_DRAFTS: {},
    syncTextCopies: function () { throw new Error('search typing must not sync text-draft copies'); },
    captureDraft: function () { throw new Error('search typing must not capture a text draft'); },
    setTimeout: function (fn) { timers.push(fn); return timers.length; },
    document: doc,
    window: { pageXOffset: 0, pageYOffset: 0, scrollTo: function () {} }
  });
  h.render = function () { renders.n++; h.attach(); };
  h.renders = renders;
  h.qs = qs;
  h.flushTimers = function () { while (timers.length) timers.shift()(); };
  h.pendingTimers = function () { return timers.length; };
  return h;
}

function fakeQ() {
  return { tagName: 'INPUT', id: 'q', value: '', isConnected: true, attributes: [],
    focus: function () {}, setSelectionRange: function () {} };
}

/** Fire one of #q's bound handlers with `this` set to the box, as the browser does. */
function fire(q, type, value, ev) {
  if (value !== undefined) q.value = value;
  return q['on' + type].call(q, ev || {});
}

function runIme() {
  const script = extractInlineScript(fs.readFileSync(PANEL, 'utf8'));
  assert.ok(script.indexOf("var SEARCH_COMPOSITION_KEY='search\\u001fq';") >= 0,
    'the search composition key is the fixed constant the fixture uses');

  // Source: attach() resets a fresh #q and binds its composition events to the named handlers.
  const attachSrc = extractFunction(script, 'attach');
  assert.ok(/resetSearchComposition\(\);/.test(attachSrc), 'attach resets the fresh #q composition mark');
  assert.ok(/q\.oninput=onSearchInput;/.test(attachSrc), 'attach binds the named input handler');
  assert.ok(/q\.oncompositionstart=onSearchCompositionStart;/.test(attachSrc), 'attach binds #q compositionstart');
  assert.ok(/q\.oncompositionend=onSearchCompositionEnd;/.test(attachSrc), 'attach binds #q compositionend');
  assert.ok(/q\.onblur=onSearchBlur;/.test(attachSrc), 'attach binds #q blur');
  assert.ok(/q\.onkeydown=onSearchKeydown;/.test(attachSrc), 'attach binds the named keydown handler');
  assert.ok(/repaint\(\)/.test(extractFunction(script, 'onSearchInput')), 'the named input handler calls repaint()');
  assert.ok(!/handleTextKeydown|captureDraft|syncTextCopies/.test(extractFunction(script, 'onSearchKeydown')
    + extractFunction(script, 'onSearchInput') + extractFunction(script, 'onSearchCompositionStart')
    + extractFunction(script, 'onSearchCompositionEnd')), 'search handlers never touch the text-draft store');

  // Criteria 2 and 3: composing input does not render; compositionend renders once on the next task.
  let h = imeHarness();
  h.render();
  let q = h.qs[h.qs.length - 1];
  h.renders.n = 0;
  fire(q, 'compositionstart', 'ㄑ');
  assert.strictEqual(h.hasActiveComposition(), true, 'compositionstart marks the search box');
  fire(q, 'input', 'ㄑ');
  fire(q, 'input', 'ㄑㄩㄢ');
  assert.strictEqual(h.renders.n, 0, 'input during composition does not repaint');
  assert.strictEqual(h.state.q, 'ㄑㄩㄢ', 'input during composition still updates state.q');
  h.repaint();
  assert.strictEqual(h.renders.n, 0, 'a server-side repaint() is deferred while the box composes');
  assert.strictEqual(h.PENDING_REPAINT, true, 'and recorded as pending');
  fire(q, 'compositionend', '全');
  assert.strictEqual(h.renders.n, 0, 'compositionend does not detach the box synchronously');
  assert.strictEqual(h.state.q, '全', 'compositionend takes the committed value');
  assert.strictEqual(h.hasActiveComposition(), false, 'compositionend releases the mark');
  h.flushTimers();
  assert.strictEqual(h.renders.n, 1, 'exactly one render follows the commit');
  assert.strictEqual(h.PENDING_REPAINT, false);

  // Criterion 3, Chromium order: a trailing input between compositionend and the flush.
  h = imeHarness(); h.render(); q = h.qs[h.qs.length - 1]; h.renders.n = 0;
  fire(q, 'compositionstart', '全ㄌ');
  fire(q, 'input', '全ㄌㄧㄢ');
  fire(q, 'compositionend', '全聯');
  fire(q, 'input', '全聯');
  assert.strictEqual(h.renders.n, 0, 'the trailing input does not render ahead of the flush');
  assert.strictEqual(h.state.q, '全聯', 'the trailing input value is the one rendered');
  h.flushTimers();
  assert.strictEqual(h.renders.n, 1, 'the trailing input adds no second render');

  // Compositionend with no pending repaint and no mark still renders the committed text once.
  h = imeHarness(); h.render(); q = h.qs[h.qs.length - 1]; h.renders.n = 0;
  fire(q, 'compositionend', '聯');
  assert.strictEqual(h.renders.n, 0);
  h.flushTimers();
  assert.strictEqual(h.renders.n, 1, 'a commit without a seen compositionstart still renders once, deferred');

  // Criterion 4: Latin input renders once per input.
  h = imeHarness(); h.render(); q = h.qs[h.qs.length - 1]; h.renders.n = 0;
  ['s', 'st', 'sta', 'star'].forEach(function (v, i) {
    fire(h.qs[h.qs.length - 1], 'input', v);
    assert.strictEqual(h.renders.n, i + 1, 'Latin input renders on every keystroke');
    assert.strictEqual(h.state.q, v);
  });

  // Criterion 5: Escape clears; IME Escape/Enter belongs to the IME.
  h = imeHarness(); h.render(); q = h.qs[h.qs.length - 1]; h.renders.n = 0;
  h.state.q = '全聯';
  let prevented = 0;
  const pd = function () { prevented++; };
  fire(q, 'keydown', undefined, { key: 'Escape', isComposing: true, preventDefault: pd });
  fire(q, 'keydown', undefined, { key: 'Escape', keyCode: 229, preventDefault: pd });
  fire(q, 'keydown', undefined, { key: 'Enter', isComposing: true, preventDefault: pd });
  assert.strictEqual(prevented, 0, 'an IME key event is not prevented');
  assert.strictEqual(h.state.q, '全聯', 'Escape while composing does not clear the search');
  assert.strictEqual(h.renders.n, 0);
  fire(q, 'keydown', undefined, { key: 'Escape', preventDefault: pd });
  assert.strictEqual(prevented, 1, 'plain Escape is prevented');
  assert.strictEqual(h.state.q, '', 'plain Escape clears the search');
  assert.strictEqual(h.renders.n, 1, 'and renders once');

  // Secondary safety: blur on a connected box releases a stuck mark and flushes the pending repaint.
  h = imeHarness(); h.render(); q = h.qs[h.qs.length - 1]; h.renders.n = 0;
  fire(q, 'compositionstart', 'ㄑ');
  h.repaint();
  fire(q, 'blur');
  assert.strictEqual(h.hasActiveComposition(), false, 'blur releases a stuck search mark');
  h.flushTimers();
  assert.strictEqual(h.renders.n, 1, 'the deferred repaint then flushes once');
  fire(h.qs[h.qs.length - 1], 'blur');
  assert.strictEqual(h.pendingTimers(), 0, 'a blur with no mark changes nothing');

  // Criterion 7: a direct render() mid-composition (a Settings save handler) binds a fresh #q,
  // driven through the real attach(); the stranded mark and its pending repaint are cleared.
  h = imeHarness(); h.render(); q = h.qs[h.qs.length - 1]; h.renders.n = 0;
  fire(q, 'compositionstart', 'ㄑ');
  fire(q, 'input', 'ㄑㄩ');
  h.repaint();
  assert.strictEqual(h.PENDING_REPAINT, true);
  q.isConnected = false;
  h.render();
  assert.strictEqual(h.renders.n, 1);
  assert.strictEqual(h.ACTIVE_COMPOSITIONS[SEARCH_KEY], undefined, 'attach clears the stranded search mark');
  assert.strictEqual(h.hasActiveComposition(), false, 'the page is not frozen');
  assert.strictEqual(h.PENDING_REPAINT, false, 'the render that ran satisfied the deferred repaint');
  h.flushTimers();
  assert.strictEqual(h.renders.n, 1, 'no deferred render fires from that composition');
  fire(h.qs[h.qs.length - 1], 'input', 'ㄑㄩa');
  assert.strictEqual(h.renders.n, 2, 'the next Latin input renders once');

  // Criterion 7, merchant mark only: attach() leaves the guard state untouched.
  h = imeHarness();
  h.ACTIVE_COMPOSITIONS['text-row-1\u001fmerchant'] = true;
  h.PENDING_REPAINT = true;
  h.attach();
  assert.deepStrictEqual(Object.keys(h.ACTIVE_COMPOSITIONS), ['text-row-1\u001fmerchant'],
    'attach never resets a merchant mark');
  assert.strictEqual(h.PENDING_REPAINT, true, 'nor the pending repaint the merchant guard holds');

  // Both marks: attach clears only the search mark and keeps the pending repaint for the merchant.
  h = imeHarness();
  h.ACTIVE_COMPOSITIONS['text-row-1\u001fmerchant'] = true;
  h.ACTIVE_COMPOSITIONS[SEARCH_KEY] = true;
  h.PENDING_REPAINT = true;
  h.attach();
  assert.deepStrictEqual(Object.keys(h.ACTIVE_COMPOSITIONS), ['text-row-1\u001fmerchant']);
  assert.strictEqual(h.PENDING_REPAINT, true, 'another active composition keeps the pending repaint');

  // Criterion 8: late compositionend / blur from a detached #q changes nothing.
  h = imeHarness(); h.render();
  const oldQ = h.qs[h.qs.length - 1];
  oldQ.isConnected = false;
  h.render();
  const newQ = h.qs[h.qs.length - 1];
  h.renders.n = 0;
  fire(newQ, 'compositionstart', 'ㄌ');
  h.state.q = 'ㄌ';
  fire(oldQ, 'compositionend', '舊');
  fire(oldQ, 'blur');
  assert.strictEqual(h.ACTIVE_COMPOSITIONS[SEARCH_KEY], true, 'a detached box cannot release the newer mark');
  assert.strictEqual(h.state.q, 'ㄌ', 'nor change state.q');
  h.flushTimers();
  assert.strictEqual(h.renders.n, 0);

  // Criterion 6: none of the above wrote the text-draft store (captureDraft/syncTextCopies throw).
  assert.deepStrictEqual(h.TEXT_DRAFTS, {}, 'search typing creates no TEXT_DRAFTS entry');
}

if (require.main === module) {
  run();
  console.log('✓ dashboard_search');
} else {
  module.exports = { run };
}
