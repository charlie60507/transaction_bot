'use strict';
/*
 * The kept home result (#117): the last complete load is kept in Script Properties, and the next
 * opening draws 首頁 from it before getDashboardData has answered.
 *
 *   store   saveHomeSnapshot / readHomeSnapshot_ / doGet against a fake properties store
 *   page    what 首頁 shows from it on the same day, a later day and in a later month, and that
 *           anything unusable opens the page as before
 *   writes  a row posted, edited, added or deleted on the kept result, before the first list lands,
 *           with that list read before or after the write
 *
 * The writes run against the real server functions over a fake sheet. Synthetic rows only; the content
 * is private in use, so every case also checks that nothing was logged.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadPanel, extractFunction } = require('./extract_panel');
const { loadServer, EditableSheet, txnRow, HEADERS, wire } = require('./dashboard_recent_ack');

const SERVER = path.resolve(__dirname, '..', 'sidebar', '程式碼.js');
const DAY = { year: 2026, month: 10, day: 2 };
const NASTY = '</script><b>"咖啡"\'\\ ${x} <?= y ?>';

// ---------------------------------------------------------------- the store
function store(initial) {
  const src = fs.readFileSync(SERVER, 'utf8'), all = Object.assign({}, initial), logs = [];
  const log = (...a) => logs.push(a.map(String).join(' '));
  let seq = 0;
  const props = {
    getProperties: () => Object.assign({}, all),
    getKeys: () => Object.keys(all),
    setProperties(values, deleteOthers) {
      assert.strictEqual(deleteOthers, false, 'the other properties are never cleared');
      if (box.failSave) throw new Error('Service invoked too many times');
      Object.keys(values).forEach(k => { assert.ok(Buffer.byteLength(values[k]) <= 9 * 1024, k + ' fits one property value'); all[k] = values[k]; });
    },
    deleteProperty(k) { delete all[k]; }
  };
  const box = {
    console: { log, error: log, warn: log }, Logger: { log }, CFG: { SPREADSHEET_ID: 'x' },
    PropertiesService: { getScriptProperties() { if (box.failRead) throw new Error('Service unavailable'); return props; } },
    Utilities: { Charset: { UTF_8: 'utf8' }, getUuid: () => 'gen-' + (++seq), base64Encode: (s, cs) => { assert.strictEqual(cs, 'utf8'); return Buffer.from(s, 'utf8').toString('base64'); } },
    HtmlService: { createTemplateFromFile: () => box.template = { evaluate: () => ({ setTitle() { return this; }, addMetaTag() { return this; } }) } },
    nowYMD_: () => DAY, readAskCostsText_: () => ''
  };
  vm.createContext(box);
  vm.runInContext((src.match(/^const (?:HOME_SNAP|KEPT|WEEKLY_KEPT)_.*$/gm) || []).join('\n').replace(/const /g, 'var ') + '\n' +
    ['keepParts_', 'dropParts_', 'readParts_', 'saveHomeSnapshot', 'readHomeSnapshot_', 'readWeeklyReport_', 'doGet'].map(n => extractFunction(src, n)).join('\n'), box);
  return Object.assign(box, { all, logs });
}
function parts(box) { return Object.keys(box.all).filter(k => k.indexOf('homeSnap:') === 0); }
function body(n, fill) { return JSON.stringify({ v: 1, pad: (fill || '字').repeat(n) }); }
const decoded = text => Buffer.from(text, 'base64').toString('utf8');

function testStore() {
  const OTHERS = { GEMINI_API_KEY: 'k', HEADER: 'h', SORT_ORDER: 'ASC' };
  const s = store(OTHERS);
  assert.strictEqual(s.readHomeSnapshot_(), '', 'nothing kept yet');

  const json = JSON.stringify({ v: 1, t: NASTY });
  assert.deepStrictEqual(wire(s.saveHomeSnapshot(json)), { ok: true });
  assert.strictEqual(decoded(s.readHomeSnapshot_()), json, 'Chinese text, quotes and </script> come back as they were');
  assert.ok(/^[A-Za-z0-9+\/=]+$/.test(s.readHomeSnapshot_()), 'what reaches the page holds no character that means anything in HTML or a script');
  s.doGet();
  assert.strictEqual(s.template.homeSnapshot, s.readHomeSnapshot_(), 'doGet hands it to the page');
  assert.strictEqual(s.template.weeklyReport, '', 'the weekly report is a separate text, none kept here');

  // Several parts; then a shorter result, whose surplus parts must go.
  const long = body(8000);
  assert.strictEqual(s.saveHomeSnapshot(long).ok, true);
  assert.ok(parts(s).length > 2, 'a long result takes several parts');
  assert.strictEqual(decoded(s.readHomeSnapshot_()), long);
  s.saveHomeSnapshot(json);
  assert.strictEqual(parts(s).length, 1, 'a shorter one leaves none behind');
  assert.strictEqual(decoded(s.readHomeSnapshot_()), json);

  // A missing part, a part of another save, a damaged part: no result, never an error.
  function damaged(how) { const d = store(OTHERS); d.saveHomeSnapshot(long); how(d.all, d); return d.readHomeSnapshot_(); }
  assert.strictEqual(damaged(a => { delete a['homeSnap:1']; }), '', 'a middle part is missing');
  assert.strictEqual(damaged((a, d) => { delete a[parts(d).pop()]; }), '', 'the last part is missing');
  assert.strictEqual(damaged(a => { a['homeSnap:1'] = a['homeSnap:1'].replace('gen-1', 'gen-9'); }), '', 'parts of two saves');
  assert.strictEqual(damaged(a => { a['homeSnap:0'] = 'junk'; }), '', 'a damaged part');
  const failing = store(OTHERS); failing.failRead = true;
  assert.strictEqual(failing.readHomeSnapshot_(), '', 'an unreadable store');
  assert.doesNotThrow(() => failing.doGet(), 'and the page still opens');

  // Too large, or not this format: refused; too large also drops the older one it replaces.
  assert.deepStrictEqual(wire(s.saveHomeSnapshot(body(100000))), { ok: false, reason: 'size' });
  assert.strictEqual(parts(s).length, 0, 'an outdated result is not kept in its place');
  s.saveHomeSnapshot(json);
  ['', 'x', '{}', '{"v":0}', null].forEach(bad => assert.strictEqual(s.saveHomeSnapshot(bad).ok, false, 'refused: ' + bad));
  assert.strictEqual(decoded(s.readHomeSnapshot_()), json, 'and the good one stays');

  [s, failing].forEach(x => {
    Object.keys(OTHERS).forEach(k => assert.strictEqual(x.all[k], OTHERS[k], k + ' is untouched'));
    assert.deepStrictEqual(x.logs, [], 'nothing is logged');
  });
}

// ---------------------------------------------------------------- the page on a real server
function rows() {
  return [
    HEADERS.slice(),
    txnRow('very-old', new Date('2025-06-10T04:00:00Z'), 'm0', 77, '0007', '很久以前'),   // older than the 13 months of the first load
    txnRow('p-aug', new Date('2026-08-05T04:00:00Z'), 'm1', 30000, '1111', '八月', { 0: true }),
    txnRow('s-25', new Date('2026-09-25T04:30:00Z'), 'm2', 200, '0123', NASTY, { 7: 'https://mail.google.com/mail/#all/m2', 11: 150 }),
    txnRow('s-26', new Date('2026-09-26T09:00:00Z'), 'm3', 300, '3333', '晚餐', { 10: '' }),
    txnRow('o-1', new Date('2026-10-01T05:00:00Z'), 'm4', 400, '4444', '加油'),
    txnRow('o-2', new Date('2026-10-02T01:00:00Z'), 'm5', 90, '4444', '早餐', { 0: true })
  ];
}
const ALL_PENDING = ['very-old', 's-25', 's-26', 'o-1'];

/** A page on `sheet`; nothing is answered yet. answer() runs the oldest call against the server, or
 *  gives it a result taken earlier. */
