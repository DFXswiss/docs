// The default CI budget per push or pull request update (scripts/checks/ci-budget.mjs) against the recorded changes and
// the workflow cells of scripts/checks/ci-workflows.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  BUDGET_SECONDS,
  CHANGES,
  KINDS,
  budgetErrors,
  coverageErrors,
  expectedFiles,
  heldRuns,
  totalOf,
} from './ci-budget.mjs';
import { EXISTING_BRANCHES, WORKFLOWS } from './ci-workflows.mjs';

const root = new URL('../../', import.meta.url);
const short = (c) => `${c.kind} ${c.sha.slice(0, 8)}`;
const has = (errors, part) =>
  assert.ok(
    errors.some((e) => e.includes(part)),
    `${part} in ${JSON.stringify(errors)}`,
  );

test('every recorded change of develop and main keeps 600 runner-seconds', () => {
  assert.equal(BUDGET_SECONDS, 600);
  assert.deepEqual(budgetErrors(), []);
  assert.deepEqual([...EXISTING_BRANCHES].sort(), ['develop', 'main']);
  assert.deepEqual(Object.keys(KINDS).sort(), [
    'pull_request develop',
    'pull_request main',
    'push develop',
    'push main',
  ]);
});

test('the recorded totals, before and after the guard workflows were retired, and the held run', () => {
  const totals = (after) => Object.fromEntries(CHANGES.map((c) => [short(c), totalOf(c, after)]));
  assert.deepEqual(totals(false), {
    'push develop ed56550a': 55,
    'push develop 11d1b7fa': 78,
    'pull_request develop 9cfa1a53': 0,
    'pull_request main ed56550a': 0,
    'push main 6a957675': 0,
  });
  assert.deepEqual(totals(true), {
    'push develop ed56550a': 55,
    'push develop 11d1b7fa': 55,
    'pull_request develop 9cfa1a53': 0,
    'pull_request main ed56550a': 0,
    'push main 6a957675': 0,
  });
  // the held run of #172 belongs to the push to develop and to the pull request event into main; listed once
  assert.deepEqual(heldRuns(), ['ed56550a main-from-develop.yml 50356034724']);
});

test('every existing branch needs a measured push and pull request update', () => {
  const { 'pull_request main': _, ...noMainPr } = KINDS;
  const changes = CHANGES.filter((c) => c.kind !== 'pull_request main');
  has(
    coverageErrors(changes, WORKFLOWS, EXISTING_BRANCHES, noMainPr),
    'branch main has no measured pull request update',
  );
  has(coverageErrors(CHANGES.filter((c) => c.kind !== 'pull_request main')), 'no recorded change of pull_request main');
  // the release pull request check must be recorded for an update into main on its own
  const dropped = CHANGES.map((c) => (c.kind === 'pull_request main' ? { ...c, runs: [] } : c));
  has(coverageErrors(dropped), 'pull_request main ed56550a: no recorded run of main-from-develop.yml');
  // a change of a kind that KINDS does not know
  has(
    coverageErrors([...CHANGES, { kind: 'push x', sha: 'b'.repeat(40), runs: [] }]),
    'push x bbbbbbbb: unknown change kind',
  );
});

test('the recorded runs match the triggers of every workflow', () => {
  assert.deepEqual(coverageErrors(), []);
  assert.deepEqual([...expectedFiles('push develop')].sort(), [
    'auto-release-pr.yaml',
    'dev.yaml',
    'light-checks.yml',
    'main-from-develop.yml',
  ]);
  assert.deepEqual([...expectedFiles('pull_request develop')], ['light-checks.yml']);
  assert.deepEqual([...expectedFiles('pull_request main')], ['main-from-develop.yml']);
  assert.deepEqual([...expectedFiles('push main')], []);
});

