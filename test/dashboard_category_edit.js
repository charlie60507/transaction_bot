'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadPanel, extractInlineScript, extractFunction, PANEL } = require('./extract_panel');

const SERVER = path.resolve(__dirname, '..', 'sidebar', '程式碼.js');

function loadServerFns(names, extras) {
  const src = fs.readFileSync(SERVER, 'utf8');
  const sandbox = Object.assign({ console: console }, extras || {});
  vm.createContext(sandbox);
  vm.runInContext(names.map(n => extractFunction(src, n)).join('\n'), sandbox);
  return sandbox;
}

function serverFixture(type, mineValue) {
  const writes = [];
  const reads = [];
  let headerEnsures = 0;
  let flushes = 0;
  const CFG = {
    DATA_SHEET: 'Transactions', TZ: 'Asia/Taipei', HDR_MINE: '我的消費',
    IDX_POSTED: 0, IDX_BANK: 1, IDX_DATE: 2, IDX_LAST4: 3, IDX_AMOUNT: 4,
    IDX_MERCHANT: 5, IDX_CATEGORY_AUTO: 6, IDX_LINK: 7, IDX_MESSAGEID: 8,
    IDX_INOUT: 9, IDX_CATEGORY_MANUAL: 10
  };
  const row = new Array(13).fill('');
  row[CFG.IDX_POSTED] = false;
  row[CFG.IDX_BANK] = '國泰';
  row[CFG.IDX_DATE] = new Date('2026-09-13T12:00:00Z');
  row[CFG.IDX_LAST4] = '1234';
  row[CFG.IDX_AMOUNT] = 120;
  row[CFG.IDX_MERCHANT] = '轉帳';
  row[CFG.IDX_MESSAGEID] = 'msg';
  row[CFG.IDX_INOUT] = type;
  row[CFG.IDX_CATEGORY_MANUAL] = '轉帳';
  row[12] = mineValue;
  const sheet = {
    getLastRow: () => 2,
    getLastColumn: () => 13,
    getRange: function (row, col) {
      return {
        getValues: function () {
          reads.push([row, col, 'values']);
          return [serverRow.slice()];
        },
        getValue: function () {
          reads.push([row, col]);
          return serverRow[col - 1];
        },
        setValue: value => { writes.push([row, col, value]); serverRow[col - 1] = value; }
      };
    }
  };
  const serverRow = row;
  const sandbox = loadServerFns(['getRowIdColIndex_', 'ensureRowIdColIndex_', 'txnKey_', 'rowMine_', 'getAllTxns', 'txnsFromRows_', 'txnFromRow_', 'nextOccurrence_', 'rowYmdt_', 'ymdtFormatter_', 'tzOffsetAt_', 'rowIdColIndexIn_', 'hmFromHms_', 'isAmountCorrectionType_', 'updateTxn', 'writeTxnPatch_', 'updateTxns'], {
    CFG: CFG,
    getSpreadsheet_: () => ({ getSheetByName: () => sheet }),
    asTxnKey_: key => String(key),
    findRowByKey_: () => 2,
    getMineColIndex_: () => 12,
    ensureMineColIndex_: () => { headerEnsures++; return 12; },
    rowHM_: () => '12:00',
    rowCategory_: value => String(value[CFG.IDX_CATEGORY_MANUAL] || ''),
    LockService: { getScriptLock: () => ({ waitLock: function () {}, releaseLock: function () {} }) },
    // Honours the date (Taipei is UTC+8 throughout the fixture's range). It used to return one
    // fixed string whatever the date, which cannot stand in for formatDate once the server derives
    // the CFG.TZ offset from two calls at different instants (#62).
    Utilities: { formatDate: (date, tz, pattern) => {
      const u = new Date(date.getTime() + 8 * 3600000);
      const two = n => String(n).padStart(2, '0');
      const tokens = { yyyy: String(u.getUTCFullYear()), M: String(u.getUTCMonth() + 1), d: String(u.getUTCDate()),
        HH: two(u.getUTCHours()), mm: two(u.getUTCMinutes()), ss: two(u.getUTCSeconds()) };
      return pattern.replace(/yyyy|HH|mm|ss|M|d/g, t => tokens[t]);
    } },
    SpreadsheetApp: { flush: () => { flushes++; } }
  });
  return {
    update: (patch, wantTxns) => sandbox.updateTxn('row-key', patch, wantTxns),
    all: () => sandbox.getAllTxns(),
    writes: writes,
    reads: reads,
    headerEnsures: () => headerEnsures,
    flushes: () => flushes
  };
}

