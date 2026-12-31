'use strict';
/*
 * What the questions on the AI page cost (#123): the estimate, the bookkeeping in Script Properties and
 * the totals the page gets. The real askLedger, doGet and readers run over a fake property store and a
 * canned Gemini response. No lock may be requested, and nothing may be logged.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { extractFunction } = require('./extract_panel');

const read = f => fs.readFileSync(path.resolve(__dirname, '..', 'sidebar', f), 'utf8');
const wire = v => JSON.parse(JSON.stringify(v));
const INPUT = JSON.stringify({ question: 'QUESTION-SENTINEL 花多少', categories: ['飲食'], projects: [], accounts: ['富邦'], previous: null });
const OTHERS = { GEMINI_API_KEY: 'KEY-SENTINEL', HEADER: 'h', 'homeSnap:0': 'x', 'weeklyReport:0': 'y' };
const USAGE = { promptTokenCount: 1000, candidatesTokenCount: 100, thoughtsTokenCount: 300, totalTokenCount: 1400 };
const COST = (1000 * 0.30 + 400 * 2.50) / 1e6 * 33.08;
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-12, (what || '') + ' ' + a + ' / ' + b);

/** opts: initial (kept properties), usage, model, reply, body, code, down. box.at is the server's clock;
 *  box.hook(op, when) runs before and after every operation of the store. */
function server(opts) {
  opts = Object.assign({ usage: USAGE, model: 'gemini-2.5-flash', reply: { kind: 'total' } }, opts);
  const all = Object.assign({}, OTHERS, opts.initial), logs = [], ops = [], log = (...a) => logs.push(a.map(String).join(' '));
  let seq = 0;
  const op = (name, run) => (...args) => {
    ops.push([name].concat(args));
    if (box.hook) box.hook(name, 'before');
    if (box.fail === name) throw new Error('Service invoked too many times: ' + args.join());
    const out = run(...args);
    if (box.hook) box.hook(name, 'after');
    return out;
  };
  const denied = name => new Proxy({}, { get() { throw new Error(name + ' must not be used'); } });
  const props = {
    getProperties: op('getProperties', () => { const seen = Object.assign({}, all); if (box.stale) Object.keys(seen).filter(box.stale).forEach(k => delete seen[k]); return seen; }),
    setProperty: op('setProperty', (k, v) => { assert.ok(typeof v === 'string'); all[k] = v; })
  };
  const box = {
    at: '2026-12-31T12:00:00Z', opts, all, logs, ops,
    console: { log, error: log, warn: log, info: log }, Logger: { log }, CFG: { TZ: 'Asia/Taipei', SPREADSHEET_ID: 'x' }, CONFIG: { geminiApiKey: opts.nokey ? '' : 'KEY-SENTINEL' },
    LockService: new Proxy({}, { get() { box.locked = true; throw new Error('no lock'); } }), SpreadsheetApp: denied('SpreadsheetApp'),
    PropertiesService: { getScriptProperties: () => new Proxy(props, { get(t, k) { if (!(k in t)) throw new Error('unexpected ' + String(k)); return t[k]; } }) },
    Utilities: { Charset: { UTF_8: 'utf8' }, getUuid: () => 'uuid-' + (++seq), base64Encode: s => Buffer.from(s, 'utf8').toString('base64'),
      formatDate(d, tz, f) {
        assert.strictEqual(tz, 'Asia/Taipei');
        const t = new Date(d.getTime() + 8 * 3600e3).toISOString();
        return { 'yyyy-MM': t.slice(0, 7), yyyy: t.slice(0, 4), M: String(+t.slice(5, 7)), d: String(+t.slice(8, 10)) }[f];
      } },
    HtmlService: { createTemplateFromFile: () => box.template = { evaluate: () => ({ setTitle() { return this; }, addMetaTag() { return this; } }) } },
    UrlFetchApp: { fetch() {
      if (box.during) box.during();
      if (opts.down) throw new Error('DNS');
      return { getResponseCode: () => opts.code || 200, getContentText: () => opts.body !== undefined ? opts.body
        : JSON.stringify({ candidates: [{ content: { parts: [{ text: typeof opts.reply === 'string' ? opts.reply : JSON.stringify(opts.reply) }] } }], usageMetadata: opts.usage, modelVersion: opts.model }) };
    } }
  };
  box.Date = class extends Date { constructor(...a) { if (a.length) super(...a); else super(box.at); } };
  vm.createContext(box);
  const src = read('程式碼.js');
  vm.runInContext('var HOME_SNAP_PREFIX="homeSnap:",HOME_SNAP_MAX_PARTS=12,WEEKLY_KEPT_PREFIX="weeklyReport:",WEEKLY_KEPT_MAX_PARTS=4;\n' +
    ['nowYMD_', 'readParts_', 'readHomeSnapshot_', 'readWeeklyReport_', 'doGet'].map(n => extractFunction(src, n)).join('\n'), box);
  ['weekly_cfo.js', 'line_ledger.js', 'ask_ledger.js'].forEach(f => vm.runInContext(read(f), box, { filename: f }));
  box.ask = () => wire(box.askLedger(INPUT));
  box.kept = () => Object.keys(all).filter(k => k.indexOf('askCost:') === 0);
  /** What the page gets when it opens; null when unreadable. */
  box.opened = () => { box.doGet(); const t = box.template.askCosts; assert.ok(/^[A-Za-z0-9+\/=]*$/.test(t)); return t ? JSON.parse(Buffer.from(t, 'base64').toString('utf8')) : null; };
  box.quiet = () => {
    assert.deepStrictEqual(logs, [], 'nothing is logged'); assert.ok(!box.locked, 'no lock is requested');
    Object.keys(OTHERS).forEach(k => assert.strictEqual(all[k], OTHERS[k], k + ' is untouched'));
  };
  return box;
}
const month = (costs, m) => costs.months.find(x => x.m === m);
const R = (m, id) => 'askCost:' + m + ':' + id;

