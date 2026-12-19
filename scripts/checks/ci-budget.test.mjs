// The default CI budget per push or pull request update (scripts/checks/ci-budget.mjs) against the recorded changes and
// the workflow cells of scripts/checks/ci-workflows.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { BUDGET_SECONDS, CHANGES, KINDS, budgetErrors, coverageErrors, expectedFiles, totalOf } from './ci-budget.mjs';
import { EXISTING_BRANCHES, WORKFLOWS } from './ci-workflows.mjs';

const root = new URL('../../', import.meta.url);
const short = (c) => `${c.kind} ${c.sha.slice(0, 8)}`;

test('every recorded change of develop and main keeps 600 runner-seconds', () => {
  assert.equal(BUDGET_SECONDS, 600);
  assert.deepEqual(budgetErrors(), []);
  assert.deepEqual([...EXISTING_BRANCHES].sort(), ['develop', 'main']);
  assert.deepEqual(Object.keys(KINDS).sort(), ['pull_request develop', 'push develop', 'push main']);
});

test('the recorded totals, before and after the guard workflows were retired', () => {
  const totals = (after) => Object.fromEntries(CHANGES.map((c) => [short(c), totalOf(c, after)]));
  assert.deepEqual(totals(false), {
    'push develop ed56550a': 55,
    'push develop 11d1b7fa': 78,
    'pull_request develop 9cfa1a53': 0,
    'push main 6a957675': 0,
  });
  assert.deepEqual(totals(true), {
    'push develop ed56550a': 55,
    'push develop 11d1b7fa': 55,
    'pull_request develop 9cfa1a53': 0,
    'push main 6a957675': 0,
  });
});

test('the recorded runs match the triggers of every workflow', () => {
  assert.deepEqual(coverageErrors(), []);
  assert.deepEqual([...expectedFiles('push develop')].sort(), [
    'auto-release-pr.yaml',
    'dev.yaml',
    'main-from-develop.yml',
  ]);
  assert.deepEqual([...expectedFiles('pull_request develop')], []);
  assert.deepEqual([...expectedFiles('push main')], []);
});

test('a new or changed trigger fails until a change with it is measured', () => {
  const add = (file, cells) => ({ ...WORKFLOWS, [file]: { main: '—', staging: '—', develop: '—', ...cells } });
  const has = (errors, part) =>
    assert.ok(
      errors.some((e) => e.includes(part)),
      `${part} in ${JSON.stringify(errors)}`,
    );
  has(coverageErrors(CHANGES, add('pr.yml', { develop: 'PR' })), 'pull_request develop: no recorded run of pr.yml');
  has(coverageErrors(CHANGES, add('pr.yml', { develop: 'PR after Review 1' })), 'no recorded run of pr.yml');
  has(coverageErrors(CHANGES, add('prd.yaml', { main: 'push' })), 'push main: no recorded run of prd.yaml');
  has(coverageErrors(CHANGES, add('x.yml', { develop: 'push' })), 'push develop: no recorded run of x.yml');
  has(coverageErrors(CHANGES, add('s.yml', { develop: 'schedule' })), '"schedule" on develop has no measured change');
  has(coverageErrors(CHANGES, add('c.yml', { develop: 'comment' })), '"comment" on develop');
  has(coverageErrors(CHANGES, add('r.yml', { develop: 'CI run' })), '"CI run" on develop');
  // a workflow that no longer starts on a push to develop, but ran for a recorded one
  const gone = { ...WORKFLOWS, 'dev.yaml': { ...WORKFLOWS['dev.yaml'], develop: '—' } };
  has(coverageErrors(CHANGES, gone), 'push develop: dev.yaml ran but its cells do not start it');
  // a branch without a measured push
  has(coverageErrors(CHANGES, WORKFLOWS, new Set(['main', 'develop', 'staging'])), 'branch staging has no measured');
  has(coverageErrors(CHANGES.filter((c) => c.kind !== 'push main')), 'no recorded change of push main');
});

