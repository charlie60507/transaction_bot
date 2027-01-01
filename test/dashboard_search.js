'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const { extractInlineScript, loadPanel, PANEL } = require('./extract_panel');

function T(partial) {
  return Object.assign({
    id: 'id', y: 2026, m: 8, d: 10, hm: '10:00', merchant: 'x', cat: '其他',
    type: '支出', amount: 1, charged: 1, bank: '富邦'
  }, partial);
}

function ids(hits) { return hits.map(function (t) { return t.id; }); }

function run() {
  const src = fs.readFileSync(PANEL, 'utf8');
  assert.ok(src.indexOf('id="q" type="search" placeholder="店家、類別或金額" aria-label="搜尋交易"') >= 0, 'one field, on the search page');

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

  const fits = page(many.slice(0, 7)).searchPanel('連鎖店');
  assert.ok(fits.indexOf('>7 筆<') >= 0, 'nothing is left out');

  // An empty field lists the newest rows, so the page is useful before a word is typed.
  const blank = capFns.searchPanel('  ');
  assert.ok(blank.indexOf('>最近的交易<') >= 0 && !/\d 筆/.test(blank));
  assert.strictEqual((blank.match(/class="trow"/g) || []).length, 40);
  assert.ok(blank.indexOf('data-row="m27"') >= 0 && blank.indexOf('data-row="m28"') < 0, 'the newest days, not the first rows of the sheet');
  assert.ok(fns.searchPanel('沒有這家').indexOf('找不到「沒有這家」的交易') >= 0);
  assert.ok(fns.searchPanel('<b>').indexOf('<b>') < 0, 'the query is escaped');

  runRows();
  Object.keys(CASES).forEach(function (n) { CASES[n](); });
}

function page(rows) {
  const p = loadPanel({ now: { year: 2026, month: 8, day: 31 } });
  p.FIRST_LOAD.state = 'done';
  p.HISTORY = { complete: true, before: null, loadedFp: null, loading: false, failed: null };
  p.TXNS = rows;
  return p;
}

function count(html, part) { return html.split(part).length - 1; }

// Each result says when, where and whether it is still 待記帳: a search spans every year.
function runRows() {
  const rows = [
    T({ id: 'timed', merchant: '咖啡 信義', y: 2026, m: 8, d: 28, hm: '08:42', posted: true }),
    T({ id: 'untimed', merchant: '咖啡 南京', y: 2026, m: 3, d: 1, hm: '', type: '轉帳', posted: false }),
    T({ id: 'lastyear', merchant: '咖啡 板橋', y: 2025, m: 1, d: 5, hm: '23:59', type: '收入', posted: true, cat: '', amount: 90 }),
    T({ id: 'split', merchant: '咖啡 合購', y: 2024, m: 12, d: 31, amount: 300, charged: 1000, mine: 300, posted: true, bank: '' })
  ];
  const p = page(rows), html = p.searchPanel('咖啡');
  const metas = html.match(/<span class="tmeta">.*?<\/span>/g).map(function (m) { return m.replace(/<[^>]*>/g, ''); });
  assert.deepStrictEqual(metas, ['其他 · 2026/8/28 08:42 · 富邦', '其他 · 2026/3/1 · 富邦 · 轉帳', '未分類 · 2025/1/5 23:59 · 富邦 · 收入', '其他 · 2024/12/31 10:00 · 代墊 $700']);
  const ends = html.match(/<span class="tend">.*?<\/button>/g).map(function (m) { return m.replace(/<[^>]*>/g, ' ').trim().replace(/\s+/g, ' '); });
  assert.deepStrictEqual(ends, ['$1', '$1 待記帳', '+$90', '$300'], '待記帳 under the amount, on the pending row only');
  assert.strictEqual(count(html, 'data-edit="'), 4, 'every result opens the editor');
  assert.strictEqual(count(html, 'class="tpost"'), 0, 'and none is posted by a stray tap');
  // The other lists keep their line.
  const other = p.rowItem(rows[1], { full: true, pend: true });
  assert.ok(other.includes('其他 · 待記帳 · 3/1 週日 · 富邦 · 轉帳') && !other.includes('tend') && !other.includes('2026/'));
  assert.ok(p.rowItem(rows[2], { full: true, pend: true }).includes('<b>選類別</b> · 2025/1/5 週日 · 富邦 23:59 · 收入'));
}

