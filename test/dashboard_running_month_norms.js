'use strict';
/*
 * The 日常類別 card of a month (sidebar/ToolPanel.html: categoryCard, categoryTag), first built in #94
 * and redrawn in #117.
 *
 * The whole inline script runs against the stub document of dashboard_project_split (page / view),
 * on synthetic rows only, with "now" fixed at 2026-10-10 so 2026-10 is the running month and its
 * normal-month window is the 12 complete months 2025-10..2026-09:
 *   1. Every category with a normal above 0 draws the white rc-mark at ref / scale, where the scale
 *      is the larger of the biggest total and the biggest normal.
 *   2. Running month: 已超出 $<total − ref> only when total > ref, else 還剩 $<ref − total>, $0 at
 *      exactly the normal.
 *   3. A category without a normal month (never spent, or a median of 0) has no mark and no text.
 *   4. A partial history whose loaded range starts inside the window ⇒ no mark and no text, and the
 *      heading says it is loading.
 *   5. A completed month says 接近平常 within 10%, else 比平常多 / 少 N%; a year shows shares.
 *
 * NOT evidence of the live look on a phone: that is the owner's post-deploy check.
 */
const assert = require('assert');
const { page, view } = require('./dashboard_project_split');

const NOW = { year: 2026, month: 10, day: 10 };
const WINDOW = ['2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03',
  '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09'];
const CATS = ['飲食', '交通', '家居', '寵物', '娛樂'];

let seq = 0;
function txn(key, d, cat, amount) {
  const [y, m] = key.split('-').map(Number);
  seq++;
  return { id: 'rm-' + seq + '|x|' + amount + '|0000|0', rowId: 'row-' + seq, y, m, d, hm: '', type: '支出',
    amount, charged: amount, mine: null, cat, merchant: '店' + seq, bank: '測試卡', last4: '0000', link: '', posted: true };
}
/** Window months: 飲食 5000, 交通 2000, 家居 3000 every month (so each median is that amount);
 *  娛樂 900 in two months only (median 0, but some spend); 寵物 never.
 *  2026-10 so far: 飲食 6200 (over by 1200), 交通 800 (1200 left), 家居 3000 (exactly the normal),
 *  寵物 400 (新), 娛樂 700 (median 0). Merchants differ every row, so nothing reads as a subscription. */
function rows() {
  seq = 0;
  const out = [];
  WINDOW.forEach((k, i) => {
    out.push(txn(k, 3, '飲食', 5000));
    out.push(txn(k, 4, '交通', 2000));
    out.push(txn(k, 5, '家居', 3000));
    if (i === 2 || i === 7) out.push(txn(k, 6, '娛樂', 900));
  });
  out.push(txn('2026-10', 2, '飲食', 4000));
  out.push(txn('2026-10', 6, '飲食', 2200));
  out.push(txn('2026-10', 3, '交通', 800));
  out.push(txn('2026-10', 4, '家居', 3000));
  out.push(txn('2026-10', 5, '寵物', 400));
  out.push(txn('2026-10', 7, '娛樂', 700));
  return out;
}

/** A page booted with rows(); `before` makes it a partial load starting at that month. */
function booted(before) {
  const p = page(NOW);
  const all = rows();
  const list = before ? all.filter(t => t.y * 100 + t.m >= before.y * 100 + before.m) : all;
  const payload = Object.assign({ txns: list, olderFp: null, accounts: [], projects: [],
    baseline: { mode: 'median', amount: null }, categories: CATS },
    before ? { complete: false, before, loadedFp: 'fp' } : {});
  p.calls.filter(c => c.fn === 'getDashboardData')[0].success(JSON.stringify(payload));
  return p;
}

/** The 日常類別 card, up to the projects card that follows it. */
function card(html) {
  const start = html.indexOf('<h2 class="sec-h">日常類別');
  assert.ok(start >= 0, 'the page has a 日常類別 card');
  return html.slice(start).split('class="projects"')[0];
}
/** One category's row inside the card. */
function row(c, name) {
  const m = new RegExp('<button type="button" class="crow" data-cat="' + name + '">.*?</button>').exec(c);
  assert.ok(m, 'the card has a ' + name + ' row');
  return m[0];
}
const note = c => /^<h2 class="sec-h">日常類別 <span>([^<]*)<\/span>/.exec(c)[1];
const tag = r => /<span class="ctag num[^"]*">([^<]*)<\/span>/.exec(r)[1];
const markLeft = r => { const m = /<i class="rc-mark" style="left:([\d.]+)%"><\/i>/.exec(r); return m ? m[1] : null; };
const width = r => /<i style="width:([\d.]+)%/.exec(r)[1];

