// The CI workflow table (docs/ci-workflows.md) against the workflow files (.github/workflows/*.yml and *.yaml).
//
// The file is one table and nothing else, of five columns: the workflow (a short name linked to its YAML; one row may
// link several files that share the other cells), what starts it automatically for each of the branches main, staging
// and develop, and its mean active runtime. A branch cell names only automatic starts that do work, as labels joined
// by ` + `, or is `—`:
// - `push`: a push to that branch;
// - `PR`: a pull request into that branch (the target branch); `release PR`: only the release pull request into it,
//   as its job conditions require (every job's condition is on github.base_ref of that branch and on github.head_ref);
// - `PR after Review 1`: a pull request into develop once its Review 1 comment exists (a gate that starts on the
//   comment, or a workflow it dispatches with a `head` input, both count as automatic);
// - `schedule`, `comment`, `CI run`: schedule, issue_comment and workflow_run, which GitHub takes from the default
//   branch's file only, so they belong to the develop cell.
// This repository has no staging branch (EXISTING_BRANCHES), so no workflow starts there. Every cell of a workflow
// that starts only by hand (workflow_dispatch), of a workflow disabled on GitHub and of a canceller (every job skipped
// on every trigger) is `—`.
// WORKFLOWS holds the canonical cells of every file and the digest of its full triggers and job conditions; SAMPLES
// holds the measured runs. checkTable() fails when
// - a workflow file is linked by no row or by two, a link names no workflow file, or a row without a link is no
//   GitHub-managed workflow of DYNAMIC (a one-to-one match); also a file without a WORKFLOWS entry and an entry
//   without a file;
// - a branch cell differs from the canonical cell of a file of its row (a swapped or missing branch included);
// - the digest of a file's `on` and the `if` of each of its jobs (digestOf) differs from WORKFLOWS: any change of an
//   event, activity type, branch, path, cron, input or job condition, that is of the startup logic, fails until its
//   cells are reviewed and its digest updated;
// - the canonical cells contradict the YAML by the rules of the labels above (checkEntry);
// - the runtime cell is not `—` for a canceller or a workflow without a sample, or not the mm:ss of the mean of its
//   SAMPLES (rounded to the nearest second, half up) for every other one;
// - a SAMPLES entry is missing, names no workflow, or holds an invalid, repeated or surplus run;
// - anything but the table is in the file.
//
// The live settings below are no part of the repository and were read from the GitHub REST API (cutoff
// 2026-12-17T22:14:17Z): GET /repos/DFXswiss/docs (default_branch develop) and GET
// /repos/DFXswiss/docs/actions/workflows (state). prd.yaml is disabled_manually. The registration pr.yaml has no file
// and is not listed; no GitHub-managed (dynamic) workflow is registered.
import { createHash } from 'node:crypto';

export const DEFAULT_BRANCH = 'develop';
export const BRANCHES = ['main', 'staging', 'develop'];
// The branches this repository has; a column of any other branch is `—` in every row.
export const EXISTING_BRANCHES = new Set(['main', 'develop']);
export const DISABLED = new Set(['prd.yaml']);
export const MAX_SAMPLE = 20;

