// The CI workflow table docs/ci-workflows.md matches the workflow files one to one (scripts/checks/ci-workflows.mjs
// names every rule, the live settings, the measured runs and the measurement method). The first tests check the real
// repository; the others prove each rule with a table, a sample or a workflow that breaks it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import yaml from 'js-yaml';
import {
  BRANCHES,
  DEFAULT_BRANCH,
  DISABLED,
  DYNAMIC,
  EXISTING_BRANCHES,
  HEADER,
  MAX_SAMPLE,
  RETIRED,
  SAMPLES,
  WORKFLOWS,
  checkEntry,
  checkRetired,
  checkSample,
  checkTable,
  digestOf,
  expectedLabels,
  formatMean,
  isCanceller,
  isManualOnly,
  meanOf,
  parseCell,
  parseTable,
} from './ci-workflows.mjs';

const root = new URL('../../', import.meta.url);
const DIR = new URL('.github/workflows/', root);

function repoFiles() {
  const files = {};
  for (const name of fs.readdirSync(DIR).sort()) {
    if (/\.ya?ml$/.test(name)) files[name] = yaml.safeLoad(fs.readFileSync(new URL(name, DIR), 'utf8'));
  }
  return files;
}

test('docs/ci-workflows.md matches every workflow file of the repository', () => {
  const md = fs.readFileSync(new URL('docs/ci-workflows.md', root), 'utf8');
  const files = repoFiles();
  assert.ok(Object.keys(files).length > 0);
  assert.deepEqual(checkTable(md, files), []);
  for (const file of DISABLED) assert.ok(file in files, `${file} of DISABLED exists`);
  for (const file of Object.keys(DYNAMIC)) assert.ok(file in SAMPLES, file);
  for (const [file, { digest }] of Object.entries(WORKFLOWS)) assert.match(digest, /^[0-9a-f]{16}$/, file);
  assert.deepEqual(BRANCHES, ['main', 'staging', 'develop']);
  assert.equal(DEFAULT_BRANCH, 'develop');
});

test('a broken copy of the real table fails', () => {
  const real = fs.readFileSync(new URL('docs/ci-workflows.md', root), 'utf8');
  const files = repoFiles();
  const lines = real.split('\n');
  const dev = lines.findIndex((l) => l.includes('(../.github/workflows/dev.yaml)'));
  const without = lines.filter((_, i) => i !== dev).join('\n');
  const twice = [...lines.slice(0, dev + 1), lines[dev], ...lines.slice(dev + 1)].join('\n');
  const swap = (from, to) => [...lines.slice(0, dev), lines[dev].replace(from, to), ...lines.slice(dev + 1)].join('\n');
  has(checkTable(without, files), 'missing row for dev.yaml');
  has(checkTable(twice, files), 'dev.yaml is in two rows');
  has(checkTable(swap('00:44', '00:45'), files), 'dev.yaml must show 00:44 as measured');
  has(checkTable(swap('00:44', '—'), files), 'dev.yaml must show 00:44 as measured');
  has(checkTable(swap(/\| push(\s+)\|/, '| PR$1|'), files), 'develop of dev.yaml must be: push');
  has(checkTable(`${real}\nProse.\n`, files), 'the file holds only the table');
  const extra = '| [Gone](../.github/workflows/gone.yml) | — | — | push | 00:01 |';
  has(checkTable(`${real}${extra}\n`, files), 'gone.yml is no file');
  const { 'dev.yaml': devDoc, ...rest } = files;
  has(checkTable(real, rest), 'WORKFLOWS entry dev.yaml has no file');
  has(
    checkTable(real, { ...files, 'dev.yaml': { ...devDoc, on: { push: { branches: ['main'] } } } }),
    'dev.yaml: triggers',
  );
  has(checkTable(real, { ...files, 'dev.yaml': { ...devDoc, jobs: { deploy: { if: 'false' } } } }), 'dev.yaml');
});