const CASES = {
  /** AC1, AC4: thoughts are output, versions match, and nothing unknown gets a price. */
  price() {
    const cost = (usage, model) => server().askCost_({ usage, model: model || 'gemini-2.5-flash' });
    near(cost(USAGE), 0.043004);
    near(cost(USAGE, 'gemini-3.5-flash-lite-001'), COST);
    near(cost(USAGE, 'gemini-2.5-flash-001'), COST);
    near(cost({ promptTokenCount: 1000 }), 0.3 / 1e3 * 33.08, 'absent counts are none');
    near(cost({ promptTokenCount: 500, candidatesTokenCount: 20 }), 0.006616);
    ['gemini-2.5-flash-lite', 'gemini-2.5-flash-01', 'gemini-2.5-flash-0011', 'gemini-2.5-pro', 'constructor', 'x-gemini-2.5-flash', ' '].forEach(m => assert.strictEqual(cost(USAGE, m), null, m));
    [undefined, null, 'x', {}, { candidatesTokenCount: 5 }].forEach(u => assert.strictEqual(cost(u), null));
    [0, -1, 1.5, '1000', null, NaN, Infinity].forEach(v => assert.strictEqual(cost({ promptTokenCount: v }), null, 'input ' + v));
    ['candidatesTokenCount', 'thoughtsTokenCount'].forEach(k => [-1, 1.5, '5', null, NaN, {}].forEach(v =>
      assert.strictEqual(cost(Object.assign({}, USAGE, { [k]: v })), null, k + ' ' + v)));
    assert.strictEqual(server().askCost_(null), null);
  },

  /** AC2: whatever became of the reply. AC12: what is kept. */
  everyResponseCounts() {
    [[{ kind: 'total' }, undefined], [{ kind: 'unsupported' }, 'unsupported'], ['REPLY-SENTINEL no json', 'invalid'], [{ kind: 'total', category: 'REPLY-SENTINEL' }, 'invalid'], ['{"kind":', 'invalid']].forEach(([reply, reason]) => {
      const s = server({ reply }), out = s.ask();
      assert.strictEqual(out.reason, reason);
      near(out.cost, COST);
      assert.deepStrictEqual(out.costs, { month: '2026-12', months: [{ m: '2026-12', n: 1, cost: out.cost }] });
      const again = s.ask();   // 重試
      assert.strictEqual(month(again.costs, '2026-12').n, 2); near(month(again.costs, '2026-12').cost, 2 * COST);
      assert.deepStrictEqual(s.opened(), again.costs, 'the page opens with the same total');
      assert.deepStrictEqual(s.kept(), [R('2026-12', 'uuid-1'), R('2026-12', 'uuid-2')]);
      s.kept().forEach(k => assert.strictEqual(s.all[k], String(out.cost), 'the cost, unrounded, and nothing else'));
      const mine = JSON.stringify(s.kept().map(k => [k, s.all[k]]).concat([again.costs]));
      assert.ok(!/SENTINEL|花多少/.test(mine)); s.quiet();
    });
  },

  /** AC3. */
  noResponse() {
    [{ nokey: true }, { down: true }, { code: 429 }, { code: 500 }].forEach(opts => {
      const s = server(opts), out = s.ask();
      assert.deepStrictEqual(Object.keys(out).sort(), ['ok', 'reason', 'today']);
      assert.deepStrictEqual([s.kept(), s.ops], [[], []]);
      assert.deepStrictEqual(s.opened(), { month: '2026-12', months: [] }, 'read, and nothing asked');
    });
  },

  /** AC4: neither cost nor count, and never 0. */
  unknownCost() {
    [{ usage: undefined }, { usage: { promptTokenCount: '9' } }, { model: undefined }, { model: 'gemini-9' }, { body: 'REPLY-SENTINEL' }, { body: 'null' }].forEach(opts => {
      const s = server(Object.assign({ initial: { [R('2026-12', 'a')]: '0.5' } }, opts)), out = s.ask();
      assert.strictEqual(out.cost, null);
      assert.deepStrictEqual(out.costs, { month: '2026-12', months: [{ m: '2026-12', n: 1, cost: 0.5 }] });
      assert.strictEqual(s.kept().length, 1); s.quiet();
    });
  },

  /** AC5: a second question before and after each step of the first, and while the first is at Gemini. */
  overlap() {
    const steps = [['setProperty', 'before'], ['setProperty', 'after'], ['getProperties', 'before'], ['getProperties', 'after'], ['fetch', 'during']];
    steps.forEach(([op, when]) => {
      const s = server({ initial: { [R('2026-12', 'a')]: '0.25' } });
      let second = null;
      const other = () => { if (second) return; second = {}; s.hook = s.during = null; Object.assign(second, s.ask()); };
      if (op === 'fetch') s.during = other; else s.hook = (o, w) => { if (o === op && w === when) other(); };
      const first = s.ask();
      assert.ok(first.ok && second.ok, op + ' ' + when);
      const end = month(s.opened(), '2026-12');
      assert.strictEqual(end.n, 3, op + ' ' + when); near(end.cost, 0.25 + first.cost + second.cost);
      [first, second].forEach(x => assert.ok(month(x.costs, '2026-12').n >= 2, 'each reply counts its own question'));
      s.quiet();
    });
  },

  /** AC5: a read that does not have the record just written yet. */
  staleRead() {
    [{}, { [R('2026-12', 'a')]: '0.25' }].forEach(initial => {
      const s = server({ initial }), n = Object.keys(initial).length;
      s.stale = k => k === R('2026-12', 'uuid-1');
      const late = month(s.ask().costs, '2026-12');
      assert.strictEqual(late.n, n + 1, 'added'); near(late.cost, n * 0.25 + COST);
      s.stale = null;
      const now = month(s.ask().costs, '2026-12');
      assert.strictEqual(now.n, n + 2, 'and never twice'); near(now.cost, n * 0.25 + 2 * COST);
    });
  },

  /** AC6, AC7: broken and unreadable. */
  broken() {
    ['', 'x', '0', '-1', 'NaN', 'Infinity', '0x10', ' ', '1,5', '1e999'].forEach(bad => {
      const initial = { [R('2026-12', 'a')]: '0.5', [R('2026-12', 'b')]: bad, [R('2026-11', 'c')]: '1.25' }, s = server({ initial });
      assert.deepStrictEqual(s.opened(), { month: '2026-12', months: [{ m: '2026-12', n: 2, cost: null }, { m: '2026-11', n: 1, cost: 1.25 }] }, bad);
      const out = s.ask();
      assert.ok(out.ok); near(out.cost, COST);
      assert.deepStrictEqual(out.costs.months[0], { m: '2026-12', n: 3, cost: null }, 'still no figure');
      Object.keys(initial).forEach(k => assert.strictEqual(s.all[k], initial[k], 'no kept record changes'));
      assert.strictEqual(s.kept().length, 4, 'the new one is beside them'); s.quiet();
    });
    // An earlier month alone.
    const s = server({ initial: { [R('2026-11', 'a')]: 'x', [R('2026-10', 'b')]: '0.38' } });
    const out = s.ask();
    assert.deepStrictEqual(out.costs.months.map(x => [x.m, x.n, x.cost]), [['2026-12', 1, out.cost], ['2026-11', 1, null], ['2026-10', 1, 0.38]]);
    // A record that names no month could belong to this one.
    ['askCost:', 'askCost:2026-13:a', 'askCost:2026-12', 'askCost:2026-12:', 'askCost:x:a'].forEach(k => {
      const t = server({ initial: { [k]: '1', [R('2026-12', 'a')]: '0.5' } });
      assert.strictEqual(t.opened(), null, k);
      const r = t.ask(); assert.ok(r.ok && r.costs === null); near(r.cost, COST);
      assert.ok(t.all[k] === '1' && t.kept().length === 3); t.quiet();
    });
    // Very small costs come back from their text.
    const tiny = server({ initial: { [R('2026-12', 'a')]: String(3.3e-7) } }); assert.strictEqual(tiny.opened().months[0].cost, 3.3e-7);
  },

  /** AC6, AC8: the store throws. */
  storeDown() {
    const plain = server().ask();
    ['getProperties', 'setProperty'].forEach(fail => {
      const s = server({ initial: { [R('2026-12', 'a')]: '0.5' } }); s.fail = fail;
      const out = s.ask();
      assert.deepStrictEqual([out.ok, out.query, out.today, out.cost], [plain.ok, plain.query, plain.today, plain.cost], 'the same answer and its cost');
      assert.strictEqual(out.costs, null, 'no totals, rather than some without this question');
      assert.strictEqual(s.all[R('2026-12', 'a')], '0.5');
      if (fail === 'getProperties') { assert.strictEqual(s.opened(), null); assert.strictEqual(s.kept().length, 2, 'the question is kept'); }
      else assert.strictEqual(s.opened().months[0].n, 1);
      s.fail = null; assert.ok(s.ask().costs); s.quiet();
    });
    const none = server(); none.PropertiesService = null;
    assert.deepStrictEqual([none.ask().ok, none.ask().costs], [true, null]);
  },

  /** AC9: the month of Asia/Taipei at the moment of the response. */
  monthChange() {
    const s = server({ initial: { [R('2026-10', 'z')]: '0.1' } });
    s.at = '2026-12-31T15:59:59Z'; assert.strictEqual(s.ask().costs.month, '2026-12');
    s.at = '2026-12-31T16:00:00Z';
    assert.deepStrictEqual(s.opened().months.map(x => x.m), ['2026-12', '2026-10'], 'nothing in the new month yet');
    assert.strictEqual(s.opened().month, '2027-01');
    let out = s.ask();
    assert.deepStrictEqual([out.costs.month, out.costs.months.map(x => [x.m, x.n])], ['2027-01', [['2027-01', 1], ['2026-12', 1], ['2026-10', 1]]]);
    // Asked before midnight, answered after it.
    const t = server(); t.at = '2026-12-31T15:59:59Z'; t.during = () => { t.at = '2026-12-31T16:00:01Z'; };
    out = t.ask();
    assert.deepStrictEqual([out.today, out.costs.month, t.kept()], ['2026-12-31', '2027-01', [R('2027-01', 'uuid-1')]]);
  }
};
function run() { Object.keys(CASES).forEach(name => { try { CASES[name](); } catch (e) { e.message = name + ': ' + e.message; throw e; } }); }

if (require.main === module) {
  run();
  console.log('✓ dashboard_ask_cost');
} else {
  module.exports = { run };
}