// ---------------------------------------------------------------- the page in a small document
const VOID = /^(input|meta|br|path|rect|circle|img|link|line)$/;
const decode = s => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/**
 * A document that parses the page's own markup, finds elements by selector in document order, and
 * follows the browser where the focus is concerned: an inert, hidden, disabled or detached element
 * cannot have it, replaced markup loses it and the scroll position, and focusing without
 * preventScroll scrolls the list.
 */
function smallDocument(markup) {
  const listeners = [];
  let doc = null;
  function node(tag) {
    const attrs = {}, style = {};
    const el = {
      tagName: tag.toUpperCase(), attrs, style, children: [], parentNode: null, text: '', markup: '', scrollLeft: 0, scrollTop: 0, value: '',
      get id() { return attrs.id || ''; },
      get attributes() { return Object.keys(attrs).map(name => ({ name, value: attrs[name] })); },
      getAttribute: k => (k in attrs ? attrs[k] : null),
      setAttribute(k, v) { attrs[k] = String(v); }, removeAttribute(k) { delete attrs[k]; },
      get className() { return attrs.class || ''; }, set className(v) { attrs.class = v; },
      classList: {
        contains: c => (attrs.class || '').split(/\s+/).includes(c),
        add(c) { if (!this.contains(c)) attrs.class = ((attrs.class || '') + ' ' + c).trim(); },
        remove(c) { attrs.class = (attrs.class || '').split(/\s+/).filter(x => x !== c).join(' '); }
      },
      get textContent() { return el.text + el.children.map(c => c.textContent).join(''); },
      set textContent(v) { el.children = []; el.text = String(v); el.markup = String(v); },
      get innerHTML() { return el.markup; },
      set innerHTML(html) { el.children.forEach(c => { c.parentNode = null; }); parse(el, html); el.scrollTop = 0; settleFocus(); },
      appendChild(c) { if (c.parentNode) c.parentNode.children = c.parentNode.children.filter(x => x !== c); c.parentNode = el; el.children.push(c); return c; },
      contains: x => { for (; x; x = x.parentNode) if (x === el) return true; return false; },
      closest: sel => { for (let x = el; x && x.attrs; x = x.parentNode) if (matches(x, sel)) return x; return null; },
      querySelectorAll: sel => find(el, sel), querySelector: sel => find(el, sel)[0] || null,
      focus(o) {
        if (el.disabled || !reachable(el)) return;
        doc.activeElement = el;
        const box = el.closest('#search-results');
        if (box && !(o && o.preventScroll)) box.scrollTop = 7;
      },
      select() {}, setSelectionRange() {}, blur() { if (doc.activeElement === el) doc.activeElement = doc.body; }
    };
    ['hidden', 'disabled', 'inert'].forEach(k => Object.defineProperty(el, k, {
      get: () => k in attrs, set(v) { if (v) attrs[k] = ''; else delete attrs[k]; settleFocus(); }
    }));
    return el;
  }
  function reachable(el) {
    for (let x = el; x; x = x.parentNode) {
      if (x === doc.body) return true;
      if (x.hidden || x.inert || (x.id === 'undoBar' && !x.classList.contains('on'))) return false;
    }
    return false;
  }
  function settleFocus() { if (doc && doc.activeElement && doc.activeElement !== doc.body && !reachable(doc.activeElement)) doc.activeElement = doc.body; }
  function parse(root, html) {
    root.children = []; root.text = ''; root.markup = html;
    let at = root;
    for (const m of html.matchAll(/<!--[\s\S]*?-->|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g)) {
      if (m[1]) { if (at !== root) at = at.parentNode; }
      else if (m[2]) {
        const el = node(m[2]);
        for (const a of m[3].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) el.attrs[a[1]] = decode(a[2] || '');
        el.value = el.attrs.value || '';
        el.parentNode = at; at.children.push(el);
        if (!m[4] && !VOID.test(m[2])) at = el;
      } else if (m[5]) at.text += decode(m[5]);
    }
    assert.ok(at === root, 'the markup is balanced');
  }
  function matches(el, compound) {
    return (compound.match(/^[\w-]+|#[\w-]+|\.[\w-]+|\[[^\]]+\]/g) || []).every(part => {
      if (part[0] === '#') return el.id === part.slice(1);
      if (part[0] === '.') return el.classList.contains(part.slice(1));
      if (part[0] !== '[') return el.tagName === part.toUpperCase();
      const a = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(part);
      return a[1] in el.attrs && (a[2] === undefined || el.attrs[a[1]] === a[2]);
    });
  }
  function find(root, selector) {
    const chains = selector.split(',').map(s => s.trim().split(/\s+/)), out = [];
    (function walk(el) {
      el.children.forEach(c => {
        if (chains.some(chain => {
          if (!matches(c, chain[chain.length - 1])) return false;
          let i = chain.length - 2;
          for (let x = c.parentNode; x && i >= 0; x = x.parentNode) if (x.attrs && matches(x, chain[i])) i--;
          return i < 0;
        })) out.push(c);
        walk(c);
      });
    })(root);
    return out;
  }
  const body = node('body');
  doc = {
    body, documentElement: node('html'), activeElement: body, listeners, reachable,
    getElementById: id => find(body, '#' + id)[0] || null,
    querySelectorAll: sel => find(body, sel), querySelector: sel => find(body, sel)[0] || null,
    addEventListener(type, fn) { listeners.push({ type, fn }); }
  };
  parse(body, markup);
  return doc;
}