test('the recorded samples keep their provenance counts and means', () => {
  const counts = Object.fromEntries(Object.entries(SAMPLES).map(([f, s]) => [f, s.length]));
  assert.deepEqual(counts, {
    'auto-release-pr.yaml': 9,
    'dev.yaml': 7,
    'light-checks.yml': 0,
    'main-from-develop.yml': 4,
    'prd.yaml': 0,
  });
  const means = Object.fromEntries(Object.entries(SAMPLES).map(([f, s]) => [f, meanOf(s)]));
  assert.deepEqual(means, {
    'auto-release-pr.yaml': 60 / 9,
    'dev.yaml': 305 / 7,
    'light-checks.yml': null,
    'main-from-develop.yml': 3.75,
    'prd.yaml': null,
  });
  for (const [file, sample] of Object.entries(SAMPLES)) assert.deepEqual(checkSample(file, sample), [], file);
});

test('the retired A38 guard workflows are gone and no workflow_run waits for them', () => {
  const files = repoFiles();
  assert.deepEqual(RETIRED.files, ['a38-guard.yml', 'a38-pr-event.yml']);
  assert.deepEqual(RETIRED.names, ['dfx pr guard', 'a38 pr event']);
  for (const file of RETIRED.files) {
    assert.ok(!(file in files), `${file} is absent`);
    assert.ok(!(file in WORKFLOWS) && !(file in SAMPLES), `${file} has no entry`);
  }
  for (const [file, doc] of Object.entries(files)) {
    const listed = doc?.on?.workflow_run?.workflows ?? [];
    for (const name of RETIRED.names) assert.ok(!listed.includes(name), `${file} lists ${name}`);
  }
  assert.deepEqual(checkRetired(files), []);
  const guard = { on: { schedule: [{ cron: '1 * * * *' }] }, jobs: { guard: {} } };
  has(checkRetired({ ...files, 'a38-guard.yml': guard }), 'a38-guard.yml is retired');
  has(checkRetired({ ...files, 'a38-pr-event.yml': guard }), 'a38-pr-event.yml is retired');
  const waits = { on: { workflow_run: { workflows: ['a38 pr event'] } }, jobs: { a: {} } };
  has(checkRetired({ 'x.yml': waits }), 'x.yml: workflow_run lists the retired workflow "a38 pr event"');
  const waitsGuard = { on: { workflow_run: { workflows: ['dfx pr guard'] } }, jobs: { a: {} } };
  has(checkRetired({ 'y.yml': waitsGuard }), 'y.yml: workflow_run lists the retired workflow "dfx pr guard"');
});

test('the real manual-only, disabled and skip-only workflows start nowhere automatically', () => {
  const files = repoFiles();
  for (const [file, doc] of Object.entries(files)) {
    if (!isManualOnly(doc) && !DISABLED.has(file) && !isCanceller(doc)) continue;
    for (const branch of BRANCHES) assert.equal(WORKFLOWS[file][branch], '—', `${file} ${branch}`);
  }
  assert.ok(DISABLED.has('prd.yaml'));
});

