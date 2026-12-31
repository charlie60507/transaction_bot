'use strict';
/*
 * askLedger (#120): what is sent to Gemini for a question, and which replies become a query.
 *
 * The real files run together with Gemini replaced by a canned reply. Nothing here may open the sheet,
 * log the question or the reply, or return text of the model.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, 'sidebar', f), 'utf8');
const wire = v => JSON.parse(JSON.stringify(v));

function load(opts) {
  opts = opts || {};
  const logs = [], requests = [], log = (...a) => logs.push(a.map(String).join(' '));
  const denied = name => new Proxy({}, { get() { throw new Error(name + ' must not be used'); } });
  const box = {
    console: { log, error: log, warn: log, info: log }, Logger: { log },
    CONFIG: { geminiApiKey: opts.nokey ? '' : 'KEY-SENTINEL' },
    nowYMD_: () => { box.dates++; return opts.now || { year: 2026, month: 11, day: 15 }; }, dates: 0,
    SpreadsheetApp: denied('SpreadsheetApp'), getSpreadsheet_: () => { throw new Error('the sheet is not opened'); },
    PropertiesService: denied('PropertiesService'), DriveApp: denied('DriveApp'),
    UrlFetchApp: { fetch(url, req) {
      requests.push({ url, req });
      if (opts.down) throw new Error('DNS error for SECRET-HOST');
      return { getResponseCode: () => opts.code || 200, getContentText: () => opts.body !== undefined ? opts.body
        : JSON.stringify({ candidates: [{ content: { parts: [{ text: typeof opts.reply === 'string' ? opts.reply : JSON.stringify(opts.reply) }] } }] }) };
    } }
  };
  vm.createContext(box);
  ['weekly_cfo.js', 'line_ledger.js', 'ask_ledger.js'].forEach(f => vm.runInContext(read(f), box, { filename: f }));
  return Object.assign(box, { logs, requests });
}
const INPUT = { question: '上個月在 Costco 花多少？', categories: ['未分類', '飲食', '數位'], projects: ['婚禮'], accounts: ['富邦', '國泰'], previous: null };
function ask(reply, input, opts) {
  const box = load(Object.assign({ reply }, opts)), out = wire(box.askLedger(JSON.stringify(Object.assign({}, INPUT, input))));
  assert.strictEqual(out.today, opts && opts.now ? '2026-03-31' : '2026-11-15');
  assert.deepStrictEqual(box.logs, [], 'nothing is logged');
  // With a response there are the cost and the totals too (#123); here the store cannot be read.
  const responded = box.requests.length && !(opts && (opts.down || opts.code));
  assert.deepStrictEqual(Object.keys(out).sort(), (responded ? ['cost', 'costs'] : []).concat(out.ok ? ['ok', 'query', 'today'] : ['ok', 'reason', 'today']));
  if (responded) assert.deepStrictEqual([out.cost, out.costs], [null, null], 'no usage in this reply: unknown, never 0');
  return Object.assign(out, { box });
}
const M = { unit: 'month', start: '2026-10-01', end: '2026-10-31' };
const accept = (raw, want, input) => {
  const out = ask(raw, input);
  assert.ok(out.ok, JSON.stringify(raw) + ' ' + out.reason);
  if (want) assert.deepStrictEqual(Object.assign({}, out.query, want), out.query, JSON.stringify(raw));
  return out.query;
};
const refuse = (raw, reason, input) => assert.strictEqual(ask(raw, input).reason, reason, JSON.stringify(raw));

const CASES = {
  /** AC13. */
  payload() {
    const previous = { kind: 'total', unit: 'month', start: '2026-10-01', end: '2026-10-31', category: '飲食', merchant: null, account: null, projects: false, count: null };
    const box = load({ reply: { kind: 'total' } });
    box.TXNS = [{ merchant: 'MERCHANT-SENTINEL', amount: 918273 }];
    // Fields the page has no business sending are not passed on either.
    box.askLedger(JSON.stringify(Object.assign({}, INPUT, { previous, txns: box.TXNS, note: 'EXTRA-SENTINEL' })));
    assert.strictEqual(box.requests.length, 1);
    const { url, req } = box.requests[0], body = JSON.parse(req.payload), text = body.contents[0].parts[0].text, lines = text.split('\n');
    assert.ok(!/SENTINEL|918273/.test(url + req.payload), 'no transaction, no extra field and no key in the body or the address');
    assert.deepStrictEqual(Object.keys(body).sort(), ['contents', 'generationConfig']);
    assert.strictEqual(body.contents.length, 1);
    assert.deepStrictEqual(JSON.parse(lines.pop()), { '類別': INPUT.categories, '專案': INPUT.projects, '帳戶': INPUT.accounts, '上一題': previous, '問題': INPUT.question });
    assert.ok(text.includes('今天是 2026-11-15（週日') && text.includes('「未分類」是還沒有選類別的交易'));
    // Everything above that line is fixed but for the date.
    const other = load({ reply: { kind: 'total' } });
    other.askLedger(JSON.stringify({ question: '別的', categories: ['甲'], projects: [], accounts: [], previous: null }));
    assert.deepStrictEqual(JSON.parse(other.requests[0].req.payload).contents[0].parts[0].text.split('\n').slice(0, -1), lines);
    assert.strictEqual(box.dates, 1, 'the date is read once');
    // The whole request: nothing of the bookkeeping is in it, and the usage is not asked for (#123).
    assert.strictEqual(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
    assert.deepStrictEqual(body.generationConfig, { temperature: 0, responseMimeType: 'application/json' });
    assert.deepStrictEqual(Object.keys(req).sort(), ['contentType', 'headers', 'method', 'muteHttpExceptions', 'payload']);
  },

  /** Every filled cell of the table is accepted, every empty one refused (AC14). */
  table() {
    const units = { day: { unit: 'day', start: '2026-10-05' }, week: { unit: 'week', start: '2026-10-05' }, month: M, year: { unit: 'year', start: '2026-01-01' },
      range: { unit: 'range', start: '2026-10-05', end: '2026-10-20' }, all: { unit: 'all' } };
    const filters = { category: '飲食', merchant: 'Costco', account: '富邦', projects: true }, every = Object.keys(units), four = Object.keys(filters);
    const TABLE = {
      total: [every, four], top_category: [every, ['account']], top_merchant: [every, ['category', 'account', 'projects']], largest: [every, four, true],
      income: [every, ['category', 'account']], subscriptions: [['month', 'year'], []], pace: [[], []], compare: [['day', 'week', 'month', 'year', 'range'], four]
    };
    Object.keys(TABLE).forEach(kind => {
      const [okUnits, okFilters, count] = TABLE[kind];
      every.forEach(u => (okUnits.includes(u) ? accept : (r => refuse(r, 'unsupported')))(Object.assign({ kind }, units[u])));
      const query = accept({ kind }, { kind, unit: 'month', start: '2026-11-01', end: '2026-11-30' });   // no period: this month
      assert.strictEqual(query.count, count ? 3 : null);
      four.forEach(f => okFilters.includes(f) ? accept({ kind, [f]: filters[f] }, { [f]: filters[f] }) : refuse({ kind, [f]: filters[f] }, 'unsupported'));
      if (count) [1, 20].forEach(n => accept({ kind, count: n }, { count: n })); else refuse({ kind, count: 3 }, 'unsupported');
      if (okFilters.includes('projects')) {
        refuse({ kind, projects: true, category: '飲食' }, 'unsupported');
        if (okFilters.includes('merchant')) refuse({ kind, projects: true, merchant: 'Costco' }, 'unsupported');
      }
    });
    accept({ kind: 'total', category: '飲食', merchant: 'Costco', account: '國泰' });
    ['未分類', '婚禮'].forEach(category => accept({ kind: 'top_merchant', category }, { category }));
    refuse({ kind: 'unsupported' }, 'unsupported');
  },

  /** The periods the code works out, whatever day of the unit Gemini names. */
  periods() {
    const q = (raw, start, end) => accept(Object.assign({ kind: 'total' }, raw), { start, end });
    q({ unit: 'week', start: '2026-11-15' }, '2026-11-09', '2026-11-15');
    q({ unit: 'week', start: '2026-01-01' }, '2025-12-29', '2026-01-04');
    q({ unit: 'month', start: '2026-02-17' }, '2026-02-01', '2026-02-28');
    q({ unit: 'year', start: '2024-02-29' }, '2024-01-01', '2024-12-31');
    q({ unit: 'range', start: '2026-11-01', end: '2026-12-31' }, '2026-11-01', '2026-11-15');
    q({ unit: 'all' }, null, null);
    const pace = ask({ kind: 'pace', unit: 'month', start: '2026-03-31' }, {}, { now: { year: 2026, month: 3, day: 31 } });
    assert.ok(pace.ok && pace.query.start === '2026-03-01');
  },

  /** AC14: one case per malformed field. */
  malformed() {
    [ 'not json', '', '[]', '{"kind":', '"total"',
      {}, { kind: 'delete' }, { kind: 5 }, { kind: 'constructor' }, { kind: 'total', unit: 'decade', start: '2026-01-01' },
      { kind: 'total', unit: 'month' }, { kind: 'total', start: '2026-10-01' }, { kind: 'total', unit: 'month', start: '2026-02-30' }, { kind: 'total', unit: 'month', start: '10/2026' },
      { kind: 'total', unit: 'month', start: 20261001 }, { kind: 'total', unit: 'month', start: '2026-12-01' }, { kind: 'total', unit: 'day', start: '2026-11-16' },
      { kind: 'total', unit: 'month', start: '2026-10-01', end: '2026-11-15' }, { kind: 'total', unit: 'range', start: '2026-10-01' },
      { kind: 'total', unit: 'range', start: '2026-10-09', end: '2026-10-01' }, { kind: 'total', unit: 'range', start: '2026-11-16', end: '2026-11-20' },
      { kind: 'total', category: '吃飯' }, { kind: 'total', category: '退款' }, { kind: 'total', category: ['飲食'] }, { kind: 'total', account: '玉山' }, { kind: 'total', account: 1 },
      { kind: 'total', merchant: '全聯' }, { kind: 'total', merchant: {} }, { kind: 'total', projects: 'yes' },
      { kind: 'largest', count: 0 }, { kind: 'largest', count: 21 }, { kind: 'largest', count: 2.5 }, { kind: 'largest', count: '3' }
    ].forEach(raw => refuse(raw, 'invalid'));
    refuse({ kind: 'total', category: '退款' }, 'invalid', { categories: ['退款'] });
    refuse({ kind: 'total', merchant: '店'.repeat(41) }, 'invalid', { question: '店'.repeat(41) });
    accept({ kind: 'total', merchant: '店'.repeat(40) }, null, { question: '店'.repeat(41) });
    accept({ kind: 'total', merchant: 'COSTCO' }, { merchant: 'Costco' });   // as the owner typed it
    const before = { kind: 'total', unit: 'month', start: '2026-10-01', end: '2026-10-31', merchant: '全聯' };
    accept({ kind: 'total', merchant: '全聯' }, { merchant: '全聯' }, { question: '那這個月呢？', previous: before });
    refuse({ kind: 'total', merchant: '全聯福利' }, 'invalid', { question: '那這個月呢？', previous: before });
  },

  /** What is refused before anything is sent, and the reason codes (AC15, AC19). */
  reasons() {
    const early = (input, reason) => { const out = ask({ kind: 'total' }, input); assert.strictEqual(out.reason, reason); assert.strictEqual(out.box.requests.length, 0, 'nothing is sent'); };
    ['', '  ', 5, null, '字'.repeat(101)].forEach(question => early({ question }, 'question'));
    assert.ok(ask({ kind: 'total' }, { question: '🍜'.repeat(100) }).ok);
    ['categories', 'projects', 'accounts'].forEach(k => {
      [undefined, 'x', [''], [5], ['名'.repeat(61)], Array(201).fill('名')].forEach(v => early({ [k]: v }, 'names'));
      assert.ok(ask({ kind: 'total' }, { [k]: Array(200).fill('名'.repeat(60)) }).ok);
    });
    [{ kind: 'x' }, 'text', { kind: 'pace', unit: 'month', start: '2026-10-01' }, { kind: 'total', category: '已刪除' }].forEach(previous => early({ previous }, 'previous'));
    const box = load(); assert.strictEqual(box.askLedger('{').reason, 'question'); assert.strictEqual(box.askLedger().reason, 'question');

    [[{ nokey: true }, 'nokey'], [{ down: true }, 'network'], [{ code: 429 }, 'quota'], [{ code: 500, body: 'BODY-SENTINEL' }, 'service'], [{ code: 403 }, 'service'],
      [{ body: 'BODY-SENTINEL' }, 'invalid'], [{ body: '{}' }, 'invalid']].forEach(([opts, reason]) => {
      const out = ask({ kind: 'total' }, {}, opts);
      assert.strictEqual(out.reason, reason); assert.ok(!/SENTINEL|SECRET/.test(JSON.stringify([out.reason, out.today])));
    });
    const broken = load(); broken.nowYMD_ = () => { throw new Error('x'); };
    assert.deepStrictEqual(wire(broken.askLedger(JSON.stringify(INPUT))), { ok: false, reason: 'service', today: null }, 'never throws');
  },

  /** AC22 beside the captured console above; AC23. */
  quietAndDescribed() {
    const policy = fs.readFileSync(path.join(ROOT, 'site', 'privacy', 'index.html'), 'utf8').replace(/\s+/g, ' ');
    assert.ok(policy.includes('estimated cost and its month, not the question'), 'what is kept of a question (#123)');
    assert.ok(!/console\.|Logger\.|SpreadsheetApp|getSpreadsheet_|getSheet/.test(read('ask_ledger.js').replace(/\/\/.*$/gm, '')));
    const page = fs.readFileSync(path.join(ROOT, 'site', 'privacy', 'index.html'), 'utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    ['the question exactly as the owner typed it', "today's date", 'category, project and account names', 'structured form of the question before it',
      'does not add transactions, amounts or a merchant list'].forEach(part => assert.ok(page.includes(part), part));
  }
};
function run() { Object.keys(CASES).forEach(name => { try { CASES[name](); } catch (e) { e.message = name + ': ' + e.message; throw e; } }); }

if (require.main === module) {
  run();
  console.log('✓ dashboard_ask_ledger');
} else {
  module.exports = { run };
}
