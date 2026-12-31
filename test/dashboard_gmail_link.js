'use strict';
const assert = require('assert');
const { loadPanel } = require('./extract_panel');

function sample(overrides) {
  return Object.assign({
    id: 'msg-1', rowId: 'msg-1', y: 2026, m: 11, d: 3, bank: '富邦', last4: '1234', hm: '12:00', merchant: '星巴克',
    amount: 120, type: '支出', cat: '飲食', posted: false, link: '', charged: 120, mine: null
  }, overrides);
}

function run() {
  const p = loadPanel();
  const href = 'https://mail.google.com/mail/u/0/#inbox/abc123';
  const withLink = p.editRow(sample({ link: href }));
  const m = withLink.match(/<a class="mail" href="([^"]*)" target="_blank" rel="noopener"/);
  assert.ok(m, 'the editor of a row with a link has a .mail anchor with target=_blank rel=noopener');
  assert.strictEqual(m[1], href);
  assert.ok(withLink.indexOf('title="Open original email"') >= 0);
  assert.ok(withLink.indexOf('aria-label="Open original email"') >= 0);
  assert.ok(/<svg[\s\S]*<rect[\s\S]*<path/.test(withLink), 'envelope SVG present');

  ['', '   '].forEach(link => {
    const without = p.editRow(sample({ link }));
    assert.ok(!without.includes('class="mail"') && !without.includes('target="_blank"'), 'an empty or blank link shows no icon');
  });
  const row = p.rowItem(sample({ link: href }), {});
  assert.ok(!row.includes('class="mail"') && !row.includes('target="_blank"'), 'a list row carries no mail link; its editor does');
}

if (require.main === module) {
  run();
  console.log('✓ dashboard_gmail_link');
} else {
  module.exports = { run };
}