test('a new or changed trigger fails until a change with it is measured', () => {
  const add = (file, cells) => ({ ...WORKFLOWS, [file]: { main: '—', staging: '—', develop: '—', ...cells } });
  has(
    coverageErrors(CHANGES, add('pr.yml', { develop: 'PR' })),
    'pull_request develop 9cfa1a53: no recorded run of pr.yml',
  );
  has(coverageErrors(CHANGES, add('pr.yml', { develop: 'PR after Review 1' })), 'no recorded run of pr.yml');
  has(coverageErrors(CHANGES, add('prd.yaml', { main: 'push' })), 'push main 6a957675: no recorded run of prd.yaml');
  has(coverageErrors(CHANGES, add('x.yml', { develop: 'push' })), 'push develop ed56550a: no recorded run of x.yml');
  has(coverageErrors(CHANGES, add('s.yml', { develop: 'schedule' })), '"schedule" on develop has no measured change');
  has(coverageErrors(CHANGES, add('c.yml', { develop: 'comment' })), '"comment" on develop');
  has(coverageErrors(CHANGES, add('r.yml', { develop: 'CI run' })), '"CI run" on develop');
  const gone = { ...WORKFLOWS, 'dev.yaml': { ...WORKFLOWS['dev.yaml'], develop: '—' } };
  has(coverageErrors(CHANGES, gone), 'push develop ed56550a: dev.yaml ran but its cells do not start it');
  has(coverageErrors(CHANGES, WORKFLOWS, new Set(['main', 'develop', 'staging'])), 'branch staging has no measured');
  has(coverageErrors(CHANGES.filter((c) => c.kind !== 'push main')), 'no recorded change of push main');
});

test('a run missing from one change fails although another change of its kind has it', () => {
  const without = (sha, file, { absent } = {}) =>
    CHANGES.map((c) =>
      c.sha.startsWith(sha)
        ? { ...c, runs: c.runs.filter((r) => r.file !== file), absent: { ...c.absent, ...absent } }
        : c,
    );
  const errors = coverageErrors(without('11d1b7fa', 'main-from-develop.yml'));
  assert.deepEqual(errors, ['push develop 11d1b7fa: no recorded run of main-from-develop.yml']);
  // dropping the held run of ed56550a fails too: a held run is recorded, never silently missing
  has(
    coverageErrors(without('ed56550a', 'main-from-develop.yml')),
    'ed56550a: no recorded run of main-from-develop.yml',
  );
  // a documented absence (no release pull request open) passes, an empty reason or a needless one fails
  const reason = { absent: { 'main-from-develop.yml': 'no release pull request was open' } };
  assert.deepEqual(coverageErrors(without('11d1b7fa', 'main-from-develop.yml', reason)), []);
  has(
    coverageErrors(without('11d1b7fa', 'main-from-develop.yml', { absent: { 'main-from-develop.yml': ' ' } })),
    'no recorded run',
  );
  has(coverageErrors(without('11d1b7fa', 'x', reason)), 'absent main-from-develop.yml is no missing run of its kind');
  has(coverageErrors(without('11d1b7fa', 'x', { absent: { 'y.yml': 'r' } })), 'absent y.yml is no missing run');
  // a retired workflow's run is allowed before and replaces no current run
  const retiredOnly = without('11d1b7fa', 'dev.yaml');
  has(coverageErrors(retiredOnly), '11d1b7fa: no recorded run of dev.yaml');
});

// One job as the jobs API returns it, of `seconds` runner time.
const job = (id, seconds, patch = {}) => ({
  id,
  status: 'completed',
  conclusion: 'success',
  runnerId: 7,
  startedAt: '2026-01-01T00:00:00Z',
  completedAt: new Date(Date.parse('2026-01-01T00:00:00Z') + seconds * 1000).toISOString(),
  ...patch,
});
const run = (id, jobs, patch = {}) => ({
  id,
  file: 'dev.yaml',
  event: 'push',
  attempt: 1,
  jobCount: jobs.length,
  jobs,
  ...patch,
});
// One change: 500 s in one run and two parallel jobs of `each` seconds in the other.
const change = (each, patch = {}) => ({
  kind: 'push develop',
  sha: 'a'.repeat(40),
  runs: [run(1, [job(11, 500)]), run(2, [job(21, each), job(22, each)], { file: 'auto-release-pr.yaml', ...patch })],
});

test('600 s keeps the budget, 601 s breaks it, parallel jobs add up', () => {
  assert.equal(totalOf(change(50)), 600);
  assert.deepEqual(budgetErrors([change(50)]), []);
  assert.deepEqual(budgetErrors([change(50.5)]), ['push develop aaaaaaaa: 601 s > 600 s']);
});

