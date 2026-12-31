'use strict';
/*
 * #103, redrawn in #117: one 月 / 年 period control on 總覽 and 趨勢, and a 趨勢 page that follows the
 * selection: a 12-month window around the selected month (state.trendWinEnd), one bar per year in 年,
 * and the selected period's figures with 看類別 and 看更多.
 *
 * Runs the WHOLE inline script of ToolPanel.html against a stub document, on synthetic rows with a
 * fixed NOW (2026-11-15, so November is the running month):
 *   (1)  the control sits on 總覽 and 趨勢 only; the way back to the current month shows when away.
 *   (3)  月 ↔ 年: the year of the month; back to 月 keeps selMonth, clamped to now and the first data month.
 *   (5)  the window re-clamp: containment, one-month shift on stepping, no shift on a tap, the
 *        first-data and current-month clamps, a selection set on 總覽 contained when 趨勢 renders.
 *   (6)  every 月 / 年 press resets state.trendWinEnd; a bar tap leaves it.
 *   (7)  while the history is partial it waits for what it needs.
 *   (11) 年: one bar per year, full-year totals, no baseline line.
 *   (14) 看更多: the five largest merchants, the subscriptions charged, income, outflow and projects.
 *   wiring: a bar tap selects; 看類別 opens 總覽 on the same period.
 * Bar heights and the axis are covered by dashboard_charts.
 *
 * NOT evidence of the rendered layout at 390px or on the deployed dashboard: that is the owner's
 * post-deploy check.
 */
const assert = require('assert');
const { loadPanel } = require('./extract_panel');

const NOW = { year: 2026, month: 11, day: 15 };

function page(rows, opts) {
  const p = loadPanel({ now: NOW });
  p.FIRST_LOAD.state = 'done';
  p.TXNS = rows;
  p.PROJECTS = (opts && opts.projects) || [];
  return p;
}

let seq = 0;
function txn(y, m, d, amount, merchant, cat, type) {
  return { id: 'r' + (++seq), rowId: 'r' + seq, y, m, d, amount, charged: amount, mine: null, merchant, cat: cat || '飲食',
    type: type || '支出', bank: '國泰', last4: '1234', posted: true, hm: '12:00' };
}
function key(y, m) { return y + '-' + ('0' + m).slice(-2); }
function addMonths(k, n) { const p = k.split('-'), t = (+p[0]) * 12 + (+p[1] - 1) + n; return key(Math.floor(t / 12), t % 12 + 1); }

/** 2025-03 .. 2026-11: a daily 全聯 row each month (zig-zagging, so it is never a subscription), 薪資 income, Netflix
 *  390 on the 5th from 2025-10, KKBOX 149 from 2026-06, a 房屋 project row in 2026-03, and six
 *  small merchants in 2026-03 so Top 商店 has more than five candidates. */
function fixture() {
  const rows = [];
  let i = 0;
  for (let k = '2025-03'; k <= '2026-11'; k = addMonths(k, 1), i++) {
    const [y, m] = k.split('-').map(Number);
    rows.push(txn(y, m, 10, 10000 + 1000 * i + (i % 2 ? 6000 : 0), '全聯'));
    rows.push(txn(y, m, 1, 80000, '公司', '薪資', '收入'));
    if (k >= '2025-10') rows.push(txn(y, m, 5, 390, 'Netflix', '娛樂'));
    if (k >= '2026-06') rows.push(txn(y, m, 7, 149, 'KKBOX', '娛樂'));
  }
  rows.push(txn(2026, 3, 20, 50000, '裝潢行', '房屋'));
  ['甲', '乙', '丙', '丁', '戊', '己'].forEach((n, j) => rows.push(txn(2026, 3, 12, 100 + j, n + '店')));
  return rows;
}

function renderedDashboard(p) {
  return p.nodes['dashboard-controls'].innerHTML + p.nodes['dashboard-content'].innerHTML;
}

