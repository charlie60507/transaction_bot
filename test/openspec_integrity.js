// Fixtures for check_openspec.js. Each case starts from a clean tree in a temp folder, breaks one
// thing and expects exactly the failure for it.
// Run: node test/openspec_integrity.js   (CI: .github/workflows/openspec.yml)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkOpenspec } = require('../check_openspec.js');

const META = 'schema: spec-driven\ncreated: 2026-12-30\n';
const REQ = '### Requirement: Works\n\nIt SHALL work.\n\n#### Scenario: Use\n\n- **WHEN** used\n- **THEN** it works\n';
const SPEC = '## Purpose\n\nA thing.\n\n## Requirements\n\n' + REQ;
const DELTA = '## ADDED Requirements\n\n' + REQ;
const A = 'changes/add-thing/';
const Z = 'changes/archive/2026-12-30-old-thing/';

function clean() {
  return {
    'specs/thing/spec.md': SPEC,
    [A + '.openspec.yaml']: META, [A + 'proposal.md']: '## Why\n\nx\n',
    [A + 'tasks.md']: '- [x] 1.1 a\n- [ ] 1.2 b\n', [A + 'specs/thing/spec.md']: DELTA,
    [Z + '.openspec.yaml']: META, [Z + 'proposal.md']: '## Why\n\nx\n',
    [Z + 'tasks.md']: '- [x] 1.1 a\n- [ ] 1.2 b\n  - Disposition (2026-12-30): waived, x.\n',
  };
}

function run(change) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openspec-'));
  try {
    const files = clean();
    change(files);
    Object.keys(files).forEach(f => {
      const full = path.join(root, f);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, files[f]);
    });
    return checkOpenspec(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const cases = [
  ['clean tree', () => {}, []],
  ['canonical spec with delta heading', f => { f['specs/thing/spec.md'] = '## Purpose\n\nA thing.\n\n' + DELTA; },
    [/delta heading/, /no ## Requirements/]],
  ['canonical spec without purpose', f => { f['specs/thing/spec.md'] = '## Requirements\n\n' + REQ; }, [/no ## Purpose/]],
  ['canonical spec with an empty purpose', f => { f['specs/thing/spec.md'] = '## Purpose\n\n## Requirements\n\n' + REQ; }, [/no ## Purpose/]],
  ['requirement without scenario', f => { f['specs/thing/spec.md'] = SPEC.split('#### ')[0]; }, [/has no scenario/]],
  ['requirement without SHALL', f => { f['specs/thing/spec.md'] = SPEC.replace('SHALL', 'may'); }, [/SHALL or MUST/]],
  ['requirement too long', f => { f['specs/thing/spec.md'] = SPEC.replace('work.', 'work' + ' x'.repeat(260) + '.'); }, [/limit 500/]],
  ['empty scaffold', f => { Object.keys(f).filter(k => k.startsWith(A) && !k.endsWith('.yaml')).forEach(k => delete f[k]); },
    [/proposal\.md is missing/, /tasks\.md is missing/, /no delta spec/]],
  ['active change without metadata', f => { delete f[A + '.openspec.yaml']; }, [/\.openspec\.yaml is missing/]],
  ['archived change without metadata', f => { delete f[Z + '.openspec.yaml']; }, [/archive.*\.openspec\.yaml is missing/]],
  ['metadata without created', f => { f[A + '.openspec.yaml'] = 'schema: spec-driven\n'; }, [/no created date/]],
  ['no delta but skip_specs', f => { delete f[A + 'specs/thing/spec.md']; f[A + '.openspec.yaml'] += 'skip_specs: true\n'; }, []],
  ['finished change left active', f => { f[A + 'tasks.md'] = '- [x] 1.1 a\n'; }, [/archive it/]],
  ['archived open task without disposition', f => { f[Z + 'tasks.md'] = '- [ ] 1.2 b\n'; }, [/without a Disposition/]],
];

cases.forEach(([name, change, expected]) => {
  const got = run(change);
  assert.strictEqual(got.length, expected.length, name + ': ' + JSON.stringify(got));
  expected.forEach((re, i) => assert(re.test(got[i]), name + ': ' + got[i] + ' !~ ' + re));
});
console.log('✓ ' + cases.length + ' OpenSpec integrity fixtures');
