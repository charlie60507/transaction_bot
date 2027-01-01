'use strict';
/*
 * The made-up questions of ask_questions.js and the script ask_accuracy.js (#129), offline: the server
 * accepts every expected query, and the script scores both forms of a query with a fake transport. The
 * real Gemini is never asked here, and no workflow runs the script.
 */
const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const LIST = require('./ask_questions');
const script = require('./ask_accuracy');

const ROOT = path.resolve(__dirname, '..');
const KEY = 'KEY-SENTINEL';
const TODAY = '2027-01-05';
const wire = v => JSON.parse(JSON.stringify(v));
const ctxOf = item => ({ today: TODAY, question: item.q, categories: LIST.CATEGORIES, projects: LIST.PROJECTS, accounts: LIST.ACCOUNTS, previous: item.previous });

/** The server before #129 reduced to what the script touches: one category as text, and no marks. It
 *  stands here because a checkout of one commit has no older version to read. */
const OLD_FORM = `
function askQuery_(raw, ctx) {
  if (raw.kind === 'unsupported') return { ok: false, reason: 'unsupported' };
  return { ok: true, query: { kind: raw.kind, unit: raw.unit, start: raw.start || null, end: raw.end || null, category: raw.category || null,
    merchant: raw.merchant || null, account: raw.account || null, projects: !!raw.projects, count: raw.count || null } };
}
function askLedger(json) {
  const input = JSON.parse(json);
  let raw;
  try { raw = ledgerGeminiJson_(function () { return 'OLD\\n' + JSON.stringify({ '上一題': input.previous, '問題': input.question }); }); } catch (e) { return { ok: false, reason: 'network' }; }
  const out = askQuery_(raw);
  return out.ok ? { ok: true, query: out.query, today: '2027-01-05' } : out;
}`;
const oldTexts = () => script.sources(null).slice(0, 2).concat(OLD_FORM);

/** The reply a perfect Gemini would give, in either form. */
function perfect(item, old) {
  if (item.want.refused) return { kind: 'unsupported' };
  const raw = Object.assign({}, item.want);
  if (old) { raw.category = raw.categories[0] || null; delete raw.categories; return raw; }
  if (item.marks.assumed) raw.unit = raw.start = raw.end = null;
  if (item.marks.recent) Object.assign(raw, { unit: 'recent', start: null, end: null });
  raw.word = item.marks.word || null;
  return raw;
}
/** A transport answered by `answer(item, n)`: a raw reply, or { status }, or an exception. */
function net(answer) {
  const out = { sent: [], waits: [], sleep: async ms => { out.waits.push(ms); }, async send(url, req) {
    const text = JSON.parse(req.body).contents[0].parts[0].text, asked = JSON.parse(text.split('\n').pop());
    const item = LIST.QUESTIONS.find(x => x.q === asked['問題']);
    out.sent.push({ url, req, item, previous: asked['上一題'] });
    const got = answer(item, out.sent.length);
    if (got.status) return { status: got.status, text: 'BODY ' + KEY };
    return { status: 200, text: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(got) }] } }] }) };
  } };
  return out;
}
async function run1(argv, n, git) {
  const lines = [], code = await script.main(argv, { GEMINI_API_KEY: KEY }, n, t => lines.push(t), git);
  const text = lines.join('\n');
  assert.ok(!/SENTINEL|BODY|SECRET/.test(text), 'neither the key, a response nor an exception is printed');
  return { code, text, line: q => text.split('\n').find(l => l.includes(q)) };
}
const gitOld = args => { assert.strictEqual(args[0], 'show'); return oldTexts()[['weekly_cfo', 'line_ledger', 'ask_ledger'].findIndex(f => args[1] === 'some-ref:sidebar/' + f + '.js')]; };