function open(sheet, snapshot, now) {
  const server = loadServer(sheet), p = loadPanel({ now: now || DAY, snapshot });
  let at = 0;
  server.saveHomeSnapshot = json => { server.kept = json; return { ok: true }; };
  const s = { p, server, sheet };
  s.run = c => server[c.fn](...wire(c.args));
  s.next = () => p.calls[at];
  s.answer = early => {
    const c = p.calls[at++], res = early === undefined ? s.run(c) : early;
    c.success(typeof res === 'string' ? res : wire(res));
    return c;
  };
  s.fail = why => { p.calls[at++].failure(new Error(why || '斷線')); };
  s.drain = () => { while (p.calls.length > at) s.answer(); };
  return s;
}
const b64 = json => Buffer.from(json, 'utf8').toString('base64');
/** The result a complete load of `sheet` keeps, as doGet would inject it. */
function keptOf(sheet) {
  const s = open(sheet);
  s.drain(); s.p.fire(1500); s.drain();
  assert.ok(s.server.kept, 'precondition: a complete load keeps its result');
  return s.server.kept;
}
const count = p => (/class="pend-n num">(\d+)</.exec(p.nodes['dashboard-content'].innerHTML) || [])[1];
const listed = p => [...p.nodes['dashboard-content'].innerHTML.matchAll(/data-row="([^"]+)"/g)].map(m => m[1]).sort();
const sync = p => p.nodes['page-sync'].textContent;

