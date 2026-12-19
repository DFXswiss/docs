// The default CI budget (CONTRIBUTING.md, "Default CI budget") per push or pull request update, measured as
// docs/ci-runner-budget.md describes, against the workflow cells of scripts/checks/ci-workflows.mjs.
//
// The scope is the branches this repository has, develop and main (no staging): every push to them with the release
// pull request develop -> main and all automatic follow-ups, and the default checks of a pull request update into
// them. CHANGES records real changes of each kind: a push to develop (which also updates an open release pull request
// develop -> main), an update of a feature pull request into develop and a push to main. Each run
// is the first attempt of an automatic run of that change, with every job of all pages of GET
// /repos/DFXswiss/docs/actions/runs/<id>/attempts/1/jobs (read 2026-12-19). A job's runner time is completed_at -
// started_at in whole seconds, parallel jobs added; a job without a runner (skipped, or cancelled before one started)
// counts 0, queue time is never counted. totalOf() fails instead of guessing:
// - a job that is not completed, or a job with a runner but without both times, is unknown, never zero;
// - a run whose recorded jobs are fewer than its job count (a missing page) is incomplete;
// - a retry (attempt 2 or later) or a run a person started by hand is no default CI and belongs in the report, not here.
// A job ID that appears twice counts once. A run held for approval (action_required) has no job and uses no runner;
// it is no proof that its check passed (docs/ci-runner-budget.md).
//
// coverageErrors() pins the triggers: every workflow that WORKFLOWS lets start automatically for a change kind must
// have a run in a recorded change of that kind, and every recorded run must be such a workflow (or a retired one, which
// counts before, never after). A new trigger, branch or event label thus fails until a change with it is measured.
import { DEFAULT_BRANCH, EXISTING_BRANCHES, RETIRED, WORKFLOWS } from './ci-workflows.mjs';

export const BUDGET_SECONDS = 600;

// The change kinds and which cells of WORKFLOWS start a run for them. A push to develop updates the open release pull
// request develop -> main as well, so the main cell's pull request labels belong to it. A label without a kind here
// (schedule, comment, CI run, a push to another branch) is not measured: coverageErrors() reports it.
export const KINDS = {
  'push develop': [
    ['develop', 'push'],
    ['main', 'PR'],
    ['main', 'release PR'],
  ],
  'pull_request develop': [
    ['develop', 'PR'],
    ['develop', 'PR after Review 1'],
  ],
  'push main': [['main', 'push']],
};

const job = (id, name, startedAt, completedAt, runner = true) => ({ id, name, startedAt, completedAt, runner });

export const CHANGES = [
  {
    kind: 'push develop',
    sha: 'ed56550ae6fbfc8b3a305ca6d32fa1604ced439a',
    what: 'merge of #171 (2026-12-18); Auto Release PR opened release pull request #172 with GITHUB_TOKEN',
    runs: [
      {
        id: 50355869511,
        file: 'dev.yaml',
        event: 'push',
        attempt: 1,
        jobCount: 1,
        jobs: [job(155344910876, 'Build + wrangler pages deploy', '2026-12-18T18:02:32Z', '2026-12-18T18:03:20Z')],
      },
      {
        id: 50355869423,
        file: 'auto-release-pr.yaml',
        event: 'push',
        attempt: 1,
        jobCount: 1,
        jobs: [job(155344910656, 'Create Release PR', '2026-12-18T18:02:33Z', '2026-12-18T18:02:40Z')],
      },
      // #172 opened: the run waits for approval (action_required) and has no job
      { id: 50356034724, file: 'main-from-develop.yml', event: 'pull_request', attempt: 1, jobCount: 0, jobs: [] },
    ],
  },
  {
    kind: 'push develop',
    sha: '11d1b7fab140260c49b85eeafaf2dc5caca48a97',
    what: 'merge of #169 (2026-12-17); release pull request #163 synchronize, with the follow-ups of the retired guard',
    runs: [
      {
        id: 50184524519,
        file: 'dev.yaml',
        event: 'push',
        attempt: 1,
        jobCount: 1,
        jobs: [job(154765686764, 'Build + wrangler pages deploy', '2026-12-17T23:35:53Z', '2026-12-17T23:36:34Z')],
      },
      {
        id: 50184524553,
        file: 'auto-release-pr.yaml',
        event: 'push',
        attempt: 1,
        jobCount: 1,
        jobs: [job(154765686461, 'Create Release PR', '2026-12-17T23:36:03Z', '2026-12-17T23:36:13Z')],
      },
      {
        id: 50184531202,
        file: 'main-from-develop.yml',
        event: 'pull_request',
        attempt: 1,
        jobCount: 1,
        jobs: [job(154765709307, 'Main only from develop', '2026-12-17T23:35:49Z', '2026-12-17T23:35:53Z')],
      },
      {
        id: 50184531098,
        file: 'a38-pr-event.yml',
        event: 'pull_request',
        attempt: 1,
        jobCount: 1,
        jobs: [job(154765709037, 'event', '2026-12-17T23:36:01Z', '2026-12-17T23:36:05Z')],
      },
      {
        id: 50184597783,
        file: 'a38-guard.yml',
        event: 'workflow_run',
        attempt: 1,
        jobCount: 1,
        jobs: [job(154765938856, 'guard', '2026-12-17T23:36:18Z', '2026-12-17T23:36:37Z')],
      },
    ],
  },
  {
    kind: 'pull_request develop',
    sha: '9cfa1a536bc4b9b0b3b9e5136b5579263e98522f',
    what: 'head of feature pull request #170: no run (GET /actions/runs?head_sha=<sha> total_count 0)',
    runs: [],
  },
  {
    kind: 'push main',
    sha: '6a957675bead266da7a0dcba196ac0a19dbb5e3c',
    what: 'head of main after the release merge: no check run; PRD deploy is disabled, the last main run is of 2026-09-04',
    runs: [],
  },
];

