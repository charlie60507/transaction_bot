'use strict';
/*
 * The AI page (#120): the kept weekly report and the questions about the ledger.
 *
 * The page runs whole, with its own markup (live() of dashboard_search.js). A question is typed, the
 * call to askLedger is answered by hand with a structured query, and the drawn message is read back.
 * Every query used here is first accepted by the real server check, so none of them is one the server
 * would never return.
 *
 * Expected figures come from two sides: the markup 總覽 and 趨勢 draw, and sums over the raw rows made
 * here without any function of the page. Synthetic rows only.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { live } = require('./dashboard_search');

const SIDEBAR = path.resolve(__dirname, '..', 'sidebar');
const PROJECTS = [{ name: '婚禮', start: '2025-10' }];
const wire = v => JSON.parse(JSON.stringify(v));
const usd = n => '$' + Math.round(n).toLocaleString('en-US');

// ---------------------------------------------------------------- fixture
let seq = 0;
function row(date, amount, merchant, cat, over) {
  const [y, m, d] = date.split('-').map(Number), id = 'x' + (++seq);
  return Object.assign({ id, rowId: id, y, m, d, hm: '12:00', merchant, cat, type: '支出', amount, charged: amount, mine: null,
    bank: '富邦', posted: true, link: '', last4: '' }, over);
}
/** Fourteen months up to 15 November 2026, every kind of row the counting rules tell apart. */
function ledger() {
  seq = 0;
  const rows = [];
  for (let i = 0; i < 14; i++) {
    const y = i < 3 ? 2025 : 2026, m = i < 3 ? 10 + i : i - 2, ym = y + '-' + ('0' + m).slice(-2);
    rows.push(row(ym + '-03', 4000 + 137 * i, '全聯', '家居'), row(ym + '-12', 2500 + 61 * i, '小吃店', '飲食', { bank: '國泰' }),
      row(ym + '-20', 1800 + 13 * i, '加油站', '交通'), row(ym + '-05', 50000, '公司', '薪水', { type: '收入', bank: '國泰' }));
  }
  ['06', '07', '08', '09', '10', '11'].forEach(m => rows.push(row('2026-' + m + '-08', 390, 'NETFLIX.COM', '數位')));
  rows.push(
    row('2026-11-01', 111, '早餐店', '飲食'), row('2026-11-09', 700, '好鄰居', '飲食', { charged: 1400, mine: 700 }),
    row('2026-11-10', 9000, '好鄰居', '婚禮'), row('2026-11-11', 250, '好鄰居', '退款', { type: '收入' }),
    row('2026-11-11', 3333, '好鄰居', '未分類', { type: '轉帳' }), row('2026-11-12', 1500, '王師傅', '家居', { type: '轉帳' }),
    row('2026-11-13', 640, '雜貨鋪', '未分類'), row('2026-11-14', 120, 'Cafe Uno', '飲食', { bank: '國泰' }),
    row('2026-11-15', 88, 'cafe uno', '飲食', { bank: '國泰' }), row('2026-10-14', 777, '好鄰居', '飲食'),
    row('2026-10-16', 555, '書店', '個人'), row('2026-10-25', 60000, '婚宴會館', '婚禮', { bank: '國泰' }),
    row('2026-11-06', 1200, '利息', '利息', { type: '收入' }));
  return rows;
}

// ---------------------------------------------------------------- the server check
const server = (() => {
  const box = { console, nowYMD_: () => null };
  vm.createContext(box);
  ['weekly_cfo.js', 'ask_ledger.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(SIDEBAR, f), 'utf8'), box));
  return box;
})();
function valid(p, raw) {
  const ctx = { today: p.todayKey(), question: String(raw.merchant || ''), categories: wire(p.distinctCats()).filter(c => c !== '退款'),
    projects: PROJECTS.map(x => x.name), accounts: wire(p.distinctBanks()), previous: null };
  const out = wire(server.askQuery_(raw, ctx, false));
  assert.ok(out.ok, 'the server accepts ' + JSON.stringify(raw) + ': ' + out.reason);
  return out.query;
}

// ---------------------------------------------------------------- driving the page
function open(opts) {
  opts = opts || {};
  const p = live(Object.assign({ now: [2026, 11, 15], rows: opts.rows || ledger() }, opts, { over: Object.assign({ projects: PROJECTS, accounts: ['富邦', '國泰'], categories: ['飲食', '家居', '交通'] }, opts.over) }));
  p.state.tab = 'ai'; p.render();
  return p;
}
function type(p, text) { const a = p.$('ask'); a.value = text; a.oninput.call(a, {}); return a; }
function send(p, text) { type(p, text); p.tap(p.$('ask-send')); return p.last('askLedger'); }
function reply(p, query, today) { p.last('askLedger').success({ ok: true, query, today: today || p.todayKey() }); }
/** The newest message: its text, bars, chips and the button of its rows. */
function newest(p) {
  const all = p.document.querySelectorAll('.ai-item'), el = all[all.length - 1], b = el.querySelector('.ai-b'), rows = el.querySelector('[data-askrows]');
  return { q: el.querySelector('.ai-q').textContent, text: b.querySelector('p').textContent, all: b.textContent, rows,
    n: rows ? +/看這 (\d+) 筆/.exec(rows.textContent)[1] : 0, bars: el.querySelectorAll('.ai-bar').map(x => [x.children[0].textContent, x.children[1].textContent]),
    chips: p.document.querySelectorAll('.ai-chips [data-ask]').map(x => x.textContent), retry: el.querySelector('[data-askretry]') };
}
/** Ask with a raw reply of Gemini: the validated query and what is drawn. */
function asked(p, raw) {
  const query = valid(p, raw);
  send(p, '問題'); reply(p, query);
  return Object.assign(newest(p), { query, a: p.askAnswer(query) });
}
const ids = list => Array.from(list, t => t.rowId).sort();
/** Open the rows of the newest message and read the ids the sheet lists. */
function listed(p) {
  const m = newest(p); if (!m.rows) return [];
  p.tap(m.rows);
  const out = ids(p.listModel().rows), shown = p.document.querySelectorAll('.sheet [data-row]').length;
  assert.strictEqual(shown, out.length, 'every row is drawn');
  p.openList = null; p.render();
  return out;
}

// ---------------------------------------------------------------- the rules, written again over raw rows
const key = t => t.y + '-' + ('0' + t.m).slice(-2) + '-' + ('0' + t.d).slice(-2);
const spent = t => t.type === '支出' || (t.type === '轉帳' && t.cat !== '' && t.cat !== '未分類');
const back = t => t.type === '收入' && t.cat === '退款';
const total = list => list.reduce((s, t) => s + (back(t) ? -t.amount : t.amount), 0);
/** The rows a subject counts from `from` to `to`, by the table of the issue. */
function expected(rows, f, from, to) {
  return rows.filter(t => key(t) >= from && key(t) <= to && (!f.account || t.bank === f.account)).filter(t => {
    if (f.merchant) return spent(t) && t.merchant.toUpperCase().includes(f.merchant.toUpperCase()) && (!f.category || t.cat === f.category);
    if (f.category) return spent(t) && t.cat === f.category;
    if (f.projects) return spent(t) && t.cat === '婚禮';
    return (spent(t) && t.cat !== '婚禮') || back(t);
  });
}
const SUBJECTS = [{}, { category: '飲食' }, { category: '未分類' }, { category: '婚禮' }, { projects: true }, { merchant: '好鄰居' },
  { merchant: 'CAFE' }, { merchant: '好鄰居', category: '婚禮' }, { account: '富邦' }, { account: '國泰' }, { account: '富邦', merchant: '好鄰居' },
  { account: '國泰', category: '飲食' }, { account: '國泰', projects: true }];
const NOV = { unit: 'month', start: '2026-11-01' }, OCT = { unit: 'month', start: '2026-10-01' };

// ---------------------------------------------------------------- the weekly report
function report(over) {
  return Object.assign({ v: 1, week: '2026-W45', start: '2026-11-02', end: '2026-11-08', text: '本月可能超過', over: true, daily: 4000, month: 5111, est: 19166,
    base: { amount: 15000, budget: false }, obs: [{ text: '家居比平常多 <NT$2,000>', cat: '家居', row: null }, { text: '單筆 NT$5,781', cat: null, row: 'x53' }],
    subs: ['NETFLIX 漲價'], project: 0 }, over);
}
const pack = v => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v), 'utf8').toString('base64');
const card = p => p.$('ai-week').textContent;