// A small repository: a push and release workflow, a gate, a manual one, two cancellers, a disabled deploy (prd.yaml
// is in DISABLED) without a sample, and a GitHub-managed workflow.
const CANCELLER = {
  on: { push: null, pull_request: { types: ['closed'] } },
  jobs: { cancel: { if: "github.event_name != 'push' && github.event_name != 'pull_request'" } },
};
const FILES = {
  'build.yml': {
    on: {
      push: { branches: ['develop', 'main'] },
      pull_request: { branches: ['main'] },
      workflow_dispatch: { inputs: { head: { type: 'string' } } },
    },
    jobs: {
      a: { if: "github.event_name == 'push' || (github.head_ref == 'develop' && github.base_ref == 'main')" },
      b: { if: "github.event_name == 'push' || (github.base_ref == 'main' && github.head_ref == 'develop')" },
    },
  },
  'gate.yml': {
    on: { issue_comment: { types: ['created'] }, schedule: [{ cron: '1 * * * *' }], workflow_dispatch: null },
    jobs: { a: { if: "contains(github.event.comment.body, 'First review with ')" } },
  },
  'hand.yaml': { on: { workflow_dispatch: { inputs: { x: { type: 'string' } } } }, jobs: { a: {} } },
  'cancel-a.yml': CANCELLER,
  'cancel-b.yml': CANCELLER,
  'prd.yaml': { on: { push: { branches: ['main'] } }, jobs: { d: {} } },
};
const NO = { main: '—', staging: '—', develop: '—' };
const CELLS = {
  'build.yml': { main: 'push + release PR', staging: '—', develop: 'push + PR after Review 1' },
  'gate.yml': { main: '—', staging: '—', develop: 'PR after Review 1 + schedule' },
  'hand.yaml': NO,
  'cancel-a.yml': NO,
  'cancel-b.yml': NO,
  'prd.yaml': NO,
};
const OPTS = {
  samples: {
    'build.yml': [
      [11, 'push', 59],
      [12, 'pull_request', 60],
    ],
    'gate.yml': [
      [21, 'schedule', 1],
      [22, 'issue_comment', 3],
    ],
    'hand.yaml': [[31, 'workflow_dispatch', 1]],
    'cancel-a.yml': [],
    'prd.yaml': [],
    'dynamic/q': [[41, 'pull_request', 1]],
  },
  dynamic: { 'dynamic/q': { name: 'Q (GitHub-managed)', main: '—', staging: '—', develop: 'PR' } },
  workflows: Object.fromEntries(Object.entries(CELLS).map(([f, c]) => [f, { ...c, digest: digestOf(FILES[f]) }])),
};
const ROW = {
  build: '| [Build](../.github/workflows/build.yml) | push + release PR | — | push + PR after Review 1 | 01:00 |',
  gate: '| [Gate](../.github/workflows/gate.yml) | — | — | PR after Review 1 + schedule | 00:02 |',
  hand: '| [Hand](../.github/workflows/hand.yaml) | — | — | — | 00:01 |',
  cancel: '| Cancel: [a](../.github/workflows/cancel-a.yml), [b](../.github/workflows/cancel-b.yml) | — | — | — | — |',
  prd: '| [PRD](../.github/workflows/prd.yaml) | — | — | — | — |',
  dyn: '| Q (GitHub-managed) | — | — | PR | 00:01 |',
};
const md = (rows = Object.values(ROW)) =>
  [`| ${HEADER.join(' | ')} |`, '| --- | --- | --- | --- | --- |', ...rows, ''].join('\n');
const others = (name) =>
  Object.entries(ROW)
    .filter(([k]) => k !== name)
    .map(([, r]) => r);
const replaced = (name, from, to) => md([ROW[name].replace(from, to), ...others(name)]);
const check = (text, files = FILES, opts = OPTS) => checkTable(text, files, opts);
const withSamples = (samples) => check(md(), FILES, { ...OPTS, samples });
const has = (errors, part) =>
  assert.ok(
    errors.some((e) => e.includes(part)),
    `${part} in ${JSON.stringify(errors)}`,
  );
const entry = (file, cells, doc = FILES[file]) => checkEntry(file, doc, { ...cells, digest: digestOf(doc) });

test('a correct table passes, also without the closing pipe', () => {
  assert.deepEqual(check(md()), []);
  assert.deepEqual(check(replaced('dyn', '00:01 |', '00:01')), []);
});

test('a workflow file in no row fails, also one of a combined row', () => {
  has(check(md(others('build'))), 'missing row for build.yml');
  has(check(md(others('prd'))), 'missing row for prd.yaml');
  has(check(replaced('cancel', ', [b](../.github/workflows/cancel-b.yml)', '')), 'missing row for cancel-b.yml');
});

test('a link to no workflow file, or a row that links nothing and is no GitHub-managed workflow, fails', () => {
  has(check(md([...Object.values(ROW), ROW.build.replaceAll('build.yml', 'gone.yml')])), 'gone.yml is no file');
  has(check(replaced('build', '../.github/workflows/build.yml', 'build.yml')), 'link build.yml is not');
  has(check(replaced('build', '.github/workflows/build.yml', '.github/workflows/build.json')), 'is not');
  has(check(replaced('dyn', 'Q (GitHub-managed)', 'Old')), '"Old" links no workflow file');
});

