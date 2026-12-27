// The light checks (.github/workflows/light-checks.yml) run on develop and on a pull request with the same content, and
// a dispatched run reports its result as a commit status of its head (CONTRIBUTING.md, "Light checks").
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import yaml from 'js-yaml';

const root = new URL('../../', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, root), 'utf8');
const FILE = '.github/workflows/light-checks.yml';
const CONTEXT = 'light checks / check (workflow_dispatch)';
const workflow = yaml.safeLoad(read(FILE));
const { steps, ...job } = workflow.jobs.check;
const DISPATCHED = "github.event_name == 'workflow_dispatch'";
const [guard, start] = steps;
const result = steps[steps.length - 1];
const checks = steps.slice(2, -1);

const HEAD = 'a'.repeat(40);
const TIP = 'b'.repeat(40);

// Runs a step's script as GitHub does, with a `gh` that records its arguments and fails the first `failures` calls.
function run(step, env, failures = 0) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'light-checks-'));
  try {
    const calls = path.join(directory, 'calls');
    const script = `#!/bin/bash\nprintf '%s\\n' "$*" >> "${calls}"\n[ "$(wc -l < "${calls}")" -gt ${failures} ]\n`;
    fs.writeFileSync(path.join(directory, 'gh'), script, { mode: 0o755 });
    fs.writeFileSync(path.join(directory, 'sleep'), '#!/bin/bash\n', { mode: 0o755 });
    const { status, stdout } = spawnSync('bash', ['-e', '-c', step.run], {
      encoding: 'utf8',
      env: {
        PATH: `${directory}:${process.env.PATH}`,
        GITHUB_REPOSITORY: 'o/r',
        GITHUB_SERVER_URL: 'https://github.com',
        GITHUB_RUN_ID: '7',
        CONTEXT,
        ...env,
      },
    });
    const lines = fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').trim().split('\n') : [];
    return { status, stdout, lines };
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test('the checks run in full on every event they start for', () => {
  assert.deepEqual(workflow.on.push, { branches: ['develop'] });
  assert.deepEqual(Object.keys(workflow.on).sort(), ['push', 'workflow_dispatch']);
  assert.deepEqual(Object.keys(workflow.on.workflow_dispatch.inputs), ['head', 'pr']);
  assert.equal(job.if, undefined);
  for (const step of checks) assert.equal(step.if, undefined, step.name);
  assert.deepEqual(
    checks.filter((step) => step.run).map((step) => step.run),
    ['npm ci', 'npm test', 'node scripts/response-times/update.js --check', 'npm run build'],
  );
});

test('a push replaces no run of an earlier push', () => {
  assert.equal(
    workflow.concurrency.group,
    "light-checks-${{ github.event_name == 'push' && github.sha || github.ref }}",
  );
  assert.equal(workflow.concurrency['cancel-in-progress'], "${{ github.event_name == 'workflow_dispatch' }}");
});

test('the A38 job and the lifecycle of the Hub name this job', () => {
  const required = JSON.parse(read('.github/a38.json')).jobs;
  assert.equal(required.length, 1);
  assert.deepEqual([required[0].workflow, required[0].job], [FILE, 'check']);
  const commands = checks.filter((step) => step.run).map((step) => step.run);
  assert.equal(required[0].command, commands.join(' && '));
  const { lifecycle } = JSON.parse(read('.github/pr-guard.json'));
  assert.deepEqual(lifecycle, {
    enabled: true,
    auto_ready: false,
    required_workflows: [FILE],
    ignored_workflows: [],
    required_checks: { [FILE]: [job.name] },
    light_workflows: [FILE],
  });
});

test('only a dispatched run posts a status: pending before the checkout, the result last', () => {
  assert.equal(guard.if, DISPATCHED);
  assert.equal(start.if, DISPATCHED);
  assert.equal(result.if, `always() && ${DISPATCHED}`);
  assert.equal(start.env.RESULT, 'pending');
  assert.equal(result.env.RESULT, '${{ job.status }}');
  assert.equal(result.run, start.run);
  for (const step of [start, result]) {
    assert.equal(step.env.CONTEXT, CONTEXT);
    assert.equal(step.env.HEAD_INPUT, '${{ inputs.head }}');
    assert.equal(step.env.COMMIT, '${{ github.sha }}');
    assert.ok(!step.run.includes('${{'), 'values reach the script through env');
  }
  assert.deepEqual(job.permissions, { contents: 'read', statuses: 'write' });
  const checkout = checks.find((step) => step.uses?.startsWith('actions/checkout@'));
  assert.equal(checkout.with['persist-credentials'], false);
});

test('a dispatch whose head is no longer the tip fails', () => {
  assert.equal(run(guard, { HEAD_INPUT: HEAD, COMMIT: HEAD }).status, 0);
  const moved = run(guard, { HEAD_INPUT: HEAD, COMMIT: TIP });
  assert.equal(moved.status, 1);
  assert.match(moved.stdout, /the branch moved/);
});

test('each result is posted on the head the dispatch named', () => {
  const states = { pending: 'pending', success: 'success', failure: 'failure', cancelled: 'error', other: 'error' };
  for (const [RESULT, state] of Object.entries(states)) {
    const { status, lines } = run(result, { RESULT, HEAD_INPUT: HEAD, COMMIT: TIP });
    assert.equal(status, 0, RESULT);
    assert.equal(lines.length, 1, RESULT);
    assert.ok(lines[0].startsWith(`api -X POST repos/o/r/statuses/${HEAD} -f state=${state} -f context=${CONTEXT} `));
    assert.ok(lines[0].endsWith('-f target_url=https://github.com/o/r/actions/runs/7'));
  }
  for (const HEAD_INPUT of ['', 'develop', `${HEAD}/x`]) {
    const { lines } = run(result, { RESULT: 'failure', HEAD_INPUT, COMMIT: TIP });
    assert.ok(lines[0].includes(`/statuses/${TIP} `), HEAD_INPUT);
  }
});

test('a post is tried three times; only a lost result fails the step', () => {
  const env = { HEAD_INPUT: HEAD, COMMIT: HEAD };
  const third = run(result, { ...env, RESULT: 'success' }, 2);
  assert.deepEqual([third.status, third.lines.length], [0, 3]);
  const lost = run(result, { ...env, RESULT: 'success' }, 3);
  assert.deepEqual([lost.status, lost.lines.length], [1, 3]);
  assert.match(lost.stdout, /::error::/);
  const pending = run(start, { ...env, RESULT: 'pending' }, 3);
  assert.deepEqual([pending.status, pending.lines.length], [0, 3]);
  assert.match(pending.stdout, /::warning::/);
});
