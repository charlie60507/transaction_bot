'use strict';
/*
 * The weekly report kept for the AI page (#120): the real calculation and wording, the real LINE card
 * and the real store, joined over a fake properties store. Synthetic rows only.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { extractFunction, loadPanel } = require('./extract_panel');
const line = require('./linebot_weekly_cfo');

const SIDEBAR = path.resolve(__dirname, '..', 'sidebar');
const read = f => fs.readFileSync(path.join(SIDEBAR, f), 'utf8');

function store(initial) {
  const src = read('程式碼.js'), all = Object.assign({}, initial), logs = [], log = (...a) => logs.push(a.map(String).join(' '));
  let seq = 0;
  const box = {
    console: { log, error: log, warn: log }, Logger: { log }, CFG: { SPREADSHEET_ID: 'x' }, nowYMD_: () => ({ year: 2026, month: 10, day: 12 }), readAskCostsText_: () => '',
    PropertiesService: { getScriptProperties() {
      if (box.down) throw new Error('Service unavailable');
      return { getProperties: () => Object.assign({}, all), getKeys: () => Object.keys(all), deleteProperty(k) { delete all[k]; },
        setProperties(v, others) { assert.strictEqual(others, false); Object.keys(v).forEach(k => { assert.ok(v[k].length <= 9 * 1024); all[k] = v[k]; }); } };
    } },
    Utilities: { Charset: { UTF_8: 'utf8' }, getUuid: () => 'gen-' + (++seq), base64Encode: s => Buffer.from(s, 'utf8').toString('base64') },
    HtmlService: { createTemplateFromFile: () => box.template = { evaluate: () => ({ setTitle() { return this; }, addMetaTag() { return this; } }) } },
    SpreadsheetApp: new Proxy({}, { get() { throw new Error('the sheet is not opened'); } })
  };
  vm.createContext(box);
  vm.runInContext(src.match(/^const (?:HOME_SNAP|KEPT|WEEKLY_KEPT)_.*$/gm).join('\n').replace(/const /g, 'var ') + '\n' +
    ['keepParts_', 'dropParts_', 'readParts_', 'saveHomeSnapshot', 'readHomeSnapshot_', 'readWeeklyReport_', 'doGet'].map(n => extractFunction(src, n)).join('\n') + '\n' +
    extractFunction(read('line_ledger.js'), 'ledgerKeepWeeklyReport'), box);
  return Object.assign(box, { all, logs });
}
const parts = s => Object.keys(s.all).filter(k => k.indexOf('weeklyReport:') === 0);
const kept = s => { const t = s.readWeeklyReport_(); return t && JSON.parse(Buffer.from(t, 'base64').toString('utf8')); };
const report = (over, copy) => ({ facts: Object.assign({ weekKey: '2026-W41', week: { start: '2026-10-05', end: '2026-10-11', daily: 7200, project: 4800 }, month: { daily: 16800, projection: 47345 },
  baseline: { amount: 42000, source: 'budget' }, overspending: true, observations: [{ type: 'category-anomaly', category: '飲食' }, { type: 'large-charge', rowIdentity: 'id-7' }] }, over),
  copy: Object.assign({ conclusion: '</script>"超過"', explanations: ['飲食多', '一筆大的'] }, copy) });

function run() {
  // Sent to LINE, kept, injected by doGet and drawn: the same texts and amounts all the way (AC3).
  {
    const s = store(), h = line.load(line.EVENTS);
    h.sandbox.Ledger.ledgerKeepWeeklyReport = (r, lines) => s.ledgerKeepWeeklyReport(r, lines);
    assert.strictEqual(h.sandbox.sendWeeklyCfoReport().sent, true);
    assert.deepStrictEqual(h.logs, []);
    s.doGet();
    const text = s.template.weeklyReport;
    assert.ok(/^[A-Za-z0-9+\/=]+$/.test(text), 'nothing in it means anything in HTML or a script');
    const p = loadPanel({ now: { year: 2026, month: 10, day: 12 }, weekly: text }), card = p.weeklyCard().replace(/<[^>]+>/g, ' ');
    const sent = line.allNodes(JSON.parse(h.fetches[0].req.payload).messages[0]).map(n => n.text).filter(Boolean), all = sent.join('\n');
    ['7,200', '16,800', '47,345', '42,000', '4,800'].forEach(n => assert.ok(all.includes(n) && card.includes('$' + n), n));
    const k = kept(s);
    [k.text].concat(k.obs.map(o => o.text), k.subs).forEach(t => { assert.ok(sent.includes(t), t); assert.ok(card.includes(p.esc(t)), t); });
    assert.deepStrictEqual([k.start, k.end, k.subs.length, k.obs.length], ['2026-10-05', '2026-10-11', 2, 1]);
    assert.ok(card.includes('10/5 ～ 10/11') && !card.includes('忽略') && !card.includes('還沒有保存'));
    assert.ok(p.logs.concat(s.logs).length === 0, 'nothing is logged');
  }

  // The selectors, nulls, and only the properties with this prefix.
  {
    const others = { GEMINI_API_KEY: 'k', HEADER: 'h', 'homeSnap:0': 'x' }, s = store(others);
    assert.strictEqual(s.readWeeklyReport_(), '');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(s.ledgerKeepWeeklyReport(report(), []))), { ok: true });
    const k = kept(s);
    assert.deepStrictEqual(k.obs, [{ text: '飲食多', cat: '飲食', row: null }, { text: '一筆大的', cat: null, row: 'id-7' }]);
    assert.deepStrictEqual(k.base, { amount: 42000, budget: true });
    s.ledgerKeepWeeklyReport(report({ baseline: null, month: { daily: 0, projection: null }, observations: [] }, { explanations: [] }), []);
    assert.deepStrictEqual([kept(s).base, kept(s).est, kept(s).month, kept(s).obs], [null, null, 0, []]);
    Object.keys(others).forEach(key => assert.strictEqual(s.all[key], others[key]));

    // A home result that does not fit clears its own parts only.
    s.saveHomeSnapshot(JSON.stringify({ v: 1, pad: '字'.repeat(60000) }));
    assert.ok(!('homeSnap:0' in s.all) && kept(s), 'the weekly report stays');
  }

  // Too long: not kept, and the earlier one stays. A shorter one leaves no part behind.
  {
    const s = store(), long = n => report({}, { explanations: ['字'.repeat(n)] });
    assert.strictEqual(s.ledgerKeepWeeklyReport(long(6000), []).ok, true);
    assert.ok(parts(s).length > 2);
    s.ledgerKeepWeeklyReport(report(), []); assert.strictEqual(parts(s).length, 1);
    const before = s.readWeeklyReport_();
    assert.deepStrictEqual(JSON.parse(JSON.stringify(s.ledgerKeepWeeklyReport(long(9000), []))), { ok: false, reason: 'size' });
    assert.strictEqual(s.readWeeklyReport_(), before);
  }

  // A missing part, a part of another save, a foreign value, a store that is down: no report, no error.
  {
    const s = store(); s.ledgerKeepWeeklyReport(report({}, { explanations: ['字'.repeat(6000)] }), []);
    const whole = Object.assign({}, s.all), broken = change => { Object.keys(s.all).forEach(k => delete s.all[k]); Object.assign(s.all, whole); change(s.all); assert.strictEqual(s.readWeeklyReport_(), ''); };
    broken(a => { delete a['weeklyReport:1']; });
    broken(a => { a['weeklyReport:1'] = a['weeklyReport:1'].replace('gen-1', 'gen-9'); });
    broken(a => { a['weeklyReport:0'] = 'x'; });
    broken(a => { a['weeklyReport:9'] = 'x'; });
    s.down = true; assert.strictEqual(s.readWeeklyReport_(), '');
    assert.deepStrictEqual(s.logs, []);
  }
}

if (require.main === module) {
  run();
  console.log('✓ dashboard_weekly_report_kept');
} else {
  module.exports = { run };
}
