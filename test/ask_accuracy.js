'use strict';
/*
 * How often the real Gemini reads a question of the AI page as it was meant (#129). Run by hand only:
 *
 *   GEMINI_API_KEY=… node test/ask_accuracy.js [--times 3] [--ref <git ref>]
 *
 * It sends the made-up questions of ask_questions.js with the prompt and the checks of ask_ledger.js, from
 * the working tree or from a git ref, and counts the right queries. Each try is a paid request.
 *
 * The key is read from the environment only. It is never printed or stored, and neither is a response or
 * the text of an exception. Nothing is written: no sheet, no Script Properties, no file.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const LIST = require('./ask_questions');

const ROOT = path.resolve(__dirname, '..');
const FILES = ['weekly_cfo.js', 'line_ledger.js', 'ask_ledger.js'];
/** Milliseconds before each further attempt of a failed request. */
const WAITS = [2000, 8000, 20000];
const USAGE = 'Usage: GEMINI_API_KEY=… node test/ask_accuracy.js [--times 3] [--ref <git ref>]';

const wire = v => JSON.parse(JSON.stringify(v));
const sorted = list => list.slice().sort();

/** The server files as texts: of the working tree, or of a git ref, read without a shell. */
function sources(ref, git) {
  if (!ref) return FILES.map(f => fs.readFileSync(path.join(ROOT, 'sidebar', f), 'utf8'));
  const show = git || (args => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  return FILES.map(f => show(['show', ref + ':sidebar/' + f]));
}

/** The server over those texts, on the fixed date. It has no store, so no cost is kept. */
function load(texts, key) {
  const quiet = () => {};
  const box = {
    console: { log: quiet, error: quiet, warn: quiet, info: quiet }, Logger: { log: quiet }, CONFIG: { geminiApiKey: key },
    nowYMD_: () => Object.assign({}, LIST.TODAY), UrlFetchApp: null
  };
  vm.createContext(box);
  texts.forEach((text, i) => vm.runInContext(text, box, { filename: FILES[i] }));
  return box;
}

/** Whether this version holds one category as text instead of a list. */
function isOldForm(box) {
  const t = LIST.TODAY, two = n => ('0' + n).slice(-2);
  const ctx = { today: t.year + '-' + two(t.month) + '-' + two(t.day), question: '', categories: LIST.CATEGORIES, projects: [], accounts: [], previous: null };
  const out = box.askQuery_({ kind: 'total', unit: 'all', category: LIST.CATEGORIES[0] }, ctx, false);
  return !Array.isArray(out.query.categories);
}

/** The query before, in the form this version knows. One with several categories it could never have had. */
function previousFor(previous, old) {
  if (!previous || !old) return previous;
  if (previous.categories.length > 1) return null;
  const out = Object.assign({}, previous, { category: previous.categories[0] || null });
  delete out.categories;
  return out;
}

/** What the page would send for a question. */
function inputFor(item, old) {
  return JSON.stringify({ question: item.q, categories: LIST.CATEGORIES, projects: LIST.PROJECTS, accounts: LIST.ACCOUNTS, previous: previousFor(item.previous, old) });
}

/** A checked query as comparable text: the categories are a set, and the old text is a list of one. */
function canon(query) {
  const list = query.categories || (query.category ? [query.category] : []);
  return JSON.stringify(['kind', 'unit', 'start', 'end', 'merchant', 'account', 'projects', 'count'].map(k => query[k]).concat([sorted(list)]));
}
function isRight(out, item) {
  if (item.want.refused) return !out.ok && out.reason === item.want.refused;
  return !!out.ok && [item.want].concat(item.or).some(q => canon(q) === canon(out.query));
}
function marksRight(out, item) {
  const m = item.marks;
  return out.marks.assumed === !!m.assumed && out.marks.recent === !!m.recent && out.marks.word === (m.word || null);
}
const expressible = (item, old) => !old || item.want.refused !== undefined || item.want.categories.length < 2;

/**
 * Ask one question through the real askLedger. UrlFetchApp is synchronous and fetch is not: a first pass
 * only captures the request, it is sent here, and a second pass gets the response. Returns the reply of
 * askLedger, or { missing } with a fixed text when there was no usable response.
 */
async function askOnce(box, input, net) {
  let request = null;
  box.UrlFetchApp = { fetch(url, req) { request = { url, req }; throw new Error('captured'); } };
  const first = box.askLedger(input);
  if (!request) return { missing: 'not sent (' + first.reason + ')' };
  let why = '';
  for (let i = 0; i <= WAITS.length; i++) {
    if (i) await net.sleep(WAITS[i - 1]);
    let res;
    try { res = await net.send(request.url, { method: 'POST', headers: Object.assign({ 'Content-Type': request.req.contentType }, request.req.headers), body: request.req.payload }); }
    catch (err) { why = 'no connection'; continue; }
    if (res.status === 200) {
      box.UrlFetchApp = { fetch: () => ({ getResponseCode: () => 200, getContentText: () => res.text }) };
      return wire(box.askLedger(input));
    }
    why = 'HTTP ' + Number(res.status);
    if (res.status !== 429 && res.status < 500) break;   // asking again would not change it
  }
  return { missing: why };
}

/** Ask every question `times` times and print as it goes. Resolves to the sums. */
async function measure(box, times, net, print, questions) {
  const old = isOldForm(box), all = questions || LIST.QUESTIONS;
  const sum = { old, tries: 0, right: 0, fairTries: 0, fairRight: 0, missing: 0, wrongMarks: 0 };
  let group = '';
  for (const item of all) {
    if (item.group !== group) print('\n' + (group = item.group));
    if (!expressible(item, old)) {
      sum.tries += times;
      print('  0/' + times + '  ' + item.q + '  [this version cannot express it; not sent, counted as wrong]');
      continue;
    }
    let right = 0, marks = 0, missing = [];
    for (let i = 0; i < times; i++) {
      const out = await askOnce(box, inputFor(item, old), net);
      if (out.missing) { missing.push(out.missing); continue; }
      if (isRight(out, item)) right++;
      if (out.ok && !old && !item.want.refused && !marksRight(out, item)) marks++;
    }
    const got = times - missing.length;
    sum.tries += got; sum.fairTries += got; sum.right += right; sum.fairRight += right; sum.missing += missing.length; sum.wrongMarks += marks;
    print('  ' + right + '/' + got + '  ' + item.q + (item.previous ? '  [follow-up]' : '') + (marks ? '  [wrong marks: ' + marks + ']' : '')
      + (missing.length ? '  [missing: ' + missing.join(', ') + ']' : ''));
  }
  print('\nRight, all questions: ' + sum.right + '/' + sum.tries);
  print('Right, questions this version can express: ' + sum.fairRight + '/' + sum.fairTries);
  print(old ? 'Marks: this version has none.' : 'Wrong marks (not scored): ' + sum.wrongMarks);
  if (sum.missing) print('Missing answers: ' + sum.missing + '. The totals leave them out, so this run is not complete.');
  return sum;
}

function options(argv) {
  const out = { times: 3, ref: null };
  for (let i = 0; i < argv.length; i += 2) {
    const v = argv[i + 1];
    if (argv[i] === '--times' && /^[1-9]\d?$/.test(v || '')) out.times = +v;
    else if (argv[i] === '--ref' && v && v[0] !== '-') out.ref = v;
    else return null;
  }
  return out;
}

const REAL = {
  sleep: ms => new Promise(done => setTimeout(done, ms)),
  async send(url, req) {
    const res = await fetch(url, Object.assign({ signal: AbortSignal.timeout(60000) }, req));
    return { status: res.status, text: await res.text() };
  }
};

/** Resolves to the exit code. */
async function main(argv, env, net, print, git) {
  const opts = options(argv);
  if (!opts) { print(USAGE); return 2; }
  if (!env.GEMINI_API_KEY) { print('GEMINI_API_KEY is not set, so nothing was sent.\n' + USAGE); return 1; }
  let texts, box;
  try { texts = sources(opts.ref, git); } catch (err) { print('The code of --ref could not be read from git. Nothing was sent.'); return 2; }
  try { box = load(texts, env.GEMINI_API_KEY); isOldForm(box); } catch (err) { print('This version has no questions to measure. Nothing was sent.'); return 2; }
  print((opts.ref ? 'Code of ' + opts.ref : 'Code of the working tree') + ', ' + LIST.QUESTIONS.length + ' questions, ' + opts.times + ' times each');
  const sum = await measure(box, opts.times, net, print);
  return sum.missing ? 1 : 0;
}

if (require.main === module) {
  main(process.argv.slice(2), process.env, REAL, text => console.log(text)).then(code => { process.exitCode = code; },
    () => { console.log('The run stopped on an unexpected error.'); process.exitCode = 1; });
} else {
  module.exports = { main, measure, load, sources, isOldForm, inputFor, WAITS };
}
