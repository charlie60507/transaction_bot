'use strict';
const assert = require('assert');
const fs = require('fs');
const { loadFns, extractInlineScript, PANEL } = require('./extract_panel');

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

  runDateLine(src);
  runIme();
}

const CARD_FNS = ['editRow', 'esc', 'fmt', 'isSplitTxn', 'chargedOf', 'splitMark', 'typeColor', 'delBtn', 'mailLink', 'selOpts'];

function count(html, part) { return html.split(part).length - 1; }

// The real cards, as searchPanel() mounts them: the date line, and the default card left alone.
function runDateLine(src) {
  const rows = [
    T({ id: 'timed', merchant: '咖啡 信義', y: 2026, m: 12, d: 28, hm: '08:42', last4: '1234', amount: 165, posted: true }),
    T({ id: 'untimed', merchant: '咖啡 南京', y: 2026, m: 3, d: 1, hm: '', last4: '5678', type: '轉帳' }),
    T({ id: 'lastyear', merchant: '咖啡 板橋', y: 2025, m: 1, d: 5, hm: '23:59', last4: '9012', type: '收入' })
  ];
  // No DOW and no dayKeyOf here: the default card must render without them.
  const plain = loadFns(CARD_FNS, { openSplit: null });
  const search = loadFns(CARD_FNS.concat(['dayKeyOf', 'numericQuery', 'txnMatchesQuery', 'searchHits', 'searchPanel']), {
    TXNS: rows, SEARCH_CAP: 40, HISTORY: { complete: true }, openSplit: null,
    DOW: ['日', '一', '二', '三', '四', '五', '六']
  });
  const html = search.searchPanel('咖啡');
  assert.ok(html.includes('<div class="panel search-results">'), 'the result panel carries the class the opacity rules use');
  const cards = html.replace(/<\/div>$/, '').split('<div class="erow').slice(1);
  assert.strictEqual(cards.length, 3);
  const expected = [
    { t: rows[0], text: '2026/12/28 週一 · 08:42', badge: '富邦 •1234' },
    { t: rows[1], text: '2026/03/01 週日', badge: '富邦 •5678' },
    { t: rows[2], text: '2025/01/05 週日 · 23:59', badge: '富邦 •9012' }
  ];
  expected.forEach(function (e, i) {
    const m = /^[^>]*><div class="erd"><span class="erd-when">(.*?)<\/span><span class="badge">([^<]*)<\/span><\/div>(<div class="er1">.*)$/.exec(cards[i]);
    assert.ok(m, e.t.id + ': the card starts with the date line, badge last');
    assert.strictEqual(m[1].replace(/<[^>]*>/g, ''), e.text, e.t.id + ': date, weekday and time');
    assert.strictEqual(m[2], e.badge);
    assert.strictEqual(count(cards[i], 'class="badge"'), 1, e.t.id + ': one badge');
    if (e.t.hm) assert.strictEqual(count(cards[i], e.t.hm), 1, e.t.id + ': one time');
    assert.ok(!cards[i].includes('class="ehm'), e.t.id + ': no time on the merchant line');

    // Everything else is the default card: same controls, same data attributes, same order.
    const rest = '<div class="erow' + cards[i].slice(0, cards[i].indexOf('<div class="erd">')) + m[3];
    const first = '<span class="badge">' + e.badge + '</span>' + (e.t.hm ? '<span class="ehm num">· ' + e.t.hm + '</span>' : '');
    const normal = plain.editRow(e.t);
    assert.strictEqual(count(normal, first), 1);
    assert.strictEqual(rest, normal.replace(first, ''), e.t.id + ': the controls match the default card');
  });

  // The whole default card, literally, so a change meant for search cannot leak into the other lists.
  assert.strictEqual(plain.editRow(rows[0]), DEFAULT_CARD);

  // Only searchPanel() asks for the date line, and nobody hands editRow to an iterator.
  const calls = extractInlineScript(src).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').match(/\beditRow\b(\([^)]*\))?/g);
  assert.deepStrictEqual(calls.sort(), ['editRow(t)', 'editRow(t)', 'editRow(t)', 'editRow(t, withDate)', 'editRow(t,true)'].sort());

  // Equal specificity, so the later rule wins: full opacity when recorded, faded when deleting.
  const recorded = src.search(/\.search-results \.erow\.done[^{}]*\{ opacity: 1; \}/);
  const deleting = src.search(/\.search-results \.erow\.deleting[^{}]*\{ opacity: \.4; \}/);
  assert.ok(recorded >= 0, 'a recorded search card is not dimmed');
  assert.ok(deleting > recorded, 'the deleting rule covers search cards and comes later');
}

