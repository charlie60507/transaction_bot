'use strict';
/*
 * Category icons: every category name renders an icon from the fixed in-code map (IC +
 * CATEGORY_ICON) in a tile of its own fixed colour (CATEGORY_COLOR, with a stable fallback for later
 * categories): on every transaction row, in the 類別 list, in the editor, and in the category grid
 * that replaces the picker dialog (#117). A tap in the grid of the editor saves at once through
 * applyEdit; in the add form it fills the hidden #a-cat.
 *
 * NOT evidence of the live look or of the save round trip: that needs the deployed dashboard.
 */
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const { extractInlineScript, extractFunction, loadPanel, PANEL } = require('./extract_panel');

const HTML = fs.readFileSync(PANEL, 'utf8');
const SCRIPT = extractInlineScript(HTML);

/** `var NAME = { ... };` from the panel script, as source. */
function extractVar(name) {
  const m = new RegExp('var ' + name + ' = \\{[\\s\\S]*?\\n?\\s*\\};').exec(SCRIPT);
  if (!m) throw new Error('var ' + name + ' not found in ToolPanel.html');
  return m[0];
}

/** `var NAME = [ ... ];` from the panel script, as source. */
function extractList(name) {
  const m = new RegExp('var ' + name + ' = \\[[^\\]]*\\];').exec(SCRIPT);
  if (!m) throw new Error('var ' + name + ' not found in ToolPanel.html');
  return m[0];
}

/** Loads the named functions plus the icon and colour maps into one sandbox. */
function load(names, extras) {
  const sandbox = Object.assign({ console: console }, extras || {});
  vm.createContext(sandbox);
  const src = [extractVar('IC'), extractVar('CATEGORY_ICON'), extractVar('CATEGORY_COLOR'), extractList('CATEGORY_COLOR_FALLBACK')]
    .concat(names.map(n => extractFunction(SCRIPT, n))).join('\n')
    + '\nthis.IC = IC; this.CATEGORY_ICON = CATEGORY_ICON; this.CATEGORY_COLOR = CATEGORY_COLOR;';
  vm.runInContext(src, sandbox);
  return sandbox;
}

// The live META!D list (2026-10-09) plus 未分類.
const LIVE = ['飲食', '交通', '超市', '個人', '娛樂', '購物', '家居', '醫療', '旅遊', '投資', '其他',
  '汽車', '重機', '房屋', '結婚', '禮金'];
const PANEL_FNS = ['esc', 'fmt', 'catIcon', 'catTile'];