function testOpening() {
  const json = keptOf(new EditableSheet(rows()));
  const s = open(new EditableSheet(rows()), b64(json)), p = s.p;
  assert.deepStrictEqual(p.calls.map(c => c.fn), ['getDashboardData'], 'nothing has been answered');
  assert.strictEqual(sync(p), '顯示上次的資料，更新中…');
  const card = p.nodes['home-card'].innerHTML;
  assert.ok(card.includes('<span class="hc-total num">$490</span>') && card.includes('今天 $90') && card.includes('預估月底 $'), 'the month card is there');
  assert.strictEqual(count(p), '4', 'with the pending count');
  assert.deepStrictEqual(listed(p), ALL_PENDING.slice().sort(), 'and every pending row, the one older than 13 months too');
  assert.ok(p.nodes['dashboard-content'].innerHTML.includes('&lt;/script&gt;') && !p.nodes['dashboard-content'].innerHTML.includes('</script>'), 'merchant text stays text');
  // 最近記過的 needs the list, and row keys and composite ids are not on screen.
  const drawn = () => p.nodes['dashboard-content'].innerHTML.replace(/<button type="button" class="linkbtn" data-recent>.*?<\/button>/, '')
    .replace(/ data-(erec|trow|edit)="[^"]*"/g, '');
  const list = drawn();

  s.answer();                                                   // the recent 13 months
  assert.strictEqual(sync(p), '剛剛更新');
  assert.strictEqual(count(p), '4', 'the count does not drop while the older history is on its way');
  assert.deepStrictEqual(listed(p), ALL_PENDING.slice().sort());
  s.drain();                                                    // the whole history
  assert.strictEqual(count(p), '4');
  assert.strictEqual(p.TXNS.length, 6, 'each row is there once');
  assert.strictEqual(p.nodes['home-card'].innerHTML, card, 'the kept card was the real one, figure for figure');
  assert.ok(drawn() === list, 'and so were the rows');

  // It is saved again only when something changed.
  p.fire(1500);
  const saves = p.sent('saveHomeSnapshot').length;
  s.drain();
  p.render(); p.fire(1500);
  assert.strictEqual(p.sent('saveHomeSnapshot').length, saves, 'an unchanged result is not sent twice');
  p.commitRow('o-1', true); s.drain(); p.fire(1500);
  assert.strictEqual(p.sent('saveHomeSnapshot').length, saves + 1, 'a post is');
  assert.ok(p.last('saveHomeSnapshot').args[0].indexOf('"o-1"') < 0, 'without the row that is no longer pending');
  assert.deepStrictEqual(p.logs, []);
}

