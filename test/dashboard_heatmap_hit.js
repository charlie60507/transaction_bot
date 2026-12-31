'use strict';
/*
 * The calendar: which days are what (heatDaysForMonth), that every date opens its day, and the colour
 * of a day (#117): its spending against a normal day, the current baseline month ÷ 30.
 */
const assert = require('assert');
const { loadPanel } = require('./extract_panel');

function txn(d, type, amount, extra) {
  return Object.assign({ id: 'r' + d + type, rowId: 'r' + d + type, y: 2026, m: 8, d, hm: '', type, amount, charged: amount, mine: null, cat: '飲食', merchant: 'x', bank: '現金', posted: true }, extra);
}

/** { style, inner } of one day's cell. */
function cell(html, day) {
  const m = new RegExp('<button type="button" class="cell" data-hday="2026-8-' + day + '"[^>]* style="([^"]*)">(.*?)</button>').exec(html);
  assert.ok(m, 'cell for day ' + day + ' missing');
  return { style: m[1], inner: m[2] };
}

function run() {
  const now = { year: 2026, month: 8, day: 14 };
  const p = loadPanel({ now });
  const txns = [
    txn(1, '支出', 500), txn(2, '收入', 80000, { cat: '薪資' }), txn(3, '轉帳', 1000, { cat: '未分類' }), txn(5, '支出', 0),
    txn(6, '支出', 1000), txn(7, '支出', 1500), txn(8, '支出', 1501), txn(9, '支出', 9000, { cat: '房屋' }), txn(20, '支出', 100)
  ];
  const kinds = {};
  p.heatDaysForMonth(txns, 2026, 8, now).forEach(x => { kinds[x.d] = x; });
  assert.strictEqual(kinds[1].kind, 'spend-hit');
  assert.strictEqual(kinds[2].kind, 'zero-spend-hit');
  assert.strictEqual(kinds[3].kind, 'zero-spend-hit');
  assert.strictEqual(kinds[4].kind, 'inert');
  assert.strictEqual(kinds[5].kind, 'spend-hit');
  assert.strictEqual(kinds[5].v, 0);
  assert.strictEqual(kinds[14].kind, 'inert');
  assert.strictEqual(kinds[20].kind, 'inert');
  assert.ok(kinds[20].future);

  p.PROJECTS = [{ name: '房屋', start: '2026-01' }];
  p.BASELINE = { mode: 'budget', amount: 30000 };   // a normal day is $1,000
  p.TXNS = txns;
  const r = p.resolveScope('month');
  const html = p.calendarCard(r, p.monthTotals());
  assert.strictEqual((html.match(/data-hday="/g) || []).length, 31, 'every August date opens its day, an empty and a future one included');
  const COLOUR = p.HEAT.map(k => 'background:' + k[0]);
  const level = d => COLOUR.indexOf(cell(html, d).style.split(';')[0]);
  assert.deepStrictEqual([4, 1, 6, 7, 8].map(level), [0, 1, 2, 3, 4], 'nothing, half a normal day, a normal day, one and a half, more');
  assert.deepStrictEqual([2, 3, 9].map(level), [0, 0, 0], 'income, an uncategorised transfer and a project never colour a day');
  assert.ok(cell(html, 20).style.startsWith('background:transparent'), 'a day not reached yet is an outline');
  assert.ok(cell(html, 14).style.includes('inset 0 0 0 2px'), 'today carries a ring');
  [2, 3, 9].forEach(d => assert.ok(cell(html, d).inner.includes('class="mark"'), 'day ' + d + ' has rows but no daily spending: a dot'));
  [1, 4].forEach(d => assert.ok(!cell(html, d).inner.includes('class="mark"'), 'day ' + d + ' has no dot'));

  // The cells add up to the month's gross daily spending; the figures below come from the same days.
  const total = [...html.matchAll(/data-v="(\d+)"/g)].reduce((s, m) => s + Number(m[1]), 0);
  assert.strictEqual(total, p.dailyOf(r).gross);
  assert.ok(/有消費<b>5 天<\/b>/.test(html), '有消費 counts days with an amount above 0 (the planned day 20 included, payday not)');
  assert.ok(html.includes('平常一天 $1,000'));

  // The same amount has the same colour whatever the month's own peak is.
  p.TXNS = txns.concat(txn(10, '支出', 500000));
  const peak = p.calendarCard(r, p.monthTotals());
  assert.strictEqual(cell(peak, 6).style, cell(html, 6).style, 'a peak day does not wash out the others');

  // Without a baseline nothing is coloured and no normal day is named.
  p.BASELINE = { mode: 'median', amount: null };
  p.NOW.year = 2025; p.NOW.month = 10;
  p.TXNS = [txn(1, '支出', 500, { y: 2025, m: 10 })];
  const none = p.calendarCard(p.resolveScope('month'), p.monthTotals());
  assert.ok(!none.includes('平常一天'), 'no baseline: no 平常一天');
  const styles = none.split('<div class="heatkey">')[0];
  assert.ok(COLOUR.slice(1).every(c => !styles.includes(c)), 'and every cell keeps the neutral colour');
}

if (require.main === module) {
  run();
  console.log('✓ dashboard_heatmap_hit');
} else {
  module.exports = { run };
}
