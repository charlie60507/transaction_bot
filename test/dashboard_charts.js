'use strict';
/*
 * The bars of 總覽 年 and 趨勢 (#117): the period decides the chart, every bar is its value on an axis
 * from 0, and segments, categories and shares add up with 含專案 off and on. The month picked in 年,
 * 看每天, and the period both pages share. The heatmap has its own fixture (dashboard_heatmap_hit).
 */
const assert = require('assert');
const { loadPanel } = require('./extract_panel');

const NOW = { year: 2026, month: 11, day: 15 };
const PROJECTS = [{ name: '房屋', start: '2026-01' }, { name: '汽車', start: '2025-06' }];

let seq = 0;
function txn(y, m, d, cat, amount, over) {
  return Object.assign({ id: 'c' + (++seq), rowId: 'c' + seq, y, m, d, hm: '12:00', type: '支出', amount, charged: amount, mine: null,
    cat, merchant: cat + '店', bank: '國泰', last4: '1234', link: '', posted: true }, over);
}
/** 2025-03 .. 2026-11: nine daily categories (one of them called 其他), two projects, an income, a split
 *  and a refund in 2026-05. */
function rows() {
  const out = [], cats = ['飲食', '交通', '超市', '購物', '娛樂', '個人', '家居', '醫療', '其他'];
  for (let i = 0; i < 21; i++) {
    const t = 2025 * 12 + 2 + i, y = Math.floor(t / 12), m = t % 12 + 1;
    cats.forEach((c, j) => out.push(txn(y, m, 1 + j, c, 4000 - 397 * j + 113 * i)));
    out.push(txn(y, m, 5, '薪資', 80000, { type: '收入' }));
    if (i % 3 === 0) out.push(txn(y, m, 12, '汽車', 9000));
  }
  out.push(txn(2026, 5, 20, '房屋', 61234));
  out.push(txn(2026, 5, 21, '購物', 300, { charged: 1000, mine: 300 }));
  out.push(txn(2026, 5, 22, '退款', 1500, { type: '收入' }));
  return out;
}
function page(opts) {
  opts = opts || {};
  const p = loadPanel({ now: NOW });
  p.FIRST_LOAD.state = 'done';
  p.HISTORY = { complete: true, before: null, loadedFp: null, loading: false, failed: null };
  p.TXNS = opts.rows || rows();
  p.PROJECTS = PROJECTS;
  p.BASELINE = opts.baseline || { mode: 'median', amount: null };
  return p;
}
function show(p, st) { Object.assign(p.state, st); p.render(); return p.nodes['dashboard-content'].innerHTML; }
const near = (a, b, m) => assert.ok(Math.abs(a - b) <= 0.02, m + ': ' + a + ' = ' + b);
const money = s => Number(String(s).replace(/[$,]/g, ''));