function testLaterDays() {
  const json = keptOf(new EditableSheet(rows()));
  // Three days on, still October.
  let p = open(new EditableSheet(rows()), b64(json), { year: 2026, month: 10, day: 5 }).p;
  assert.strictEqual(sync(p), '顯示 10/2 的資料，更新中…');
  let card = p.nodes['home-card'].innerHTML;
  assert.ok(card.includes('$490') && card.includes('到 10/2 為止'), 'the figures carry their date');
  assert.ok(!(card + p.nodes['dashboard-content'].innerHTML).includes('今天'), 'and nothing is called 今天');
  assert.ok(!card.includes('inset 0 0 0 2px'), 'nor ringed as today');
  // The next month: rows only.
  p = open(new EditableSheet(rows()), b64(json), { year: 2026, month: 11, day: 1 }).p;
  card = p.nodes['home-card'].innerHTML;
  assert.ok(card.includes('11 月日常支出') && card.includes('載入中…') && !/\$\d/.test(card), 'no figure of October stands for November');
  assert.strictEqual(sync(p), '顯示 10/2 的資料，更新中…');
  assert.deepStrictEqual(listed(p), ALL_PENDING.slice().sort(), 'its pending rows are shown');
  assert.strictEqual(count(p), '4');
  // Last year's names its year.
  p = open(new EditableSheet(rows()), b64(json), { year: 2027, month: 1, day: 1 }).p;
  assert.strictEqual(sync(p), '顯示 2026/10/2 的資料，更新中…');
}

function testUnusable() {
  const good = JSON.parse(keptOf(new EditableSheet(rows())));
  const with_ = over => b64(JSON.stringify(Object.assign({}, good, over)));
  const cases = {
    none: '', 'not base64': '***', 'not JSON': b64('{'), 'cut short': b64(JSON.stringify(good)).slice(0, 200), 'an older format': with_({ v: 0 }),
    'a future day': with_({ d: '2026-10-03' }), 'a bad figure': with_({ total: '490' }), 'a missing list': with_({ pend: null }),
    'a row without an id': with_({ pend: [[''].concat(good.pend[0].slice(1))] }), 'a short row': with_({ pend: [['x']] }), 'null': b64('null')
  };
  Object.keys(cases).forEach(name => {
    const s = open(new EditableSheet(rows()), cases[name]), p = s.p;
    assert.strictEqual(p.nodes.app.innerHTML, '<div class="loading">載入中…</div>', name + ': today\'s loading state');
    assert.strictEqual(p.TXNS.length, 0, name + ': and no row from it');
    s.drain();
    assert.strictEqual(count(p), '4', name + ': then the page as before');
    assert.deepStrictEqual(p.logs, [], name + ': nothing is logged');
  });
}