/** The whole page in that document. opts: rows, wide, kept (open from a kept result), loading. */
function live(opts) {
  opts = opts || {};
  const source = fs.readFileSync(PANEL, 'utf8');
  const document = smallDocument(/<body>([\s\S]*?)<script>/.exec(source)[1]);
  const kept = opts.kept ? Buffer.from(JSON.stringify({ v: 1, d: '2026-08-31', days: [0, 70], total: 70, est: 90, base: null, pend: [],
    accounts: ['國泰'], cats: ['交通'], projects: [], baseline: { mode: 'median', amount: null } }), 'utf8').toString('base64') : '';
  const now = opts.now || [2026, 8, 31];
  const script = extractInlineScript(source).replace('<?= now.year ?>', now[0]).replace('<?= now.month ?>', now[1]).replace('<?= now.day ?>', now[2])
    .replace('<?= sheetUrl ?>', 'https://example.invalid/sheet').replace('<?= homeSnapshot ?>', kept).replace('<?= weeklyReport ?>', opts.weekly || '').replace('<?= askCosts ?>', opts.costs || '');
  const calls = [], timers = [], logs = [], quiet = (...a) => { logs.push(a.map(String).join(' ')); };
  let pending = {};
  const run = new Proxy({}, { get(_, name) {
    if (name === 'withSuccessHandler') return f => { pending.success = f; return run; };
    if (name === 'withFailureHandler') return f => { pending.failure = f; return run; };
    return (...args) => { calls.push(Object.assign({ fn: name, args }, pending)); pending = {}; };
  } });
  const window = { matchMedia: () => ({ matches: !!opts.wide }) };
  const p = { console: { log: quiet, warn: quiet, error: quiet, info: quiet }, document, window, TextDecoder, Uint8Array,
    atob: s => Buffer.from(s, 'base64').toString('latin1'), google: { script: { run } }, clearTimeout: quiet,
    setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; } };
  vm.createContext(p);
  vm.runInContext(script, p);
  Object.assign(p, {
    calls, logs, $: id => document.getElementById(id), box: () => document.getElementById('search-results'),
    /** What scrolls the page: its own box on a phone, the document on a wide screen (#124). */
    pager: () => (opts.wide ? document.documentElement : document.getElementById('page-scroll')),
    flush() { const now = timers.filter(t => !t.ms); now.forEach(t => { timers.splice(timers.indexOf(t), 1); t.fn(); }); },
    sent: fn => calls.filter(c => c.fn === fn), last: fn => calls.filter(c => c.fn === fn).pop(),
    /** A tap. A browser that focuses the tapped button does so first; Safari leaves the focus alone. */
    tap(el, safari) {
      assert.ok(el && document.reachable(el) && !el.disabled, 'the control can be tapped');
      const e = { target: el, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} };
      if (el.onmousedown) el.onmousedown(e);
      if (!safari && !e.defaultPrevented) el.focus({ preventScroll: true });
      el.onclick.call(el, e);
    },
    key(over) {
      const e = Object.assign({ key: 'Escape', target: document.activeElement, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} }, over);
      const el = document.activeElement;
      if (el && el.onkeydown) el.onkeydown.call(el, e);
      document.listeners.filter(l => l.type === 'keydown').forEach(l => l.fn(e));
      return e;
    },
    type(value) { const q = p.$('q'); q.value = value; q.oninput.call(q, {}); },
    icon: () => document.querySelector('.iconbtn[data-search]'),
    row: (id, where) => { const r = document.querySelector((where || '#search-results') + ' [data-row="' + id + '"]'); return r && r.querySelector('.tmain'); },
    isOpen: () => !p.$('search').hidden
  });
  if (!opts.loading && !opts.kept) p.calls[0].success(payload(opts.rows || ledger(), opts.over));
  return p;
}
function payload(rows, over) {
  return JSON.stringify(Object.assign({ txns: rows, olderFp: null, accounts: ['國泰'], categories: ['飲食', '交通'], projects: [],
    baseline: { mode: 'median', amount: null }, subscriptionIgnores: [] }, over));
}
/** 55 matches of 連鎖店; `p1` and `p2`, two of the newest, are pending and so on 首頁 as well. */
function ledger() {
  const out = [];
  for (let i = 0; i < 55; i++) out.push(T({ id: 'r' + i, rowId: 'r' + i, merchant: '連鎖店', cat: '飲食', m: 1 + (i % 7), d: 1 + (i % 28), amount: 10 + i, charged: 10 + i, mine: null, posted: true, link: '', last4: '' }));
  ['p1', 'p2'].forEach((id, i) => out.push(T({ id, rowId: id, merchant: '連鎖店 ' + id, cat: '交通', m: 8, d: 30 - i, amount: 500 + i, charged: 500 + i, mine: null, posted: false, link: '', last4: '' })));
  out.push(T({ id: 'solo', rowId: 'solo', merchant: '別家', cat: '交通', m: 8, d: 1, amount: 900, charged: 900, mine: null, posted: false, link: '', last4: '' }));
  return out;
}
/** Search open with `q` typed and the results scrolled. */
function searching(q, opts) {
  const p = live(opts);
  p.tap(p.icon());
  p.type(q === undefined ? '連鎖店' : q);
  p.box().scrollTop = 120;
  return p;
}
const active = p => p.document.activeElement;
/** Compared by identity: printing two elements of the document would take minutes. */
const same = (a, b, what) => assert.ok(a === b, (what || 'the focus') + ': it is on ' + (a ? a.tagName + '#' + a.id : a));
/** Answer every write that is out, and the reads they book, with the page's rows as `change` leaves them. */
function answer(p, change) {
  let reads = 0;
  for (let i = 0; i < p.calls.length; i++) {
    const c = p.calls[i];
    if (c.answered || !/^(updateTxns|deleteTxn|restoreTxn|getRecentTxns)$/.test(c.fn)) continue;
    c.answered = true;
    if (c.fn === 'getRecentTxns') {
      const rows = JSON.parse(JSON.stringify(p.TXNS)); change(rows); reads++;
      c.success(JSON.stringify({ txns: rows, olderFp: null }));
    } else c.success(c.fn === 'updateTxns' ? { results: Array.from(c.args[0], x => ({ id: x.id, ok: true })) } : {});
  }
  assert.ok(reads > 0, 'the writes book a refresh');
}