test('a workflow cell with prose or a status label beside or inside its links fails', () => {
  const link = '[PRD](../.github/workflows/prd.yaml)';
  has(check(replaced('prd', link, `${link} manual only`)), 'must be only links');
  has(check(replaced('prd', link, `${link} (disabled)`)), 'must be only links');
  has(check(replaced('prd', link, `Deploy ${link}`)), 'must be only links');
  has(check(replaced('prd', link, `${link}; [x](../.github/workflows/hand.yaml)`)), 'must be only links');
  has(check(replaced('prd', '[PRD]', '[PRD, disabled]')), 'names a status');
  has(check(replaced('hand', '[Hand]', '[Manual: run by hand]')), 'names a status');
  has(check(replaced('cancel', 'Cancel:', 'Skipped:')), 'names a status');
  has(check(replaced('dyn', 'Q (GitHub-managed)', 'Q (GitHub-managed) manual')), 'is no GitHub-managed workflow');
  // A status word in a file name (the link target) is no status label.
  const approval = FILES['hand.yaml'];
  const files = { ...FILES, 'manual-approval.yml': approval };
  const opts = {
    ...OPTS,
    samples: { ...OPTS.samples, 'manual-approval.yml': [] },
    workflows: { ...OPTS.workflows, 'manual-approval.yml': { ...NO, digest: digestOf(approval) } },
  };
  const row = (name) => `| [${name}](../.github/workflows/manual-approval.yml) | — | — | — | — |`;
  assert.deepEqual(checkTable(md([...Object.values(ROW), row('Approval')]), files, opts), []);
  has(checkTable(md([...Object.values(ROW), row('Manual approval')]), files, opts), 'names a status');
  const real = fs.readFileSync(new URL('docs/ci-workflows.md', root), 'utf8');
  has(
    checkTable(real.replace('(../.github/workflows/prd.yaml)', '(../.github/workflows/prd.yaml) manual'), repoFiles()),
    'must be only links',
  );
  has(check(md(others('dyn'))), 'missing row for dynamic/q');
});

test('a file in two rows fails', () => {
  has(check(md([...Object.values(ROW), ROW.build])), 'build.yml is in two rows');
  has(check(md([...Object.values(ROW), ROW.dyn])), 'dynamic/q is in two rows');
});

test('a swapped, missing or changed branch cell fails', () => {
  const swapped =
    '| [Build](../.github/workflows/build.yml) | push + PR after Review 1 | — | push + release PR | 01:00 |';
  const errors = check(md([swapped, ...others('build')]));
  has(errors, 'main of build.yml must be: push + release PR');
  has(errors, 'develop of build.yml must be: push + PR after Review 1');
  has(check(replaced('build', '| push + release PR | — |', '| push + release PR | push |')), 'staging of build.yml');
  has(check(replaced('build', '| push + PR after Review 1 |', '| — |')), 'develop of build.yml must be');
  has(check(replaced('dyn', '| PR |', '| — |')), 'develop of dynamic/q must be: PR');
  const workflows = { ...OPTS.workflows, 'cancel-b.yml': { ...OPTS.workflows['cancel-b.yml'], main: 'push' } };
  has(check(md(), FILES, { ...OPTS, workflows }), 'main of cancel-b.yml must be: push');
});

test('a workflow file without a WORKFLOWS entry, or an entry without a file, fails', () => {
  const { 'hand.yaml': _, ...rest } = OPTS.workflows;
  has(check(md(), FILES, { ...OPTS, workflows: rest }), 'WORKFLOWS has no entry for hand.yaml');
  const extra = { ...OPTS.workflows, 'gone.yml': { ...NO, digest: '' } };
  has(check(md(), FILES, { ...OPTS, workflows: extra }), 'WORKFLOWS entry gone.yml has no file');
});