// ---------------------------------------------------------------- writes on the kept result
const WRITES = {
  post: { run: p => p.commitRow('s-25', true), check: (t, all) => assert.strictEqual(t('s-25').posted, true) },
  'post the old row': { run: p => p.commitRow('very-old', true), check: t => assert.strictEqual(t('very-old').posted, true) },
  'whole day': { run: p => p.bulkPost(['s-26', 's-25'], ''), check: t => assert.ok(t('s-25').posted && t('s-26').posted) },
  edit: { run: p => { p.applyEdit('s-26', 'cat', '交通'); p.applyEdit('s-26', 'amount', 320); p.applyEdit('s-26', 'merchant', '宵夜'); },
    check: t => assert.deepStrictEqual([t('s-26').cat, t('s-26').amount, t('s-26').merchant, t('s-26').posted], ['交通', 320, '宵夜', false]) },
  delete: { run: p => p.deleteTxnRow('s-25'), check: t => assert.strictEqual(t('s-25'), undefined) },
  'delete the old row': { run: p => p.deleteTxnRow('very-old'), check: t => assert.strictEqual(t('very-old'), undefined) },
  add: { run: p => {
    Object.entries({ 'a-date': '2026-10-02', 'a-time': '', 'a-amt': '85', 'a-type': '支出', 'a-source': '國泰', 'a-mer': '咖啡', 'a-cat': '飲食' })
      .forEach(([id, v]) => { p.nodes[id].value = v; });
    p.submitAdd();
  }, check: (t, all) => assert.strictEqual(all.filter(x => x.merchant === '咖啡').length, 1) },
  'delete and take back': { run: p => { p.deleteTxnRow('s-25'); }, undo: true, check: t => assert.strictEqual(t('s-25').posted, false) },
  'post and take back': { run: p => p.commitRow('s-25', true), undo: true, check: t => assert.strictEqual(t('s-25').posted, false) },
  'whole day and take back': { run: p => p.bulkPost(['s-26', 's-25'], ''), undo: true, check: t => assert.ok(!t('s-25').posted && !t('s-26').posted) },
  // Not 復原, but the same: a field changed and then changed back by hand.
  'edit and change back': {
    run: p => { p.applyEdit('s-26', 'cat', '交通'); p.applyEdit('s-26', 'amount', 320); p.applyEdit('s-26', 'merchant', '宵夜'); },
    undo: p => { p.applyEdit('s-26', 'cat', '飲食'); p.applyEdit('s-26', 'amount', 300); p.applyEdit('s-26', 'merchant', '晚餐'); },
    check: (t, all, read) => assert.deepStrictEqual(AMOUNTS(t('s-26'), read).concat(t('s-26').cat, t('s-26').merchant), AMOUNTS({ amount: 300, charged: 300, mine: null }, read).concat('飲食', '晚餐')) },
  'split amount and change back': { run: p => p.applyEdit('s-25', 'amount', 180), undo: p => p.applyEdit('s-25', 'amount', 150),
    check: (t, all, read) => assert.deepStrictEqual(AMOUNTS(t('s-25'), read), AMOUNTS(SPLIT, read)) },
  'split and change back': { run: p => p.applySplit('s-25', ''), undo: p => p.applySplit('s-25', '150'),
    check: (t, all, read) => assert.deepStrictEqual(AMOUNTS(t('s-25'), read), AMOUNTS(SPLIT, read)) },
  'type and change back': { run: p => p.applyEdit('s-25', 'type', '轉帳'), undo: p => p.applyEdit('s-25', 'type', '支出'),
    check: (t, all, read) => { assert.strictEqual(t('s-25').type, '支出'); if (read === 'between') assert.deepStrictEqual(AMOUNTS(t('s-25'), read), AMOUNTS(SPLIT, read)); } }
};
const SPLIT = { amount: 150, charged: 200, mine: 150 };
/** An edit shows its own field at once; the amounts that hang on it follow with the next list, so they
 *  are compared only where the list from between is put under the edit. */
const AMOUNTS = (t, read) => (read === 'between' ? [t.amount, t.charged, t.mine] : [t.amount]);
const takeBack = (p, w) => (w.undo === true ? p.nodes.undoBtn.onclick() : w.undo(p));
const FIELDS = ['rowId', 'type', 'amount', 'mine', 'cat', 'merchant', 'posted'];
const view = list => wire(list).map(t => FIELDS.map(f => String(t[f] == null ? '' : t[f])).join('|')).sort();

/** first read before / after the write reached the sheet, and landing before / after its answer. A write
 *  that is taken back also has the read between the two: it holds a value the page no longer shows. */