function testRunningMonth() {
  const p = booted();
  assert.ok(p.isPartialCur(p.resolveScope('month')), 'precondition: 2026-10 is the running month');
  const norms = p.catMedians('2026-10', p.monthTotals());
  assert.deepStrictEqual(CATS.map(k => norms.byCat[k] ? norms.byCat[k].ref : null), [5000, 2000, 3000, null, 0],
    'precondition: the normals over the 12-month window');
  const c = card(view(p, { scope: 'month' }));
  assert.strictEqual(note(c), '白線是平常一個月', 'the heading explains the mark');
  assert.deepStrictEqual([...c.matchAll(/data-cat="([^"]+)"/g)].map(m => m[1]), ['飲食', '家居', '交通', '娛樂', '寵物'], 'largest first');

  // (1) marks at ref / scale; the scale is the larger of the biggest total (6200) and normal (5000).
  assert.strictEqual(markLeft(row(c, '飲食')), (5000 / 6200 * 100).toFixed(1), '(1) 飲食 mark at 5000 / 6200');
  assert.strictEqual(markLeft(row(c, '交通')), (2000 / 6200 * 100).toFixed(1), '(1) 交通 mark');
  assert.strictEqual(markLeft(row(c, '家居')), (3000 / 6200 * 100).toFixed(1), '(1) 家居 mark');
  assert.strictEqual(width(row(c, '交通')), (800 / 6200 * 100).toFixed(1), '(1) and bars share the scale');

  // (2, 3)
  assert.deepStrictEqual(['飲食', '交通', '家居', '寵物', '娛樂'].map(k => tag(row(c, k))),
    ['已超出 $1,200', '還剩 $1,200', '還剩 $0', '', ''], '(2, 3) what is left or over');
  assert.ok(row(c, '飲食').includes('class="ctag num over"') && (c.match(/ctag num over/g) || []).length === 1, '(2) only the exceeded one stands out');
  assert.ok(markLeft(row(c, '寵物')) === null && markLeft(row(c, '娛樂')) === null, '(3) no normal month, no mark');
}

function testWait() {
  // Loaded from 2026-03: the window's 2025-10..2026-02 are not yet there.
  const p = booted({ y: 2026, m: 3 });
  assert.strictEqual(p.catMedians('2026-10', p.monthTotals()), 'wait', 'precondition: the norms wait');
  const c = card(view(p, { scope: 'month' }));
  assert.strictEqual(note(c), '載入完整歷史中…', '(4) the heading says so');
  CATS.forEach(k => assert.ok(tag(row(c, k)) === '' && markLeft(row(c, k)) === null, '(4) ' + k + ': no text and no mark'));
}

function testCompletedMonth() {
  const p = booted();
  const c = card(view(p, { scope: '2026-09' }));
  assert.deepStrictEqual(['飲食', '家居', '交通'].map(k => tag(row(c, k))), ['接近平常', '接近平常', '接近平常'], '(5) at the normal');
  assert.deepStrictEqual([p.categoryTag(110, 100, false), p.categoryTag(111, 100, false), p.categoryTag(80, 100, false)].map(t => [t.text, !!t.over]),
    [['接近平常', false], ['比平常多 11%', true], ['比平常少 20%', false]], '(5) within 10% is 接近平常');
  ['year', '2025'].forEach(s => {
    const y = card(view(p, { scope: s }));
    assert.strictEqual(note(y), '整年', '(5) ' + s + ': the whole year');
    assert.ok(y.indexOf('rc-mark') < 0 && [...y.matchAll(/class="ctag num">([^<]*)</g)].every(m => /^占 \d+%$/.test(m[1])), '(5) ' + s + ': shares only');
  });
}

const CASES = { testRunningMonth, testWait, testCompletedMonth };

function run() {
  Object.keys(CASES).forEach(n => CASES[n]());
}

if (require.main === module) {
  run();
  console.log('✓ dashboard_running_month_norms');
} else {
  module.exports.run = run;
  module.exports.CASES = CASES;
}