function show(p, st) {
  Object.assign(p.state, st || {});
  p.render();
  return renderedDashboard(p);
}
function trend(p) { return p.trendTab(); }
function windowKeys(h) { return [...h.matchAll(/ data-tsel="([^"]+)"/g)].map(m => m[1]); }
function selected(h) { return [...h.matchAll(/ data-tsel="([^"]+)" aria-pressed="true"/g)].map(m => m[1]); }

// ---------------------------------------------------------------- (1) header
function testHeader() {
  const p = page(fixture());
  ['analysis', 'trend'].forEach(tab => {
    show(p, { tab });
    const c = p.nodes['dashboard-controls'].innerHTML;
    assert.ok(/<button type="button" data-period="month" aria-pressed="true">月<\/button><button type="button" data-period="year" aria-pressed="false">年<\/button>/.test(c),
      '(1) ' + tab + ': a 月 / 年 switch');
    assert.ok(c.indexOf('>2026 年 11 月</div>') >= 0, '(1) ' + tab + ': and the stepper');
    assert.ok(c.indexOf('回到這個月') < 0, '(1) ' + tab + ': nothing to go back to');
  });
  ['home', 'search'].forEach(tab => { show(p, { tab }); assert.strictEqual(p.nodes['dashboard-controls'].innerHTML, '', '(1) no period control on ' + tab); });
  ['2026-05', '2025'].forEach(scope => {
    show(p, { tab: 'trend', scope });
    assert.ok(p.nodes['dashboard-controls'].innerHTML.indexOf('data-goov="back">回到這個月</button>') >= 0, '(1) ' + scope + ': the way back');
  });
  const back = { getAttribute: () => 'back' };
  p.fakes['[data-goov]'] = [back]; p.attach(); back.onclick.call(back);
  assert.deepStrictEqual([p.state.tab, p.state.scope], ['trend', 'month'], '(1) it returns to the current month on the same page');
  assert.strictEqual(p.periodLabel(p.resolveScope('year')), '2026 全年(1–11 月)', 'a year label is unchanged');
  p.setPeriod('all');
  assert.strictEqual(p.state.scope, 'month', 'setPeriod produces no other period');
}

// ---------------------------------------------------------------- (3) 月 ↔ 年
function testSwitch() {
  const p = page(fixture());
  show(p, { tab: 'trend', scope: '2025-05', selYear: 2025, selMonth: 5 });
  p.setPeriod('year');
  assert.strictEqual(p.state.scope, '2025', '(3) 月 → 年 selects the year of the month');
  p.setPeriod('month');
  assert.strictEqual(p.state.scope, '2025-05', '(3) 年 → 月 keeps the stored month');
  Object.assign(p.state, { scope: 'year', selYear: 2026, selMonth: 12 });
  p.setPeriod('month');
  assert.deepStrictEqual([p.state.scope, p.state.selMonth], ['month', 11], '(3) in the current year, no later than this month');
  Object.assign(p.state, { scope: '2025', selYear: 2025, selMonth: 1 });
  p.setPeriod('month');
  assert.strictEqual(p.state.scope, '2025-03', '(3) never before the first data month');
  // (4) the stepper bounds
  Object.assign(p.state, { scope: '2025-03', selYear: 2025, selMonth: 3 });
  assert.ok(p.periodControls().indexOf('data-step="-1" aria-label="上一個月" disabled') >= 0, '(4) ‹ disables at the first data month');
  Object.assign(p.state, { scope: 'year', selYear: 2026 });
  assert.ok(p.periodControls().indexOf('data-step="1" aria-label="下一年" disabled') >= 0, '(4) › disables at the current year');
}

// ---------------------------------------------------------------- (5, 6, 10) the window
function testWindow() {
  const p = page(fixture());
  let h = show(p, { tab: 'trend', scope: 'month', selYear: 2026, selMonth: 11, trendWinEnd: null });
  const W = ['2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
  assert.deepStrictEqual(windowKeys(h), W, '(5) the default window ends at the selected month');
  assert.strictEqual(p.state.trendWinEnd, '2026-11', '(5) and is written back');

  // Stepping back inside the window never moves it; leaving it shifts it by exactly one.
  for (let i = 0; i < 11; i++) { p.stepPeriod(-1); h = show(p); }
  assert.strictEqual(p.state.scope, '2025-12');
  assert.deepStrictEqual(windowKeys(h), W, '(5) stepping inside the window leaves it');
  p.stepPeriod(-1); h = show(p);
  assert.deepStrictEqual(windowKeys(h), ['2025-11'].concat(W.slice(0, 11)), '(5) one step past its left edge shifts it by one month');
  p.stepPeriod(1); h = show(p);
  assert.deepStrictEqual(windowKeys(h), ['2025-11'].concat(W.slice(0, 11)), '(5) stepping back inside does not shift it');

  // A bar / row tap selects only.
  p.selectPeriod('2026-05'); h = show(p);
  assert.deepStrictEqual([p.state.scope, p.state.selYear, p.state.selMonth], ['2026-05', 2026, 5], '(6) a tap selects the month');
  assert.strictEqual(p.state.trendWinEnd, '2026-10', '(6) and leaves the window');
  assert.deepStrictEqual(selected(h), ['2026-05'], '(8) exactly the selected bar is marked');
  assert.ok(h.indexOf('<small>2026 年 5 月</small>') >= 0, '(8) and its figures are below the chart');

  // Every 月 / 年 press re-defaults the window to end at the selection.
  p.setPeriod('month');
  assert.strictEqual(p.state.trendWinEnd, null, '(6) a 月 press resets the window');
  h = show(p);
  assert.strictEqual(windowKeys(h).pop(), '2026-05', '(6) which then ends at the selection');
  p.setPeriod('year'); assert.strictEqual(p.state.trendWinEnd, null, '(6) so does a 年 press');
  p.setPeriod('month');

  // First-data clamp: a window never starts before the first data month.
  p.selectPeriod('2025-04'); p.state.trendWinEnd = null; h = show(p);
  assert.deepStrictEqual(windowKeys(h)[0], '2025-03', '(5) the window starts at the first data month');
  assert.strictEqual(windowKeys(h).length, 12, '(5) and still holds 12 months');
  assert.strictEqual(p.state.trendWinEnd, '2026-02');
  // Current-month cap.
  p.state.trendWinEnd = '2027-03'; p.selectPeriod('2026-10'); h = show(p);
  assert.strictEqual(windowKeys(h).pop(), '2026-11', '(5) the window never ends after the current month');

  // A selection set on 總覽 is contained when 趨勢 renders.
  show(p, { tab: 'analysis', trendWinEnd: '2026-11' });
  p.stepPeriod(-1);
  Object.assign(p.state, { scope: '2025-06', selYear: 2025, selMonth: 6 });
  h = show(p, { tab: 'trend' });
  assert.strictEqual(windowKeys(h).pop(), '2026-05', '(5) a selection made on 總覽 is brought inside the window');
  assert.ok(windowKeys(h).indexOf('2025-06') === 0, '(5) by the least move');

  // Fewer than 12 bars when less data exists.
  const q = page(fixture().filter(t => t.y === 2026 && t.m >= 5));
  h = show(q, { tab: 'trend', scope: '2026-06', selYear: 2026, selMonth: 6, trendWinEnd: null });
  assert.deepStrictEqual(windowKeys(h), ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'], '(5) months before the first data month are not drawn');
}

// ---------------------------------------------------------------- (7) history gate
function testHistoryGate() {
  const p = page(fixture().filter(t => key(t.y, t.m) >= '2025-11'));
  p.HISTORY = { complete: false, before: { y: 2025, m: 11 }, loadedFp: null, loading: true, failed: null };
  let h = show(p, { tab: 'trend', scope: 'month', selYear: 2026, selMonth: 11, trendWinEnd: null });
  assert.ok(trend(p).indexOf('class="bars') >= 0, '(7) the window 2025-12..2026-11 is loaded and renders');
  p.selectPeriod('2025-11'); h = trend(p);
  assert.ok(h.indexOf('class="bars') >= 0, '(7) a window starting at the first loaded month renders');
  Object.assign(p.state, { scope: '2025-11', selYear: 2025, selMonth: 11, trendWinEnd: '2026-08' });
  h = trend(p);
  assert.ok(h.indexOf('載入完整歷史中…') >= 0, '(7) the gate reads the unclamped start (2025-09), not one clamped to the first loaded month');
  assert.strictEqual(p.state.trendWinEnd, '2026-08', '(7) and only the selection-driven end is kept');
  Object.assign(p.state, { scope: 'year', selYear: 2026 });
  h = trend(p);
  assert.ok(h.indexOf('載入完整歷史中…') >= 0 && h.indexOf('class="bars') < 0, '(11) 年 waits for the whole history');
}

// ---------------------------------------------------------------- (11) 年
function testYear() {
  const p = page(fixture(), { projects: [{ name: '房屋', start: '2026-01' }] });
  let h = show(p, { tab: 'trend', scope: 'year', selYear: 2026 });
  assert.ok(h.indexOf('<h2>每年日常支出</h2>') >= 0, '(11) title');
  assert.deepStrictEqual(windowKeys(h), ['2025', '2026'], '(11) one bar per year from the first data year');
  assert.deepStrictEqual(selected(h), ['2026'], '(11) the current year is selected');
  assert.ok(h.indexOf('normline') < 0 && h.indexOf('虛線') < 0, '(11) no normal-month line');
  const rows = p.yearRows(p.monthTotals()), mt = p.monthTotals();
  const sum = (y, f) => Object.keys(mt).filter(k => k.startsWith(y)).reduce((s, k) => s + f(mt[k]), 0);
  assert.strictEqual(rows[1].daily, sum('2026', o => o.daily), '(11) the full-year daily total');
  assert.strictEqual(rows[1].proj['房屋'], 50000, '(11) each project summed over the year');
  assert.strictEqual(rows[1].total, rows[1].daily + 50000, '(11) total = daily + projects');
  p.selectPeriod('2025'); h = show(p);
  assert.strictEqual(p.state.scope, '2025', '(11) a bar tap selects that year');
  assert.deepStrictEqual(selected(h), ['2025'], '(11) and marks it');
}

// ---------------------------------------------------------------- (14) 看更多
function testDetail() {
  const plain = v => JSON.parse(JSON.stringify(v));
  const p = page(fixture(), { projects: [{ name: '房屋', start: '2026-01' }] });
  let d = plain(p.periodDetail(p.resolveScope('2026')));
  assert.deepStrictEqual([d.subTotal, d.subCount], [5184, 17], '(14) 年: every charge of the year (11 Netflix + 6 KKBOX)');
  assert.deepStrictEqual(d.subs, [{ name: 'Netflix', total: 4290 }, { name: 'KKBOX', total: 894 }], '(14) one entry per subscription, summed');
  d = plain(p.periodDetail(p.resolveScope('2026-03')));
  assert.deepStrictEqual([d.subTotal, d.subCount], [390, 1], '(14) 月: one charge');
  assert.strictEqual(d.shops.length, 5, '(14) five merchants at most');
  assert.deepStrictEqual(d.shops[0], { name: '裝潢行', total: 50000 }, '(14) largest first, projects included');
  d = plain(p.periodDetail(p.resolveScope('2024-02')));
  assert.deepStrictEqual(d, { shops: [], subs: [], subTotal: 0, subCount: 0 }, '(14) an empty period');

  let h = show(p, { tab: 'trend', scope: '2026-03', selYear: 2026, selMonth: 3, trendWinEnd: null });
  assert.ok(h.indexOf('data-more aria-expanded="false">看更多</button>') >= 0 && h.indexOf('總流出') < 0, '(14) closed until asked for');
  h = show(p, { trendMore: true });
  const r = p.resolveScope('2026-03'), daily = p.dailyOf(r).total;
  const value = k => new RegExp('<span>' + k + '(?:<small>.*?</small>)?</span><b class="num">([^<]*)</b>').exec(h)[1];
  assert.deepStrictEqual(['總流出', '專案', '收入', '訂閱'].map(value), ['$' + p.fmt(daily + 50000), '$50,000', '$80,000', '$390 · 1 筆'], '(14) the values');
  h = show(p, { scope: '2025-05', selYear: 2025, selMonth: 5 });
  assert.deepStrictEqual(['專案', '訂閱'].map(value), ['—', '—'], '(14) nothing to show is a dash');
}

// ---------------------------------------------------------------- wiring
function testWiring() {
  const p = page(fixture());
  show(p, { tab: 'trend', scope: 'month', selYear: 2026, selMonth: 11, trendWinEnd: null });
  const bar = { getAttribute: () => '2026-07' }, goov = { getAttribute: () => '' };
  p.fakes['[data-tsel]'] = [bar];
  p.fakes['[data-goov]'] = [goov];
  p.attach();
  bar.onclick.call(bar);
  assert.deepStrictEqual([p.state.scope, p.state.trendWinEnd], ['2026-07', '2026-11'], 'a bar tap selects without moving the window');
  goov.onclick.call(goov);
  assert.deepStrictEqual([p.state.tab, p.state.scope], ['analysis', '2026-07'], '看類別 opens 總覽 on the same period');
}

const CASES = { testHeader, testSwitch, testWindow, testHistoryGate, testYear, testDetail, testWiring };

function run() {
  Object.keys(CASES).forEach(n => CASES[n]());
}

if (require.main === module) {
  run();
  console.log('✓ dashboard_trend_period');
} else {
  module.exports.run = run;
  module.exports.CASES = CASES;
}