function testWrites() {
  const json = keptOf(new EditableSheet(rows()));
  Object.keys(WRITES).forEach(name => ['stale', 'fresh'].concat(WRITES[name].undo ? 'between' : []).forEach(read => ['first', 'last'].forEach(lands => {
    const label = [name, read + ' list', 'landing ' + lands].join(' / ');
    const s = open(new EditableSheet(rows()), b64(json)), p = s.p, w = WRITES[name];
    const load = p.calls[0]; let early = s.run(load);              // read before anything is written
    w.run(p);
    const seen = when => {
      const by = {}; p.TXNS.forEach(t => { if (!p.isRowDeleting(t)) by[t.rowId || t.id] = t; });
      try { w.check(id => by[id], p.TXNS, read); } catch (e) { e.message = label + ', ' + when + ': ' + e.message; throw e; }
    };
    if (!w.undo) seen('at the tap');
    const pendingAfter = p.pendingTxns().filter(t => !p.isRowDeleting(t)).length;
    // Run the writes. Each answer can release the next write.
    let i;
    const answerWrites = () => {                                  // every write out, and those they release; reads stay out
      for (i = 1; i < p.calls.length; i++) { const c = p.calls[i]; if (c.done || /^get/.test(c.fn)) continue; c.done = true; c.success(wire(s.run(c))); }
    };
    const answerLoad = () => load.success(read === 'fresh' ? s.run(load) : early);
    if (read === 'between') {
      // Lands before / after the write that takes it back has reached the sheet.
      answerWrites();
      early = s.run(load);
      takeBack(p, w);
      seen('when it was taken back');
      if (lands === 'last') answerWrites();
      answerLoad();
      seen('when the list from between landed');
      answerWrites();
    } else if (lands === 'first') {
      // The sheet has the write (or not yet, for a stale list) but its answer is still on the way.
      if (read === 'fresh') { const c = p.calls[1], real = c.success, res = wire(s.run(c)); c.done = true; answerLoad(); real(res); }
      else answerLoad();
      if (!w.undo) seen('when the list landed first');
      if (w.undo) takeBack(p, w);
      answerWrites();
    } else {
      answerWrites();
      if (w.undo) takeBack(p, w);
      answerWrites();
      if (!w.undo) seen('while only the kept result is there');
      answerLoad();
    }
    seen('after the first list');
    if (!w.undo) assert.strictEqual(p.pendingTxns().filter(t => !p.isRowDeleting(t)).length, pendingAfter, label + ': the pending count neither drops nor returns');
    for (i = 1; i < p.calls.length; i++) { const c = p.calls[i]; if (c.done) continue; const r = s.run(c); c.success(typeof r === 'string' ? r : wire(r)); }
    seen('after the history');
    assert.strictEqual(p.INFLIGHT, 0, label);
    assert.ok(p.HISTORY.complete, label);
    assert.deepStrictEqual(view(p.TXNS), view(s.server.getAllTxns()), label + ': the page ends as the sheet');
    assert.deepStrictEqual(p.logs, [], label);
  })));
}

/** The same for a row from before the loaded months: the history is read between the post and its 復原. */
function testHistoryBetween() {
  const json = keptOf(new EditableSheet(rows()));
  const s = open(new EditableSheet(rows()), b64(json)), p = s.p;
  p.calls[0].success(s.run(p.calls[0]));
  const history = p.last('getTxnsBefore');
  p.commitRow('very-old', true);
  const post = p.last('updateTxns'); post.success(wire(s.run(post)));
  const early = s.run(history);
  assert.ok(JSON.parse(early).older.some(t => t.rowId === 'very-old' && t.posted), 'precondition: the history was read with the post');
  p.nodes.undoBtn.onclick();
  history.success(early);
  assert.strictEqual(p.textTxn('very-old').posted, false, 'the history does not bring the post back');
  assert.strictEqual(count(p), '4');
  const back = p.last('updateTxns'); assert.notStrictEqual(back, post); back.success(wire(s.run(back)));
  const read = p.last('getRecentTxns'); read.success(s.run(read));
  assert.deepStrictEqual(view(p.TXNS), view(s.server.getAllTxns()), 'the page ends as the sheet');
}

/** 復原 fails while the list from between is on its way: the row shows what the sheet holds. */
function testFailedTakeBack() {
  const json = keptOf(new EditableSheet(rows()));
  ['before', 'after'].forEach(when => {
    const s = open(new EditableSheet(rows()), b64(json)), p = s.p, load = p.calls[0];
    p.commitRow('s-25', true);
    p.calls[1].success(wire(s.run(p.calls[1])));
    const early = s.run(load);
    p.nodes.undoBtn.onclick();
    if (when === 'before') load.success(early);
    p.last('updateTxns').failure(new Error('斷線'));
    if (when === 'after') load.success(early);
    assert.strictEqual(p.textTxn('s-25').posted, true, 'list landing ' + when + ' the failure');
  });
}