test('changed startup logic (trigger, branch, path, cron, input or job condition) fails', () => {
  const drift = (doc) => check(md(), { ...FILES, 'build.yml': doc });
  const build = FILES['build.yml'];
  has(drift({ ...build, on: { ...build.on, push: { branches: ['develop'] } } }), 'build.yml: triggers or job');
  has(drift({ ...build, on: { ...build.on, push: { branches: ['develop', 'main'], paths: ['a'] } } }), 'digest');
  has(drift({ ...build, on: { ...build.on, schedule: [{ cron: '1 * * * *' }] } }), 'digest');
  has(drift({ ...build, on: { ...build.on, workflow_dispatch: null } }), 'digest');
  has(drift({ ...build, on: { ...build.on, pull_request: { branches: ['main'], types: ['opened'] } } }), 'digest');
  has(drift({ ...build, jobs: { ...build.jobs, b: { if: "github.ref == 'refs/heads/main'" } } }), 'digest');
  has(drift({ ...build, jobs: { a: build.jobs.a } }), 'digest');
  has(check(md(), { ...FILES, 'cancel-b.yml': { ...CANCELLER, jobs: { cancel: { if: 'true' } } } }), 'cancel-b.yml');
});

test('manual-only, disabled and skip-only workflows marked as automatic fail', () => {
  has(entry('hand.yaml', { ...NO, develop: 'push' }), 'hand.yaml develop: the YAML gives "—"');
  has(entry('prd.yaml', { ...NO, main: 'push' }), 'prd.yaml main: the YAML gives "—"');
  has(entry('cancel-a.yml', { ...NO, staging: 'push + PR' }), 'cancel-a.yml staging: the YAML gives "—"');
  has(entry('hand.yaml', { ...NO, main: 'manual' }), 'unknown label "manual"');
  has(entry('prd.yaml', { ...NO, main: 'disabled' }), 'unknown label "disabled"');
});

test('branch cells that contradict the YAML fail', () => {
  assert.deepEqual(entry('build.yml', CELLS['build.yml']), []);
  assert.deepEqual(entry('gate.yml', CELLS['gate.yml']), []);
  has(entry('build.yml', { ...CELLS['build.yml'], main: 'push + PR' }), 'build.yml main: the YAML gives');
  has(entry('build.yml', { ...CELLS['build.yml'], develop: 'push' }), 'build.yml develop');
  has(entry('build.yml', { ...CELLS['build.yml'], staging: 'push' }), 'build.yml staging: the YAML gives "—"');
  has(entry('gate.yml', { ...CELLS['gate.yml'], develop: 'comment + schedule' }), 'gate.yml develop');
  has(entry('gate.yml', { ...CELLS['gate.yml'], main: 'schedule' }), 'gate.yml main');
  has(entry('build.yml', { ...CELLS['build.yml'], main: 'push + push' }), 'a label repeats');
});

test('expectedLabels reads pushes, pull requests by target, release conditions and default-branch events', () => {
  const doc = {
    on: {
      push: { 'branches-ignore': ['main'] },
      pull_request: null,
      issue_comment: null,
      workflow_run: { workflows: ['x'] },
    },
    jobs: { a: {} },
  };
  assert.deepEqual([...expectedLabels('x.yml', doc, 'main')], ['PR']);
  // staging does not exist in this repository: an unfiltered trigger starts nothing there.
  assert.deepEqual([...expectedLabels('x.yml', doc, 'staging')], []);
  assert.deepEqual([...expectedLabels('x.yml', { on: { push: null, pull_request: null } }, 'staging')], []);
  assert.deepEqual([...expectedLabels('x.yml', { on: { push: null, pull_request: null } }, 'main')], ['push', 'PR']);
  assert.ok(EXISTING_BRANCHES.has('main') && EXISTING_BRANCHES.has('develop') && !EXISTING_BRANCHES.has('staging'));
  assert.deepEqual([...expectedLabels('x.yml', doc, 'develop')], ['push', 'PR', 'comment', 'CI run']);
  assert.deepEqual([...expectedLabels('x.yml', { on: 'push' }, 'main')], ['push']);
  assert.deepEqual([...expectedLabels('x.yml', { on: ['workflow_dispatch'] }, 'develop')], []);
  assert.deepEqual([...expectedLabels('prd.yaml', FILES['prd.yaml'], 'main')], []);
  assert.deepEqual([...expectedLabels('c.yml', CANCELLER, 'develop')], []);
  assert.deepEqual([...expectedLabels('x.yml', {}, 'develop')], []);
  const release = (cond) => ({ on: { pull_request: { branches: ['main'] } }, jobs: { a: { if: cond } } });
  const either = [
    "github.base_ref == 'main' && github.head_ref == 'develop'",
    "github.head_ref == 'develop' && github.base_ref == 'main'",
  ];
  for (const cond of either) assert.deepEqual([...expectedLabels('r.yml', release(cond), 'main')], ['release PR']);
  assert.deepEqual([...expectedLabels('r.yml', release("github.base_ref == 'main'"), 'main')], ['PR']);
  // One job without the release condition runs on every pull request into main.
  const mixed = { ...release(either[0]), jobs: { a: { if: either[0] }, b: {} } };
  assert.deepEqual([...expectedLabels('r.yml', mixed, 'main')], ['PR']);
  // A push filter of tags alone starts nothing on a branch push; one with branches still does.
  const push = (cfg) => [...expectedLabels('t.yml', { on: { push: cfg } }, 'develop')];
  assert.deepEqual(push({ tags: ['v*'] }), []);
  assert.deepEqual(push({ 'tags-ignore': ['x'] }), []);
  assert.deepEqual(push({ tags: ['v*'], branches: ['develop'] }), ['push']);
  assert.deepEqual(push({ 'branches-ignore': ['main'], tags: ['v*'] }), ['push']);
  assert.deepEqual(push({ paths: ['src/**'] }), ['push']);
});