test('zero only for a completed skipped job or a job cancelled before a runner', () => {
  const only = (j) => totalOf(change(50, { jobs: [j], jobCount: 1 }));
  assert.equal(only(job(21, 9, { conclusion: 'skipped', runnerId: 0, startedAt: null, completedAt: null })), 500);
  assert.equal(only(job(21, 9, { conclusion: 'cancelled', runnerId: 0 })), 500);
  // cancelled after a runner started: counted up to the cancellation
  assert.equal(only(job(21, 9, { conclusion: 'cancelled' })), 509);
  assert.equal(only(job(21, 9, { conclusion: 'failure' })), 509);
  // no runner evidence is unknown, never zero
  for (const patch of [
    { runnerId: 0 },
    { conclusion: 'skipped', runnerId: null, startedAt: null, completedAt: null },
    { runnerId: null },
    { runnerId: undefined },
    { conclusion: 'cancelled', runnerId: null },
    { completedAt: null },
    { startedAt: undefined },
    { completedAt: '2025-12-31T23:59:59Z' },
  ]) {
    assert.throws(() => only(job(21, 9, patch)), /job 21 has no measured runner time/, JSON.stringify(patch));
  }
  // a queued or running job is not final
  for (const status of ['queued', 'in_progress', 'waiting', undefined]) {
    assert.throws(() => only(job(21, 9, { status, runnerId: 0 })), /not final/, String(status));
  }
  assert.throws(() => budgetErrors([change(50, { jobs: [job(21, 9, { completedAt: null })], jobCount: 1 })]));
});

test('a missing ID, a missing page, a conflicting duplicate, a retry or a manual run fails', () => {
  const at = (patch) => () => totalOf(change(50, patch));
  assert.throws(at({ jobs: [job(undefined, 1), job(22, 1)] }), /job without an ID/);
  assert.throws(at({ jobs: [job(0, 1), job(22, 1)] }), /job without an ID/);
  assert.throws(at({ jobCount: 3 }), /run 2 is incomplete: 2 of 3 jobs/);
  assert.throws(at({ jobCount: undefined }), /has no job count/);
  // a repeated job never stands in for a missing one
  assert.throws(at({ jobs: [job(21, 50), job(21, 50)], jobCount: 2 }), /incomplete: 1 of 2 jobs/);
  assert.throws(at({ jobs: [job(21, 50), job(21, 60)] }), /job 21 conflicts/);
  assert.throws(at({ attempt: 2 }), /attempt 2; report retries separately/);
  assert.throws(at({ event: 'workflow_dispatch' }), /started by hand; report manual runs separately/);
  assert.equal(totalOf(change(50, { event: 'workflow_dispatch', automatic: true })), 600);
  // the same job in two runs of a change, identical, counts once
  const shared = change(50);
  shared.runs[1].jobs[1] = job(11, 500);
  assert.equal(totalOf(shared), 550);
});

test('a run without a job counts only when it is marked held', () => {
  assert.equal(totalOf(change(50, { jobs: [], jobCount: 0, held: 'action_required' })), 500);
  assert.throws(() => totalOf(change(50, { jobs: [], jobCount: 0 })), /no job and is not marked held/);
  assert.throws(() => totalOf(change(50, { held: 'action_required' })), /marked held but has jobs/);
  assert.throws(() => totalOf(change(50, { jobs: [], jobCount: 0, held: 'queued' })), /not marked held|marked held/);
  assert.deepEqual(heldRuns([change(50, { jobs: [], jobCount: 0, held: 'action_required' })]), [
    'aaaaaaaa auto-release-pr.yaml 2',
  ]);
});

test('a retired workflow counts only before', () => {
  const retired = change(50, { file: 'a38-guard.yml' });
  assert.equal(totalOf(retired, false), 600);
  assert.equal(totalOf(retired, true), 500);
  assert.throws(() => totalOf(change(50, { file: 'a38-guard.yml', jobCount: 3 }), true), /incomplete/);
});

test('the guidance names the budget, the method and every recorded change', () => {
  const doc = fs.readFileSync(new URL('docs/ci-runner-budget.md', root), 'utf8');
  for (const c of CHANGES) assert.ok(doc.includes(c.sha.slice(0, 7)), c.sha);
  for (const part of ['600', 'attempts/1/jobs', 'action_required', 'scripts/checks/ci-budget.mjs', 'absent']) {
    assert.ok(doc.includes(part), part);
  }
  const contributing = fs.readFileSync(new URL('CONTRIBUTING.md', root), 'utf8');
  assert.ok(contributing.includes('docs/ci-runner-budget.md'));
});