const CASES = {
  /** AC12: the list. */
  list() {
    const server = script.load(script.sources(null), ''), n = LIST.QUESTIONS.length;
    assert.ok(n >= 38 && n <= 45, 'about 40: ' + n);
    assert.strictEqual(new Set(LIST.QUESTIONS.map(x => x.q)).size, n, 'each question once');
    const groups = new Set(LIST.QUESTIONS.map(x => x.group));
    ['whole period', 'no period', '最近', 'month without a year', 'last week, month, year', 'several categories', 'one category by another word', 'category boundaries',
      'merchants', 'accounts', 'projects', 'rankings', 'comparisons', 'follow-ups', 'refused'].forEach(g => assert.ok(groups.has(g), g));
    LIST.QUESTIONS.forEach(item => {
      assert.ok(Array.from(item.q).length <= 100);
      if (item.previous) {
        const before = wire(server.askQuery_(item.previous, ctxOf(Object.assign({}, item, { previous: null })), true));
        assert.ok(before.ok, item.q); assert.deepStrictEqual(before.query, item.previous, item.q + ': the query before');
      }
      if (item.want.refused) { assert.strictEqual(item.want.refused, 'unsupported'); return; }
      [item.want].concat(item.or).forEach(want => {
        const out = wire(server.askQuery_(want, ctxOf(item), false));
        assert.ok(out.ok, item.q + ' ' + out.reason); assert.deepStrictEqual(out.query, want, item.q + ': unchanged');
      });
      // The expected marks are those of a reply that read it so.
      const out = wire(server.askQuery_(perfect(item), ctxOf(item), false));
      assert.ok(out.ok, item.q + ' ' + out.reason);
      assert.deepStrictEqual([out.query, out.marks], [item.want, Object.assign({ assumed: false, recent: false, word: null }, item.marks)], item.q);
    });
  },

  /** AC12: without a key. */
  noKey() {
    const env = Object.assign({}, process.env); delete env.GEMINI_API_KEY;
    const out = spawnSync(process.execPath, [path.join(__dirname, 'ask_accuracy.js')], { env, encoding: 'utf8' });
    assert.strictEqual(out.status, 1);
    assert.ok(out.stdout.includes('GEMINI_API_KEY is not set, so nothing was sent') && out.stderr === '', out.stdout + out.stderr);
  },
  async nothingSent() {
    const n = net(() => assert.fail('nothing is sent')), say = [];
    for (const env of [{}, { GEMINI_API_KEY: '' }]) assert.strictEqual(await script.main([], env, n, t => say.push(t)), 1);
    for (const argv of [['--times', '0'], ['--times'], ['--times', 'x'], ['--ref'], ['--ref', '--output=x'], ['--key', 'x'], ['x']]) assert.strictEqual((await run1(argv, n)).code, 2, argv.join(' '));
    assert.strictEqual((await run1(['--ref', 'gone'], n, () => { throw new Error('SECRET'); })).code, 2);
    assert.strictEqual((await run1(['--ref', 'older'], n, () => '')).code, 2, 'a version without the AI page');
    assert.strictEqual(n.sent.length, 0);
  },

  /** AC12: the form of today. */
  async newForm() {
    let n = net(item => perfect(item)), total = LIST.QUESTIONS.length * 3, out = await run1([], n);
    assert.strictEqual(out.code, 0);
    assert.strictEqual(n.sent.length, total, 'three times each');
    ['Right, all questions: ' + total + '/' + total, 'this version can express: ' + total + '/' + total, 'Wrong marks (not scored): 0'].forEach(part => assert.ok(out.text.includes(part), out.text));
    assert.ok(!out.text.includes('cannot express it') && out.line('車子總共花多少？').includes('3/3'));
    const first = n.sent[0];
    assert.ok(first.req.headers['x-goog-api-key'] === KEY && !first.url.includes(KEY) && !first.req.body.includes(KEY));
    assert.ok(first.req.body.includes('今天是 ' + TODAY));
    assert.deepStrictEqual(n.sent.find(x => x.item.q === '不含交通呢？').previous.categories, ['汽車', '重機', '交通']);

    // The order of the categories does not matter; a missing one, a refusal and a wrong period do.
    n = net(item => {
      const raw = perfect(item);
      if (item.q === '車子總共花多少？') raw.categories = raw.categories.slice().reverse();
      if (item.q === '今年車子和吃飯花多少？') raw.categories = raw.categories.slice(1);
      if (item.q === '總共花了多少？') return { kind: 'unsupported' };
      if (item.q === '我該怎麼省錢？') return { kind: 'total', unit: 'all' };
      if (item.q === '下個月會花多少？') return { kind: 'nonsense' };
      if (item.q === '最近三個月交通花多少？') raw.start = '2026-10-05';
      if (item.q === '娛樂花了多少？') Object.assign(raw, { unit: 'month', start: '2027-01-01' });   // right, but not marked as a guess
      return raw;
    });
    out = await run1(['--times', '1'], n);
    const wrong = ['今年車子和吃飯花多少？', '總共花了多少？', '我該怎麼省錢？', '下個月會花多少？'];
    LIST.QUESTIONS.forEach(item => assert.ok(out.line('  ' + item.q).includes(wrong.includes(item.q) ? '  0/1' : '  1/1'), out.line(item.q)));
    assert.ok(out.text.includes('Right, all questions: ' + (LIST.QUESTIONS.length - 4) + '/' + LIST.QUESTIONS.length) && out.text.includes('Wrong marks (not scored): 1'));
    assert.ok(out.line('娛樂花了多少？').includes('[wrong marks: 1]'));
  },

  /** AC12: the version before, scored fairly. */
  async oldForm() {
    assert.ok(script.isOldForm(script.load(oldTexts(), '')) && !script.isOldForm(script.load(script.sources(null), '')));
    const several = LIST.QUESTIONS.filter(x => x.want.categories && x.want.categories.length > 1), can = LIST.QUESTIONS.length - several.length;
    assert.ok(several.length >= 4);
    const n = net(item => perfect(item, true)), out = await run1(['--ref', 'some-ref', '--times', '2'], n, gitOld);
    assert.strictEqual(out.code, 0);
    assert.ok(out.text.includes('Right, all questions: ' + can * 2 + '/' + LIST.QUESTIONS.length * 2), out.text);
    assert.ok(out.text.includes('this version can express: ' + can * 2 + '/' + can * 2) && out.text.includes('this version has none'));
    several.forEach(x => assert.ok(out.line(x.q).includes('0/2') && out.line(x.q).includes('cannot express it')));
    assert.ok(n.sent.length === can * 2 && n.sent.every(x => !several.includes(x.item)), 'and not paid for');
    const before = n.sent.find(x => x.item.q === '那這個月呢？').previous;
    assert.ok(before.category === '飲食' && !('categories' in before), 'one category goes as text');
    assert.strictEqual(JSON.parse(script.inputFor(LIST.QUESTIONS.find(x => x.q === '不含交通呢？'), true)).previous, null, 'several it could never have had');
  },

  /** AC12: a failed request is no wrong answer. */
  async failures() {
    // Two failures, then an answer.
    let n = net((item, i) => { if (i === 1) throw new Error('SECRET ' + KEY); return i === 2 ? { status: 503 } : perfect(item); });
    let out = await run1(['--times', '1'], n);
    assert.ok(out.code === 0 && !out.text.includes('issing') && out.line('總共花了多少？').includes('1/1'));
    assert.deepStrictEqual(n.waits, script.WAITS.slice(0, 2));
    // One question never gets an answer; the key is refused for another.
    n = net(item => item.q === '總共花了多少？' ? { status: 429 } : item.q === '上週花多少？' ? { status: 403 } : perfect(item));
    out = await run1(['--times', '1'], n);
    const left = LIST.QUESTIONS.length - 2;
    assert.strictEqual(out.code, 1);
    assert.ok(out.line('總共花了多少？').includes('0/0') && out.line('總共花了多少？').includes('[missing: HTTP 429]') && out.line('上週花多少？').includes('[missing: HTTP 403]'));
    assert.ok(out.text.includes('Right, all questions: ' + left + '/' + left) && out.text.includes('Missing answers: 2'));
    assert.strictEqual(n.sent.filter(x => x.item.q === '總共花了多少？').length, script.WAITS.length + 1);
    assert.strictEqual(n.sent.filter(x => x.item.q === '上週花多少？').length, 1, 'not asked again');
  },

  /** AC12: run by hand only. */
  byHandOnly() {
    const dir = path.join(ROOT, '.github', 'workflows');
    fs.readdirSync(dir).map(f => path.join(dir, f)).concat(path.join(ROOT, 'check_sidebar.js')).forEach(f =>
      assert.ok(!/ask_accuracy|ask_questions/.test(fs.readFileSync(f, 'utf8')), f));
    assert.ok(!/^(dashboard|linebot)_/.test('ask_accuracy.js') && fs.existsSync(path.join(__dirname, 'ask_accuracy.js')));
  }
};
async function runAll() { for (const name of Object.keys(CASES)) { try { await CASES[name](); } catch (e) { e.message = name + ': ' + e.message; throw e; } } }
/** check_sidebar.js calls run() and does not wait, so the asynchronous cases run in a process of their own. */
function run() {
  const out = spawnSync(process.execPath, [__filename], { encoding: 'utf8' });
  if (out.status !== 0) throw new Error((out.stderr || out.stdout || 'no output').trim().split('\n').filter(l => /Error|:/.test(l)).slice(0, 4).join(' '));
}

if (require.main === module) {
  runAll().then(() => console.log('✓ dashboard_ask_accuracy'), e => { console.error(e.stack); process.exitCode = 1; });
} else {
  module.exports = { run };
}
