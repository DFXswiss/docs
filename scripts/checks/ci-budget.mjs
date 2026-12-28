// The default CI budget (CONTRIBUTING.md, "Default CI budget") per push or pull request update, measured as
// docs/ci-runner-budget.md describes, against the workflow cells of scripts/checks/ci-workflows.mjs.
//
// The scope is the branches this repository has, develop and main (no staging): every push to them with the release
// pull request develop -> main and all automatic follow-ups, and the default checks of a pull request update into
// them. CHANGES records real changes of each kind: a push to develop (which also updates an open release pull request
// develop -> main), an update of a feature pull request into develop, a pull request event into main (recorded on its
// own as well) and a push to main. Each run is the first attempt
// of an automatic run of that change, with every job of all pages of GET
// /repos/DFXswiss/docs/actions/runs/<id>/attempts/1/jobs (read 2026-12-19) and its total_count (jobCount). A job
// keeps the API's id, status, conclusion, runner_id, started_at and completed_at. totalOf() fails instead of guessing:
// - a job without a positive integer id, or one whose status is not completed, is unknown;
// - a job counts 0 only when it completed as skipped or cancelled with runner_id 0 (no runner was assigned);
//   every other job needs a runner_id and both times and counts completed_at - started_at, parallel jobs added;
// - a job ID twice with the same fields counts once, with other fields it conflicts; a run whose distinct job IDs are
//   fewer than its jobCount misses a page, so a repeated job never stands in for a missing one;
// - a run without a job is valid only when it is marked held (action_required: waiting for approval, no runner); it
//   counts 0 and heldRuns() lists it, since it is no proof that its check passed;
// - a retry (attempt 2 or later) or a run a person started by hand is no default CI and belongs in the report, not here.
// Queue time is never counted.
//
// coverageErrors() pins the triggers for every recorded change on its own: each workflow WORKFLOWS lets start for the
// change's kind must have a run in that change (a held run counts as recorded), unless the change names it in `absent`
// with the reason; a run of a retired workflow (RETIRED of ci-workflows.mjs) counts before, never after; every other
// run must be a workflow its kind starts. A new trigger, branch or event label thus fails until it is measured.
import { EXISTING_BRANCHES, RETIRED, WORKFLOWS } from './ci-workflows.mjs';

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
  // a pull request event into main (opened, reopened, edited, labeled), recorded on its own, also when a push to
  // develop caused it, as #172 opened by Auto release PR
  'pull_request main': [
    ['main', 'PR'],
    ['main', 'release PR'],
  ],
  'push main': [['main', 'push']],
};

const job = (id, runnerId, startedAt, completedAt) => ({
  id,
  status: 'completed',
  conclusion: 'success',
  runnerId,
  startedAt,
  completedAt,
});

// The changes recorded before light-checks.yml existed have no run of it.
const BEFORE_LIGHT_CHECKS = { 'light-checks.yml': 'the workflow did not exist yet' };