const DEFAULT_CARD = '<div class="erow done" data-erow="timed">' +
  '<div class="er1"><span class="badge">富邦 •1234</span><span class="ehm num">· 08:42</span><input class="merin" data-emer="timed" data-trow="timed" value="咖啡 信義" placeholder="(無說明)" spellcheck="false">' +
  '<button type="button" class="amt amtbtn num" data-amt="timed" style="color:var(--spend)" title="點金額拆分代墊">$165</button></div>' +
  '<div class="er2">' +
  '<div class="fld"><span class="lb">金額</span><input class="amtcor num" type="number" inputmode="decimal" min="0.01" step="0.01" data-ef="amount" data-id="timed" data-trow="timed" value="165" aria-label="金額"></div>' +
  '<div class="fld"><span class="lb">類別</span>' +
  '<button type="button" class="catchip" data-catpick="timed" data-id="timed" aria-label="類別：其他，點擊更改">其他 ▾</button></div>' +
  '<div class="fld"><span class="lb">收支</span>' +
  '<select data-ef="type" data-id="timed" data-trow="timed" style="color:var(--spend)"><option value="支出" selected>支出</option><option value="收入">收入</option><option value="轉帳">轉帳</option></select></div>' +
  '<button class="erec" data-erec="timed" data-trow="timed">↩ 取消記帳</button>' +
  '<button class="txdel" data-del="timed" data-trow="timed" title="刪除">🗑</button></div></div>';


// Model the render targets and make writes to the #app shell detach its descendants.
function runIme() {
  const nodes = {};
  const timers = [];
  const txn = T({ id: 'match', merchant: '全聯' });
  const doc = {
    activeElement: null,
    getElementById: function (id) { return nodes[id] || null; },
    querySelectorAll: function () { return []; }
  };
  nodes.app = {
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
      nodes['dashboard-controls'] = {};
      nodes['dashboard-content'] = {};
    }
  };
  const h = loadFns([
    'render', 'attach', 'headSearch', 'searchPanel', 'searchHits', 'txnMatchesQuery', 'numericQuery',
    'repaint', 'hasActiveComposition', 'focusKey', 'focusMatches', 'focusIndex', 'isImeKeyEvent',
    'onSearchInput', 'onSearchCompositionStart', 'queueSearchSync', 'onSearchCompositionEnd', 'onSearchBlur', 'onSearchKeydown'
  ], {
    document: doc,
    setTimeout: function (fn) { timers.push(fn); },
    TXNS: [txn],
    SEARCH_CAP: 40,
    HISTORY: { complete: true },
    state: { q: '', tab: 'analysis' },
    searchComposing: false,
    ACTIVE_COMPOSITIONS: {},
    pendingTxns: function () { return []; },
    periodControls: function () { return ''; },
    sheetLink: function () { return ''; },
    periodTab: function () { return 'Dashboard overview'; },
    trendTab: function () { return 'Dashboard trends'; },
    esc: String,
    editRow: function (t) { return '<div data-match="' + t.id + '"></div>'; }
  });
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
  assert.ok(!content().includes('Dashboard overview'));
  fire('compositionend', '全');
  flush();
  assert.strictEqual(h.state.q, '全');
  assert.ok(content().includes('data-match="match"'));

  fire('compositionstart');
  fire('input', '全ㄌ');
  assert.strictEqual(h.state.q, '全ㄌ');
  // Reproduce the observed failure: the selected characters are visible while
  // the native input still reports composition and no compositionend has arrived.
  fire('input', '全聯', { isComposing: true });
  assert.strictEqual(h.state.q, '全聯');
  assert.ok(content().includes('data-match="match"'), 'candidate selection shows results before composition ends');
  fire('compositionend', '全ㄌ');
  fire('input', '全聯');
  flush();
  assert.strictEqual(h.state.q, '全聯', 'the final input wins over the queued composition callback');

  fire('input', '全聯ㄉ', { isComposing: true });
  assert.strictEqual(h.state.q, '全聯ㄉ', 'input remains synchronized even without a start event');
  fire('compositionend', '全聯');
  fire('input', 'latin');
  assert.strictEqual(h.state.q, 'latin');
  assert.ok(!content().includes('data-match="match"'));
  // Some composition updates precede the changed DOM value and deliver no input.
  fire('compositionstart');
  fire('compositionupdate', '全ㄌ');
  q.value = '全聯';
  flush();
  assert.strictEqual(h.state.q, '全聯');
  assert.ok(content().includes('data-match="match"'));
  fire('blur', '');
  flush();
  assert.strictEqual(h.state.q, '', 'blur reconciles a native value change without input');

  fire('change', '全聯');
  assert.strictEqual(h.state.q, '全聯', 'native change synchronizes the text');
  h.state.tab = 'trend';
  fire('input', 'latin');
  fire('input', '');
  assert.ok(content().includes('Dashboard trends'));

  fire('input', '全聯');
  fire('search', '');
  assert.ok(content().includes('Dashboard trends'), 'the native clear event restores the tab');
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
  assert.ok(content().includes('Dashboard trends'));
}

if (require.main === module) {
  run();
  console.log('✓ dashboard_search');
} else {
  module.exports = { run };
}