// One change of 2 runs: 500 s in one job and `last` seconds in two parallel jobs of the other run.
const change = (last, extra = {}) => ({
  kind: 'push develop',
  sha: 'a'.repeat(40),
  runs: [
    {
      id: 1,
      file: 'dev.yaml',
      event: 'push',
      attempt: 1,
      jobCount: 1,
      jobs: [{ id: 11, runner: true, startedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T00:08:20Z' }],
    },
    {
      id: 2,
      file: 'auto-release-pr.yaml',
      event: 'push',
      attempt: 1,
      jobCount: 2,
      jobs: [
        { id: 21, runner: true, startedAt: '2026-01-01T00:00:00Z', completedAt: `2026-01-01T00:00:${last}Z` },
        { id: 22, runner: true, startedAt: '2026-01-01T00:00:00Z', completedAt: `2026-01-01T00:00:${last}Z` },
      ],
      ...extra,
    },
  ],
});

test('600 s keeps the budget, 601 s breaks it, parallel jobs add up', () => {
  assert.equal(totalOf(change(50)), 600);
  assert.deepEqual(budgetErrors([change(50)]), []);
  assert.deepEqual(budgetErrors([{ ...change('50.5'), sha: 'b'.repeat(40) }]), [
    'push develop bbbbbbbb: 601 s > 600 s',
  ]);
  assert.deepEqual(budgetErrors([change(51)]), ['push develop aaaaaaaa: 602 s > 600 s']);
});

test('an unknown, incomplete, retried or manual measurement fails instead of counting zero', () => {
  const at = (patch) => () => totalOf(change(50, patch));
  const job = (p) => ({ jobs: [{ id: 21, runner: true, startedAt: '2026-01-01T00:00:00Z', ...p }], jobCount: 1 });
  assert.throws(at(job({ completedAt: null })), /job 21 has no measured runner time/);
  assert.throws(at(job({ startedAt: undefined, completedAt: '2026-01-01T00:00:01Z' })), /no measured runner time/);
  assert.throws(at(job({ completedAt: '2025-12-31T23:59:59Z' })), /no measured runner time/);
  assert.throws(() => budgetErrors([change(50, job({ completedAt: null }))]), /no measured runner time/);
  assert.throws(at({ jobCount: 3 }), /run 2 is incomplete: 2 of 3 jobs/);
  assert.throws(at({ jobCount: undefined }), /incomplete/);
  assert.throws(at({ attempt: 2 }), /attempt 2; report retries separately/);
  assert.throws(at({ event: 'workflow_dispatch' }), /started by hand; report manual runs separately/);
  assert.equal(totalOf(change(50, { event: 'workflow_dispatch', automatic: true })), 600);
});

test('a job without a runner counts zero, a job ID counts once, a retired workflow counts only before', () => {
  const noRunner = { jobs: [{ id: 21, runner: false }], jobCount: 1 };
  assert.equal(totalOf(change(50, noRunner)), 500);
  const twice = change(50);
  twice.runs[1].jobs[1] = { ...twice.runs[1].jobs[0] };
  assert.equal(totalOf(twice), 550);
  const retired = change(50, { file: 'a38-guard.yml' });
  assert.equal(totalOf(retired, false), 600);
  assert.equal(totalOf(retired, true), 500);
  const held = change(50, { jobs: [], jobCount: 0 });
  assert.equal(totalOf(held), 500);
});

test('the guidance names the budget, the method and every recorded change', () => {
  const doc = fs.readFileSync(new URL('docs/ci-runner-budget.md', root), 'utf8');
  for (const c of CHANGES) assert.ok(doc.includes(c.sha.slice(0, 7)), c.sha);
  for (const part of ['600', 'attempts/1/jobs', 'action_required', 'scripts/checks/ci-budget.mjs']) {
    assert.ok(doc.includes(part), part);
  }
  const contributing = fs.readFileSync(new URL('CONTRIBUTING.md', root), 'utf8');
  assert.ok(contributing.includes('docs/ci-runner-budget.md'));
});