// Samples: [run id, event, active seconds] per workflow, newest first. Method: GitHub Actions REST API, cutoff
// 2026-12-17T22:14:17Z. Per workflow GET /repos/DFXswiss/docs/actions/workflows/<file>/runs?status=success&per_page=100
// created 2026-11-18 to the cutoff; of these first attempts only (run_attempt = 1, re-runs excluded), the latest up to
// 20 whose successful jobs have a positive interval union. Per run GET /actions/runs/<id>/jobs?per_page=100; the active
// time of a run is the length of the union of the start-to-end intervals of its successful jobs, so queue time and gaps
// between jobs are not counted and parallel jobs are not counted twice. Cancelled, failed and all-skipped runs do not
// count. The mean is the arithmetic mean of these active times; an empty sample shows `—`.
// Counts: a38-guard.yml 20, a38-pr-event.yml 5, auto-release-pr.yaml 9, dev.yaml 7, main-from-develop.yml 4,
// prd.yaml 0 (disabled, no run in the window). The oldest auto-release-pr.yaml run (44224828048) is a workflow_dispatch
// run from another branch with another job; it is part of the measurement as delivered, and without it the cell would
// show the same 00:07 (53 / 8 seconds).
// Reproduce: repeat the queries with the same filters and cutoff; later runs change the sample, so a new measurement
// replaces a whole entry here, and the table cell follows. Limits: the samples are small (n below 20 for all but the
// guard), runner speed varies between runs, and the mean is no limit and no estimate of one run.
export const SAMPLES = {
  'a38-guard.yml': [
    [50166643159, 'workflow_run', 16],
    [50166147847, 'issue_comment', 33],
    [50164684276, 'issue_comment', 21],
    [50159640366, 'schedule', 18],
    [50108630478, 'workflow_run', 13],
    [50108326320, 'issue_comment', 16],
    [50107534654, 'schedule', 38],
    [50107236474, 'issue_comment', 34],
    [50106284454, 'issue_comment', 28],
    [50105999841, 'issue_comment', 35],
    [50033140836, 'schedule', 23],
    [49966433203, 'schedule', 18],
    [49924627424, 'schedule', 16],
    [49832645596, 'schedule', 26],
    [49769939185, 'workflow_run', 20],
    [49749514243, 'issue_comment', 31],
    [49749263819, 'issue_comment', 25],
    [49748270236, 'workflow_run', 18],
    [49714306704, 'schedule', 36],
    [49677242295, 'issue_comment', 30],
  ],
  'a38-pr-event.yml': [
    [50166617235, 'pull_request', 3],
    [50108463888, 'pull_request', 2],
    [49769913311, 'pull_request', 3],
    [49748249539, 'pull_request', 3],
    [49010136717, 'pull_request', 2],
  ],
  'auto-release-pr.yaml': [
    [50166605676, 'push', 4],
    [50108449559, 'push', 6],
    [49769901932, 'push', 6],
    [49748243072, 'push', 7],
    [49532095557, 'push', 7],
    [49011430176, 'push', 7],
    [49010132076, 'push', 10],
    [48979717161, 'push', 6],
    [44224828048, 'workflow_dispatch', 7],
  ],
  'dev.yaml': [
    [50166605785, 'push', 43],
    [50108449446, 'push', 55],
    [49769901839, 'push', 42],
    [49748242922, 'push', 48],
    [49532095731, 'push', 34],
    [49011430178, 'push', 36],
    [49010132093, 'push', 47],
  ],
  'main-from-develop.yml': [
    [50166617218, 'pull_request', 4],
    [50108463934, 'pull_request', 2],
    [49769913221, 'pull_request', 4],
    [49748249639, 'pull_request', 5],
  ],
  'prd.yaml': [],
};

const NONE = '—';
const cells = (main, staging, develop) => ({ main, staging, develop });
const OFF = cells(NONE, NONE, NONE);

// GitHub-managed workflows without a file that run today: the workflow cell and the branch cells of their row. None is
// registered in this repository.
export const DYNAMIC = {};

// The canonical branch cells and the digest (digestOf) of every workflow file.
export const WORKFLOWS = {
  'a38-guard.yml': { ...cells(NONE, NONE, 'schedule + comment + CI run'), digest: 'e602742101c52710' },
  'a38-pr-event.yml': { ...cells('release PR', NONE, NONE), digest: 'b5337f4066f6621d' },
  'auto-release-pr.yaml': { ...cells(NONE, NONE, 'push'), digest: 'b2045aa0e588d830' },
  'dev.yaml': { ...cells(NONE, NONE, 'push'), digest: '1733629986babd6d' },
  'main-from-develop.yml': { ...cells('PR', NONE, NONE), digest: '839d69e54206e107' },
  'prd.yaml': { ...OFF, digest: '3757434f9ab18332' },
};

export const HEADER = ['Workflow', ...BRANCHES, 'Ø mm:ss'];
const LABELS = ['push', 'PR', 'release PR', 'PR after Review 1', 'schedule', 'comment', 'CI run'];

