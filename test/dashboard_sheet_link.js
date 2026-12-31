'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadFns, extractFunction, extractInlineScript, PANEL } = require('./extract_panel');

const SERVER = path.resolve(__dirname, '..', 'sidebar', '程式碼.js');

function run() {
  const href = 'https://docs.google.com/spreadsheets/d/MOCK_SHEET_ID/edit';
  const fns = loadFns(['esc', 'sheetLink'], { SHEET_URL: href });
  const link = fns.sheetLink();

  const re = /<a class="iconbtn sheet-link" href="([^"]*)" target="_blank" rel="noopener"/;
  const m = link.match(re);
  assert.ok(m, 'the link is a .sheet-link anchor with target=_blank rel=noopener');
  assert.strictEqual(m[1], href);
  assert.ok(link.indexOf('title="Open spreadsheet"') >= 0);
  assert.ok(link.indexOf('aria-label="Open spreadsheet"') >= 0);
  assert.ok(/<svg[\s\S]*<rect[\s\S]*<path d="M3 9h18/.test(link), 'sheet-grid SVG present');
  assert.strictEqual(link.indexOf('class="mail"'), -1);
  assert.strictEqual(link.indexOf('gid='), -1, 'must not hard-code gid');
  assert.strictEqual(link.indexOf('l9 6 9-6'), -1, 'must not reuse the Gmail envelope path');

  const src = fs.readFileSync(PANEL, 'utf8');
  const script = extractInlineScript(src);
  const shell = extractFunction(script, 'mountShell');
  assert.ok(shell.indexOf("+sheetLink()+") >= 0, 'the page header, shared by all four pages, holds the link');
  assert.ok(src.indexOf("var SHEET_URL = '<?= sheetUrl ?>';") >= 0);

  const server = fs.readFileSync(SERVER, 'utf8');
  // #62: doGet builds the same URL from CFG.SPREADSHEET_ID instead of opening the spreadsheet to
  // ask for it, so page load no longer pays an openById.
  const doGet = extractFunction(server, 'doGet');
  assert.ok(/t\.sheetUrl\s*=\s*'https:\/\/docs\.google\.com\/spreadsheets\/d\/'\s*\+\s*CFG\.SPREADSHEET_ID\s*\+\s*'\/edit'/.test(doGet),
    'doGet must inject the spreadsheet\'s /edit URL, built from CFG.SPREADSHEET_ID, as sheetUrl');
  assert.ok(!/getSpreadsheet_\(|openById/.test(doGet), 'doGet does not open the spreadsheet');
  const doGetFn = vm.runInNewContext('(' + doGet + ')', {
    HtmlService: { createTemplateFromFile: () => tpl },
    readHomeSnapshot_: () => 'KEPT', readWeeklyReport_: () => 'WEEK', readAskCostsText_: () => 'COSTS', nowYMD_: () => ({ year: 2026, month: 10, day: 3 }),
    CFG: { SPREADSHEET_ID: 'MOCK_SHEET_ID' }
  });
  const tpl = { evaluate: () => ({ setTitle() { return this; }, addMetaTag() { return this; } }) };
  doGetFn();
  assert.strictEqual(tpl.homeSnapshot, 'KEPT', 'the kept result is injected as it is stored');
  assert.strictEqual(tpl.weeklyReport, 'WEEK', 'and so is the kept weekly report');
  assert.strictEqual(tpl.askCosts, 'COSTS', 'and the totals of the questions');
  assert.strictEqual(tpl.sheetUrl, href, 'the injected URL is exactly the spreadsheet\'s edit URL');
}

if (require.main === module) {
  run();
  console.log('✓ dashboard_sheet_link');
} else {
  module.exports = { run };
}
