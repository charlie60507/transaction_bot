'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PANEL = path.resolve(__dirname, '..', 'sidebar', 'ToolPanel.html');

function extractInlineScript(html) {
  const m = html.match(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('no inline <script> in ToolPanel.html');
  return m[1];
}

function lastNonSpace(src, j) {
  for (let k = j - 1; k >= 0; k--) {
    if (!/\s/.test(src[k])) return src[k];
  }
  return '';
}

function extractFunction(src, name) {
  const re = new RegExp('function\\s+' + name + '\\s*\\(');
  const m = re.exec(src);
  if (!m) throw new Error('function ' + name + ' not found in ToolPanel.html');
  const i = src.indexOf('{', m.index);
  if (i < 0) throw new Error('function ' + name + ': no opening brace');
  let depth = 0;
  let quote = null;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    const prev = j > 0 ? src[j - 1] : '';
    if (quote) {
      if (c === quote && prev !== '\\') quote = null;
      continue;
    }
    if (c === '/' && src[j + 1] === '/') {
      const nl = src.indexOf('\n', j);
      j = nl < 0 ? src.length : nl;
      continue;
    }
    if (c === '/' && src[j + 1] === '*') {
      const end = src.indexOf('*/', j + 2);
      j = end < 0 ? src.length : end + 1;
      continue;
    }
    if (c === '/' && ',=([!&|?:;{'.includes(lastNonSpace(src, j))) {
      j++;
      while (j < src.length) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === '[') {
          j++;
          while (j < src.length && src[j] !== ']') {
            if (src[j] === '\\') j++;
            j++;
          }
          continue;
        }
        if (src[j] === '/') break;
        j++;
      }
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return src.slice(m.index, j + 1);
    }
  }
  throw new Error('function ' + name + ': unclosed brace');
}

function loadFns(names, extras) {
  const html = fs.readFileSync(PANEL, 'utf8');
  const script = extractInlineScript(html);
  const sandbox = Object.assign({ console: console }, extras || {});
  vm.createContext(sandbox);
  vm.runInContext(names.map(n => extractFunction(script, n)).join('\n'), sandbox);
  return sandbox;
}

/**
 * The WHOLE inline script of ToolPanel.html, run against a stub document. Every id answers with a node
 * that remembers its innerHTML, classes, attributes and handlers, so rendered markup is read from
 * p.nodes[id].innerHTML. Nothing runs by itself: google.script.run calls are recorded in p.calls (each
 * with its success / failure handlers) and timers in p.timers; the test answers and fires them.
 *
 * opts: now ({ year, month, day }), snapshot (the text doGet injects; default none), wide (desktop
 * width), fakes (selector -> elements that #app.querySelectorAll answers, for attach()).
 */
function loadPanel(opts) {
  opts = opts || {};
  const now = opts.now || { year: 2026, month: 11, day: 15 };
  const script = extractInlineScript(fs.readFileSync(PANEL, 'utf8'))
    .replace('<?= now.year ?>', String(now.year)).replace('<?= now.month ?>', String(now.month))
    .replace('<?= now.day ?>', String(now.day)).replace('<?= sheetUrl ?>', 'https://example.invalid/sheet')
    .replace('<?= homeSnapshot ?>', opts.snapshot || '').replace('<?= weeklyReport ?>', opts.weekly || '').replace('<?= askCosts ?>', opts.costs || '');
  const fakes = opts.fakes || {}, calls = [], timers = [], logs = [], listeners = [];
  function node(id) {
    const classes = new Set(), attrs = {};
    return {
      id, innerHTML: '', value: '', textContent: '', disabled: false, hidden: false, style: {}, classes, attrs, scrollLeft: 0, scrollTop: 0,
      classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
      setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: k => (k in attrs ? attrs[k] : null),
      querySelectorAll: sel => fakes[sel] || [], querySelector: () => null, focus() {}, select() {}, appendChild() {}
    };
  }
  const nodes = new Proxy({}, { get: (all, id) => all[id] || (all[id] = node(id)) });
  const document = {
    activeElement: null, body: node('body'), documentElement: node('html'), querySelectorAll: () => [], querySelector: () => null, addEventListener() {},
    getElementById: id => nodes[id]
  };
  let pending = {};
  const run = new Proxy({}, { get(_, name) {
    if (name === 'withSuccessHandler') return f => { pending.success = f; return run; };
    if (name === 'withFailureHandler') return f => { pending.failure = f; return run; };
    return (...args) => { calls.push(Object.assign({ fn: name, args }, pending)); pending = {}; };
  } });
  const log = (...args) => { logs.push(args.map(String).join(' ')); };
  const sandbox = {
    console: { log, warn: log, error: log, info: log }, document, atob: s => Buffer.from(s, 'base64').toString('latin1'), TextDecoder, Uint8Array,
    window: { matchMedia: () => ({ matches: !!opts.wide }), addEventListener: (type, fn) => { listeners.push({ type, fn }); } },
    google: { script: { run } },
    setTimeout: (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length; },
    clearTimeout: id => { if (timers[id - 1]) timers[id - 1].live = false; }
  };
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox);
  return Object.assign(sandbox, { calls, nodes, fakes, timers, logs,
    /** The recorded calls to one server function, and the newest of them. */
    sent: fn => calls.filter(c => c.fn === fn),
    last: fn => calls.filter(c => c.fn === fn).pop(),
    /** Send an event to the window's listeners. */
    emit(type) { listeners.filter(l => l.type === type).forEach(l => l.fn({ type })); },
    /** Fire every live timer of `ms` milliseconds once. */
    fire(ms) { timers.filter(t => t.live && t.ms === ms).forEach(t => { t.live = false; t.fn(); }); } });
}

/** The whole page after a complete first load, with `over` (state, stubs) put on top of it. For the
 *  write-path fixtures, which replace render(), toast(), google and the document with their own. */
function loadPage(over) {
  const p = loadPanel();
  p.FIRST_LOAD.state = 'done';
  p.REFRESHING = false;
  p.HISTORY = { complete: true, before: null, loadedFp: null, loading: false, failed: null };
  return Object.assign(p, over || {});
}

module.exports = { extractInlineScript, extractFunction, loadFns, loadPanel, loadPage, PANEL };
