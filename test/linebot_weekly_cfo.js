'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SOURCE = path.resolve(__dirname, '..', 'linebot', 'linebot.js');
const MANIFEST = path.resolve(__dirname, '..', 'linebot', 'appsscript.json');
const TOKEN = 'placeholder-channel-token';
const OWNER = 'U-placeholder-owner';
const PUSH_URL = 'https://api.line.me/v2/bot/message/push';

function report() {
  return {
    facts: {
      reportDate: '2026-10-12', weekKey: '2026-W41',
      week: { start: '2026-10-05', end: '2026-10-11', daily: 7200, refunds: 300, project: 4800 },
      month: { key: '2026-10', elapsedDays: 11, daysInMonth: 31, daily: 16800, projection: 47345 },
      baseline: { amount: 42000, source: 'median', months: 12 }, overspending: true,
      observations: [{ type: 'large-charge', amount: 5200, merchant: '很長但必須換行顯示的商家名稱', category: '個人' }], subscriptionEvents: []
    },
    copy: { conclusion: '照目前速度，本月可能超過日常比較基準', explanations: ['很長但必須換行顯示的商家名稱單筆 NT$5,200，值得留意'], source: 'computed' }
  };
}

const PARSE = path.resolve(__dirname, '..', 'linebot', 'line_parse.js');

const EVENTS = [
  { type: 'missed', key: 'NETFLIX.COM', name: 'NETFLIX.COM 12', amount: 390, reference: 390, date: '2026-07-30', verified: true },
  { type: 'price', key: 'A:B 健身', name: 'A:B 健身', amount: 1200, reference: 1000, date: '2026-10-07', verified: true }
];

function load(events) {
  const store = { CHANNEL_ACCESS_TOKEN: TOKEN, OWNER_USER_ID: OWNER };
  const fetches = [];
  const ledgerCalls = [];
  const locks = { wait: 0, release: 0 };
  const logs = [];
  const response = { code: 200 };
  const order = [], kept = [];
  const triggers = [];
  const NativeDate = Date;
  class FakeDate extends NativeDate {
    constructor(...args) { super(...(args.length ? args : ['2026-10-12T00:00:00Z'])); }
    static now() { return NativeDate.parse('2026-10-12T00:00:00Z'); }
  }
  function formatDate(date, tz, fmt) {
    assert.strictEqual(tz, 'Asia/Taipei');
    assert.strictEqual(fmt, 'yyyy-MM-dd');
    const shifted = new NativeDate(date.getTime() + 8 * 3600000);
    return shifted.getUTCFullYear() + '-' + String(shifted.getUTCMonth() + 1).padStart(2, '0') + '-' + String(shifted.getUTCDate()).padStart(2, '0');
  }
  const scriptApp = {
    WeekDay: { MONDAY: 'MONDAY' },
    getProjectTriggers: () => triggers.slice(),
    deleteTrigger: t => { const i = triggers.indexOf(t); if (i >= 0) triggers.splice(i, 1); },
    newTrigger: handler => {
      const cfg = { handler };
      const builder = {
        timeBased() { return this; }, onWeekDay(v) { cfg.day = v; return this; }, atHour(v) { cfg.hour = v; return this; },
        nearMinute(v) { cfg.minute = v; return this; }, inTimezone(v) { cfg.tz = v; return this; },
        create() { const t = { cfg, getHandlerFunction: () => handler }; triggers.push(t); return t; }
      };
      return builder;
    }
  };
  const sandbox = {
    Date: FakeDate, JSON, Math, Number, String, Object, Array, RegExp, isNaN,
    console: { log: m => logs.push(String(m)), error: m => logs.push(String(m)) },
    Utilities: { formatDate }, ScriptApp: scriptApp,
    Ledger: { ledgerWeeklyCfo: date => {
      ledgerCalls.push(date);
      const r = report();
      if (events) r.facts.subscriptionEvents = events;
      return r;
    }, ledgerKeepWeeklyReport: (r, lines) => { order.push('keep'); kept.push(JSON.parse(JSON.stringify([r, lines]))); return { ok: true }; } },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null,
      setProperty: (k, v) => { order.push('key'); store[k] = String(v); }, deleteProperty: k => { delete store[k]; },
      getProperties: () => Object.assign({}, store)
    }) },
    LockService: { getScriptLock: () => ({ waitLock: () => { locks.wait++; }, releaseLock: () => { locks.release++; } }) },
    UrlFetchApp: { fetch: (url, req) => { order.push('push'); fetches.push({ url, req }); return { getResponseCode: () => response.code, getContentText: () => '{}' }; } }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(PARSE, 'utf8'), sandbox, { filename: 'line_parse.js' });
  vm.runInContext(fs.readFileSync(SOURCE, 'utf8'), sandbox, { filename: 'linebot.js' });
  return { sandbox, store, fetches, ledgerCalls, locks, logs, response, triggers, order, kept };
}