function run() {
  // ---- the map
  const base = load(PANEL_FNS);
  LIVE.concat(['未分類']).forEach(name => {
    const key = base.CATEGORY_ICON[name];
    assert.ok(key, name + ' is mapped');
    assert.ok(Object.prototype.hasOwnProperty.call(base.IC, key), name + ' maps to an existing IC entry (' + key + ')');
    assert.ok(base.catIcon(name).indexOf(base.IC[key]) >= 0, name + ' renders its own icon');
  });
  ['新類別', 'constructor', '__proto__', ''].forEach(name => {
    assert.ok(base.catIcon(name).indexOf(base.IC.q) >= 0, JSON.stringify(name) + ' falls back to the q icon');
  });
  const svg = base.catIcon('飲食');
  assert.ok(/^<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">/.test(svg),
    'icons use the 24x24 stroked line style and are hidden from assistive tech');

  // ---- tiles
  const tinted = base.catTile('飲食', '#5f9aa0', 22);
  assert.ok(/^<span class="ctile s22" aria-hidden="true" style="color:#5f9aa0;background:#5f9aa02e">/.test(tinted), 'tinted tile: colour icon on colour + 2e');
  const neutral = base.catTile('飲食', null, 34);
  assert.ok(/^<span class="ctile s34 neutral" aria-hidden="true">/.test(neutral), 'neutral tile has no inline colour');
  assert.ok(!/tabindex|<button|<a /.test(tinted + neutral), 'tiles are not focusable');
  assert.ok(base.catTile('<b>', null, 30).indexOf('<b>') < 0, 'a category name never reaches the tile markup');

  // ---- colours (#80): the Issue's 17 values, 房屋 as #117 changed it, a stable fallback
  const colors = load(PANEL_FNS.concat(['catColor']));
  const ISSUE = { 飲食: '#d08a63', 交通: '#5fa3b5', 超市: '#78ad7f', 購物: '#b98cc4', 娛樂: '#c9b06a', 個人: '#8296c4',
    家居: '#c27a8c', 醫療: '#6fbfa3', 禮金: '#d6a0b0', 其他: '#8f9a6a', 未分類: '#6b7080', 房屋: '#9a80e0', 汽車: '#c4a66a',
    旅遊: '#5fa3a0', 投資: '#9fb0c8', 重機: '#b5a07a', 結婚: '#c99ab0' };
  Object.keys(ISSUE).forEach(name => assert.strictEqual(colors.catColor(name), ISSUE[name], name + ' has the Issue\'s colour'));
  assert.strictEqual(Object.keys(colors.CATEGORY_COLOR).length, 17, 'exactly the 17 colours of the Issue');
  ['寵物', '新類別', 'constructor', ''].forEach(name => {
    const c = colors.catColor(name);
    assert.ok(/^#[0-9a-f]{6}$/.test(c), JSON.stringify(name) + ' falls back to a 6-digit hex (catTile appends 2e)');
    assert.strictEqual(colors.catColor(name), c, JSON.stringify(name) + ' always gets the same fallback colour');
  });

  // ---- a transaction row: a 42px tile in the category's own colour
  const page = loadPanel({ now: { year: 2026, month: 10, day: 9 } });
  page.FIRST_LOAD.state = 'done';
  page.CATEGORY_LIST = LIVE.slice();
  const txn = over => Object.assign({ id: 'msg-1|1|120|1234|0', rowId: 'uuid-1', y: 2026, m: 10, d: 1, hm: '', type: '支出', amount: 120,
    charged: 120, mine: null, cat: '交通', merchant: '星巴克', bank: '富邦', last4: '1234', link: '', posted: false }, over);
  assert.ok(page.rowItem(txn(), {}).indexOf('<span class="ctile s42" aria-hidden="true" style="color:#5fa3b5;background:#5fa3b52e">' + page.catIcon('交通')) >= 0,
    'a row leads with a 42px tile in the category colour');
  const none = page.rowItem(txn({ cat: '' }), { post: true });
  assert.ok(none.indexOf(page.catIcon('未分類')) >= 0 && none.indexOf('<b>選類別</b>') >= 0, 'an uncategorised row says 選類別');
  assert.ok(/data-erec=/.test(none), 'and can still be posted');

  // ---- the category grid: nine plus 更多, then every category
  function cells(html, where) {
    return (html.match(new RegExp('<button type="button" data-cat-' + where + '="[^>]*>', 'g')) || [])
      .map(b => ({ value: /data-cat-[a-z]+="([^"]*)"/.exec(b)[1], on: /aria-pressed="true"/.test(b), disabled: / disabled>/.test(b) }));
  }
  let grid = cells(page.editRow(txn()), 'edit');
  assert.deepStrictEqual(grid.map(c => c.value), LIVE.slice(0, 9), 'the editor offers the first nine categories, in the owner\'s order');
  assert.deepStrictEqual(grid.filter(c => c.on).map(c => c.value), ['交通'], 'only the current one is pressed');
  assert.ok(/data-cats="edit" aria-expanded="false"/.test(page.editRow(txn())), 'and 更多');
  grid = cells(page.editRow(txn({ cat: '結婚' })), 'edit');
  assert.deepStrictEqual(grid.map(c => c.value), LIVE.slice(0, 8).concat('結婚'), 'a current category further down takes the ninth place');
  page.CATS_OPEN.edit = true;
  assert.deepStrictEqual(cells(page.editRow(txn()), 'edit').map(c => c.value), LIVE, '更多 shows them all');
  page.CATS_OPEN.edit = false;
  assert.ok(page.editRow(txn()).indexOf('<span class="ctile s36" aria-hidden="true" style="color:#d08a63;background:#d08a632e">') >= 0, 'cells hold 36px tiles in the category colour');
  assert.deepStrictEqual(cells(page.editRow(txn({ cat: '' })), 'edit').filter(c => c.on), [], 'nothing is pressed for 未分類');
  page.CATEGORY_LIST = ['飲食', '交通'];
  assert.ok(!/data-cats=/.test(page.editRow(txn())), 'a short list needs no 更多');
  page.TXNS = [txn()];
  const rowKey = page.ensureTextRowKey(page.TXNS[0]);
  page.ROW_DELETE_INTENTS[rowKey] = { sent: true };
  assert.ok(cells(page.editRow(page.TXNS[0]), 'edit').every(c => c.disabled), 'a deleting row renders the grid disabled');
  delete page.ROW_DELETE_INTENTS[rowKey];

  // ---- a tap saves at once; the current category again clears it
  const cell = value => ({ getAttribute: k => (k === 'data-trow' ? rowKey : value) });
  function tapEdit(value) {
    const c = cell(value);
    page.fakes['[data-cat-edit]'] = [c];
    page.attach();
    c.onclick();
  }
  tapEdit('飲食');
  assert.strictEqual(page.TXNS[0].cat, '飲食', 'a tap changes the row at once');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(page.last('updateTxns').args[0])), [{ id: 'uuid-1', patch: { cat: '飲食' } }], 'and sends that one field');
  page.last('updateTxns').success({ ok: true, results: [{ id: 'uuid-1', ok: true }] });
  tapEdit('飲食');
  assert.strictEqual(page.TXNS[0].cat, '未分類', 'the current category again clears it');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(page.last('updateTxns').args[0])), [{ id: 'uuid-1', patch: { cat: '' } }], 'which writes a blank cell');

  // ---- Settings: neutral 30px tile between the handle and the name, not focusable
  const list = { innerHTML: '' };
  const st = load(PANEL_FNS.concat(['settingsCategories', 'renderSettingsCategories']), {
    CATEGORY_LIST: ['飲食', '新類別'], CATEGORY_SHOWN: null, CATEGORY_SAVE_PENDING: false,
    document: { getElementById: id => id === 'settings-category-list' ? list : null }
  });
  st.renderSettingsCategories();
  const srows = list.innerHTML.match(/<li class="settings-row">[\s\S]*?<\/li>/g);
  assert.strictEqual(srows.length, 2, 'one row per category');
  srows.forEach((r, i) => {
    assert.ok(/<\/button><span class="ctile s30 neutral" aria-hidden="true"><svg[\s\S]*?<\/svg><\/span><span class="settings-name">/.test(r),
      'Settings row ' + i + ': tile sits between the handle and the name');
  });
  assert.ok(srows[1].indexOf(st.IC.q) >= 0, 'an unmapped Settings category shows the q icon');

  // ---- markup contract
  assert.ok(/<input type="hidden" id="a-cat" value="">/.test(HTML), '#a-cat is the hidden value holder submitAdd() reads');
  assert.ok(!/<select id="a-cat"/.test(HTML), 'the add-dialog 類別 <select> is gone');
  assert.ok(!/catPickOverlay|catpick/.test(HTML), 'the picker dialog is gone');
}

if (require.main === module) {
  run();
  console.log('✓ dashboard_category_icons');
} else {
  module.exports = { run };
}