test('parseCell reads labels or —', () => {
  assert.deepEqual([...parseCell('—').labels], []);
  assert.deepEqual([...parseCell('push + PR').labels], ['push', 'PR']);
  assert.match(parseCell('push, PR').error, /unknown label "push, PR"/);
  assert.match(parseCell('').error, /unknown label ""/);
});

test('a canceller shows —; every other file shows its measured mean, or — without a sample', () => {
  has(check(replaced('cancel', '| — | — | — | — |', '| — | — | — | 00:01 |')), 'cancel-a.yml has only skipped jobs: —');
  has(check(replaced('build', '01:00', '—')), 'build.yml must show 01:00 as measured, not —');
  has(check(replaced('build', '01:00', '00:59')), 'must show 01:00 as measured');
  has(check(replaced('build', '01:00', '1:00')), 'must show 01:00 as measured');
  has(check(replaced('build', '01:00', '01:00 (2)')), 'must show 01:00 as measured');
  has(
    check(replaced('prd', '| — | — | — | — |', '| — | — | — | 00:00 |')),
    'prd.yaml must show — as measured, not 00:00',
  );
  has(withSamples({ ...OPTS.samples, 'cancel-a.yml': [[51, 'push', 1]] }), 'cancel-a.yml, whose jobs only skip');
});

test('a missing, unknown, invalid, repeated or surplus sample fails', () => {
  const { 'build.yml': _, ...rest } = OPTS.samples;
  has(withSamples(rest), 'no sample for build.yml');
  const { 'prd.yaml': __, ...noPrd } = OPTS.samples;
  has(withSamples(noPrd), 'no sample for prd.yaml');
  has(withSamples({ ...OPTS.samples, 'gone.yml': [] }), 'sample for gone.yml, which is no workflow');
  for (const bad of [
    [0, 'push', 1],
    [1, 'push', 0],
    [1, 'push', 1.5],
    [1, 'push', -1],
    [1, '', 1],
    [1.5, 'push', 1],
    [1, 'push'],
  ]) {
    has(withSamples({ ...OPTS.samples, 'hand.yaml': [bad] }), 'invalid run');
  }
  has(withSamples({ ...OPTS.samples, 'hand.yaml': {} }), 'invalid sample for hand.yaml');
  has(
    withSamples({
      ...OPTS.samples,
      'hand.yaml': [
        [31, 'workflow_dispatch', 1],
        [31, 'workflow_dispatch', 1],
      ],
    }),
    'run 31 repeats',
  );
  const many = Array.from({ length: MAX_SAMPLE + 1 }, (_, i) => [100 + i, 'workflow_dispatch', 1]);
  has(withSamples({ ...OPTS.samples, 'hand.yaml': many }), `holds ${MAX_SAMPLE + 1} runs, at most ${MAX_SAMPLE}`);
});