export const CHANGES = [
  {
    kind: 'push develop',
    sha: 'ed56550ae6fbfc8b3a305ca6d32fa1604ced439a',
    what: 'merge of #171 (2026-12-18); Auto Release PR opened release pull request #172 with GITHUB_TOKEN',
    absent: BEFORE_LIGHT_CHECKS,
    runs: [
      {
        id: 50355869511,
        file: 'dev.yaml',
        event: 'push',
        attempt: 1,
        jobCount: 1,
        jobs: [job(155344910876, 1000199116, '2026-12-18T18:02:32Z', '2026-12-18T18:03:20Z')],
      },
      {
        id: 50355869423,
        file: 'auto-release-pr.yaml',
        event: 'push',
        attempt: 1,
        jobCount: 1,
        jobs: [job(155344910656, 1000199117, '2026-12-18T18:02:33Z', '2026-12-18T18:02:40Z')],
      },
      // #172 opened by GITHUB_TOKEN: the run waits for approval and has no job
      {
        id: 50356034724,
        file: 'main-from-develop.yml',
        event: 'pull_request',
        attempt: 1,
        held: 'action_required',
        jobCount: 0,
        jobs: [],
      },
    ],
  },
  {
    kind: 'push develop',
    sha: '11d1b7fab140260c49b85eeafaf2dc5caca48a97',
    what: 'merge of #169 (2026-12-17); release pull request #163 synchronize, with the follow-ups of the retired guard',
    absent: BEFORE_LIGHT_CHECKS,
    runs: [
      {
        id: 50184524519,
        file: 'dev.yaml',
        event: 'push',
        attempt: 1,
        jobCount: 1,
        jobs: [job(154765686764, 1000195531, '2026-12-17T23:35:53Z', '2026-12-17T23:36:34Z')],
      },
      {
        id: 50184524553,
        file: 'auto-release-pr.yaml',
        event: 'push',
        attempt: 1,
        jobCount: 1,
        jobs: [job(154765686461, 1000195530, '2026-12-17T23:36:03Z', '2026-12-17T23:36:13Z')],
      },
      {
        id: 50184531202,
        file: 'main-from-develop.yml',
        event: 'pull_request',
        attempt: 1,
        jobCount: 1,
        jobs: [job(154765709307, 1000195537, '2026-12-17T23:35:49Z', '2026-12-17T23:35:53Z')],
      },
      {
        id: 50184531098,
        file: 'a38-pr-event.yml',
        event: 'pull_request',
        attempt: 1,
        jobCount: 1,
        jobs: [job(154765709037, 1000195536, '2026-12-17T23:36:01Z', '2026-12-17T23:36:05Z')],
      },
      {
        id: 50184597783,
        file: 'a38-guard.yml',
        event: 'workflow_run',
        attempt: 1,
        jobCount: 1,
        jobs: [job(154765938856, 1000195545, '2026-12-17T23:36:18Z', '2026-12-17T23:36:37Z')],
      },
    ],
  },
  {
    kind: 'pull_request develop',
    sha: '9cfa1a536bc4b9b0b3b9e5136b5579263e98522f',
    what: 'head of feature pull request #170: no run (GET /actions/runs?head_sha=<sha> total_count 0)',
    absent: BEFORE_LIGHT_CHECKS,
    runs: [],
  },
  {
    kind: 'pull_request main',
    sha: 'ed56550ae6fbfc8b3a305ca6d32fa1604ced439a',
    what: 'release pull request #172 opened with GITHUB_TOKEN: its run waits for approval and has no job',
    runs: [
      {
        id: 50356034724,
        file: 'main-from-develop.yml',
        event: 'pull_request',
        attempt: 1,
        held: 'action_required',
        jobCount: 0,
        jobs: [],
      },
    ],
  },
  {
    kind: 'push main',
    sha: '6a957675bead266da7a0dcba196ac0a19dbb5e3c',
    what: 'head of main after the release merge: no check run; PRD deploy is disabled, the last main run is of 2026-09-04',
    runs: [],
  },
];

const retiredFile = (file) => RETIRED.files.includes(file);
const sameJob = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function secondsOf(at, j) {
  if (j.status !== 'completed') throw new Error(`${at} job ${j.id} is ${j.status ?? 'without status'}, not final`);
  const assigned = Number.isSafeInteger(j.runnerId) && j.runnerId > 0;
  if ((j.conclusion === 'skipped' || j.conclusion === 'cancelled') && j.runnerId === 0) return 0;
  const start = Date.parse(j.startedAt ?? '');
  const end = Date.parse(j.completedAt ?? '');
  if (!assigned || !Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    throw new Error(`${at} job ${j.id} has no measured runner time`);
  }
  return (end - start) / 1000;
}