function payload(call) { return JSON.parse(call.req.payload); }
function allNodes(node, out) {
  out = out || [];
  if (!node || typeof node !== 'object') return out;
  out.push(node);
  Object.keys(node).forEach(k => { if (Array.isArray(node[k])) node[k].forEach(x => allNodes(x, out)); else allNodes(node[k], out); });
  return out;
}

function run() {
  // Explicit scopes must include the Script service whenever trigger management is present.
  {
    const source = fs.readFileSync(SOURCE, 'utf8');
    const scopes = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).oauthScopes || [];
    if (/\bScriptApp\.(?:getProjectTriggers|deleteTrigger|newTrigger)\s*\(/.test(source)) {
      assert.ok(scopes.includes('https://www.googleapis.com/auth/script.scriptapp'),
        'trigger management requires the script.scriptapp OAuth scope');
    }
  }

  // Scheduled send: owner-only push, key after success, and same-week retry is a no-op.
  {
    const h = load();
    const first = h.sandbox.sendWeeklyCfoReport();
    assert.deepStrictEqual(JSON.parse(JSON.stringify(first)), { sent: true, weekKey: '2026-W41' });
    assert.strictEqual(h.fetches.length, 1);
    assert.strictEqual(h.fetches[0].url, PUSH_URL);
    assert.strictEqual(h.fetches[0].req.headers.Authorization, 'Bearer ' + TOKEN);
    assert.strictEqual(payload(h.fetches[0]).to, OWNER, 'push destination is only the configured owner');
    assert.strictEqual(payload(h.fetches[0]).messages.length, 1, 'one compact card');
    assert.strictEqual(h.store['weekly-cfo:last-sent-week'], '2026-W41');
    const second = h.sandbox.sendWeeklyCfoReport();
    assert.strictEqual(second.sent, false);
    assert.strictEqual(h.fetches.length, 1, 'same scheduled week never sends twice');
    assert.strictEqual(h.ledgerCalls.length, 1, 'week key is checked before report computation');
    assert.strictEqual(h.locks.wait, h.locks.release, 'lock always releases');

    const card = payload(h.fetches[0]).messages[0];
    const nodes = allNodes(card);
    assert.ok(nodes.some(n => n.text && n.text.indexOf('月底推估') >= 0));
    assert.ok(nodes.some(n => n.text && n.text.indexOf('專案支出') >= 0));
    assert.ok(nodes.some(n => n.text && n.text.indexOf('很長但必須換行') >= 0 && n.wrap === true), 'merchant copy wraps');
    assert.ok(nodes.filter(n => n.text === report().copy.conclusion || (n.text && n.text.indexOf('很長但必須換行') >= 0))
      .every(n => n.maxLines === 2), 'dynamic copy has a fixed two-line render budget');
    assert.ok(!nodes.some(n => n.type === 'button'), 'approved card has no buttons or free-text invitation');
    assert.ok(!nodes.some(n => n.text === '定期訂閱變化'), 'no subscription section without events');
  }

  // Subscription events: one fixed line and one 忽略 postback button per event.
  {
    const events = EVENTS, h = load(events);
    h.sandbox.sendWeeklyCfoReportManual();
    const card = payload(h.fetches[0]).messages[0];
    const nodes = allNodes(card);
    assert.ok(nodes.some(n => n.text === '定期訂閱變化'), 'a subscription section');
    const buttons = nodes.filter(n => n.type === 'button');
    assert.strictEqual(buttons.length, 2, 'one button per event');
    buttons.forEach((b, i) => {
      assert.strictEqual(b.action.type, 'postback', 'a postback, never typed text');
      assert.strictEqual(b.action.label, '忽略');
      assert.strictEqual(b.action.data, h.sandbox.lpEncodeSubIgnore(events[i].key));
      assert.ok(b.action.data.length <= 300);
    });
    events.forEach(e => assert.ok(nodes.some(n => n.text === h.sandbox.lpSubscriptionEventText(e) && n.wrap === true), 'the fixed line for ' + e.type));
    assert.ok(nodes.some(n => n.text && n.text.indexOf('可能已取消，或改由未記錄的卡片扣款') >= 0), 'a missed charge admits both readings');
  }

  // Keeping the report for the page (#120): after the push and the key, with the lines of the card.
  {
    const h = load(EVENTS);
    assert.strictEqual(h.sandbox.sendWeeklyCfoReport().sent, true);
    assert.deepStrictEqual(h.order, ['push', 'key', 'keep']);
    const [kept, lines] = h.kept[0], texts = allNodes(payload(h.fetches[0]).messages[0]).map(n => n.text).filter(Boolean);
    [kept.copy.conclusion].concat(kept.copy.explanations, lines).forEach(t => assert.ok(texts.includes(t), 'as on the card: ' + t));
    assert.strictEqual(lines.length, 2);
    assert.deepStrictEqual(h.logs, [], 'nothing of it is logged');

    // Any way of failing to keep still ends as sent, once.
    [L => { L.ledgerKeepWeeklyReport = () => { throw new Error('SECRET ' + report().copy.conclusion); }; }, L => { delete L.ledgerKeepWeeklyReport; },
      L => { L.ledgerKeepWeeklyReport = () => ({ ok: false, reason: 'size' }); }, L => { L.ledgerKeepWeeklyReport = () => undefined; }].forEach(spoil => {
      const x = load(); spoil(x.sandbox.Ledger);
      assert.deepStrictEqual(JSON.parse(JSON.stringify(x.sandbox.sendWeeklyCfoReport())), { sent: true, weekKey: '2026-W41' });
      assert.strictEqual(x.store['weekly-cfo:last-sent-week'], '2026-W41');
      assert.strictEqual(x.sandbox.sendWeeklyCfoReport().sent, false);
      assert.strictEqual(x.fetches.length, 1, 'one push');
      assert.strictEqual(x.locks.wait, x.locks.release);
      assert.deepStrictEqual(x.logs, ['linebot: weekly report was sent but not kept'], 'one fixed text');
    });
    const failed = load(); failed.response.code = 503;
    assert.throws(() => failed.sandbox.sendWeeklyCfoReport());
    assert.deepStrictEqual([failed.kept.length, failed.store['weekly-cfo:last-sent-week']], [0, undefined], 'a failed push keeps nothing');
    const manual = load(); manual.sandbox.sendWeeklyCfoReportManual();
    assert.deepStrictEqual([manual.kept.length, manual.fetches.length], [0, 1], 'the manual sender keeps nothing');
  }

  // Failed push does not advance the key; a later scheduled retry succeeds.
  {
    const h = load();
    h.response.code = 503;
    assert.throws(() => h.sandbox.sendWeeklyCfoReport(), /LINE push HTTP 503/);
    assert.strictEqual(h.store['weekly-cfo:last-sent-week'], undefined);
    h.response.code = 200;
    assert.strictEqual(h.sandbox.sendWeeklyCfoReport().sent, true);
    assert.strictEqual(h.store['weekly-cfo:last-sent-week'], '2026-W41');
    assert.ok(h.logs.every(line => ![TOKEN, OWNER].some(secret => line.indexOf(secret) >= 0)), 'credentials never reach logs');
  }

  // Manual sender bypasses the scheduled key without reading or changing it.
  {
    const h = load();
    h.store['weekly-cfo:last-sent-week'] = '2026-W41';
    const before = h.store['weekly-cfo:last-sent-week'];
    assert.strictEqual(h.sandbox.sendWeeklyCfoReportManual().sent, true);
    assert.strictEqual(h.fetches.length, 1);
    assert.strictEqual(h.store['weekly-cfo:last-sent-week'], before);
  }

  // Installer is explicit and idempotent; every run replaces stale/duplicate handlers canonically.
  {
    const h = load();
    const unrelated = { getHandlerFunction: () => 'otherHandler' };
    h.triggers.push(unrelated);
    assert.strictEqual(h.sandbox.installWeeklyCfoTrigger().count, 1);
    assert.strictEqual(h.triggers.filter(t => t.getHandlerFunction() === 'sendWeeklyCfoReport').length, 1);
    assert.strictEqual(h.triggers[1].cfg.day, 'MONDAY');
    assert.strictEqual(h.triggers[1].cfg.hour, 8);
    assert.strictEqual(h.triggers[1].cfg.tz, 'Asia/Taipei');
    const firstCanonical = h.triggers[1];
    assert.strictEqual(h.sandbox.installWeeklyCfoTrigger().installed, true);
    assert.ok(!h.triggers.includes(firstCanonical),
      'the installer replaces even one existing handler because its schedule is not inspectable');
    const staleSingle = h.triggers.find(t => t.getHandlerFunction() === 'sendWeeklyCfoReport');
    delete staleSingle.cfg.day;
    delete staleSingle.cfg.hour;
    delete staleSingle.cfg.tz;
    assert.strictEqual(h.sandbox.installWeeklyCfoTrigger().count, 1, 'a single stale handler is replaced');
    const repaired = h.triggers.find(t => t.getHandlerFunction() === 'sendWeeklyCfoReport');
    assert.ok(!h.triggers.includes(staleSingle));
    assert.strictEqual(repaired.cfg.day, 'MONDAY');
    assert.strictEqual(repaired.cfg.hour, 8);
    assert.strictEqual(repaired.cfg.tz, 'Asia/Taipei');
    h.triggers.push({ getHandlerFunction: () => 'sendWeeklyCfoReport' });
    assert.strictEqual(h.sandbox.installWeeklyCfoTrigger().count, 1, 'duplicates collapse to exactly one');
    assert.ok(h.triggers.includes(unrelated), 'unrelated trigger remains');
  }
}

if (require.main === module) {
  run();
  console.log('✓ linebot_weekly_cfo');
} else module.exports = { run, load, allNodes, EVENTS };