test('a heading, prose, a wrong header or a row with another number of cells fails', () => {
  has(check(`# CI workflows\n\n${md()}`), 'the file holds only the table');
  has(check(`${md()}\nSome prose.\n`), 'the file holds only the table');
  has(check(md().replace('| main | staging |', '| staging | main |')), 'table header');
  has(check(md().replace('| Ø mm:ss |', '| Ø mm:ss | n |')), 'table header');
  has(check(''), 'table header');
  has(check(replaced('build', '01:00 |', '01:00 | 2 |')), '6 cells, expected 5');
});

test('a missing, repeated or misplaced separator row, or a blank line inside the table, fails', () => {
  const SEP = '| --- | --- | --- | --- | --- |';
  const lines = md().split('\n');
  const without = lines.filter((l) => l !== SEP).join('\n');
  has(check(without), 'line 2: the separator row must follow the header');
  has(check(`| ${HEADER.join(' | ')} |\n`), 'the separator row must follow the header');
  has(check(md([ROW.build, SEP, ...others('build')])), 'a second separator row');
  has(check(md().replace(SEP, '| --- | --- | --- | --- |')), 'the separator row needs 5 cells');
  has(check(md().replace(SEP, '| :--- | ---: | :---: | --- | - | --- |')), 'the separator row needs 5 cells');
  assert.deepEqual(check(md().replace(SEP, '| :--- | ---: | :---: | --- | - |')), []);
  has(check(md([ROW.build, '', ...others('build')])), 'a blank line splits the table');
  assert.deepEqual(check(`${md()}\n\n`), []);
  const real = fs.readFileSync(new URL('docs/ci-workflows.md', root), 'utf8').split('\n');
  has(checkTable([real[0], ...real.slice(2)].join('\n'), repoFiles()), 'the separator row must follow the header');
});

test('a workflow cell with empty link text fails', () => {
  has(check(replaced('build', '[Build]', '[ ]')), 'must be only links');
  has(check(replaced('build', '[Build]', '[]')), 'links no workflow file');
});

test('formatMean rounds to the nearest second, half up, as mm:ss; meanOf averages a sample', () => {
  assert.equal(formatMean(2.6), '00:03');
  assert.equal(formatMean(24.5), '00:25');
  assert.equal(formatMean(59.5), '01:00');
  assert.equal(formatMean(305 / 7), '00:44');
  assert.equal(formatMean(6000), '100:00');
  assert.equal(meanOf([]), null);
  assert.equal(meanOf(undefined), null);
  assert.equal(
    meanOf([
      [1, 'push', 2],
      [2, 'push', 4],
    ]),
    3,
  );
});

test('digestOf covers on and every job condition, and nothing else', () => {
  const doc = { name: 'x', on: { push: { branches: ['a'] } }, jobs: { j: { if: 'x', steps: [1] } } };
  assert.match(digestOf(doc), /^[0-9a-f]{16}$/);
  assert.equal(digestOf(doc), digestOf({ ...doc, name: 'y', jobs: { j: { if: 'x', steps: [2] } } }));
  assert.equal(digestOf({ on: { b: 1, a: 2 } }), digestOf({ on: { a: 2, b: 1 } }));
  assert.notEqual(digestOf(doc), digestOf({ ...doc, jobs: { j: {} } }));
  assert.notEqual(digestOf({ on: 'push' }), digestOf({ on: ['push'] }));
  assert.equal(digestOf({}), digestOf({ on: null, jobs: {} }));
});

test('isManualOnly and isCanceller read the YAML', () => {
  assert.equal(isManualOnly(FILES['hand.yaml']), true);
  assert.equal(isManualOnly({ on: 'workflow_dispatch' }), true);
  assert.equal(isManualOnly({ on: ['workflow_dispatch', 'push'] }), false);
  assert.equal(isManualOnly({}), false);
  assert.equal(isCanceller(CANCELLER), true);
  assert.equal(isCanceller({ jobs: { a: { if: false } } }), true);
  assert.equal(isCanceller({ jobs: {} }), false);
  assert.equal(isCanceller({}), false);
  assert.equal(isCanceller(FILES['build.yml']), false);
});

test('parseTable returns the rows of the table', () => {
  const { rows, errors } = parseTable(md());
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 6);
  assert.equal(rows[0].cells[4], '01:00');
});