function sample(overrides) {
  return Object.assign({
    id: 'msg|date|120|1234|0', bank: '富邦', last4: '1234', hm: '12:00',
    merchant: '星巴克', amount: 120, charged: 120, mine: null,
    type: '支出', cat: '飲食', posted: true, link: ''
  }, overrides);
}

function run() {
  const src = fs.readFileSync(PANEL, 'utf8');
  assert.ok(/data-ef="amount"/.test(src), 'expense amount has an editor control');
  assert.ok(/field==='amount'[\s\S]*?金額需大於 0/.test(src), 'client validates amount');
  // The old form of this check — does the string getAllTxns() appear anywhere in the file —
  // kept passing off boot()'s call after the edit path stopped making one, so it asserted
  // nothing about editing. The contract is now (#98): applyEdit enqueues one patch item on the
  // page-wide queue, which sends it through updateTxns (coalesced with whatever else is waiting);
  // the write carries no list back, and settle() books the one post-drain getRecentTxns read.
  const applyEditSrc = extractFunction(extractInlineScript(src), 'applyEdit');
  assert.ok(/enqueueRowWrite\(\{\s*kind:'patch',\s*rowKey:rowKey,\s*patch:patch,/.test(applyEditSrc),
    'an edit enqueues its patch on the page-wide write queue');
  assert.ok(/onOk:function\(\)\{\s*settle\(seq,\s*true\);\s*\}/.test(applyEditSrc),
    'a successful edit books the post-drain refresh');
  assert.ok(!/getAllTxns|google\.script\.run/.test(applyEditSrc),
    'the edit path makes no call of its own and no separate fetch');

  const server = fs.readFileSync(SERVER, 'utf8');

  const fns = loadPanel();
  fns.CATEGORY_LIST = ['飲食', '交通'];
  const html = fns.editRow(sample({ _textKey: 'row-1' }));
  assert.ok(html.includes('data-ef="amount" data-id="msg|date|120|1234|0" data-trow="row-1" value="120"'), 'the amount field carries the current value and both row identities');
  assert.ok(html.includes('data-amt="row-1"') && html.includes('data-del="msg|date|120|1234|0" data-trow="row-1"'),
    'the split and delete controls carry the logical row identity');
  assert.ok(html.includes('data-emer="msg|date|120|1234|0" data-trow="row-1" value="星巴克"'), 'the merchant is edited in place');
  assert.ok(html.includes('data-etype="支出" data-trow="row-1" aria-pressed="true"') && html.includes('data-cat-edit="飲食" data-trow="row-1" aria-pressed="true"'),
    '收支別 and the category show the current choice');
  // The main button only finishes a row that is already posted; posting is offered on a pending one.
  assert.ok(html.includes('>完成</button>') && html.includes('>放回待記帳</button>') && !html.includes('完成並記帳'), 'a posted row: 完成 and 放回待記帳');
  const pending = fns.editRow(sample({ posted: false }));
  assert.ok(pending.includes('>完成並記帳</button>') && !pending.includes('放回待記帳'), 'a pending row: 完成並記帳');

  const incomeHtml = fns.editRow(sample({ type: '收入' }));
  assert.ok(!incomeHtml.includes('data-ef="amount"') && incomeHtml.includes('+$120'), 'an income amount is shown, not editable');
  const transferHtml = fns.editRow(sample({ type: '轉帳', _textKey: 'row-1' }));
  assert.ok(transferHtml.includes('data-ef="amount"') && transferHtml.includes('value="120"'), 'a transfer keeps the amount correction');
  assert.ok(!transferHtml.includes('data-amt='), 'and does not expose the expense split control');
  fns.openSplit = 'row-1';
  assert.ok(fns.editRow(sample({ _textKey: 'row-1' })).includes('class="split"'), 'the split box opens for an expense');
  assert.ok(!fns.editRow(sample({ type: '轉帳', _textKey: 'row-1' })).includes('class="split"'), 'a transfer cannot render a stale split box');
  fns.openSplit = null;

  const transferServer = serverFixture('轉帳', 45);
  const mappedTransfer = transferServer.all()[0];
  assert.strictEqual(mappedTransfer.amount, 120, 'transfer mapping uses raw 金額_NTD even when 我的消費 is populated');
  assert.strictEqual(mappedTransfer.charged, 120, 'transfer retains the raw charged amount');
  assert.strictEqual(mappedTransfer.mine, null, 'transfer mapping exposes no split state');
  assert.ok(!Object.prototype.hasOwnProperty.call(mappedTransfer, 'tag'), 'getAllTxns emits no tag field');
  assert.deepStrictEqual([mappedTransfer.y, mappedTransfer.m, mappedTransfer.d, mappedTransfer.hm], [2026, 9, 13, '20:00'],
    'the row is dated in CFG.TZ (12:00 UTC is 20:00 in Taipei)');

  const transferResult = transferServer.update({ amount: 150 }, true);
  assert.deepStrictEqual(transferServer.writes, [[2, 5, 150]], 'transfer correction writes only 金額_NTD');
  assert.ok(!transferServer.reads.some(read => read[1] === 13), 'transfer correction does not inspect 我的消費');
  assert.strictEqual(transferServer.headerEnsures(), 0, 'transfer correction does not create 我的消費');
  assert.strictEqual(transferServer.flushes(), 1, 'authoritative transfer response flushes the write first');
  assert.strictEqual(transferResult.txns[0].amount, 150, 'authoritative response carries the corrected raw amount');
  assert.notStrictEqual(transferResult.txns[0].id, mappedTransfer.id, 'authoritative response carries the new amount-bearing row identity');

  const transferMine = serverFixture('轉帳', 45);
  assert.throws(() => transferMine.update({ mine: 20 }), /轉帳交易不能設定我的消費/,
    'transfer mine patches are rejected');
  assert.strictEqual(transferMine.headerEnsures(), 0, 'rejected transfer mine patch cannot create the header');
  assert.deepStrictEqual(transferMine.writes, [], 'rejected transfer mine patch writes nothing');

  const incomeServer = serverFixture('收入', '');
  assert.throws(() => incomeServer.update({ amount: 20 }), /只有支出或轉帳交易可以修正金額/,
    'income amount patches remain rejected');
  [0, -1, 'bad', Infinity].forEach(value => {
    assert.throws(() => serverFixture('轉帳', '').update({ amount: value }), /金額需大於 0/,
      'transfer rejects invalid amount ' + String(value));
  });

  const unsplitExpense = serverFixture('支出', '');
  unsplitExpense.update({ amount: 130 });
  assert.deepStrictEqual(unsplitExpense.writes, [[2, 5, 130]], 'unsplit expense still writes 金額_NTD');
  const splitExpense = serverFixture('支出', 50);
  splitExpense.update({ amount: 60 });
  assert.deepStrictEqual(splitExpense.writes, [[2, 13, 60]], 'split expense still writes 我的消費');

  // A category opens its transactions as a list, each of which opens the one editor.
  const t = sample({ id: 'a1', rowId: 'a1', y: 2026, m: 11, d: 3 });
  fns.TXNS = [t, sample({ id: 'b1', rowId: 'b1', y: 2026, m: 11, d: 4, cat: '交通' })];
  Object.assign(fns.FIRST_LOAD, { state: 'done' });
  fns.openRowList(() => { fns.openList = { kind: 'cat', name: '飲食', key: 'month' }; });
  const list = fns.nodes['sheet-list'].innerHTML;
  assert.ok(list.includes('data-edit="' + t._textKey + '"') && (list.match(/data-edit=/g) || []).length === 1, 'the category lists its own transactions only');
  assert.ok(!list.includes('data-erow='), 'and mounts no editor');
  fns.openEditor(t._textKey);
  assert.ok(fns.nodes['sheet-edit'].innerHTML.includes('data-erow="a1"'), 'a tapped transaction opens the editor');
  assert.ok(/function isAmountCorrectionType_[\s\S]*?\['支出', '轉帳'\]/.test(server),
    'server amount eligibility uses the same explicit allowlist');
}

if (require.main === module) {
  run();
  console.log('✓ dashboard_category_edit');
} else {
  module.exports = { run };
}