// The job condition of a canceller: false on both of its triggers (push and pull_request closed).
const CANCELLER_IF = "github.event_name != 'push' && github.event_name != 'pull_request'";

export function formatMean(seconds) {
  const s = Math.round(seconds);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// The mean active seconds of a sample, or null without a run.
export function meanOf(sample) {
  if (!sample || sample.length === 0) return null;
  return sample.reduce((sum, [, , seconds]) => sum + seconds, 0) / sample.length;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, canonical(value[k])]),
    );
  }
  return value ?? null;
}

// SHA-256 (first 16 hex digits) of the canonical JSON of `on` and the `if` of every job (null without one).
export function digestOf(doc) {
  const ifs = Object.fromEntries(Object.entries(doc.jobs ?? {}).map(([id, j]) => [id, j.if ?? null]));
  const text = JSON.stringify(canonical({ on: doc.on, ifs }));
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

function eventsOf(on) {
  if (typeof on === 'string') return { [on]: null };
  if (Array.isArray(on)) return Object.fromEntries(on.map((e) => [e, null]));
  return on ?? {};
}

const conditionsOf = (doc) => Object.values(doc.jobs ?? {}).map((j) => String(j.if));

export function isCanceller(doc) {
  const conds = conditionsOf(doc);
  return conds.length > 0 && conds.every((c) => c === CANCELLER_IF || c === 'false');
}

export function isManualOnly(doc) {
  const events = Object.keys(eventsOf(doc.on));
  return events.length > 0 && events.every((e) => e === 'workflow_dispatch');
}

// Whether a push or pull_request filter of a trigger matches a branch. A push filter of tags alone (tags or
// tags-ignore without branches or branches-ignore) starts nothing on a branch push.
function matches(cfg, branch) {
  if (cfg?.branches) return cfg.branches.includes(branch);
  if (cfg?.['branches-ignore']) return !cfg['branches-ignore'].includes(branch);
  return !(cfg?.tags || cfg?.['tags-ignore']);
}

// Whether the job conditions limit a pull request into a branch to the release pull request: every job's condition
// names github.base_ref of that branch together with github.head_ref, in either order. One job without such a
// condition runs on every pull request into the branch.
function releaseOnly(doc, branch) {
  const conds = conditionsOf(doc);
  return (
    conds.length > 0 &&
    conds.every((c) => c.includes(`github.base_ref == '${branch}'`) && c.includes("github.head_ref == '"))
  );
}

// The labels the YAML gives a branch cell, by the rules at the top of this file: none for a workflow that starts only
// by hand, is disabled on GitHub or only skips.
export function expectedLabels(file, doc, branch) {
  const on = eventsOf(doc.on);
  const ifs = conditionsOf(doc).join('\n');
  const labels = new Set();
  if (!EXISTING_BRANCHES.has(branch)) return labels;
  if (isManualOnly(doc) || DISABLED.has(file) || isCanceller(doc)) return labels;
  if ('push' in on && matches(on.push, branch)) labels.add('push');
  if ('pull_request' in on && matches(on.pull_request, branch)) {
    labels.add(releaseOnly(doc, branch) ? 'release PR' : 'PR');
  }
  if (branch === DEFAULT_BRANCH) {
    const gate = ifs.includes('First review with ') || 'head' in (on.workflow_dispatch?.inputs ?? {});
    if (gate) labels.add('PR after Review 1');
    if ('schedule' in on) labels.add('schedule');
    if ('issue_comment' in on && !gate) labels.add('comment');
    if ('workflow_run' in on) labels.add('CI run');
  }
  return labels;
}

export function parseCell(cell) {
  if (cell === NONE) return { labels: new Set() };
  const parts = cell.split(' + ');
  const bad = parts.find((p) => !LABELS.includes(p));
  if (bad !== undefined) return { error: `unknown label "${bad}" (allowed: ${LABELS.join(', ')}, ${NONE})` };
  if (new Set(parts).size !== parts.length) return { error: `a label repeats in "${cell}"` };
  return { labels: new Set(parts) };
}

// The errors of a WORKFLOWS entry against its YAML.
export function checkEntry(file, doc, entry) {
  const errors = [];
  const actual = digestOf(doc);
  if (entry.digest !== actual) {
    errors.push(`${file}: triggers or job conditions changed (digest ${actual}); review its cells and digest`);
  }
  for (const branch of BRANCHES) {
    const cell = parseCell(entry[branch]);
    if (cell.error) {
      errors.push(`${file} ${branch}: ${cell.error}`);
      continue;
    }
    const want = [...expectedLabels(file, doc, branch)].sort().join(' + ');
    const got = [...cell.labels].sort().join(' + ');
    if (want !== got) errors.push(`${file} ${branch}: the YAML gives "${want || NONE}", the cell "${entry[branch]}"`);
  }
  return errors;
}

// The errors of one SAMPLES entry: at most MAX_SAMPLE runs, each [positive integer run id, event, positive integer
// seconds], no run twice.
export function checkSample(file, sample) {
  if (!Array.isArray(sample)) return [`invalid sample for ${file}`];
  const errors = [];
  if (sample.length > MAX_SAMPLE) errors.push(`sample for ${file} holds ${sample.length} runs, at most ${MAX_SAMPLE}`);
  const ids = new Set();
  for (const run of sample) {
    const ok =
      Array.isArray(run) &&
      run.length === 3 &&
      Number.isSafeInteger(run[0]) &&
      run[0] > 0 &&
      typeof run[1] === 'string' &&
      run[1] !== '' &&
      Number.isInteger(run[2]) &&
      run[2] > 0;
    if (!ok) {
      errors.push(`invalid run ${JSON.stringify(run)} in the sample for ${file}`);
      continue;
    }
    if (ids.has(run[0])) errors.push(`run ${run[0]} repeats in the sample for ${file}`);
    ids.add(run[0]);
  }
  return errors;
}

// The rows of the table; the file holds nothing else. The table is one block of lines: the header, directly after it
// the one separator row of HEADER.length cells, then the rows; a blank line inside it would split it.
export function parseTable(md) {
  const errors = [];
  const rows = [];
  let header = null;
  let separator = false;
  let blank = false;
  md.split('\n').forEach((line, i) => {
    const at = `line ${i + 1}`;
    if (line.trim() === '') {
      if (header) blank = true;
      return;
    }
    if (!line.startsWith('|')) {
      errors.push(`${at}: the file holds only the table: ${line}`);
      return;
    }
    if (blank) errors.push(`${at}: a blank line splits the table`);
    blank = false;
    const parts = line
      .slice(1, line.endsWith('|') ? -1 : undefined)
      .split('|')
      .map((c) => c.trim());
    const isSeparator = parts.every((c) => /^:?-+:?$/.test(c));
    if (!header) {
      header = parts;
    } else if (!separator) {
      separator = true;
      if (isSeparator) {
        if (parts.length !== HEADER.length) errors.push(`${at}: the separator row needs ${HEADER.length} cells`);
      } else {
        errors.push(`${at}: the separator row must follow the header`);
        rows.push({ line: i + 1, cells: parts });
      }
    } else if (isSeparator) {
      errors.push(`${at}: a second separator row`);
    } else {
      rows.push({ line: i + 1, cells: parts });
    }
  });
  if (!header || header.join('|') !== HEADER.join('|')) errors.push(`the table header must be: ${HEADER.join(' | ')}`);
  else if (!separator) errors.push('the separator row must follow the header');
  return { rows, errors };
}

// A workflow cell is one or more links joined by ", ", optionally after a short "Name: " prefix (a row of several
// files), and holds no status word: whether a workflow starts by hand or is disabled shows only as `—` cells.
const LINK = String.raw`\[[^\]]*[^\]\s][^\]]*\]\([^)]*\)`;
const CELL_SHAPE = new RegExp(String.raw`^(?:[A-Za-z][A-Za-z0-9 ]*: )?${LINK}(?:, ${LINK})*$`);
const STATUS_WORDS = /\b(manual|manually|by hand|disabled|dispatch|inactive|deprecated|skipped)\b/i;

// The files a workflow cell links, or the GitHub-managed workflow it names.
function filesOf(cell, dynamic) {
  const links = [...cell.matchAll(/\[[^\]]+\]\(([^)]*)\)/g)].map((m) => m[1]);
  if (links.length === 0) {
    const file = Object.keys(dynamic).find((f) => dynamic[f].name === cell);
    return file ? { files: [file] } : { error: `"${cell}" links no workflow file and is no GitHub-managed workflow` };
  }
  const bad = links.find((l) => !/^\.\.\/\.github\/workflows\/[^/]+\.ya?ml$/.test(l));
  if (bad) return { error: `link ${bad} is not ../.github/workflows/<file>.yml or .yaml` };
  if (!CELL_SHAPE.test(cell)) {
    return { error: `"${cell}" must be only links, joined by ", " after an optional "Name: " prefix` };
  }
  // The words count in the visible text only, not in the link targets (a file may be named manual-approval.yml).
  if (STATUS_WORDS.test(cell.replace(/\]\([^)]*\)/g, ']')))
    return { error: `"${cell}" names a status; the branch cells say it` };
  return { files: links.map((l) => l.slice('../.github/workflows/'.length)) };
}

