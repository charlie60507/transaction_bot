'use strict';
/*
 * The page frame and 首頁 (#117): three pages and the ways into search (#119), 待記帳 on 首頁, what is reachable from everywhere, the
 * figures the redesign has to keep, the one editor and the one add form, and what every page shows
 * while data is loading or has failed.
 */
const assert = require('assert');
const fs = require('fs');
const { loadPanel, PANEL } = require('./extract_panel');
const { live } = require('./dashboard_search');

const NOW = { year: 2026, month: 11, day: 15 };
const PROJECTS = [{ name: '房屋', start: '2026-01' }];

let seq = 0;
function txn(y, m, d, cat, amount, over) {
  return Object.assign({ id: 'h' + (++seq), rowId: 'h' + seq, y, m, d, hm: '12:00', type: '支出', amount, charged: amount, mine: null,
    cat, merchant: cat + '店', bank: '國泰', last4: '1234', link: '', posted: true }, over);
}
/** 飲食 6,000 in each of the twelve months before; this month 飲食 7,000, 交通 500 pending on two days,
 *  a project, a split, an income and a refund. */
function rows() {
  const out = [];
  for (let i = 1; i <= 12; i++) {
    const t = 2026 * 12 + 10 - i;
    out.push(txn(Math.floor(t / 12), t % 12 + 1, 10, '飲食', 6000, { merchant: '餐廳' + i }));
  }
  return out.concat([
    txn(2026, 11, 2, '飲食', 7000, { rowId: 'big', merchant: '大餐' }),
    txn(2026, 11, 3, '房屋', 20000, { merchant: '裝潢' }),
    txn(2026, 3, 3, '房屋', 5000, { merchant: '設計' }),
    txn(2026, 11, 4, '購物', 300, { charged: 1000, mine: 300, merchant: '合購' }),
    txn(2026, 11, 5, '薪資', 60000, { type: '收入', merchant: '公司' }),
    txn(2026, 11, 6, '退款', 200, { type: '收入', merchant: '退貨' }),
    txn(2026, 11, 15, '交通', 150, { rowId: 'p1', posted: false, merchant: '計程車', link: 'https://mail.google.com/mail/#all/p1' }),
    txn(2026, 11, 13, '交通', 200, { rowId: 'p2', posted: false, hm: '08:00', merchant: '停車' }),
    txn(2026, 11, 13, '', 150, { rowId: 'p3', posted: false, hm: '19:30', merchant: '不明' }),
    txn(2025, 2, 1, '交通', 40, { rowId: 'p4', posted: false, merchant: '舊帳' })
  ]);
}
function open(opts) {
  opts = opts || {};
  const p = loadPanel({ now: NOW, wide: opts.wide });
  const payload = Object.assign({ txns: rows(), olderFp: null, accounts: ['國泰', '現金'], categories: ['飲食', '交通', '購物', '房屋'], projects: PROJECTS,
    baseline: { mode: 'median', amount: null }, subscriptionIgnores: [] }, opts.payload);
  if (!opts.loading) p.calls[0].success(JSON.stringify(payload));
  return p;
}
const html = (p, id) => p.nodes[id || 'dashboard-content'].innerHTML;
const go = (p, tab, scope) => { p.goTab(tab); if (scope) { p.selectPeriod ? p.selectPeriod(scope) : 0; p.state.scope = scope; p.render(); } return html(p); };
const text = h => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
/** Run the click handler attach() binds for one selector. */
function tap(p, sel, attrs) {
  const b = { getAttribute: k => (attrs && k in attrs ? attrs[k] : null), classList: { add() {}, remove() {} }, setAttribute() {}, removeAttribute() {} };
  p.fakes[sel] = [b]; p.attach(); p.fakes[sel] = [];
  b.onclick.call(b, { stopPropagation() {}, preventDefault() {}, target: b });
}