/** A write whose answer was lost: it failed for the page, so the list decides. */
function testLostAnswer() {
  const json = keptOf(new EditableSheet(rows()));
  const s = open(new EditableSheet(rows()), b64(json)), p = s.p, load = p.calls[0];
  p.commitRow('s-25', true);
  s.run(p.calls[1]);
  p.calls[1].failure(new Error('斷線'));
  load.success(s.run(load));
  assert.strictEqual(p.textTxn('s-25').posted, true);
}

/** A write on the kept result that fails goes back, and the list agrees. */
function testFailedWrite() {
  const json = keptOf(new EditableSheet(rows()));
  const s = open(new EditableSheet(rows()), b64(json)), p = s.p, load = p.calls[0];
  p.commitRow('s-25', true);
  p.calls[1].failure(new Error('斷線'));
  assert.strictEqual(count(p), '4', 'the row is pending again');
  load.success(s.run(load));
  assert.strictEqual(count(p), '4');
  assert.strictEqual(p.textTxn('s-25').posted, false);
}

/** Saving fails, or a figure is still out: the page goes on, silently, and tries again later. */
function testSaveFailure() {
  const s = open(new EditableSheet(rows())), p = s.p;
  p.fire(1500);
  assert.strictEqual(p.sent('saveHomeSnapshot').length, 0, 'nothing is kept before the whole history is in');
  s.answer();
  p.fire(1500);
  assert.strictEqual(p.sent('saveHomeSnapshot').length, 0, 'nor from a partial one');
  s.drain();
  p.commitRow('o-1', true); p.fire(1500);
  assert.strictEqual(p.sent('saveHomeSnapshot').length, 0, 'nor while a write is out');
  s.drain(); p.fire(1500);
  assert.strictEqual(p.sent('saveHomeSnapshot').length, 1);
  p.last('saveHomeSnapshot').failure(new Error('quota'));
  assert.ok(!p.nodes.toast.classes.has('show') && count(p) === '3', 'a failed save changes nothing on screen');
  p.applyEdit('s-26', 'cat', '交通');
  const w = p.last('updateTxns'); w.success(wire(s.run(w)));
  const r = p.last('getRecentTxns'); r.success(s.run(r));
  p.fire(1500);
  assert.strictEqual(p.sent('saveHomeSnapshot').length, 2, 'and the next change tries again');
  const real = p.google; p.google = undefined;
  p.LAST_SNAP = null; p.SNAP_BUSY = false;
  assert.doesNotThrow(() => p.saveSnapshot(), 'whatever goes wrong in it');
  p.google = real;
  assert.deepStrictEqual(p.logs, [], 'and nothing is logged');
}

/** Hundreds of pending rows still fit. */
function testCapacity() {
  const many = rows();
  for (let i = 0; i < 300; i++) many.push(txnRow('0f8fad5b-d9cb-469f-a165-70867728' + (1000 + i), new Date(Date.UTC(2026, 9, 2, 2, i % 60)), 'msg' + i, 100 + i, '4444', '某某連鎖便利商店', {}));
  const json = keptOf(new EditableSheet(many)), s = store({});
  assert.deepStrictEqual(wire(s.saveHomeSnapshot(json)), { ok: true }, '304 pending rows are kept');
  assert.strictEqual(open(new EditableSheet(many), s.readHomeSnapshot_()).p.pendingTxns().length, 304);
}

const CASES = { testStore, testOpening, testLaterDays, testUnusable, testWrites, testHistoryBetween, testFailedTakeBack, testLostAnswer, testFailedWrite, testSaveFailure, testCapacity };
function run() { Object.keys(CASES).forEach(n => CASES[n]()); }

if (require.main === module) {
  run();
  console.log('✓ dashboard_home_snapshot');
} else {
  module.exports = { run, CASES };
}