// files: { '<file name>': <parsed YAML> } of every *.yml and *.yaml under .github/workflows.
export function checkTable(md, files, opts = {}) {
  const samples = opts.samples ?? SAMPLES;
  const dynamic = opts.dynamic ?? DYNAMIC;
  const workflows = opts.workflows ?? WORKFLOWS;
  const { rows, errors } = parseTable(md);
  const seen = new Set();
  for (const { line, cells: row } of rows) {
    const at = `line ${line}`;
    if (row.length !== HEADER.length) {
      errors.push(`${at}: ${row.length} cells, expected ${HEADER.length}`);
      continue;
    }
    const [wfCell, ...rest] = row;
    const meanCell = rest[BRANCHES.length];
    const linked = filesOf(wfCell, dynamic);
    if (linked.error) {
      errors.push(`${at}: ${linked.error}`);
      continue;
    }
    for (const file of linked.files) {
      if (seen.has(file)) {
        errors.push(`${at}: ${file} is in two rows`);
        continue;
      }
      seen.add(file);
      const isDynamic = file in dynamic;
      if (!isDynamic && !files[file]) {
        errors.push(`${at}: ${file} is no file under .github/workflows`);
        continue;
      }
      const entry = isDynamic ? dynamic[file] : workflows[file];
      if (!entry) errors.push(`${at}: WORKFLOWS has no entry for ${file}`);
      else {
        BRANCHES.forEach((branch, i) => {
          if (rest[i] !== entry[branch]) errors.push(`${at}: ${branch} of ${file} must be: ${entry[branch]}`);
        });
      }
      if (!isDynamic && isCanceller(files[file])) {
        if (meanCell !== NONE) errors.push(`${at}: ${file} has only skipped jobs: ${NONE}`);
        continue;
      }
      if (!(file in samples)) {
        errors.push(`${at}: no sample for ${file}`);
        continue;
      }
      // An invalid sample has no mean; checkSample reports it below.
      if (checkSample(file, samples[file]).length > 0) continue;
      const mean = meanOf(samples[file]);
      const want = mean === null ? NONE : formatMean(mean);
      if (meanCell !== want) errors.push(`${at}: ${file} must show ${want} as measured, not ${meanCell}`);
    }
  }
  for (const file of Object.keys(files)) {
    if (!seen.has(file)) errors.push(`missing row for ${file}`);
    if (workflows[file]) errors.push(...checkEntry(file, files[file], workflows[file]));
  }
  for (const file of Object.keys(dynamic)) if (!seen.has(file)) errors.push(`missing row for ${file}`);
  for (const file of Object.keys(workflows)) if (!(file in files)) errors.push(`WORKFLOWS entry ${file} has no file`);
  for (const [file, sample] of Object.entries(samples)) {
    if (!(file in files) && !(file in dynamic)) errors.push(`sample for ${file}, which is no workflow`);
    else if (file in files && isCanceller(files[file]) && sample.length > 0) {
      errors.push(`sample for ${file}, whose jobs only skip`);
    }
    errors.push(...checkSample(file, sample));
  }
  return errors;
}