/** Three pages, 首頁 first, and search, 設定, the sheet link and ＋ on every one of them. */
function testPages() {
  const p = open();
  assert.deepStrictEqual(Array.from(p.PAGES, x => [x[0], x[1]]), [['home', '首頁'], ['analysis', '總覽'], ['trend', '趨勢'], ['ai', 'AI']]);
  assert.strictEqual(p.state.tab, 'home', 'the page opens on 首頁');
  assert.ok(html(p).includes('<h2>待記帳</h2>'), 'with 待記帳 on it');
  assert.strictEqual(p.nodes['page-title'].textContent, '11 月 15 日 週日');

  // The frame is mounted once and holds the ways in; render() only fills the parts in it.
  const real = p.document.getElementById, seen = {};
  p.document.getElementById = id => (id === 'dashboard-content' && !seen.on ? null : real(id));
  p.mountShell(); seen.on = true; p.document.getElementById = real;
  const shell = html(p, 'app');
  assert.strictEqual((shell.match(/data-settings aria-label="開啟設定"/g) || []).length, 1, '設定');
  assert.ok(shell.includes(p.sheetLink()) && /href="https:\/\/example\.invalid\/sheet"/.test(p.sheetLink()), 'the spreadsheet');
  assert.ok(/<nav class="bottom"[\s\S]*data-add aria-label="新增交易"/.test(shell), '＋ in the bottom bar');
  ['bottom', 'pills'].forEach(nav => assert.deepStrictEqual(
    [...new RegExp('<nav class="' + nav + '"[\\s\\S]*?</nav>').exec(shell)[0].matchAll(/data-tab="([^"]+)"/g)].map(m => m[1]), ['home', 'analysis', 'trend', 'ai'], nav));
  ['bottom', 'pills'].forEach(nav => assert.ok(!/搜尋|data-search/.test(new RegExp('<nav class="' + nav + '"[\\s\\S]*?</nav>').exec(shell)[0]), nav + ': no 搜尋 slot'));
  const header = /<header[\s\S]*?<\/header>/.exec(shell)[0], order = ['class="pills"', 'data-search aria-label="搜尋交易"', 'sheet-link', 'data-settings', 'class="topadd" data-add'];
  order.forEach(part => assert.strictEqual(header.split(part).length, 2, 'the header has one ' + part));
  assert.deepStrictEqual(order.map(part => header.indexOf(part)).sort((a, b) => a - b), order.map(part => header.indexOf(part)), 'in this order');
  const frame = shell;
  ['analysis', 'trend', 'ai', 'home'].forEach(tab => {
    tap(p, '[data-tab]', { 'data-tab': tab });
    assert.strictEqual(p.state.tab, tab);
    assert.strictEqual(html(p, 'app'), frame, tab + ': the frame stays');
    assert.strictEqual(p.nodes['settings-open'].disabled, false, tab + ': 設定 can be opened');
  });
}

/** AC10: what the redesign keeps. */
function testKeeps() {
  const p = open();
  const card = text(html(p, 'home-card')), daily = 7000 + 300 + 150 + 200 + 150 - 200;
  assert.ok(card.includes('11 月日常支出 今天 $150 $7,600'), 'the month so far and today: ' + card.slice(0, 60));
  assert.strictEqual(daily, 7600);
  assert.ok(/預估月底 \$[\d,]+，比平常一個月多 \d+%/.test(card), 'the estimate and its comparison');

  // 待記帳: count, days, amount, oldest date; newest day first, in time order within a day.
  const pend = html(p);
  assert.ok(pend.includes('class="pend-n num">4<') && pend.includes('3 天 · 支出 $540 · 最早 2025/2/1'), text(pend).slice(0, 80));
  assert.deepStrictEqual([...pend.matchAll(/data-row="([^"]+)"/g)].map(m => m[1]), ['p1', 'p2', 'p3', 'p4']);
  assert.deepStrictEqual([...pend.matchAll(/<h3>([^<]+)/g)].map(m => m[1]), ['今天', '11/13 週五', '2025/2/1 週六']);
  assert.strictEqual((pend.match(/data-dbulk=/g) || []).length, 1, '整天記帳 only where a day has several');
  tap(p, '[data-dbulk]', { 'data-dbulk': /data-dbulk="([^"]+)"/.exec(pend)[1] });
  assert.deepStrictEqual(Array.from(p.last('updateTxns').args[0], x => x.id), ['p2', 'p3'], 'it posts that day');

  // 總覽
  const q = open();
  let h = go(q, 'analysis', 'month');
  assert.ok(text(h).includes('日常支出 $7,600 預估月底 $'), 'the same total');
  assert.ok(h.includes('已扣退款 $200 · 代墊 $700 不計入'), 'refund and advance notes');
  assert.ok(text(h).includes('收入 $60,000 結餘 +$32,400 儲蓄率 54%'), 'income against all outflow: ' + text(h).slice(0, 200));
  assert.ok(text(h).includes('2026/1 起累計 $25,000 $20,000') && text(h).includes('日常加專案 $27,600'), 'a project: this month and since it started');
  assert.ok(text(h).includes('飲食 已超出 $1,000 $7,000'), 'a category against its normal month');
  tap(q, '[data-incsrc]');
  assert.ok(text(html(q, 'sheet-list')).includes('收入來源') && text(html(q, 'sheet-list')).includes('公司'), '收入來源');
  h = go(q, 'analysis', '2026-10');
  assert.ok(text(h).includes('接近平常'), 'a finished month');
  assert.ok(text(h).includes('收入 — 結餘 — 儲蓄率 —'), 'no income, no rate');

  // 最近記過的: posted in the last 14 days, each with 放回.
  const r = open();
  tap(r, '[data-recent]');
  const recent = html(r, 'sheet-list');
  assert.deepStrictEqual([...recent.matchAll(/class="tmer">([^<]+)/g)].map(m => m[1]), ['退貨', '公司', '合購', '裝潢', '大餐']);
  assert.strictEqual((recent.match(/>放回</g) || []).length, 5);
  assert.ok(!recent.includes('class="tpost"'));
  const key = r.ensureTextRowKey(r.textTxn('big'));
  tap(r, '[data-erec]', { 'data-trow': key });
  assert.strictEqual(r.textTxn('big').posted, false, '放回 puts it back');
  assert.ok(html(r).includes('data-row="big"'), 'into 待記帳');

  // Nothing left.
  const done = open({ payload: { txns: rows().filter(t => t.posted) } });
  assert.ok(html(done).includes('全部記完了') && !html(done).includes('pend-n'));
}

/** AC9: the card on 首頁 opens this month, wherever the shared period was. */
function testHomeCard() {
  const p = open();
  go(p, 'analysis', '2026-05'); p.goTab('home');
  assert.ok(html(p, 'home-card').includes('11 月日常支出'), '首頁 stays on this month');
  tap(p, '[data-goov]', { 'data-goov': 'now' });
  assert.deepStrictEqual([p.state.tab, p.state.scope], ['analysis', 'month']);
}

/** AC11: the editor of a pending and of a posted row, and the add form. */
function testEditorAndAdd() {
  const p = open(), editor = id => { p.openEditor(p.ensureTextRowKey(p.textTxn(id))); return html(p, 'sheet-edit'); };
  const has = (h, list, label) => list.forEach(x => assert.ok(h.includes(x), label + ': ' + x));
  let h = editor('p1');
  has(h, ['data-emer', 'data-ef="amount"', 'data-cat-edit="交通"', 'data-etype="支出"', 'data-etype="收入"', 'data-etype="轉帳"', '拆分代墊',
    'href="https://mail.google.com/mail/#all/p1"', '>刪除</button>', '>完成並記帳</button>'], 'pending');
  h = editor('big');
  has(h, ['data-emer', 'data-ef="amount"', 'data-cat-edit="飲食"', '拆分代墊', '>刪除</button>', '>放回待記帳</button>', '>完成</button>', '已記帳'], 'posted');
  assert.ok(!h.includes('完成並記帳'), 'a posted row is not offered 完成並記帳');
  const writes = p.sent('updateTxns').length;
  tap(p, '[data-edone]', { 'data-edone': p.ensureTextRowKey(p.textTxn('big')) });
  assert.strictEqual(html(p, 'sheet-edit'), '', '完成 closes it');
  assert.strictEqual(p.sent('updateTxns').length, writes, 'and writes nothing');
  const key = p.ensureTextRowKey(p.textTxn('p1')); p.openEditor(key);
  tap(p, '[data-edone]', { 'data-edone': key });
  assert.strictEqual(p.textTxn('p1').posted, true, '完成並記帳 posts');

  // 放回待記帳 sends an amount still being typed first, without waiting for the field's change event.
  const big = p.ensureTextRowKey(p.textTxn('big')), real = p.document.querySelector, from = p.sent('updateTxns').length;
  p.openEditor(big);
  p.document.querySelector = sel => (sel === '[data-ef="amount"]' ? { value: '777' } : null);
  tap(p, '[data-erec]', { 'data-trow': big });
  p.document.querySelector = real;
  assert.strictEqual(html(p, 'sheet-edit'), '', '放回待記帳 closes it');
  assert.deepStrictEqual([p.textTxn('big').amount, p.textTxn('big').posted], [777, false], 'with the typed amount');
  for (let i = from - 1; i < p.sent('updateTxns').length; i++) {
    const c = p.sent('updateTxns')[i], items = JSON.parse(JSON.stringify(c.args[0]));
    c.success({ results: items.map(x => ({ id: x.id, ok: true })) });
  }
  const patch = JSON.parse(JSON.stringify(p.last('updateTxns').args[0])).filter(x => x.id === 'big')[0].patch;
  assert.deepStrictEqual(patch, { amount: '777', posted: false }, 'both are written');

  // The add form: the same static fields everywhere, its buttons filling them.
  const src = require('fs').readFileSync(require('./extract_panel').PANEL, 'utf8'), form = /id="add-form">([\s\S]*?)id="a-save"/.exec(src)[1];
  has(form, ['type="date" id="a-date"', 'type="time" id="a-time" aria-label="時間（選填）"', 'id="a-source"', 'id="a-mer"', 'id="a-cat"'], 'add form');
  assert.deepStrictEqual([...form.matchAll(/data-atype="([^"]+)"/g)].map(m => m[1]), ['支出', '收入', '轉帳']);
  p.openAddModal(null);
  assert.ok(p.nodes.addOverlay.classes.has('on'));
  assert.ok(p.nodes.undoBar.classes.has('up'), '復原 leaves the keypad free');
  assert.deepStrictEqual([p.nodes['a-date'].value, p.nodes['a-time'].value, p.nodes['a-type'].value, p.nodes['a-cat'].value], ['2026-11-15', '', '支出', '']);
  assert.ok(html(p, 'a-sources').includes('data-source="國泰"') && html(p, 'a-sources').includes('data-source="現金"'), 'every account');
  const press = attrs => { const b = { attributes: [], id: '', getAttribute: k => (k in attrs ? attrs[k] : null), closest: () => b }; p.addFormClick({ target: b }); };
  ['1', '2', '.', '5', 'back', '7'].forEach(k => press({ 'data-key': k }));
  assert.strictEqual(p.nodes['a-amt'].value, '12.7');
  assert.strictEqual(p.nodes['a-save'].textContent, '記下 $12.7');
  press({ 'data-atype': '轉帳' }); press({ 'data-cat-add': '交通' }); press({ 'data-source': '現金' });
  assert.ok(/data-cat-add="交通" aria-pressed="true"/.test(html(p, 'a-cats')), 'the grid shows the choice');
  p.submitAdd();
  const sent = JSON.parse(JSON.stringify(p.last('addTxn').args[0]));
  assert.deepStrictEqual(sent, { date: '2026-11-15', time: '', amount: 12.7, type: '轉帳', source: '現金', merchant: '', cat: '交通' });
  assert.ok(!p.nodes.addOverlay.classes.has('on'), 'it closes at once');
  assert.ok(!p.nodes.undoBar.classes.has('up'), 'and 復原 is back in its place');
  assert.strictEqual(p.nodes['a-cat'].value, '', 'and starts afresh');
  p.openAddModal(null);
  const n = p.sent('addTxn').length;
  p.submitAdd();
  assert.strictEqual(p.sent('addTxn').length, n, 'no amount, no entry');
  assert.ok(p.nodes['a-show'].classes.has('bad'));
}

/** AC20: while the first load, or the history behind it, is out or has failed. */
function testLoading() {
  const kept = JSON.stringify({ v: 1, d: '2026-11-15', days: [0, 7000], total: 7000, est: 9000, base: { ref: 6000, budget: false, months: 12 },
    pend: [['p1', '2026-11-15', '', '支出', 150, 150, null, '交通', '計程車', '國泰', '1234', '']], accounts: ['國泰'], cats: ['交通'], projects: [], baseline: { mode: 'median', amount: null } });
  const p = loadPanel({ now: NOW, snapshot: Buffer.from(kept, 'utf8').toString('base64') });
  const pages = ['home', 'analysis', 'trend'];
  ['analysis', 'trend'].forEach(tab => {
    const h = go(p, tab);
    assert.ok(h.includes('載入中…') && !/\$\d/.test(h) && !h.includes('data-row='), tab + ' waits');
    assert.strictEqual(html(p, 'dashboard-controls'), '', tab + ': no period to step through yet');
  });
  assert.strictEqual(p.nodes['settings-open'].disabled, true, '設定 waits for its lists');
  assert.ok(!html(p, 'load-note').includes('重試'));

  // The first load fails: 首頁 keeps the kept result, and 重試 is on every page.
  p.calls[0].failure(new Error('逾時'));
  pages.forEach(tab => {
    const h = go(p, tab);
    assert.ok(html(p, 'load-note').includes('載入失敗:逾時') && html(p, 'load-note').includes('data-loadretry>重試'), tab + ' offers 重試');
    if (tab !== 'home') assert.ok(!/\$\d/.test(h), tab + ' shows no figure');
  });
  assert.strictEqual(p.nodes['page-sync'].textContent, '更新失敗，顯示上次的資料');
  p.goTab('home');
  assert.ok(html(p, 'home-card').includes('$7,000') && html(p).includes('data-row="p1"'));
  tap(p, '[data-loadretry]');
  assert.strictEqual(p.sent('getDashboardData').length, 2, '重試 loads again');
  assert.strictEqual(html(p, 'load-note'), '');

  // The recent months arrive, the history fails: what needs older rows says so instead of a figure.
  const all = rows().filter(t => t.y * 100 + t.m >= 202510);
  p.last('getDashboardData').success(JSON.stringify({ txns: all, olderFp: null, accounts: ['國泰'], categories: ['交通'], projects: PROJECTS,
    baseline: { mode: 'median', amount: null }, subscriptionIgnores: [], complete: false, before: { y: 2025, m: 10 }, loadedFp: 'fp' }));
  const history = p.calls.filter(c => c.fn === 'getTxnsBefore');
  assert.strictEqual(history.length, 1);
  const waits = h => !/\$\d/.test(h) && !h.includes('class="bars');
  assert.ok(waits(go(p, 'trend', 'year')) && html(p).includes('載入完整歷史中…'), '趨勢 年 waits');
  assert.ok(waits(go(p, 'analysis', '2025')) && html(p).includes('載入完整歷史中…'), 'so does an earlier year in 總覽');
  history[0].failure(new Error('斷線'));
  pages.forEach(tab => {
    go(p, tab);
    assert.ok(html(p, 'load-note').includes('完整歷史載入失敗:斷線') && html(p, 'load-note').includes('data-hretry'), tab + ' offers 重試');
  });
  assert.ok(waits(go(p, 'trend', 'year')) && waits(go(p, 'analysis', '2025')), 'and still no partial figure');
  assert.ok(/\$7,600/.test(go(p, 'analysis', 'month')), 'this month needs none of it');
  tap(p, '[data-hretry]');
  assert.strictEqual(p.sent('getTxnsBefore').length, 2);
  p.last('getTxnsBefore').success(JSON.stringify({ ok: true, txns: rows().filter(t => t.y * 100 + t.m < 202510), olderFp: null }));

  // Without a kept result a failed first load is the error page, with 重試.
  const q = open({ loading: true });
  assert.ok(html(q, 'app').includes('載入中…'));
  q.calls[0].failure(new Error('<b>'));
  assert.ok(html(q, 'app').includes('載入失敗:&lt;b&gt;') && html(q, 'app').includes('重試'));
  q.nodes['boot-retry'].onclick();
  assert.strictEqual(q.sent('getDashboardData').length, 2);
}

/** Desktop 首頁 holds the add form itself; everywhere else it is a sheet. */
function testWide() {
  const p = open({ wide: true });
  p.openAddModal(null);
  assert.ok(!p.nodes.addOverlay.classes.has('on'), '首頁 at desktop width: the form is already there');
  p.goTab('trend'); p.openAddModal(null);
  assert.ok(p.nodes.addOverlay.classes.has('on'), 'another page: the sheet');
}

/** #124: the page scrolls in its own box on a phone and the bottom bar stands beside that box; a changed
 *  tab starts at the top of whatever scrolls. */
function testPageBox() {
  const f = live(), $ = f.$, box = $('page-scroll');
  assert.strictEqual(f.document.querySelectorAll('.page-scroll').length, 1, 'one box');
  assert.ok(box.parentNode === $('shell') && f.document.querySelector('.page').parentNode === box, 'around the page, in the shell');
  assert.ok(box.contains($('ai-form')) && box.contains($('dashboard-content')), 'the AI field is in it');
  assert.ok($('bottom-bar').parentNode === $('shell') && !box.contains($('bottom-bar')), 'the bottom bar is beside it');
  const bar = f.document.querySelector('header.top'), shell = $('shell').children;
  assert.ok(shell[0] === bar && shell[1] === box, '#128: the title bar comes before the box');
  assert.deepStrictEqual(bar.querySelectorAll('h1, .page-sync, .pills, .iconbtn, .topadd').map(e => e.id || e.className),
    ['page-title', 'page-sync', 'pills', 'iconbtn', 'iconbtn sheet-link', 'settings-open', 'topadd'], 'with all it had, in the same order');
  assert.ok(box.contains($('load-note')) && box.contains($('dashboard-controls')), 'the notes and the month row scroll');

  [false, true].forEach(wide => {
    const p = open({ wide }), page = p.nodes['page-scroll'], doc = p.document.documentElement;
    const scrolls = wide ? doc : page, still = wide ? page : doc;
    ['analysis', 'trend', 'ai', 'home'].forEach(tab => {
      Object.assign(scrolls, { scrollLeft: 5, scrollTop: 500 }); still.scrollTop = 77;
      tap(p, '[data-tab]', { 'data-tab': tab });
      assert.deepStrictEqual([scrolls.scrollLeft, scrolls.scrollTop, still.scrollTop], [0, 0, 77], tab + ', wide: ' + wide);
    });
  });
}

/** #128: the line under the title bar is there from more than 4px down, whatever moved the page. */
function testTopLine() {
  // The mounted box reports its own scrolling; the window's listener stands for the document.
  const f = live(), box = f.$('page-scroll');
  [[5, true], [4, false]].forEach(([y, on]) => {
    box.scrollTop = y; box.onscroll();
    assert.strictEqual(f.$('top-bar').classList.contains('scrolled'), on, 'the box at ' + y + 'px');
  });
  [false, true].forEach(wide => {
    const p = open({ wide }), page = p.nodes['page-scroll'], doc = p.document.documentElement;
    const scrolls = wide ? doc : page, still = wide ? page : doc, line = () => p.nodes['top-bar'].classes.has('scrolled');
    const scrolled = () => (wide ? p.emit('scroll') : p.paintTopLine());
    still.scrollTop = 300;
    [[0, false], [4, false], [5, true], [900, true], [4, false], [-30, false], [5, true]].forEach(([y, on]) => {
      scrolls.scrollTop = y; scrolled();
      assert.strictEqual(line(), on, y + 'px, wide: ' + wide);
    });
    ['analysis', 'trend', 'ai', 'home'].forEach(tab => {
      scrolls.scrollTop = 500; scrolled();
      assert.ok(line());
      tap(p, '[data-tab]', { 'data-tab': tab });
      assert.ok(!line(), tab + ' starts without it, wide: ' + wide);
    });
    // A position set by code counts before any event, also one that was there already.
    p.scrollPage({ x: 0, y: 5 }); assert.ok(line());
    scrolls.scrollTop = 0; p.scrollPage({ x: 0, y: 0 }); assert.ok(!line());
    // Across 900px the other element scrolls the page.
    p.window.matchMedia = () => ({ matches: !wide });
    p.emit('resize'); assert.ok(line(), 'the line follows the element that scrolls now');
    still.scrollTop = 0; p.emit('resize'); assert.ok(!line());
  });
}

/** #124: the rules that keep the frame still, read from the phone block of the stylesheet. */
function testPhoneBlock() {
  const css = /<style>([\s\S]*?)<\/style>/.exec(fs.readFileSync(PANEL, 'utf8'))[1].replace(/\/\*[\s\S]*?\*\//g, '');
  const block = /@media \(max-width: 899\.98px\) \{((?:[^{}]*\{[^{}]*\})*)\s*\}/.exec(css)[1];
  /** All declarations the block has for one selector. */
  const rule = sel => [...block.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1].split(',').some(s => s.trim() === sel)).map(m => m[2]).join(' ');
  const has = (sel, list) => list.forEach(d => assert.ok(rule(sel).includes(d + ';'), sel + ' { ' + d + ' }'));

  ['html', 'body'].forEach(sel => has(sel, ['height: 100%', 'overflow: hidden', 'overscroll-behavior: none', 'touch-action: pinch-zoom']));
  has('#shell', ['position: fixed', 'inset: 0', 'display: flex', 'flex-direction: column']);
  has('.top', ['flex: none']);
  has('.page-scroll', ['position: relative', 'flex: 1', 'min-height: 0', 'overflow-x: hidden', 'overflow-y: auto', 'overscroll-behavior: contain', 'touch-action: auto']);
  has('.monthpick', ['overscroll-behavior: contain']);
  has('.ai-form', ['touch-action: pinch-zoom']);

  // 1px to scroll in every scroll box: iOS bounces no box that has none, and passes the drag on.
  has('.page', ['min-height: calc(100% + 1px)']);
  const pixel = ["content: ''", 'position: absolute', 'top: 100%', 'height: 1px'];
  assert.ok(/\.sheet \{ position: relative;/.test(css), 'the add and edit sheets are positioned already');
  has('.sheet:not(.listing)::after', pixel);
  ['.sheet-scroll', '.settings-sheet .settings-body', '.monthpick', '.search-box'].forEach(sel => { has(sel, ['position: relative']); has(sel + '::after', pixel); });
}

/** #128: the title bar, the same height with and without its line, and sticky from 900px. */
function testTopBar() {
  const css = /<style>([\s\S]*?)<\/style>/.exec(fs.readFileSync(PANEL, 'utf8'))[1].replace(/\/\*[\s\S]*?\*\//g, '');
  const wide = [...css.matchAll(/@media \(min-width: 900px\) \{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)].map(m => m[1]).join('\n');
  const has = (text, sel, list) => {
    const body = [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1].trim() === sel).map(m => m[2]).join(' ');
    list.forEach(d => assert.ok(body.includes(d + ';'), sel + ' { ' + d + ' }'));
  };
  has(css, '.top', ['box-sizing: content-box', 'min-height: 52px', 'padding: max(8px, env(safe-area-inset-top)) 20px 6px', 'background: var(--bg-void)', 'border-bottom: 1px solid transparent']);
  has(css, '.top.scrolled', ['border-bottom-color: var(--border)']);
  has(wide, '.top', ['position: sticky', 'top: 0', 'z-index: 4', 'padding: 12px max(24px, calc((100% - 1120px) / 2 + 24px))']);
  has(wide, '.page :focus', ['scroll-margin-top: 85px']);
  assert.ok(!css.includes('scroll-padding'), 'which would move the page when an icon in the bar takes the focus');
}

const CASES = { testPages, testKeeps, testHomeCard, testEditorAndAdd, testLoading, testWide, testPageBox, testTopLine, testPhoneBlock, testTopBar };
function run() { Object.keys(CASES).forEach(n => CASES[n]()); }

if (require.main === module) {
  run();
  console.log('✓ dashboard_home');
} else {
  module.exports = { run, CASES };
}