// ---------------------------------------------------------------- what the questions cost (#123)
const DEC = '2026-12';
/** Totals as the server sends them, from [month, count, cost] each; or one list of them and the current month. */
function totals(...months) {
  let now = DEC;
  if (Array.isArray(months[0]) && Array.isArray(months[0][0])) [months, now] = months;
  return { month: now, months: months.map(([m, n, cost]) => ({ m, n, cost })) };
}
const costly = c => open({ now: [2026, 12, 31], costs: c && pack(c) });
const month = p => p.document.querySelector('[data-askcost]').textContent;
const lastLine = p => p.document.querySelectorAll('.ai-b').pop().children.slice(-1)[0].textContent;
/** Answer the question that is out, with its cost. */
function paid(p, cost, costs) { p.last('askLedger').success({ ok: true, query: valid(p, { kind: 'total' }), today: p.todayKey(), cost, costs }); }
/** The text of the sheet; this document puts an element's own text (the month) before its children (the title). */
function openCosts(p) { p.tap(p.document.querySelector('[data-askcost]')); return p.document.querySelector('.sheet').textContent; }

const CASES = {
  /** AC2. */
  navigation() {
    const p = open();
    assert.strictEqual(p.$('page-title').textContent, 'AI 總覽');
    const bottom = p.document.querySelectorAll('.bottom button');
    assert.deepStrictEqual(bottom.map(b => b.getAttribute('data-tab') || 'add'), ['home', 'analysis', 'add', 'trend', 'ai']);
    assert.deepStrictEqual(p.document.querySelectorAll('.pills button').map(b => b.textContent), ['首頁', '總覽', '趨勢', 'AI']);
    assert.strictEqual(p.document.querySelectorAll('[data-search]').length, 1);
    assert.ok(!p.$('ai').hidden && p.$('dashboard-content').innerHTML === '', 'no period controls and no other page');
    p.tap(bottom[0]);
    assert.ok(p.$('ai').hidden && p.$('ai-talk').innerHTML === '', 'nothing of it on another page');
    type(p, '打到一半');
    p.tap(p.document.querySelectorAll('.bottom button')[4]);
    assert.strictEqual(p.$('ask').value, '打到一半', 'the field is mounted once');
  },

  /** AC3, AC5, AC6: the card, its week, and everything that is no report. */
  weeklyCard() {
    let p = open({ weekly: pack(report({ project: 4800 })) });
    const before = card(p);
    ['每週消費回顧', '11/2 ～ 11/8', '本月可能超過', '本週日常$4,000', '本月至今$5,111', '月底推估$19,166', '平常一個月$15,000', '家居比平常多 <NT$2,000>',
      '單筆 NT$5,781', '定期訂閱變化NETFLIX 漲價', '專案支出$4,800', '算到 11/8'].forEach(part => assert.ok(before.includes(part), part));
    assert.ok(!before.includes('忽略') && !before.includes('還沒有保存'), 'the last finished week, without 忽略');
    p.TXNS.length = 0; p.render();
    assert.strictEqual(card(p), before, 'the card is what was sent, whatever the ledger says now');
    p = open({ weekly: pack(report({ est: null, base: null, subs: [], obs: [] })) });
    assert.ok(card(p).includes('月底推估資料不足') && card(p).includes('平常一個月資料不足') && !card(p).includes('定期訂閱') && !card(p).includes('專案支出'));
    p = open({ weekly: pack(report({ base: { amount: 20000, budget: true } })) });
    assert.ok(card(p).includes('每月預算$20,000'));

    // The same report on the next Sunday, on the Monday after it, and two weeks later.
    [[[2026, 11, 9], null], [[2026, 11, 15], null], [[2026, 11, 16], '上週（11/9 ～ 11/15）的回顧還沒有保存'], [[2026, 11, 25], '上週（11/16 ～ 11/22）的回顧還沒有保存'],
      [[2027, 1, 5], '上週（2026/12/28 ～ 1/3）的回顧還沒有保存']].forEach(([now, line]) => {
      const text = card(open({ now, weekly: pack(report()) }));
      assert.strictEqual(text.includes('還沒有保存'), !!line, now.join('-'));
      if (line) assert.ok(text.includes(line), line);
      assert.ok(text.includes((now[0] === 2027 ? '2026/' : '') + '11/2 ～ '), 'its own week is always named');
    });

    const bad = ['', '%%%', pack('{'), pack('null'), pack('[]'), pack({ v: 1 })].concat([{ v: 2 }, { start: '2026-11-03' }, { end: '2026-11-09' }, { start: '2026-13-02' },
      { start: '2026-11-09', end: '2026-11-15' }, { text: '' }, { daily: '4000' }, { month: null }, { est: 'x' }, { base: 5 }, { base: { amount: 1 } }, { obs: null },
      { obs: [{ text: 1, cat: null, row: null }] }, { obs: [{ text: 'a' }] }, { obs: [1, 2, 3] }, { subs: 'x' }, { subs: [2] }, { over: 1 }, { project: undefined }].map(x => pack(report(x))));
    bad.forEach(weekly => {
      const q = open({ weekly });
      assert.ok(card(q).includes('週一早上 LINE 送出回顧後'), 'no report: ' + weekly.slice(0, 20));
      assert.ok(!/\$\d/.test(card(q)));
    });
    p = open({ weekly: pack(report({ v: 2 })) });
    assert.ok(asked(p, Object.assign({ kind: 'total' }, NOV)).text.includes('這個月的日常支出是 $'), 'questions work without a report');
  },

  /** AC7. */
  observations() {
    const p = open({ weekly: pack(report()) }), text = card(p);
    const tapObs = i => { p.tap(p.document.querySelectorAll('[data-wobs]')[i]); const m = p.listModel(); const out = { ids: ids(m.rows), sub: m.sub, rows: m.rows }; return out; };
    const shut = () => { p.openList = null; p.render(); };
    const home = p.TXNS.filter(t => t.cat === '家居' && key(t) >= '2026-11-02' && key(t) <= '2026-11-08');
    let m = tapObs(0);
    assert.deepStrictEqual(m.ids, ids(home)); assert.strictEqual(m.ids.length, 1);
    home[0].amount = 1234; p.render();
    assert.ok(p.document.querySelector('.sheet').textContent.includes('$1,234'), 'an edited row shows its value now');
    shut();
    home[0].cat = '交通'; p.render(); m = tapObs(0);
    assert.deepStrictEqual(m.ids, []); assert.ok(p.document.querySelector('.sheet').textContent.includes('已經沒有這些交易')); shut();
    const one = p.WEEKLY.obs[1].row;
    assert.deepStrictEqual(tapObs(1).ids, [one]); shut();
    p.TXNS.splice(p.TXNS.findIndex(t => t.rowId === one), 1); p.render();
    assert.deepStrictEqual(tapObs(1).ids, []); shut();
    assert.strictEqual(card(p), text, 'the card does not change');
    // Without the rows of that week nothing can be opened yet.
    const q = open({ weekly: pack(report()), loading: true });
    assert.ok(q.document.querySelectorAll('[data-wobs]').every(b => b.disabled));
  },

  /** AC8: the answer against the markup of 總覽 and 趨勢. */
  agreesWithTheOtherPages() {
    [['2026-11', NOV], ['2026-10', OCT], ['2026', { unit: 'year', start: '2026-01-01' }], ['2025', { unit: 'year', start: '2025-01-01' }]].forEach(([scope, when]) => {
      const p = open(), say = (kind, more) => { const m = asked(p, Object.assign({ kind }, when, more)); p.ASK.items.length = 0; return m; };
      p.state.tab = 'analysis'; p.state.scope = scope; p.render();
      const doc = p.document, at = sel => doc.querySelectorAll(sel).map(x => x.textContent);
      const daily = at('.sum-n')[0], income = at('.inc b')[0], cats = doc.querySelectorAll('.crow[data-cat]').map(x => [x.getAttribute('data-cat'), x.querySelectorAll('.num').pop().textContent]);
      p.state.tab = 'trend'; p.state.trendMore = true; p.render();
      const kv = {}; doc.querySelectorAll('.kv > div, .kv div').forEach(x => { if (x.children.length === 2) kv[x.children[0].text || x.children[0].textContent] = x.children[1].textContent; });
      const shops = doc.querySelectorAll('.shops div').map(x => x.children.map(c => c.textContent));
      p.state.tab = 'ai'; p.render();

      assert.ok(cats.length > 2 && shops.length > 2 && kv['專案'], scope + ': the pages were read');
      assert.ok(say('total').text.includes('是 ' + daily + '，'), scope + ' daily total');
      cats.forEach(([name, amount]) => assert.ok(say('total', { category: name }).text.includes('的' + name + '花了 ' + amount + '，'), scope + ' ' + name));
      const project = say('total', { projects: true });
      assert.ok(kv['專案'] === '—' ? project.text.includes('沒有支出紀錄') : project.text.includes('是 ' + kv['專案'] + '，'), scope + ' projects');
      assert.ok(say('income').text.includes('是 ' + income + '，'), scope + ' income');
      assert.deepStrictEqual(say('top_category').bars, cats.slice(0, 5), scope + ' top categories');
      const topShops = say('top_merchant');
      assert.deepStrictEqual(topShops.bars, shops, scope + ' top merchants');
      assert.strictEqual(topShops.text.includes('含專案'), scope !== '2025');
      const subs = say('subscriptions');
      assert.ok(/ 筆$/.test(kv['訂閱']), 'the fixture has subscriptions in every period');
      assert.strictEqual(subs.text.replace(/^.*扣了 (\S+)，共 (\d+) 筆。$/, '$1 · $2 筆'), kv['訂閱'], scope + ' subscriptions');
    });
    assert.ok(asked(open(), Object.assign({ kind: 'total' }, NOV)).text.startsWith('這個月的日常支出是 $'));
  },

  /** AC9: the month end, against the line under the total of 總覽. */
  monthEnd() {
    const none = ledger().filter(t => key(t) < '2026-11-01'), young = ledger().filter(t => key(t) >= '2026-11-01');
    [[1, ledger()], [1, none], [15, ledger()], [29, ledger()], [30, ledger()], [15, young]].forEach(([day, rows]) =>
      [{ mode: 'median', amount: null }, { mode: 'budget', amount: 12000 }].forEach(baseline => {
        const p = open({ now: [2026, 11, day], rows: rows.filter(t => t.m !== 11 || t.d <= day), over: { baseline } });
        const m = asked(p, { kind: 'pace' }), label = 'day ' + day + ' ' + baseline.mode;
        p.state.tab = 'analysis'; p.state.scope = 'month'; p.render();
        const note = p.document.querySelector('.sum-c').textContent, at = p.document.querySelector('.sum-n').textContent;
        assert.ok(m.text.includes('日常支出是 ' + at), label);
        const [, est, against] = /^(?:預估月底 (\S+)，)?(.+)$/.exec(note);
        assert.strictEqual(/預估月底 (\S+?)，/.test(m.text) ? /預估月底 (\S+?)，/.exec(m.text)[1] : undefined, est, label);
        assert.strictEqual(est === undefined, day === 30, label + ': no estimate on the last day only');
        assert.ok(m.text.includes('，' + against), label + ': ' + against + ' / ' + m.text);
        if (rows === young && baseline.mode === 'median') assert.ok(against.includes('還沒有平常月份') && !m.text.includes('超過'));
        else assert.ok(/^(有可能超過|照目前的速度不會超過|超過了|沒有超過)。/.test(m.text), label);
      }));
  },

  /** AC10, AC12: every subject and period against sums over the raw rows. */
  independentSums() {
    const p = open(), rows = wire(p.TXNS);
    const periods = [[{ unit: 'day', start: '2026-11-11' }, '2026-11-11', '2026-11-11'], [{ unit: 'week', start: '2026-11-11' }, '2026-11-09', '2026-11-15'],
      [NOV, '2026-11-01', '2026-11-30'], [{ unit: 'year', start: '2026-05-05' }, '2026-01-01', '2026-12-31'],
      [{ unit: 'range', start: '2026-10-10', end: '2026-11-10' }, '2026-10-10', '2026-11-10'], [{ unit: 'all' }, '0', '9']];
    periods.forEach(([when, from, to]) => SUBJECTS.forEach(f => {
      const want = expected(rows, f, from, to), label = JSON.stringify([when, f]);
      const m = asked(p, Object.assign({ kind: 'total' }, when, f));
      assert.deepStrictEqual(ids(m.a.rows), ids(want), label);
      assert.strictEqual(m.a.total, total(want), label);
      assert.strictEqual(m.n, want.length, label + ': N');
      assert.deepStrictEqual(listed(p), ids(want), label + ': the list');
      if (want.length) assert.ok(m.text.includes((f.category || f.merchant ? '花了 ' : '是 ') + usd(total(want)) + '，共 ' + want.filter(spent).length + ' 筆'), label + m.text);
      else assert.ok(m.text.includes('沒有支出紀錄'), label);
      // largest: the same rows without refunds, by amount and then newest first.
      const big = want.filter(spent).sort((a, b) => b.amount - a.amount || (key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : a.rowId < b.rowId ? -1 : 1)).slice(0, 4);
      const l = p.askAnswer(valid(p, Object.assign({ kind: 'largest', count: 4 }, when, f)));
      assert.deepStrictEqual(Array.from(l.rows, t => t.rowId), big.map(t => t.rowId), label + ': largest');
      p.ASK.items.length = 0;
    }));

    // The same as plain numbers, so that both sides cannot be wrong alike.
    const say = more => asked(p, Object.assign({ kind: 'total' }, NOV, more));
    // 5781, 3293 and 1969 are the monthly rows of November; the last is dated after today and counts.
    assert.strictEqual(say({}).a.total, 5781 + 3293 + 1969 + 390 + 111 + 700 - 250 + 1500 + 640 + 120 + 88);
    let m = say({ merchant: '好鄰居' });
    assert.strictEqual(m.a.total, 9700);
    ['店名含「好鄰居」', '含專案', '另有退款 $250，沒有扣掉'].forEach(part => assert.ok(m.text.includes(part), part));
    m = say({ account: '富邦' });
    assert.ok(m.text.includes('用富邦的日常支出是 $10,841') && m.text.includes('已扣掉退款 $250') && m.text.includes('專案 $9,000 不算在內') && !m.text.includes('平均'), m.text);
    assert.strictEqual(say({ account: '富邦' }).a.total + say({ account: '國泰' }).a.total, say({}).a.total, 'the accounts add up');
    assert.ok(say({ category: '飲食' }).text.includes('平均一筆'));
    assert.strictEqual(say({ merchant: 'CAFE' }).n, 2, 'without regard to case');

    // Merchants within a category and per account, and income per category.
    const top = (more, want) => assert.deepStrictEqual(asked(p, Object.assign({ kind: 'top_merchant' }, NOV, more)).bars, want);
    top({ category: '飲食' }, [['小吃店', '$3,293'], ['好鄰居', '$700'], ['Cafe Uno', '$120'], ['早餐店', '$111'], ['cafe uno', '$88']]);
    top({ category: '未分類' }, [['雜貨鋪', '$640']]);
    top({ projects: true }, [['好鄰居', '$9,000']]);
    top({ account: '國泰' }, [['小吃店', '$3,293'], ['Cafe Uno', '$120'], ['cafe uno', '$88']]);
    assert.deepStrictEqual(asked(p, Object.assign({ kind: 'top_category', account: '國泰' }, NOV)).bars, [['飲食', '$3,501']]);
    assert.deepStrictEqual(asked(p, Object.assign({ kind: 'income' }, NOV)).bars, [['薪水', '$50,000'], ['利息', '$1,200']]);
    assert.strictEqual(asked(p, Object.assign({ kind: 'income', account: '富邦' }, NOV)).a.total, 1200);

    // Equal amounts: the newest first; fewer rows than asked for.
    const eq = open({ rows: [row('2026-11-02', 50, '甲', '飲食'), row('2026-11-04', 50, '乙', '飲食'), row('2026-11-04', 50, '丙', '飲食', { hm: '18:00' })] });
    m = asked(eq, Object.assign({ kind: 'largest', count: 20 }, NOV));
    assert.deepStrictEqual(m.bars.map(b => b[0][0]), ['丙', '乙', '甲']);
    assert.ok(m.text.includes('最大的 3 筆'));
  },

  /** AC12: the message and its list follow an edit and a deletion. */
  answersFollowTheLedger() {
    const p = open(); let m = asked(p, Object.assign({ kind: 'total', category: '飲食' }, NOV));
    const n = m.n, sumThen = m.a.total, gone = p.TXNS.findIndex(t => t.merchant === '早餐店');
    p.TXNS.splice(gone, 1); p.render(); m = newest(p);
    assert.strictEqual(m.n, n - 1); assert.ok(m.text.includes(usd(sumThen - 111)));
    p.TXNS.find(t => t.merchant === 'Cafe Uno').cat = '交通'; p.render(); m = newest(p);
    assert.strictEqual(m.n, n - 2); assert.ok(m.text.includes(usd(sumThen - 231)));
    assert.strictEqual(listed(p).length, n - 2);
  },

  /** AC11: both amounts, against sums over the date ranges written out here. */
  compare() {
    const check = (now, when, cur, prev, more, rows) => {
      const p = open({ now, rows }), raw = wire(p.TXNS);
      SUBJECTS.forEach(f => {
        const m = asked(p, Object.assign({ kind: 'compare' }, when, f)), label = JSON.stringify([now, when, f]);
        const a = expected(raw, f, cur[0], cur[1]), b = expected(raw, f, prev[0], prev[1]);
        assert.deepStrictEqual(ids(m.a.rows), ids(a), label); assert.strictEqual(m.n, a.length);
        assert.deepStrictEqual(m.bars.map(x => x[1]), [usd(total(a)), usd(total(b))], label);
        assert.strictEqual(/%/.test(m.text) || m.text.includes('差不多'), total(b) > 0, label + ': a percentage only against a positive amount');
        if (more) assert.ok(m.text.includes(more), label + m.text);
        p.ASK.items.length = 0;
      });
    };
    const D = [2026, 11, 15], full = ledger();
    // enough rows on both sides of every border
    for (let t = Date.UTC(2025, 9, 1); t <= Date.UTC(2028, 3, 30); t += 86400000) {
      const s = new Date(t).toISOString().slice(0, 10);
      full.push(row(s, 1 + (t / 86400000 * 37) % 101, '每日', ['飲食', '個人', '婚禮'][t / 86400000 % 3], { bank: t / 86400000 % 2 ? '國泰' : '富邦' }));
    }
    const f = (now, when, cur, prev, more) => check(now, when, cur, prev, more, full.map(t => Object.assign({}, t)));
    f(D, { unit: 'day', start: '2026-11-15' }, ['2026-11-15', '2026-11-15'], ['2026-11-14', '2026-11-14'], '今天還沒結束');
    f(D, { unit: 'day', start: '2026-11-01' }, ['2026-11-01', '2026-11-01'], ['2026-10-31', '2026-10-31']);
    f(D, { unit: 'week', start: '2026-11-15' }, ['2026-11-09', '2026-11-15'], ['2026-11-02', '2026-11-08']);        // Sunday: finished
    f([2026, 11, 11], { unit: 'week', start: '2026-11-09' }, ['2026-11-09', '2026-11-11'], ['2026-11-02', '2026-11-04'], '上週同期');
    f([2027, 1, 2], { unit: 'week', start: '2027-01-01' }, ['2026-12-28', '2027-01-02'], ['2026-12-21', '2026-12-26']);
    f(D, NOV, ['2026-11-01', '2026-11-15'], ['2026-10-01', '2026-10-15'], '上個月整個月是');
    f([2026, 11, 30], NOV, ['2026-11-01', '2026-11-30'], ['2026-10-01', '2026-10-31']);
    f(D, OCT, ['2026-10-01', '2026-10-31'], ['2026-09-01', '2026-09-30']);
    f([2026, 3, 30], { unit: 'month', start: '2026-03-01' }, ['2026-03-01', '2026-03-30'], ['2026-02-01', '2026-02-28'], '只有 28 天');
    f([2026, 3, 31], { unit: 'month', start: '2026-03-01' }, ['2026-03-01', '2026-03-31'], ['2026-02-01', '2026-02-28']);
    f([2028, 2, 29], { unit: 'year', start: '2028-01-01' }, ['2028-01-01', '2028-02-29'], ['2027-01-01', '2027-02-28'], '去年同期');
    f([2028, 3, 1], { unit: 'year', start: '2027-01-01' }, ['2027-01-01', '2027-12-31'], ['2026-01-01', '2026-12-31']);
    f(D, { unit: 'range', start: '2026-11-03', end: '2026-11-12' }, ['2026-11-03', '2026-11-12'], ['2026-10-24', '2026-11-02']);
    f(D, { unit: 'range', start: '2026-11-03', end: '2026-12-30' }, ['2026-11-03', '2026-11-15'], ['2026-10-21', '2026-11-02']);

    // Rows dated later in the running month: in neither amount, named, and still in the total.
    const rows = [row('2025-10-01', 1, '甲', '飲食'), row('2026-10-05', 100, '甲', '飲食'), row('2026-10-15', 20, '甲', '飲食'), row('2026-10-16', 900, '甲', '飲食'),
      row('2026-11-05', 180, '甲', '飲食'), row('2026-11-20', 70, '甲', '飲食'), row('2026-11-21', 30, '甲', '退款', { type: '收入' })];
    const p = open({ rows }); let m = asked(p, Object.assign({ kind: 'compare' }, NOV));
    assert.ok(m.text.includes('是 $180，上個月同期是 $120，多 50%。上個月整個月是 $1,020。') && m.text.includes('另有 2 筆日期在今天之後，共 $40，沒有列入比較'), m.text);
    assert.strictEqual(m.n, 1);
    m = asked(p, Object.assign({ kind: 'total' }, NOV));
    p.state.tab = 'analysis'; p.render();
    assert.ok(m.text.includes('$220') && p.document.querySelector('.sum-n').textContent === '$220');
    assert.strictEqual(server.askQuery_({ kind: 'compare', unit: 'all' }, { today: '2026-11-15', categories: [], projects: [], accounts: [], question: '' }).reason, 'unsupported');
  },

  /** AC11: where the records start. */
  startOfTheRecords() {
    const rows = [row('2025-10-15', 300, '甲', '飲食'), row('2025-11-10', 400, '甲', '飲食'), row('2026-11-05', 180, '甲', '飲食')];
    const p = open({ rows }), say = (when, kind) => asked(p, Object.assign({ kind: kind || 'compare' }, when)).text;
    let text = say({ unit: 'year', start: '2026-01-01' });
    assert.ok(text.includes('是 $180，去年同期是 $700。資料從 2025/10/15 才開始，前期不完整') && !text.includes('%'), text);
    text = say({ unit: 'month', start: '2025-11-01' });
    assert.ok(text.includes('$400') && text.includes('$300') && text.includes('資料從 2025/10/15 才開始，前期不完整') && !/%|多 |少 /.test(text), text);
    text = say({ unit: 'month', start: '2025-11-01' }, 'total');
    assert.ok(text.includes('前期不完整') && !text.includes('%'), 'a finished month says so too');
    [{ unit: 'year', start: '2025-01-01' }, { unit: 'month', start: '2025-10-01' }].forEach(when => {
      text = say(when);
      assert.ok(text.includes('沒有更早的資料可比') && !/%|多 |少 |\$0/.test(text) && newest(p).bars.length === 0, text);
    });
    text = say(NOV);
    assert.ok(text.includes('$0') && !text.includes('%'), 'nothing spent earlier: both amounts, no percentage: ' + text);

    // Before the older months are here the oldest row is not known: wait.
    const w = open({ rows: rows.concat([row('2026-01-05', 5, '甲', '飲食')]).filter(t => t.y === 2026), over: { olderFp: 'fp', complete: false, before: { y: 2025, m: 11 } } });
    assert.ok(!w.HISTORY.complete, 'the fixture has not loaded everything');
    const q = valid(w, { kind: 'compare', unit: 'year', start: '2026-01-01' });
    assert.strictEqual(w.askAnswer(q), null);
  },

  /** AC16: a page left open past midnight. */
  dateCheck() {
    const at = { now: [2026, 12, 31] }, next = '2027-01-01', q = p => valid(p, { kind: 'total', unit: 'month', start: '2026-12-01' });
    const old = p => { const m = newest(p); assert.ok(m.all.includes('日期已經變了，請重新開啟這個頁面') && !/\d,?\d*\s*筆|\$/.test(m.all) && !m.rows && !m.retry, m.all); assert.strictEqual(p.ASK.prev, null); return m; };
    let p = open(at);
    send(p, '這個月花了多少？'); reply(p, q(p), next);
    assert.strictEqual(old(p).q, '這個月花了多少？', 'the question stays');
    p = open(at);
    asked(p, { kind: 'total', unit: 'month', start: '2026-12-01' });
    p.tap(p.document.querySelectorAll('.ai-chips [data-ask]')[0]); reply(p, q(p), next); old(p);
    p = open(at);
    send(p, '花多少'); p.last('askLedger').failure(new Error('x')); p.tap(newest(p).retry); reply(p, q(p), next); old(p);
    p = open(at);
    p.tap(p.document.querySelector('[data-ask]')); p.last('askLedger').success({ ok: false, reason: 'unsupported', today: next }); old(p);
    // A reply without a date is no answer.
    p = open(at); send(p, '花多少'); p.last('askLedger').success({ ok: true, query: q(p) });
    assert.ok(newest(p).retry && !/\$/.test(newest(p).all));
  },

  /** AC15. */
  failures() {
    const texts = new Set();
    ['nokey', 'network', 'quota', 'service', 'invalid', 'names', 'question', 'previous', 'constructor', undefined].forEach(reason => {
      const p = open(); send(p, '這個月花多少？'); p.last('askLedger').success({ ok: false, reason, today: p.todayKey() });
      const m = newest(p); texts.add(m.text);
      assert.ok(m.q === '這個月花多少？' && m.retry && !/\d/.test(m.all) && !m.rows, String(reason) + m.all);
      p.tap(m.retry);
      assert.strictEqual(p.sent('askLedger').length, 2);
      assert.strictEqual(p.sent('askLedger')[1].args[0], p.sent('askLedger')[0].args[0], 'the same question again');
      reply(p, valid(p, { kind: 'total' }));
      assert.ok(newest(p).text.includes('$') && p.document.querySelectorAll('.ai-item').length === 1);
    });
    assert.strictEqual(texts.size, 8);
    const p = open(); send(p, '我該買股票嗎？'); p.last('askLedger').success({ ok: false, reason: 'unsupported', today: p.todayKey() });
    const m = newest(p);
    assert.ok(m.text.includes('還不會回答') && !/\d/.test(m.all) && !m.retry && m.chips.length === 2);
    p.tap(p.document.querySelector('.ai-chips [data-ask]'));
    assert.strictEqual(JSON.parse(p.last('askLedger').args[0]).question, m.chips[0], 'an example can be asked at once');
  },

  /** AC13 (page side), AC17. */
  conversation() {
    const p = open(), sent = () => JSON.parse(p.last('askLedger').args[0]);
    let m = asked(p, Object.assign({ kind: 'total', category: '飲食' }, OCT));
    const first = sent();
    assert.deepStrictEqual(Object.keys(first).sort(), ['accounts', 'categories', 'previous', 'projects', 'question']);
    assert.ok(first.categories.includes('未分類') && first.categories.includes('數位') && !first.categories.includes('退款'), 'also a category found only on rows');
    assert.deepStrictEqual([first.projects, first.accounts, first.previous], [['婚禮'], ['富邦', '國泰'], null]);
    assert.deepStrictEqual(m.chips, ['上個月的飲食都花在哪幾家？', '那這個月呢？']);
    p.tap(p.document.querySelectorAll('.ai-chips [data-ask]')[1]);
    assert.deepStrictEqual(sent().previous, m.query, 'a follow-up carries the query before it');
    reply(p, valid(p, Object.assign({ kind: 'total', category: '飲食' }, NOV)));
    assert.ok(newest(p).text.startsWith('這個月的飲食花了 $'));
    m = asked(p, Object.assign({ kind: 'top_merchant', category: '飲食' }, OCT));
    assert.ok(m.text.startsWith('上個月的飲食花最多的店家是小吃店'), m.text);
    assert.deepStrictEqual(m.bars, [['小吃店', '$3,232'], ['好鄰居', '$777']]);
    // 未分類 after it ranked first.
    const u = open({ rows: [row('2026-11-01', 900, '甲', '未分類'), row('2026-11-02', 100, '乙', '未分類'), row('2026-11-02', 50, '丙', '飲食')] });
    m = asked(u, Object.assign({ kind: 'top_category' }, NOV));
    assert.ok(m.text.includes('花最多的是未分類，$1,000，占日常支出的 95%') && m.chips[0] === '這個月的未分類都花在哪幾家？', m.text + m.chips);
    m = asked(u, Object.assign({ kind: 'top_merchant', category: '未分類' }, NOV));
    assert.ok(m.text.includes('甲，$900'));
    // A failed question does not lose the subject.
    send(u, '那上個月呢？'); u.last('askLedger').success({ ok: false, reason: 'quota', today: u.todayKey() });
    assert.deepStrictEqual(wire(u.ASK.prev), m.query);

    // 清除對話, with a reply still on its way.
    send(p, '還在路上'); const late = p.last('askLedger');
    p.tap(p.document.querySelector('[data-askclear]'));
    assert.strictEqual(p.document.querySelectorAll('.ai-item').length, 0);
    late.success({ ok: true, query: m.query, today: p.todayKey() }); late.failure(new Error('x'));
    assert.strictEqual(p.document.querySelectorAll('.ai-item').length, 0, 'a late reply is dropped');
    send(p, '新的'); assert.strictEqual(sent().previous, null);
    assert.ok(p.logs.every(l => !/還在路上|新的|飲食/.test(l)), 'nothing of it is logged');
  },

  /** Every suggestion is a query the server accepts, and none names a merchant of the ledger. */
  suggestions() {
    const p = open(), shops = new Set(p.TXNS.map(t => t.merchant)); let n = 0;
    ['total', 'top_category', 'top_merchant', 'largest', 'income', 'subscriptions', 'pace', 'compare'].forEach(kind => [NOV, OCT, { unit: 'all' }, { unit: 'day', start: '2026-11-15' }].forEach(when =>
      SUBJECTS.forEach(f => {
        const ctx = { today: '2026-11-15', question: f.merchant || '', categories: wire(p.distinctCats()).filter(c => c !== '退款'), projects: ['婚禮'], accounts: ['富邦', '國泰'], previous: null };
        const out = wire(server.askQuery_(Object.assign({ kind }, when, f), ctx, false)); if (!out.ok) return;
        const a = p.askAnswer(out.query); assert.ok(a && a.next.length <= 2 && a.bars.length <= 5);
        a.next.forEach(x => {
          n++; const again = wire(server.askQuery_(wire(x.query), ctx, true));
          assert.ok(again.ok, x.text + JSON.stringify(x.query));
          assert.ok(Array.from(x.text).length <= 100);
          shops.forEach(s => assert.ok(!x.text.includes(s) || f.merchant, x.text));
        });
      })));
    assert.ok(n > 50);
  },

  /** AC18. */
  waiting() {
    const rows = ledger(), recent = rows.filter(t => key(t) >= '2026-05-01');
    const make = () => open({ rows: recent.map(t => Object.assign({}, t)), over: { olderFp: 'fp', complete: false, before: { y: 2026, m: 5 } } });
    const p = make(); assert.ok(!p.HISTORY.complete);
    const wait = raw => { const q = valid(p, raw); send(p, '問'); reply(p, q); const m = newest(p); assert.ok(m.all.includes('載入完整歷史中') && !/\$/.test(m.all) && !m.rows, JSON.stringify(raw) + m.all); };
    [{ kind: 'total', unit: 'year', start: '2026-01-01' }, { kind: 'total', unit: 'month', start: '2026-05-01' }, { kind: 'total', unit: 'all' }, { kind: 'total', unit: 'day', start: '2026-02-03' },
      { kind: 'pace' }, { kind: 'compare', unit: 'month', start: '2026-05-01' }, { kind: 'income', unit: 'year', start: '2026-01-01' }].forEach(wait);
    assert.ok(asked(p, Object.assign({ kind: 'total' }, NOV)).text.includes('$'), 'a loaded month does not wait');
    p.HISTORY.failed = '逾時'; p.render();
    const text = p.$('ai-talk').textContent;
    assert.ok(text.includes('目前只有 2026/5 起的交易') && p.document.querySelector('.ai-b [data-hretry]'), text);
    p.HISTORY = { complete: true, before: null, loadedFp: 'fp', loading: false, failed: null };
    rows.filter(t => key(t) < '2026-05-01').forEach(t => p.TXNS.push(t)); p.render();
    assert.ok(!/載入/.test(p.$('ai-talk').textContent) && p.document.querySelectorAll('.ai-item').every(x => /\$/.test(x.textContent)), 'the answers fill in');
    // The first load itself.
    const l = open({ loading: true });
    assert.ok(!l.document.querySelector('[data-ask]') && l.$('ask-send').disabled);
    type(l, '花多少'); l.submitAsk(); assert.strictEqual(l.sent('askLedger').length, 0);
    assert.strictEqual(l.$('ask').value, '花多少', 'the text is kept');
  },

  /** AC19. */
  input() {
    const p = open(), n = () => p.sent('askLedger').length, a = p.$('ask');
    const enter = over => p.key(Object.assign({ key: 'Enter' }, over));
    assert.ok(p.$('ask-send').disabled, 'nothing to send');
    a.focus(); type(p, '午餐');
    a.oncompositionstart(); assert.ok(enter({ isComposing: true }).defaultPrevented); a.oncompositionend();
    enter({ keyCode: 229 });                                  // Safari: the key after compositionend
    a.oncompositionstart(); p.$('ai-form').onsubmit({ preventDefault() {} }); a.oncompositionend();
    assert.strictEqual(n(), 0, 'composition never sends');
    assert.ok(!p.$('ask-send').disabled); enter({});
    assert.strictEqual(n(), 1); assert.strictEqual(a.value, '');
    assert.ok(newest(p).all.includes('正在看你的帳'));
    type(p, '第二題'); enter({}); p.$('ai-form').onsubmit({ preventDefault() {} });
    assert.ok(n() === 1 && a.value === '第二題' && p.$('ask-send').disabled, 'one at a time, and the text stays');
    reply(p, valid(p, { kind: 'total' }));
    assert.ok(p.$('ai-live').textContent.includes('$'), 'the answer is announced');
    p.$('ai-form').onsubmit({ preventDefault() {} });
    assert.strictEqual(n(), 2, 'the keyboard\'s own send key');
    reply(p, valid(p, { kind: 'total' }));
    type(p, '字'.repeat(101)); enter({});
    assert.ok(n() === 2 && Array.from(a.value).length === 101, 'too long: refused, nothing cut');
    type(p, '🍜'.repeat(100)); enter({}); assert.strictEqual(n(), 3, '100 characters, not code units');
    // What the owner typed is text, never markup.
    assert.ok(p.$('ai-talk').innerHTML.includes('🍜'));
    const q = open(); send(q, '<img src=x onerror="a">'); assert.ok(!q.$('ai-talk').innerHTML.includes('<img'));
  },

  /** #123 AC1, AC4, AC13: the line under a reply and every wording of the month line. */
  costTexts() {
    const line = c => month(open({ costs: c && pack(c) }));
    assert.strictEqual(line(totals([DEC, 18, 0.7])), '本月約 NT$0.70 · 18 題');
    assert.strictEqual(line(totals([DEC, 1, 0.0066])), '本月不到 NT$0.01 · 1 題');
    assert.strictEqual(line(totals([DEC, 1, 0.01])), '本月約 NT$0.01 · 1 題');
    assert.strictEqual(line(totals()), '本月還沒有提問');
    assert.strictEqual(line(totals(['2026-11', 9, 1])), '本月還沒有提問');
    [null, 'x', {}, [], { month: DEC }, { month: 'x', months: [] }, { month: DEC, months: [null] }, totals([DEC, 0, 1]), totals([DEC, 1, 0]), totals([DEC, 1, '1']), totals([DEC, 2, null])]
      .forEach(c => assert.strictEqual(line(c), '本月花費暫時讀不到', JSON.stringify(c)));
    assert.strictEqual(month(open({ costs: '%%%' })), '本月花費暫時讀不到');

    const under = cost => { const p = costly(totals()); send(p, '問'); paid(p, cost, totals([DEC, 1, cost || 1])); return lastLine(p); };
    assert.strictEqual(under((1000 * 0.3 + 400 * 2.5) / 1e6 * 33.08), '這題約 NT$0.04');
    assert.strictEqual(under(0.006616), '這題不到 NT$0.01');
    assert.strictEqual(under(null), '這題的花費無法估算');
    // Under every reply Gemini gave, after everything else in it; none without a response.
    const p = costly(totals()), refuse = (reason, over) => { send(p, '問'); p.last('askLedger').success(Object.assign({ ok: false, reason, today: p.todayKey() }, over)); return lastLine(p); };
    const c = { cost: 0.05, costs: totals([DEC, 1, 0.05]) };
    ['unsupported', 'invalid'].forEach(r => assert.strictEqual(refuse(r, c), '這題約 NT$0.05', r));
    assert.strictEqual(refuse('unsupported', Object.assign({}, c, { today: '2027-01-01' })), '這題約 NT$0.05');
    assert.ok(newest(p).all.includes('日期已經變了'));
    ['nokey', 'network', 'quota', 'service'].forEach(r => { refuse(r); assert.ok(!p.document.querySelectorAll('.ai-item').pop().querySelector('.ai-cost'), r); });
    // 重試 that gets no response takes the line of the attempt before away.
    refuse('invalid', c); p.tap(newest(p).retry); assert.ok(!newest(p).all.includes('NT$')); p.last('askLedger').failure(new Error('x'));
    assert.ok(!newest(p).all.includes('NT$'));
    assert.ok(p.logs.every(l => !/NT|0\.05|問/.test(l)));
  },

  /** #123 AC10: what is kept, 清除對話 and a question that is out. */
  costTotal() {
    const p = costly(totals([DEC, 18, 0.7])), line = '本月約 NT$0.70 · 18 題';
    send(p, '問'); assert.strictEqual(month(p), line, 'nothing changes while it is out');
    paid(p, 0.04, totals([DEC, 19, 0.74])); assert.strictEqual(month(p), '本月約 NT$0.74 · 19 題');
    p.tap(p.document.querySelector('[data-askclear]'));
    assert.strictEqual(month(p), '本月約 NT$0.74 · 19 題');
    assert.ok(!openCosts(p).includes('這次對話')); p.closeList();
    // Asked, and nothing could be estimated.
    const q = costly(totals()); send(q, '問'); paid(q, null, totals());
    assert.strictEqual(month(q), '本月花費無法估算');
    q.tap(q.document.querySelector('[data-askclear]')); assert.strictEqual(month(q), '本月花費無法估算');
    send(q, '問'); paid(q, 0.05, totals([DEC, 1, 0.05])); assert.strictEqual(month(q), '本月約 NT$0.05 · 1 題');
    send(q, '問'); paid(q, 0.05, totals([['2027-01', 1, 0.05], [DEC, 1, 0.05]], '2027-01')); assert.strictEqual(month(q), '本月約 NT$0.05 · 1 題');
    // The cost could not be kept: the server sends no totals, and the line never says that nothing was asked.
    const w = costly(totals()); send(w, '問'); paid(w, 0.05, null);
    assert.deepStrictEqual([month(w), lastLine(w)], ['本月花費暫時讀不到', '這題約 NT$0.05']);
    send(w, '問'); w.last('askLedger').success({ ok: false, reason: 'quota', today: w.todayKey() }); assert.strictEqual(month(w), '本月花費暫時讀不到');
    // Drawn at once, before the rows are here.
    assert.strictEqual(month(open({ now: [2026, 12, 31], kept: true, costs: pack(totals([DEC, 18, 0.7])) })), line);
  },

  /** #123 AC9, AC11: replies out of order, after 清除對話, and in a new month. */
  costOrder() {
    const T = (n, m) => totals([[m || DEC, n, n / 10]], m || DEC), LOST = '本月花費暫時讀不到', at = (n, m) => '本月約 NT$' + (n / 10).toFixed(2) + ' · ' + n + ' 題';
    /** Two questions out at once; their replies in the order given, and the line after each. */
    const both = (start, replies) => {
      const p = costly(start); send(p, '一'); const calls = [p.last('askLedger')];
      p.tap(p.document.querySelector('[data-askclear]')); send(p, '二'); calls.push(p.last('askLedger'));
      return replies.map(([i, costs]) => { calls[i].success({ ok: true, query: valid(p, { kind: 'total' }), today: p.todayKey(), cost: 0.1, costs }); return month(p); });
    };
    assert.deepStrictEqual(both(T(1), [[0, T(2)], [1, T(3)]]), [at(2), at(3)], 'a reply after 清除對話, with another question out');
    assert.deepStrictEqual(both(T(1), [[1, T(3)], [0, T(2)]]), [at(3), at(3)], 'never lower');
    assert.deepStrictEqual(both(T(1), [[1, T(2)], [0, T(3)]]), [at(2), at(3)], 'the higher count, whichever was asked first');
    assert.deepStrictEqual(both(T(1), [[1, T(3)], [0, null]]), [at(3), at(3)], 'a late unreadable one replaces nothing');
    assert.deepStrictEqual(both(T(1), [[0, null], [1, T(3)]]), [LOST, at(3)]);
    assert.deepStrictEqual(both(T(1), [[0, T(2)], [1, null]]), [at(2), LOST]);
    assert.deepStrictEqual(both(T(1), [[1, null], [0, T(2)]]), [LOST, LOST], 'the late totals can lack the later question');
    assert.deepStrictEqual(both(null, [[1, null], [0, T(2)]]), [LOST, LOST]);
    assert.deepStrictEqual(both(T(18), [[0, T(1, '2027-01')], [1, T(19)]]), [at(1), at(1)], 'the later month wins');
    // The next question brings them back.
    const p = costly(T(1)); send(p, '一'); paid(p, 0.1, null); assert.strictEqual(month(p), LOST);
    send(p, '二'); paid(p, 0.1, T(3)); assert.strictEqual(month(p), at(3));
    // Dropped from the conversation: no message and no row in the sheet.
    const q = costly(T(1)); send(q, '還在路上'); const late = q.last('askLedger'); q.tap(q.document.querySelector('[data-askclear]'));
    late.success({ ok: true, query: valid(q, { kind: 'total' }), today: q.todayKey(), cost: 0.1, costs: T(2) });
    assert.ok(month(q) === at(2) && !q.document.querySelector('.ai-item') && !openCosts(q).includes('還在路上'));
    // On its way when the connection fails: nothing changes.
    q.closeList(); send(q, '三'); q.last('askLedger').failure(new Error('x')); assert.strictEqual(month(q), at(2));

    // A page left open into the new year.
    const y = costly(totals([DEC, 18, 0.7], ['2026-11', 27, 1.21])); send(y, '問');
    y.last('askLedger').success({ ok: true, query: valid(y, { kind: 'total' }), today: '2027-01-01', cost: 0.04, costs: totals([['2027-01', 1, 0.04], [DEC, 18, 0.7], ['2026-11', 27, 1.21]], '2027-01') });
    assert.strictEqual(month(y), '本月約 NT$0.04 · 1 題');
    const sheet = openCosts(y);
    assert.ok(sheet.startsWith('2027 年 1 月提問花費約 NT$0.041 題，平均一題 NT$0.04'), sheet);
    assert.ok(sheet.includes('過去幾個月2026 年 12 月 · 18 題NT$0.702026 年 11 月 · 27 題NT$1.21'), sheet);
  },

  /** #123 AC7, AC14: the sheet, word for word, and the way out of it. */
  costSheet() {
    const NOTE = '依 Gemini 回報的用量估算，不是 Google 帳單。只算這一頁的提問，不含 LINE 記帳和自動分類。';
    const p = costly(totals([DEC, 18, 0.7], ['2026-11', 27, 1.21], ['2026-10', 9, null], ['2025-12', 1, 0.001]));
    send(p, '上個月<b>'); paid(p, 0.03, totals([DEC, 19, 0.73], ['2026-11', 27, 1.21], ['2026-10', 9, null], ['2025-12', 1, 0.001]));
    send(p, '怎麼省錢'); p.last('askLedger').success({ ok: false, reason: 'invalid', today: p.todayKey(), cost: null, costs: p.COSTS.best });
    p.tap(newest(p).retry); p.last('askLedger').success({ ok: false, reason: 'unsupported', today: p.todayKey(), cost: 0.06, costs: totals([DEC, 20, 0.79], ['2026-11', 27, 1.21], ['2026-10', 9, null], ['2025-12', 1, 0.001]) });
    assert.strictEqual(openCosts(p), '2026 年 12 月提問花費約 NT$0.7920 題，平均一題 NT$0.04這次對話上個月<b>NT$0.03怎麼省錢無法估算怎麼省錢NT$0.06'
      + '過去幾個月11 月 · 27 題NT$1.2110 月暫時讀不到2025 年 12 月 · 1 題不到 NT$0.01' + NOTE);
    const box = p.document.querySelector('.sheet');
    assert.deepStrictEqual([box.getAttribute('role'), box.getAttribute('aria-modal'), box.getAttribute('aria-label')], ['dialog', 'true', '提問花費']);
    p.closeList();
    // Empty sections are left out, and without a total the line stands in its place.
    [[totals(), '本月還沒有提問'], [null, '本月花費暫時讀不到'], [totals([DEC, 3, null]), '本月花費暫時讀不到']].forEach(([c, text]) =>
      assert.strictEqual(openCosts(costly(c)), '2026 年 12 月提問花費' + text + NOTE));
    assert.strictEqual(openCosts(costly(totals([DEC, 3, null], ['2026-11', 27, 1.21]))), '2026 年 12 月提問花費本月花費暫時讀不到過去幾個月11 月 · 27 題NT$1.21' + NOTE);
    assert.ok(openCosts(costly(totals([DEC, 2, 0.012]))).includes('約 NT$0.012 題，平均一題不到 NT$0.01'));

    // Every way out, with and without a browser that focuses the tapped button.
    [false, true].forEach(safari => [q => q.tap(q.document.querySelector('.sheet .xbtn')), q => q.tap(q.document.querySelector('.scrim')), q => q.key({})].forEach(shut => {
      const q = costly(totals([DEC, 18, 0.7])); q.document.activeElement = q.document.body;
      q.tap(q.document.querySelector('[data-askcost]'), safari);
      assert.ok(q.$('shell').inert && q.document.activeElement === q.document.querySelector('.sheet .xbtn'), 'the focus is in the sheet');
      shut(q);
      assert.ok(!q.document.querySelector('.sheet .cost') && !q.$('shell').inert);
      assert.ok(q.document.activeElement === q.document.querySelector('[data-askcost]'), 'the focus is on the month line again');
    }));
    // A reply that lands while it is open updates it and leaves the focus in it.
    const q = costly(totals()); send(q, '問'); openCosts(q); paid(q, 0.04, totals([DEC, 1, 0.04]));
    assert.ok(q.document.querySelector('.sheet').textContent.includes('這次對話問NT$0.04') && q.document.activeElement === q.document.querySelector('.sheet .xbtn'));
  },

  /** #124: a new message is brought into view by what scrolls: the page's box on a phone, the chat card on a wide screen. */
  newestInView() {
    [false, true].forEach(wide => {
      const p = open({ wide }), page = p.$('page-scroll'), chat = p.$('ai-scroll'), doc = p.document.documentElement;
      page.scrollHeight = 1700; chat.scrollHeight = 900; doc.scrollHeight = 2100;
      const at = () => [page.scrollTop, chat.scrollTop, doc.scrollTop], end = wide ? [0, 900, 0] : [1700, 0, 0];
      const line = () => p.$('top-bar').classList.contains('scrolled');
      send(p, '這個月花了多少'); assert.deepStrictEqual(at(), end, 'the question, wide: ' + wide);
      assert.strictEqual(line(), !wide, 'the line of the title bar follows the page, not the card');
      page.scrollTop = chat.scrollTop = 0; p.paintTopLine(); assert.ok(!line());
      reply(p, valid(p, Object.assign({ kind: 'total' }, NOV))); assert.deepStrictEqual(at(), end, 'the answer, wide: ' + wide);
      assert.strictEqual(line(), !wide);
    });
  },

  /** AC20. */
  keyboard() {
    const p = open(), at = p.askBottom;
    assert.strictEqual(at(844, 844, 0, 88), 88, 'no keyboard: on the bar');
    assert.strictEqual(at(844, 508, 0, 88), 336, 'over the keyboard');
    assert.strictEqual(at(844, 508, 100, 88), 236, 'the visible part has moved down');
    assert.strictEqual(at(508, 508, 0, 88), 88, 'the window itself shrank');
    assert.strictEqual(at(844, 800, 0, 88), 88, 'less than the bar covers');
    for (let v = 300; v <= 844; v += 7) assert.ok(at(844, v, 0, 88) >= 88 && 844 - at(844, v, 0, 88) <= v);
    // Set on the page as the visible part changes, and put back.
    const css = {};
    p.document.body.style.setProperty = (k, v) => { css[k] = v; };
    p.$('bottom-bar').offsetHeight = 88; p.window.innerHeight = 844;
    p.window.visualViewport = { height: 508, offsetTop: 0, scale: 1 }; p.$('ask').onfocus();
    assert.strictEqual(css['--ask-bottom'], '336px');
    p.window.visualViewport.height = 844; p.$('ask').onblur(); assert.strictEqual(css['--ask-bottom'], '88px');
    p.window.visualViewport = { height: 400, offsetTop: 0, scale: 2 }; p.placeAsk(); assert.strictEqual(css['--ask-bottom'], '88px', 'zoomed in is no keyboard');
    delete p.window.visualViewport; p.placeAsk(); assert.strictEqual(css['--ask-bottom'], '88px');
  }
};
function run() { Object.keys(CASES).forEach(name => { try { CASES[name](); } catch (e) { e.message = name + ': ' + e.message; throw e; } }); }

if (require.main === module) {
  if (process.argv[2]) CASES[process.argv[2]](); else run();
  console.log('✓ dashboard_ai_page');
} else {
  module.exports = { run };
}