const CASES = {
  /** AC2, AC3: every way in, from every page, and the way back. */
  openAndClose() {
    [false, true].forEach(wide => [['home', 'month'], ['analysis', '2026-03'], ['trend', '2026-03'], ['ai', 'month']].forEach(([tab, scope]) => {
      const p = live({ wide });
      p.state.tab = tab; p.state.scope = scope; p.render();
      const ways = p.document.querySelectorAll('[data-search]');
      assert.deepStrictEqual(ways, [p.icon()], 'the icon in the header is the only way in');
      ways.forEach(way => [false, true].forEach(safari => {
        p.document.activeElement = p.document.body; p.pager().scrollTop = 340;
        const page = p.$('dashboard-content').innerHTML;
        p.tap(way, safari);
        assert.ok(p.isOpen() && p.$('shell').inert && !p.$('search').inert, tab + ': search is over the page');
        assert.strictEqual(p.document.body.style.overflow, 'hidden', 'which does not scroll');
        same(active(p), p.$('q'), 'the field has the focus when the handler returns');
        assert.deepStrictEqual([p.state.tab, p.state.scope], [tab, scope]);
        assert.strictEqual(p.$('dashboard-content').innerHTML, page, 'the page underneath stays');
        assert.deepStrictEqual(ways.map(w => w.getAttribute('aria-pressed')), [null], 'never the current page');
        const line = () => p.$('top-bar').classList.contains('scrolled');
        p.pager().scrollTop = 0;   // what the phone keyboard can do
        p.paintTopLine(); assert.ok(!line());
        p.tap(p.$('search-close'), safari);
        assert.ok(!p.isOpen() && !p.$('shell').inert);
        assert.strictEqual(p.document.body.style.overflow, '');
        assert.strictEqual(p.pager().scrollTop, 340);
        assert.ok(line(), 'the line under the title bar matches the restored position');
        same(active(p), way, 'the focus is on the control that opened it');
        assert.strictEqual(p.box().innerHTML, '', 'no hidden copy of a row is left');
        assert.deepStrictEqual([p.state.tab, p.state.scope], [tab, scope]);
      }));
    }));
    const p = live(), q = p.$('q');
    assert.strictEqual(p.$('search').getAttribute('aria-label'), '搜尋交易');
    assert.strictEqual(p.$('search-close').getAttribute('aria-label'), '關閉搜尋');
    p.tap(p.icon()); p.type('連鎖店 p1');
    p.tap(p.$('search-close')); p.tap(p.icon());
    assert.deepStrictEqual([p.$('q') === q, q.value, p.box().textContent.includes('1 筆')], [true, '連鎖店 p1', true], 'the query is kept');
  },

  /** AC6, AC7: the header text, the ✕, and a changed query from the top. */
  fieldAndClear() {
    const p = live(), x = p.$('search-clear');
    p.tap(p.icon());
    assert.ok(p.box().textContent.startsWith('最近的交易') && x.hidden, 'nothing typed, no ✕');
    p.box().scrollTop = 90;
    p.type('連鎖店');
    assert.ok(p.box().textContent.startsWith('57 筆 · 還有 17 筆') && !x.hidden);
    assert.strictEqual(p.box().scrollTop, 0, 'a changed query shows from the top');
    assert.strictEqual(x.getAttribute('aria-label'), '清除搜尋');
    [false, true].forEach(safari => {
      p.type('連鎖店'); p.tap(x, safari);
      assert.deepStrictEqual([p.state.q, p.$('q').value, x.hidden, active(p) === p.$('q'), p.isOpen()], ['', '', true, true, true]);
      assert.ok(p.box().textContent.startsWith('最近的交易'));
    });
    assert.ok(/\.search::-webkit-search-cancel-button[^{]*\{[^}]*display: none/.test(fs.readFileSync(PANEL, 'utf8')), 'the browser\'s own ✕ is hidden');
    // Typing draws the results only.
    let draws = 0; const render = p.render; p.render = function () { draws++; render(); };
    p.type('連'); p.type('');
    assert.strictEqual(draws, 0);
  },

  /** AC8. */
  escape() {
    const p = searching();
    let e = p.key();
    assert.ok(e.defaultPrevented && p.isOpen() && p.state.q === '' && p.$('q').value === '', 'the text first');
    p.key();
    assert.ok(!p.isOpen(), 'then search');
    same(active(p), p.icon());
    // Wherever the focus is: on the arrow, a result, the results, or nowhere.
    [q => q.$('search-close'), q => q.row('p1'), q => q.box(), q => q.document.body].forEach(where => {
      const s = searching(); s.document.activeElement = where(s);
      s.key(); assert.ok(s.isOpen() && s.state.q === '');
      s.key(); assert.ok(!s.isOpen());
    });
    // For the input method, with text and without: by the key event, or by the composition events only.
    ['連鎖店', ''].forEach(text => {
      const s = searching(text), q = s.$('q');
      [{ keyCode: 229 }, { isComposing: true }].forEach(o => { e = s.key(o); assert.ok(s.isOpen() && s.state.q === text && !e.defaultPrevented); });
      q.oncompositionstart.call(q);
      e = s.key(); assert.ok(s.isOpen() && s.state.q === text && !e.defaultPrevented, 'composition events only');
      q.oncompositionend.call(q); s.flush();
      s.key(); assert.strictEqual(s.isOpen(), text !== '');
    });
    // The editor above it takes the key.
    const s = searching(); s.tap(s.row('p1')); s.key();
    assert.ok(!s.$('sheet-edit').innerHTML && s.isOpen() && s.state.q === '連鎖店');
  },

  /** AC10: every way the editor closes, however the row was tapped. `p1` is on 首頁 too. */
  editorOverSearch() {
    const edit = (p, sel) => p.document.querySelector('#sheet-edit ' + sel);
    const ways = {
      x: p => p.tap(edit(p, '.xbtn'), true), backdrop: p => p.tap(edit(p, '.scrim'), true), escape: p => p.key(),
      done: p => p.tap(edit(p, '[data-edone]'), true), putBack: p => p.tap(edit(p, '[data-erec]'), true), remove: p => p.tap(edit(p, '[data-del]'), true)
    };
    const taps = { focused: null, nothing: p => { p.document.activeElement = null; }, field: p => { p.$('q').focus(); } };
    [['p1', ['x', 'backdrop', 'escape', 'done', 'remove']], ['r6', ['x', 'backdrop', 'escape', 'done', 'putBack', 'remove']]].forEach(([id, list]) => list.forEach(way => Object.keys(taps).forEach(how => {
      const label = [id, way, how].join(' '), p = searching();
      assert.strictEqual(!!p.row(id, '#dashboard-content'), id === 'p1');
      if (taps[how]) taps[how](p);
      p.tap(p.row(id), !!taps[how]);
      assert.ok(p.$('sheet-edit').innerHTML && p.$('search').inert && p.$('shell').inert, label + ': the editor is above search');
      ways[way](p);
      assert.ok(!p.$('sheet-edit').innerHTML && p.isOpen() && !p.$('search').inert && p.$('shell').inert, label);
      assert.deepStrictEqual([p.state.q, p.$('q').value, p.box().scrollTop], ['連鎖店', '連鎖店', 120], label + ': query and position');
      same(active(p), way === 'remove' ? p.box() : p.row(id), label + ': the focus');
      if (id === 'p1' && way === 'done') assert.ok(p.textTxn('p1').posted && !p.row('p1', '#dashboard-content'), 'posted');
    })));

    // The row left the results.
    const p = searching('交通');
    p.tap(p.row('p1'), true); p.tap(edit(p, '[data-cat-edit="飲食"]'), true); p.tap(edit(p, '.xbtn'), true);
    assert.ok(!p.row('p1') && p.row('p2'), 'an edit updates the results');
    same(active(p), p.box());

    // Without search the editor gives the focus back to the row in its list, as before.
    const h = live(); h.tap(h.row('p1', '#dashboard-content'), true); h.key();
    same(active(h), h.row('p1', '#dashboard-content'));
  },

  /** AC11, AC17: 復原 from the real button, and the position the results have at that moment. */
  undoAndScroll() {
    const edit = (p, sel) => p.tap(p.document.querySelector('#sheet-edit ' + sel), true);
    const act = {
      post: p => { p.tap(p.row('p1'), true); edit(p, '[data-edone]'); },
      remove: p => { p.tap(p.row('p1'), true); edit(p, '[data-del]'); }
    };
    /** Press 復原 with the focus on it, or with none. */
    const undo = (p, none) => {
      const b = p.$('undoBtn'); assert.ok(p.$('undoBar').classList.contains('on'), '復原 is offered');
      if (none) p.document.activeElement = null; else b.focus({ preventScroll: true });
      b.onclick.call(b, {});
    };
    [false, true].forEach(none => {
      ['post', 'remove', 'removeSent'].forEach(what => {
        const label = what + (none ? ', no focus' : ''), p = searching();
        if (what === 'removeSent') { act.remove(p); p.last('deleteTxn').answered = true; p.last('deleteTxn').success({}); assert.ok(!p.row('p1'), 'it left the results'); }
        else act[what](p);
        p.box().scrollTop = 310;   // scrolled on after the editor closed
        undo(p, none);
        assert.ok(p.row('p1', '#dashboard-content') && !p.textTxn('p1').posted, label + ': back on 首頁 as well');
        same(active(p), p.row('p1'), label + ': the focus is on the restored result');
        assert.deepStrictEqual([p.box().scrollTop, p.state.q, p.isOpen()], [310, '連鎖店', true], label);
        // The server's answer changes a row: drawn, at the position of that moment, the focus kept.
        p.box().scrollTop = 222;
        answer(p, rows => { rows.filter(r => r.rowId === 'p2')[0].amount = 777; });
        assert.ok(p.row('p2').textContent.includes('$777'), label + ': the results follow');
        assert.strictEqual(p.box().scrollTop, 222, label);
        same(active(p), p.row('p1'), label);
      });

      // Not in the results, not enabled, or several rows: the results box.
      let p = searching(); act.post(p); p.type('別家'); undo(p, none);
      same(active(p), p.box(), 'a row outside the results');

      p = live(); p.openAddModal(null); p.$('a-amt').value = '55'; p.$('a-mer').value = '連鎖店 新'; p.submitAdd();
      p.tap(p.icon()); p.type('連鎖店 新'); undo(p, none);
      assert.ok(p.box().querySelector('.tmain').disabled, 'a taken back add is being deleted');
      same(active(p), p.box(), 'a disabled row');

      const two = ledger(); two.filter(r => r.id === 'p2')[0].d = 30;
      p = live({ rows: two }); p.tap(p.document.querySelector('[data-dbulk]'), true);
      p.tap(p.icon()); p.type('連鎖店'); undo(p, none);
      assert.ok(!p.textTxn('p1').posted && !p.textTxn('p2').posted);
      same(active(p), p.box(), 'a whole day');

      // With search closed, or the editor above it, 復原 leaves the focus as it did.
      p = live(); p.tap(p.row('p1', '#dashboard-content'), true); edit(p, '[data-edone]');
      undo(p, none);
      assert.ok(p.row('p1', '#dashboard-content'));
      assert.ok(active(p) !== p.row('p1', '#dashboard-content'), 'search closed');
      p = searching(); act.post(p); p.tap(p.row('p2'), true); undo(p, none);
      assert.ok(p.$('sheet-edit').innerHTML && !p.$('search').contains(active(p)), 'under the editor');
    });

    // An edit and its answer.
    const p = searching(); p.tap(p.row('p1'), true); edit(p, '[data-cat-edit="飲食"]'); edit(p, '.xbtn');
    assert.ok(p.row('p1').textContent.includes('飲食 · 2026/8/30') && p.box().scrollTop === 120);
    p.box().scrollTop = 260; answer(p, rows => { rows.pop(); rows[0].merchant = '連鎖店 改'; });
    assert.deepStrictEqual([p.box().scrollTop, active(p) === p.row('p1')], [260, true]);
    // The focused row is gone with the answer.
    p.box().scrollTop = 80; act.post(p);
    answer(p, rows => { rows.splice(rows.findIndex(r => r.rowId === 'p1'), 1); });
    assert.ok(!p.row('p1'));
    assert.deepStrictEqual([p.box().scrollTop, active(p) === p.box()], [80, true]);
  },

  /** AC12: both retries are on the search page, which is all that can be reached. */
  loading() {
    const p = live({ kept: true }), note = () => p.box().textContent;
    p.tap(p.icon());
    assert.ok(note().includes('載入中…') && !note().includes('沒有'));
    p.type('連鎖店');
    assert.ok(note().includes('載入中…') && !note().includes('找不到'));
    p.calls[0].failure(new Error('逾時'));
    assert.ok(note().includes('載入失敗:逾時') && !note().includes('找不到'));
    p.tap(p.box().querySelector('[data-loadretry]'));
    assert.strictEqual(p.sent('getDashboardData').length, 2, '重試 loads again');
    assert.ok(note().includes('載入中…'));
    same(active(p), p.box(), 'the focus stays on the search page');
    p.last('getDashboardData').success(payload(ledger(), { complete: false, before: { y: 2026, m: 1 }, loadedFp: 'fp' }));
    assert.ok(note().includes('載入完整歷史中… · 目前只搜尋 2026/1 起的交易') && note().includes('57 筆') && !p.box().querySelector('[data-hretry]'));
    p.last('getTxnsBefore').failure(new Error('斷線'));
    assert.ok(note().includes('完整歷史載入失敗 · 目前只搜尋 2026/1 起的交易'));
    p.tap(p.box().querySelector('[data-hretry]'));
    assert.strictEqual(p.sent('getTxnsBefore').length, 2);
    same(active(p), p.box());
    p.last('getTxnsBefore').success(JSON.stringify({ txns: ledger().concat(T({ id: 'old', rowId: 'old', merchant: '連鎖店', y: 2024 })), olderFp: null }));
    assert.ok(note().startsWith('58 筆'), 'and the results are complete');
  },

  /** AC9: the field is one element throughout, and the results follow a composition. */
  inputMethod() {
    const p = live({ rows: [T({ id: 'match', rowId: 'match', merchant: '全聯' })] }), q = p.$('q');
    p.tap(p.icon());
    function fire(type, value, ev) {
      if (value !== undefined) q.value = value;
      q['on' + type].call(q, ev || {});
      same(p.$('q'), q, 'the field is never replaced');
      same(active(p), q, 'and keeps the focus');
    }
    const found = () => !!p.row('match'), recent = () => p.box().textContent.startsWith('最近的交易');

    fire('compositionstart');
    fire('input', 'ㄑ', { isComposing: true });
    assert.strictEqual(p.state.q, 'ㄑ', 'composing input refreshes the results without replacing the field');
    p.repaint(); p.render();
    assert.deepStrictEqual([p.$('q') === q, active(p) === q, q.value, recent()], [true, true, 'ㄑ', false]);
    fire('compositionend', '全');
    p.flush();
    assert.strictEqual(p.state.q, '全');
    assert.ok(found());

    fire('compositionstart');
    fire('input', '全ㄌ');
    assert.ok(!found());
    // Reproduce the observed failure: the selected characters are visible while
    // the native input still reports composition and no compositionend has arrived.
    fire('input', '全聯', { isComposing: true });
    assert.ok(found(), 'candidate selection shows results before composition ends');
    fire('compositionend', '全ㄌ');
    fire('input', '全聯');
    p.flush();
    assert.strictEqual(p.state.q, '全聯', 'the final input wins over the queued composition callback');

    fire('input', '全聯ㄉ', { isComposing: true });
    assert.strictEqual(p.state.q, '全聯ㄉ', 'input remains synchronized even without a start event');
    fire('compositionend', '全聯');
    fire('input', 'latin');
    assert.ok(p.state.q === 'latin' && !found());
    // Some composition updates precede the changed DOM value and deliver no input.
    fire('compositionstart');
    fire('compositionupdate', '全ㄌ');
    q.value = '全聯';
    p.flush();
    assert.ok(p.state.q === '全聯' && found());
    fire('blur', '');
    p.flush();
    assert.strictEqual(p.state.q, '', 'blur reconciles a native value change without input');
    fire('change', '全聯');
    assert.strictEqual(p.state.q, '全聯', 'native change synchronizes the text');
    fire('search', '');
    assert.ok(recent(), 'the native clear event brings the newest rows back');

    fire('input', '全聯');
    p.tap(p.$('search-close')); p.tap(p.icon());
    assert.deepStrictEqual([p.$('q') === q, q.value, active(p) === q, found()], [true, '全聯', true, true], 'closed and opened again');
  }
};

if (require.main === module) {
  run();
  console.log('✓ dashboard_search');
} else {
  module.exports = { run, live };
}
