#!/usr/bin/env node
/*
 * OpenSpec integrity check: keeps openspec/ a truthful description of the product.
 *
 * `openspec validate --all --strict` (run next to this in .github/workflows/openspec.yml) checks
 * the canonical specs and the active changes, but it does not look at archived changes or at
 * change metadata. This check adds that, and repeats the basic canonical-spec rules so that a
 * broken spec is caught locally without installing the CLI.
 *
 *   1. every openspec/specs/<capability>/spec.md has a Purpose and Requirements, no delta
 *      headings, and requirements that say SHALL or MUST, stay within 500 characters and have a
 *      scenario;
 *   2. every change, active or archived, has .openspec.yaml (schema + created), proposal.md and
 *      tasks.md, so an empty scaffold cannot be merged;
 *   3. every active change has a delta spec, or `skip_specs: true` in its metadata;
 *   4. an active change whose tasks are all ticked fails: it is finished, so archive it;
 *   5. an archived change is named YYYY-MM-DD-<name>, and each task left open says why
 *      (a "Disposition" line).
 *
 * Usage:  node check_openspec.js [openspec-dir]     (default: ./openspec)
 * Exit 0 = clean, exit 1 = at least one failure. Fixtures: node test/openspec_integrity.js
 *
 * Deliberately separate from check_sidebar.js, which is the deploy gate.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const MAX_REQUIREMENT = 500;
const DELTA = /^## +(ADDED|MODIFIED|REMOVED|RENAMED) Requirements/m;
// The four changes archived before task dispositions existed; their open tasks are left as found.
const LEGACY_ARCHIVE = /^2026-0[46]-\d{2}-/;

const read = f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n') : null);
const dirs = d => (fs.existsSync(d)
  ? fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort()
  : []);

function checkSpec(where, text) {
  if (text === null) return [where + ': spec.md is missing'];
  const out = [];
  if (DELTA.test(text)) out.push(where + ': canonical spec keeps a delta heading (## ADDED/MODIFIED/… Requirements)');
  const purpose = /^## Purpose *\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(text);
  if (!purpose || !purpose[1].trim()) out.push(where + ': no ## Purpose text');
  if (!/^## Requirements *$/m.test(text)) out.push(where + ': no ## Requirements section');
  const blocks = text.split(/^### Requirement: */m).slice(1);
  if (!blocks.length) out.push(where + ': no requirements');
  blocks.forEach(b => {
    const at = where + ' › ' + b.split('\n')[0].trim();
    const body = b.split('\n').slice(1).join('\n').split(/^#### /m)[0].trim();
    if (!/\b(SHALL|MUST)\b/.test(body)) out.push(at + ': does not say SHALL or MUST');
    if (body.length > MAX_REQUIREMENT) out.push(at + ': ' + body.length + ' characters (limit ' + MAX_REQUIREMENT + ')');
    if (!/^#### Scenario: *\S/m.test(b)) out.push(at + ': has no scenario');
  });
  return out;
}

/** What every change needs, active or archived. */
function checkArtifacts(where, dir) {
  const out = [];
  const meta = read(path.join(dir, '.openspec.yaml'));
  if (meta === null) out.push(where + ': .openspec.yaml is missing');
  else {
    if (!/^schema: *\S+/m.test(meta)) out.push(where + ': .openspec.yaml has no schema');
    if (!/^created: *['"]?\d{4}-\d{2}-\d{2}/m.test(meta)) out.push(where + ': .openspec.yaml has no created date');
  }
  ['proposal.md', 'tasks.md'].forEach(f => {
    const text = read(path.join(dir, f));
    if (text === null || !text.trim()) out.push(where + ': ' + f + ' is missing or empty');
  });
  return out;
}

/** Task lines with the indented lines under each. */
function tasksIn(text) {
  const out = [];
  (text || '').split('\n').forEach(line => {
    const m = /^\s*[-*] \[([ xX])\] +(.*)$/.exec(line);
    if (m) out.push({ done: m[1] !== ' ', title: m[2], text: line });
    else if (out.length && /^\s+\S/.test(line)) out[out.length - 1].text += '\n' + line;
  });
  return out;
}

function checkOpenspec(root) {
  const out = [];
  const specs = path.join(root, 'specs');
  const changes = path.join(root, 'changes');
  const caps = dirs(specs);
  if (!caps.length) out.push('specs: no canonical specs found in ' + specs);
  caps.forEach(c => out.push(...checkSpec('specs/' + c, read(path.join(specs, c, 'spec.md')))));

  dirs(changes).filter(n => n !== 'archive').forEach(n => {
    const dir = path.join(changes, n);
    const where = 'changes/' + n;
    out.push(...checkArtifacts(where, dir));
    const deltas = dirs(path.join(dir, 'specs')).map(c => read(path.join(dir, 'specs', c, 'spec.md')));
    const skips = /^skip_specs: *true *$/m.test(read(path.join(dir, '.openspec.yaml')) || '');
    if (!skips && !deltas.some(t => t && DELTA.test(t))) out.push(where + ': has no delta spec (or set skip_specs: true)');
    const tasks = tasksIn(read(path.join(dir, 'tasks.md')));
    if (tasks.length && tasks.every(t => t.done)) out.push(where + ': every task is done, so sync the canonical specs and archive it');
  });

  dirs(path.join(changes, 'archive')).forEach(n => {
    const dir = path.join(changes, 'archive', n);
    const where = 'changes/archive/' + n;
    if (!/^\d{4}-\d{2}-\d{2}-\S+$/.test(n)) out.push(where + ': name must be YYYY-MM-DD-<name>');
    out.push(...checkArtifacts(where, dir));
    if (LEGACY_ARCHIVE.test(n)) return;
    tasksIn(read(path.join(dir, 'tasks.md'))).forEach(t => {
      if (!t.done && !/Disposition/.test(t.text)) out.push(where + ': open task without a Disposition line: ' + t.title.slice(0, 60));
    });
  });
  return out;
}

module.exports = { checkOpenspec };

if (require.main === module) {
  const root = path.resolve(process.argv[2] || path.join(__dirname, 'openspec'));
  const failures = checkOpenspec(root);
  if (failures.length) {
    console.error('✗ OpenSpec integrity: ' + failures.length + ' failure' + (failures.length === 1 ? '' : 's'));
    failures.forEach(f => console.error('  - ' + f));
    process.exit(1);
  }
  console.log('✓ OpenSpec integrity: ' + dirs(path.join(root, 'specs')).length + ' canonical specs, ' +
    dirs(path.join(root, 'changes')).filter(n => n !== 'archive').length + ' active and ' +
    dirs(path.join(root, 'changes', 'archive')).length + ' archived changes');
}