/** The chart as drawn: axis ticks with their positions, bars with their segments, the dashed line. */
function chart(h) {
  const box = /<div class="bars[^>]*style="height:(\d+)px/.exec(h);
  if (!box) return null;
  const H = Number(box[1]) - 36;
  const ticks = [...h.matchAll(/data-tick="([\d.]+)" style="bottom:([\d.]+)px"/g)].map(m => ({ v: +m[1], y: +m[2] - 26 }));
  const bars = [...h.matchAll(/<button type="button" class="bar( dim)?" data-(ypick|tsel)="([^"]+)" aria-pressed="(\w+)" aria-label="([^"]+)"( disabled)?><span class="bar-s">(.*?)<\/span>/g)]
    .map(m => ({ dim: !!m[1], key: m[3], on: m[4] === 'true', value: money(m[5].split(' $')[1]), disabled: !!m[6],
      segs: [...m[7].matchAll(/height:([\d.]+)px;background:([^;"]+)/g)].map(s => ({ h: +s[1], c: s[2] })) }));
  const line = /data-line="([\d.]+)" style="left:[^;]+;bottom:([\d.]+)px/.exec(h);
  return { H, ticks, bars, line: line && { v: +line[1], y: +line[2] - 26 } };
}
/** AC7: from 0, at most five steps of 1, 2 or 5 × a power of ten, everything at its place on it. */
function checkAxis(c, label) {
  const step = c.ticks[1].v - c.ticks[0].v, top = c.ticks[c.ticks.length - 1].v;
  assert.strictEqual(c.ticks[0].v, 0, label + ': from 0');
  assert.ok(c.ticks.length - 1 <= 5, label + ': at most five steps');
  assert.ok(/^[125]0*$/.test(String(step)), label + ': a round step, ' + step);
  c.ticks.forEach((t, i) => { assert.strictEqual(t.v, i * step, label + ': even steps'); near(t.y, t.v / top * c.H, label + ': tick ' + t.v); });
  c.bars.forEach(b => near(b.segs.reduce((s, x) => s + x.h, 0), Math.max(0, b.value) / top * c.H, label + ': bar ' + b.key));
  if (c.line) near(c.line.y, c.line.v / top * c.H, label + ': the dashed line');
  const most = Math.max(...c.bars.map(b => b.value), c.line ? c.line.v : 0);
  assert.ok(top >= most && top - step < most, label + ': the axis ends at the first step above the largest value');
}

function testAxis() {
  const p = page();
  [1, 3, 9.5, 10, 49, 51, 999, 1000, 1001, 4321, 25000, 50000, 99999, 100001, 1234567, 0].forEach(max => {
    const a = p.axisFor(max), step = a.ticks[1];
    assert.ok(/^[125]0*$/.test(String(step)) && a.ticks.length <= 6 && a.ticks[0] === 0, max + ': ' + a.ticks);
    assert.ok(a.top >= max && a.ticks[a.ticks.length - 1] === a.top, max + ' fits');
  });
  assert.deepStrictEqual([0, 5000, 10000, 25000, 200000].map(p.axisLabel), ['0', '5,000', '1 萬', '2.5 萬', '20 萬']);
}

/** AC3: the chart follows 月 / 年; there is no switch for it. */
function testChartByPeriod() {
  const p = page();
  assert.ok(show(p, { tab: 'analysis', scope: 'month' }).includes('data-hday="2026-11-1"') && !chart(p.nodes['dashboard-content'].innerHTML), '總覽 月: the calendar');
  const y = show(p, { tab: 'analysis', scope: 'year' });
  assert.ok(!y.includes('data-hday=') && /class="bars[^"]* stacked"/.test(y), '總覽 年: stacked bars');
  assert.strictEqual(chart(y).bars.length, 12);
  assert.strictEqual(chart(show(p, { tab: 'trend', scope: 'month' })).bars.length, 12, '趨勢 月: twelve months');
  assert.strictEqual(chart(show(p, { tab: 'trend', scope: 'year' })).bars.length, 2, '趨勢 年: every year');
  ['analysis', 'trend'].forEach(tab => ['month', 'year'].forEach(scope => {
    const h = show(p, { tab, scope });
    const switches = [...(p.nodes['dashboard-controls'].innerHTML + h).matchAll(/<(?:button|select)[^>]*(?:role="switch"|data-(?:view|chart|mode)|<select)[^>]*>/g)].map(m => m[0]);
    assert.ok(switches.every(s => s.includes('data-withproj')), tab + ' ' + scope + ': 含專案 is the only switch');
  }));
}

/** AC6, AC7 for the year stack and what stands under it. */
function testYear() {
  const p = page(), mt = p.monthTotals();
  const headline = h => /<div class="sum-n num">\$([\d,]+)/.exec(h)[1];
  let off, on;
  [false, true].forEach(withProjects => {
    const label = '年, 含專案 ' + (withProjects ? 'on' : 'off'), h = show(p, { tab: 'analysis', scope: 'year', withProjects }), c = chart(h);
    checkAxis(c, label);
    let year = 0;
    c.bars.forEach((b, i) => {
      const key = '2026-' + ('0' + (i + 1)).slice(-2), mine = p.TXNS.filter(t => t.y === 2026 && t.m === i + 1 && t.type === '支出');
      const want = mine.filter(t => withProjects || (t.cat !== '房屋' && t.cat !== '汽車')).reduce((s, t) => s + t.amount, 0);
      assert.strictEqual(b.key, key);
      assert.strictEqual(b.value, want, label + ' ' + key + ': gross spending of the month');
      year += want;
    });
    const list = [...h.matchAll(/占 (\d+)%<\/span><span class="num">\$([\d,]+)</g)];
    assert.strictEqual(list.reduce((s, m) => s + money(m[2]), 0), year, label + ': the categories add up to the bars');
    assert.strictEqual(list.reduce((s, m) => s + Number(m[1]), 0), 100, label + ': the shares add up to 100%');
    const keys = [...h.matchAll(/<span><i style="background:[^"]+"><\/i>([^<]+)<\/span>/g)].map(m => m[1]);
    assert.strictEqual(keys.filter(k => k === '其他').length, 1, label + ': a category called 其他 is in the one 其他');
    assert.strictEqual(keys.filter(k => /（專案）/.test(k)).length, withProjects ? 2 : 0);
    assert.strictEqual(new Set(c.bars[4].segs.map(s => s.c)).size, c.bars[4].segs.length, label + ': no two segments of a bar share a colour');
    withProjects ? on = h : off = h;
  });
  assert.strictEqual(headline(on), headline(off), '含專案 never changes 日常支出');
  assert.strictEqual(money(headline(on)), Object.keys(mt).filter(k => k.slice(0, 4) === '2026').reduce((s, k) => s + mt[k].daily, 0));
}

/** AC8: a month picked in 年, and 看每天. */
function testPick() {
  const p = page();
  let h = show(p, { tab: 'analysis', scope: 'year' });
  const tap = (sel, attr, v) => {
    const b = { getAttribute: k => (k === attr ? v : null) };
    p.fakes[sel] = [b]; p.attach(); b.onclick.call(b); p.fakes[sel] = [];
    return p.nodes['dashboard-content'].innerHTML;
  };
  assert.ok(h.includes('日常類別 <span>整年'), 'the list starts with the whole year');
  h = tap('[data-ypick]', 'data-ypick', '2026-05');
  let c = chart(h);
  assert.deepStrictEqual(c.bars.filter(b => b.on).map(b => b.key), ['2026-05']);
  assert.ok(c.bars.filter(b => !b.on).every(b => b.dim), 'the others step back');
  assert.ok(h.includes('5 月的日常類別'), 'the list is that month\'s');
  const cats = [...h.matchAll(/data-cat="([^"]+)"/g)].map(m => m[1]);
  const total = [...h.matchAll(/占 \d+%<\/span><span class="num">\$([\d,]+)</g)].reduce((s, m) => s + money(m[1]), 0);
  assert.strictEqual(total, c.bars[4].value, 'and adds up to its bar');
  assert.ok(cats.length === 11 && cats.slice(0, 9).indexOf('房屋') < 0, 'daily categories first, the two projects in their own list');
  const net = p.monthTotals()['2026-05'];
  assert.ok(h.includes('<span>5 月 $' + p.fmt(net.daily) + '<small>已扣退款 $1,500</small></span>'), 'its line is net and says what was refunded');
  assert.strictEqual(net.daily + 1500, c.bars[4].value, 'so it reconciles with the bar');
  h = tap('[data-ypick]', 'data-ypick', '2026-05');
  assert.ok(chart(h).bars.every(b => !b.on && !b.dim) && h.includes('整年'), 'the same month again returns to the year');
  assert.ok(chart(h).bars[11].disabled && !chart(h).bars[10].disabled, 'a month still to come cannot be picked');

  tap('[data-ypick]', 'data-ypick', '2026-05');
  h = tap('[data-seedays]', 'data-seedays', '2026-05');
  assert.strictEqual(p.state.scope, '2026-05');
  assert.ok(h.includes('data-hday="2026-5-31"'), '看每天 opens that month\'s calendar');
  p.setPeriod('year'); p.stepPeriod(-1);
  assert.ok(chart(show(p, {})).bars.every(b => !b.on), 'a pick does not follow into another year');
}

/** 趨勢: AC6, AC7 with the dashed line, and what a refund does to a bar. */
function testTrend() {
  [{ mode: 'median', amount: null }, { mode: 'budget', amount: 60000 }].forEach(baseline => {
    const p = page({ baseline }), mt = p.monthTotals();
    ['month', '2026-05', 'year', '2025'].forEach(scope => {
      const lines = [];
      [false, true].forEach(withProjects => {
        const label = '趨勢 ' + scope + ' ' + baseline.mode + (withProjects ? ' 含專案' : ''), h = show(p, { tab: 'trend', scope, withProjects, trendWinEnd: null }), c = chart(h);
        checkAxis(c, label);
        c.bars.forEach(b => {
          const months = Object.keys(mt).filter(k => k.indexOf(b.key) === 0);
          const want = months.reduce((s, k) => s + mt[k].daily + (withProjects ? Object.values(mt[k].proj).reduce((x, y) => x + y, 0) : 0), 0);
          assert.strictEqual(b.value, want, label + ': ' + b.key);
        });
        lines.push(c.line && c.line.v);
        const month = scope === 'month' || /-/.test(scope);
        assert.strictEqual(!!c.line, month, label + ': the normal month is a line on 月 only');
        if (month) assert.ok(h.includes('虛線：' + (baseline.mode === 'budget' ? '每月預算 $60,000' : '平常一個月')), label);
        if (withProjects) {
          const m = /<b>\$([\d,]+)<\/b>日常 \$([\d,]+) · 專案 \$([\d,]+)/.exec(h).slice(1).map(money);
          assert.strictEqual(m[0], m[1] + m[2], label + ': the selected period adds up');
          assert.strictEqual(m[0], c.bars.find(b => b.on).value, label + ': to its bar');
        }
      });
      assert.strictEqual(lines[0], lines[1], '趨勢 ' + scope + ': 含專案 leaves the line alone');
    });
  });
  // More refunded than spent: the bar stays at 0, the figure keeps its sign.
  const p = page({ rows: [txn(2026, 10, 1, '飲食', 5000), txn(2026, 11, 1, '飲食', 100), txn(2026, 11, 2, '退款', 900, { type: '收入' })] });
  const c = chart(show(p, { tab: 'trend', scope: 'month' }));
  assert.deepStrictEqual(c.bars[c.bars.length - 1].segs, [], 'no bar below 0');
  checkAxis(c, 'refund');
  // No normal month: no line.
  assert.strictEqual(c.line, null, 'no baseline, no line');
}

/** AC6, AC9: 含專案 and the period are one setting for both pages; 首頁 follows neither. */
function testShared() {
  const p = page();
  assert.strictEqual(p.state.withProjects, false, '含專案 is off by default');
  assert.strictEqual(p.state.tab, 'home');
  const home = () => { p.goTab('home'); return p.nodes['home-card'].innerHTML; };
  const before = home(), heat = show(p, { tab: 'analysis', scope: 'month' });
  const b = {}; p.fakes['[data-withproj]'] = [b]; p.attach(); b.onclick.call(b);
  assert.strictEqual(p.state.withProjects, true);
  assert.strictEqual(p.nodes['dashboard-content'].innerHTML, heat, 'the month page, its heatmap included, does not change with it');
  p.goTab('trend');
  assert.ok(p.nodes['dashboard-content'].innerHTML.includes('role="switch" data-withproj aria-checked="true"'), 'it carries over to 趨勢');

  const label = () => /<div class="step-label num" aria-live="polite">([^<]+)</.exec(p.nodes['dashboard-controls'].innerHTML)[1];
  p.stepPeriod(-1); p.stepPeriod(-1); p.render();
  assert.strictEqual(label(), '2026 年 9 月');
  p.goTab('analysis');
  assert.strictEqual(label(), '2026 年 9 月', 'both pages show the same period');
  p.setPeriod('year'); p.stepPeriod(-1); p.render();
  assert.strictEqual(label(), '2025 年');
  assert.ok(chart(p.nodes['dashboard-content'].innerHTML).bars[0].key === '2025-01');
  p.goTab('trend');
  assert.strictEqual(label(), '2025 年');
  assert.strictEqual(home(), before, '首頁 always shows the current month');
}

const CASES = { testAxis, testChartByPeriod, testYear, testPick, testTrend, testShared };
function run() { Object.keys(CASES).forEach(n => CASES[n]()); }

if (require.main === module) {
  run();
  console.log('✓ dashboard_charts');
} else {
  module.exports = { run, CASES };
}