const retiredFile = (file) => RETIRED.files.includes(file);

function secondsOf(at, j) {
  if (!j.runner) return 0;
  const start = Date.parse(j.startedAt ?? '');
  const end = Date.parse(j.completedAt ?? '');
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    throw new Error(`${at} job ${j.id} has no measured runner time`);
  }
  return (end - start) / 1000;
}

/** The runner seconds of a change; `after` leaves out the runs of retired workflows. */
export function totalOf(change, after = true) {
  const at = `${change.kind} ${change.sha.slice(0, 8)}`;
  const seen = new Set();
  let total = 0;
  for (const run of change.runs) {
    if (run.attempt !== 1) throw new Error(`${at} run ${run.id} is attempt ${run.attempt}; report retries separately`);
    if (run.event === 'workflow_dispatch' && !run.automatic) {
      throw new Error(`${at} run ${run.id} was started by hand; report manual runs separately`);
    }
    if (!Number.isInteger(run.jobCount) || !Array.isArray(run.jobs) || run.jobs.length !== run.jobCount) {
      throw new Error(`${at} run ${run.id} is incomplete: ${run.jobs?.length ?? 'no'} of ${run.jobCount} jobs`);
    }
    if (after && retiredFile(run.file)) continue;
    for (const j of run.jobs) {
      if (seen.has(j.id)) continue;
      seen.add(j.id);
      total += secondsOf(`${at} run ${run.id}`, j);
    }
  }
  return total;
}

/** The budget errors of the changes (empty when every change keeps the budget). */
export function budgetErrors(changes = CHANGES, after = true, budget = BUDGET_SECONDS) {
  return changes
    .map((change) => ({ change, total: totalOf(change, after) }))
    .filter(({ total }) => total > budget)
    .map(({ change, total }) => `${change.kind} ${change.sha.slice(0, 8)}: ${total} s > ${budget} s`);
}

// The workflow files WORKFLOWS lets start automatically for a change kind.
export function expectedFiles(kind, workflows = WORKFLOWS) {
  const files = new Set();
  for (const [file, entry] of Object.entries(workflows)) {
    for (const [branch, label] of KINDS[kind]) {
      if (entry[branch] !== '—' && entry[branch].split(' + ').includes(label)) files.add(file);
    }
  }
  return files;
}

/** The trigger errors: a cell no change kind measures, or a change kind whose recorded runs do not match its cells. */
export function coverageErrors(changes = CHANGES, workflows = WORKFLOWS, branches = EXISTING_BRANCHES) {
  const errors = [];
  const measured = new Set(Object.values(KINDS).flatMap((pairs) => pairs.map(([b, l]) => `${b}|${l}`)));
  for (const [file, entry] of Object.entries(workflows)) {
    for (const branch of ['main', 'staging', 'develop']) {
      if (entry[branch] === '—') continue;
      for (const label of entry[branch].split(' + ')) {
        if (!measured.has(`${branch}|${label}`)) errors.push(`${file}: "${label}" on ${branch} has no measured change`);
      }
    }
  }
  for (const branch of branches) {
    if (!(`push ${branch}` in KINDS)) errors.push(`branch ${branch} has no measured push`);
  }
  if (!(`pull_request ${DEFAULT_BRANCH}` in KINDS)) errors.push('no measured pull request update');
  for (const kind of Object.keys(KINDS)) {
    const recorded = changes.filter((c) => c.kind === kind);
    if (recorded.length === 0) {
      errors.push(`no recorded change of ${kind}`);
      continue;
    }
    const want = expectedFiles(kind, workflows);
    const got = new Set(recorded.flatMap((c) => c.runs.map((r) => r.file)).filter((f) => !retiredFile(f)));
    for (const file of want) if (!got.has(file)) errors.push(`${kind}: no recorded run of ${file}`);
    for (const file of got) if (!want.has(file)) errors.push(`${kind}: ${file} ran but its cells do not start it`);
  }
  for (const change of changes) if (!(change.kind in KINDS)) errors.push(`unknown change kind ${change.kind}`);
  return errors;
}