/** The runner seconds of a change; `after` leaves out the runs of retired workflows. */
export function totalOf(change, after = true) {
  const at = `${change.kind} ${change.sha.slice(0, 8)}`;
  const seen = new Map();
  let total = 0;
  for (const run of change.runs) {
    const where = `${at} run ${run.id}`;
    if (run.attempt !== 1) throw new Error(`${where} is attempt ${run.attempt}; report retries separately`);
    if (run.event === 'workflow_dispatch' && !run.automatic) {
      throw new Error(`${where} was started by hand; report manual runs separately`);
    }
    if (!Number.isInteger(run.jobCount) || run.jobCount < 0 || !Array.isArray(run.jobs)) {
      throw new Error(`${where} has no job count`);
    }
    if (run.jobCount === 0 && run.held !== 'action_required') {
      throw new Error(`${where} has no job and is not marked held`);
    }
    if (run.held !== undefined && (run.held !== 'action_required' || run.jobCount !== 0)) {
      throw new Error(`${where} is marked held but has jobs`);
    }
    const ids = new Map();
    for (const j of run.jobs) {
      if (!Number.isSafeInteger(j?.id) || j.id <= 0) throw new Error(`${where} has a job without an ID`);
      const before = ids.get(j.id) ?? seen.get(j.id);
      if (before && !sameJob(before, j)) throw new Error(`${where} job ${j.id} conflicts`);
      ids.set(j.id, j);
    }
    if (ids.size !== run.jobCount) throw new Error(`${where} is incomplete: ${ids.size} of ${run.jobCount} jobs`);
    for (const j of run.jobs) {
      if (seen.has(j.id)) continue;
      seen.set(j.id, j);
      const seconds = secondsOf(where, j);
      if (!(after && retiredFile(run.file))) total += seconds;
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

/** The runs held for approval: no runner time, and no passed check. */
export function heldRuns(changes = CHANGES) {
  const held = changes.flatMap((c) =>
    c.runs.filter((r) => r.held).map((r) => `${c.sha.slice(0, 8)} ${r.file} ${r.id}`),
  );
  return [...new Set(held)];
}

// The workflow files WORKFLOWS lets start automatically for a change kind.
export function expectedFiles(kind, workflows = WORKFLOWS, kinds = KINDS) {
  const files = new Set();
  for (const [file, entry] of Object.entries(workflows)) {
    for (const [branch, label] of kinds[kind]) {
      if (entry[branch] !== '—' && entry[branch].split(' + ').includes(label)) files.add(file);
    }
  }
  return files;
}

/** The trigger errors: a cell no change kind measures, or a recorded change whose runs do not match its cells. */
export function coverageErrors(changes = CHANGES, workflows = WORKFLOWS, branches = EXISTING_BRANCHES, kinds = KINDS) {
  const errors = [];
  const measured = new Set(Object.values(kinds).flatMap((pairs) => pairs.map(([b, l]) => `${b}|${l}`)));
  for (const [file, entry] of Object.entries(workflows)) {
    for (const branch of ['main', 'staging', 'develop']) {
      if (entry[branch] === '—') continue;
      for (const label of entry[branch].split(' + ')) {
        if (!measured.has(`${branch}|${label}`)) errors.push(`${file}: "${label}" on ${branch} has no measured change`);
      }
    }
  }
  for (const branch of branches) {
    if (!(`push ${branch}` in kinds)) errors.push(`branch ${branch} has no measured push`);
    if (!(`pull_request ${branch}` in kinds)) errors.push(`branch ${branch} has no measured pull request update`);
  }
  for (const kind of Object.keys(kinds)) {
    if (!changes.some((c) => c.kind === kind)) errors.push(`no recorded change of ${kind}`);
  }
  for (const change of changes) {
    const at = `${change.kind} ${change.sha.slice(0, 8)}`;
    if (!(change.kind in kinds)) {
      errors.push(`${at}: unknown change kind`);
      continue;
    }
    const want = expectedFiles(change.kind, workflows, kinds);
    const absent = change.absent ?? {};
    const got = new Set(change.runs.map((r) => r.file).filter((f) => !retiredFile(f)));
    for (const file of want) {
      if (!got.has(file) && !(typeof absent[file] === 'string' && absent[file].trim() !== '')) {
        errors.push(`${at}: no recorded run of ${file}`);
      }
    }
    for (const file of Object.keys(absent)) {
      if (!want.has(file) || got.has(file)) errors.push(`${at}: absent ${file} is no missing run of its kind`);
    }
    for (const file of got) if (!want.has(file)) errors.push(`${at}: ${file} ran but its cells do not start it`);
  }
  return errors;
}
