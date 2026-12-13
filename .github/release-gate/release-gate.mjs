// Release gate (main): the fail-closed commit status `Release gate (main)` of a pull request into main.
//
// Protocol: docs/a38.md of DFXswiss/agent, section "Test and review protocol" (ADR-1065). Before every merge of the
// release pull request develop -> main, on exactly its head, a release review and the Cloudflare security review must
// have passed. Each is recorded by one line in a comment of the pull request:
//
//   <!-- A38-RELEASE-RECORD:v1 {"kind":"release-review","head":"<40-char sha>","result":"pass"} -->
//   <!-- A38-RELEASE-RECORD:v1 {"kind":"cloudflare-security-review","head":"<40-char sha>","result":"pass"} -->
//
// The status is `success` only when, for the current head SHA of the pull request, the newest record of each kind
// says `pass` and its comment counts: its author is of type User, is listed in the Actions variable
// A38_RELEASE_RECORDERS (environment; only administrators change it; no file of any branch is read) and has write,
// maintain or admin access; the comment was never edited and was not posted through a GitHub App. Everything else (no
// record, a record of another head, a malformed record, a newer `fail`, an edited record, an unset, empty or malformed
// recorder variable, an unreadable API answer) leaves the status `failure` or `error`, or posts none, which keeps the
// required check pending: the merge stays blocked.
//
// Modes (environment MODE): `list` prints the pull requests to evaluate as `prs=<json>` (the event's pull request, or
// for the schedule every open pull request into main); `evaluate` (default) evaluates PR_NUMBER and posts the status.
// A workflow_dispatch is evaluated only when GITHUB_REF is the default branch.
//
// Node.js without dependencies; the tests are release-gate.test.mjs, the mutation proof mutation-check.mjs.

import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const CONTEXT = 'Release gate (main)';
export const MARKER = 'A38-RELEASE-RECORD:v1';
export const KINDS = Object.freeze(['release-review', 'cloudflare-security-review']);
export const PER_PAGE = 100;
export const MAX_PAGES = 100;
export const MAX_DESCRIPTION = 140;

const KIND_LABELS = Object.freeze({
  'release-review': 'release review',
  'cloudflare-security-review': 'Cloudflare security review',
});
const RECORD_RE = /<!--\s*A38-RELEASE-RECORD:v1\s+(\{[^\n]*?\})\s*-->/g;
const SHA_RE = /^[0-9a-f]{40}$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const PR_RE = /^[1-9][0-9]{0,9}$/;
const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const BRANCH_RE = /^[A-Za-z0-9._/-]{1,255}$/;
const WRITE_PERMISSIONS = new Set(['admin', 'maintain', 'write']);

// Every well-formed record of a comment body, in order. A record is well-formed when its JSON object has exactly the
// keys kind, head and result, kind is one of KINDS, head is a full lower-case SHA-1 and result is pass or fail.
export function parseRecords(body) {
  const records = [];
  if (typeof body !== 'string') return records;
  for (const match of body.matchAll(RECORD_RE)) {
    let value;
    try {
      value = JSON.parse(match[1]);
    } catch {
      continue;
    }
    if (isRecord(value)) records.push({ kind: value.kind, head: value.head, result: value.result });
  }
  return records;
}

// value is what JSON.parse made of the frame's `{...}`, so always a plain object.
function isRecord(value) {
  if (Object.keys(value).sort().join(',') !== 'head,kind,result') return false;
  if (!KINDS.includes(value.kind)) return false;
  if (typeof value.head !== 'string' || !SHA_RE.test(value.head)) return false;
  return value.result === 'pass' || value.result === 'fail';
}

// The recorders from the Actions variable A38_RELEASE_RECORDERS: a JSON array of logins or a comma-separated list.
// Returns the lower-case logins. Unset, empty or malformed (no list, or any entry that is no valid login) gives the
// empty set, so no record counts.
export function parseRecorders(value) {
  if (typeof value !== 'string' || value.trim() === '') return new Set();
  let logins;
  if (value.trim().startsWith('[')) {
    try {
      // A value that starts with `[` parses to an array or throws.
      logins = JSON.parse(value);
    } catch {
      return new Set();
    }
  } else {
    logins = value.split(',').map((login) => login.trim());
  }
  if (!logins.every((login) => typeof login === 'string' && LOGIN_RE.test(login))) return new Set();
  return new Set(logins.map((login) => login.toLowerCase()));
}

// Creation time, then id; a missing or invalid value sorts as 0.
function sortKey(comment) {
  return [Date.parse(comment.created_at) || 0, Number(comment.id) || 0];
}

function compareComments(a, b) {
  const [ta, ia] = sortKey(a);
  const [tb, ib] = sortKey(b);
  if (ta !== tb) return ta - tb;
  return ia - ib;
}

// A comment whose records may count, apart from the write access: a User (no bot, organization or mannequin), listed
// as recorder, never edited, not posted through a GitHub App.
export function isCandidate(comment, recorders) {
  if (!comment.user || typeof comment.user.login !== 'string') return false;
  if (comment.user.type !== 'User') return false;
  if (comment.performed_via_github_app != null) return false;
  if (comment.updated_at !== comment.created_at) return false;
  return recorders.has(comment.user.login.toLowerCase());
}

// True when the body carries the marker more often than it holds well-formed records: a record that does not parse.
export function hasMalformedRecord(body) {
  if (typeof body !== 'string') return false;
  return body.split(MARKER).length - 1 > parseRecords(body).length;
}

// Why a comment of a listed recorder blocks both kinds, or null. `edited`: edited or posted through a GitHub App,
// whatever it holds now, since the API cannot show the body before an edit, so it may have held a fail record that the
// edit removed or broke. `malformed`: it carries the marker but a record does not parse, so it may be a fail record the
// gate cannot read. Comments of anyone else never taint, so a stranger cannot block a release.
export function taintOf(comment, recorders) {
  if (!comment.user || typeof comment.user.login !== 'string') return null;
  if (!recorders.has(comment.user.login.toLowerCase())) return null;
  if (comment.updated_at !== comment.created_at || comment.performed_via_github_app != null) return 'edited';
  if (hasMalformedRecord(comment.body)) return 'malformed';
  return null;
}

// The gate's decision for one head. comments: the issue comments of the pull request as the API returns them;
// recorders: the lower-case logins of the recorder variable; writers: the logins with write, maintain or admin access.
// Comments are read in order (created_at, then id). Per kind, each listed recorder's newest entry counts. An entry is a
// clean counting record for this head (pass or fail; both in one comment count as fail), or a tainted comment of that
// recorder (`edited` or `malformed`: edited, posted through a GitHub App or holding a record that does not parse,
// whatever it holds now), which blocks BOTH kinds for that recorder. A kind passes only when no recorder's newest entry
// is fail or blocked and at least one is pass. So a fail is never dropped and another recorder's pass never overrides
// it, and editing one's own fail record blocks instead of erasing it; a recorder lifts their own block with a newer
// clean record of that kind. A blocked kind shows the reason of the newest block.
export function evaluate({ head, comments, recorders, writers }) {
  if (typeof head !== 'string' || !SHA_RE.test(head)) {
    return { state: 'failure', description: 'The head SHA of the pull request is unknown.', results: {} };
  }
  const newest = new Map(KINDS.map((kind) => [kind, new Map()]));
  [...comments].sort(compareComments).forEach((comment, pos) => {
    const taint = taintOf(comment, recorders);
    if (taint) {
      const tainter = comment.user.login.toLowerCase();
      for (const kind of KINDS) newest.get(kind).set(tainter, { result: taint, pos });
      return;
    }
    if (!(isCandidate(comment, recorders) && writers.has(comment.user.login))) return;
    const seen = new Map();
    for (const record of parseRecords(comment.body)) {
      if (record.head !== head) continue;
      if (!seen.has(record.kind)) seen.set(record.kind, new Set());
      seen.get(record.kind).add(record.result);
    }
    const login = comment.user.login.toLowerCase();
    for (const [kind, set] of seen) newest.get(kind).set(login, { result: set.has('fail') ? 'fail' : 'pass', pos });
  });
  const results = {};
  for (const kind of KINDS) {
    const entries = [...newest.get(kind).values()];
    const blocks = entries.filter((entry) => entry.result === 'edited' || entry.result === 'malformed');
    if (entries.some((entry) => entry.result === 'fail')) results[kind] = 'fail';
    else if (blocks.length > 0) results[kind] = blocks.reduce((a, b) => (b.pos > a.pos ? b : a)).result;
    else if (entries.some((entry) => entry.result === 'pass')) results[kind] = 'pass';
  }
  const passed = KINDS.every((kind) => results[kind] === 'pass');
  return { state: passed ? 'success' : 'failure', description: describe(head, results), results };
}

// A commit status description is at most 140 characters; every text the gate posts passes through here, so the text it
// compares with the current status is exactly the text it posts.
export function statusDescription(text) {
  const value = String(text);
  return value.length <= MAX_DESCRIPTION ? value : `${value.slice(0, MAX_DESCRIPTION - 3)}...`;
}

// The description of a result, at most 140 characters for every combination of results.
export function describe(head, results) {
  const blockedBy = (taint) => KINDS.filter((kind) => results[kind] === taint).map((kind) => KIND_LABELS[kind]);
  const edited = blockedBy('edited');
  const malformed = blockedBy('malformed');
  const short = String(head).slice(0, 12);
  let text;
  if (edited.length > 0 && malformed.length > 0) {
    text = `${short}: edited record (${edited.join(', ')}), malformed record (${malformed.join(', ')}) - post a new record comment`;
  } else if (edited.length > 0) {
    text = `${short}: edited record - post a new record comment (${edited.join(', ')})`;
  } else if (malformed.length > 0) {
    text = `${short}: malformed record - post a new record comment (${malformed.join(', ')})`;
  } else {
    text = `${short}: ${KINDS.map((kind) => `${KIND_LABELS[kind]} ${results[kind] || 'missing'}`).join(', ')}`;
  }
  return statusDescription(text);
}

function createApi({ token, apiUrl, fetchImpl }) {
  const base = (apiUrl || 'https://api.github.com').replace(/\/+$/, '');
  return async function request(method, path, body) {
    const response = await fetchImpl(`${base}${path}`, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'release-gate',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return { status: response.status, ok: response.ok, json };
  };
}

async function getJson(request, path) {
  const answer = await request('GET', path);
  if (!answer.ok || answer.json === null) throw new Error(`GET ${path} answered ${answer.status}`);
  return answer.json;
}

// Every item of a list endpoint (path with or without a query, without per_page and page).
export async function listAll(request, path) {
  const items = [];
  const joiner = path.includes('?') ? '&' : '?';
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const batch = await getJson(request, `${path}${joiner}per_page=${PER_PAGE}&page=${page}`);
    if (!Array.isArray(batch)) throw new Error(`GET ${path} answered no list`);
    items.push(...batch);
    if (batch.length < PER_PAGE) return items;
  }
  throw new Error(`GET ${path} has more than ${PER_PAGE * MAX_PAGES} items`);
}

export async function getDefaultBranch(request, repo) {
  const info = await getJson(request, `/repos/${repo}`);
  if (typeof info.default_branch !== 'string' || !BRANCH_RE.test(info.default_branch)) {
    throw new Error('the default branch of the repository is unknown');
  }
  return info.default_branch;
}

// The candidates' logins that have write, maintain or admin access. A 404 of the permission API means no
// collaborator; any other failure stops the gate.
export async function findWriters(request, repo, comments, recorders) {
  const logins = new Set();
  for (const comment of comments) {
    if (!isCandidate(comment, recorders)) continue;
    if (typeof comment.body === 'string' && comment.body.includes(MARKER)) logins.add(comment.user.login);
  }
  const writers = new Set();
  for (const login of logins) {
    const permissionPath = `/repos/${repo}/collaborators/${encodeURIComponent(login)}/permission`;
    const answer = await request('GET', permissionPath);
    if (answer.status === 404) continue;
    if (!answer.ok || answer.json === null) throw new Error(`GET ${permissionPath} answered ${answer.status}`);
    if (WRITE_PERMISSIONS.has(answer.json.permission)) writers.add(login);
  }
  return writers;
}

// The newest status of CONTEXT on sha, or null when there is none or it cannot be read.
async function currentStatus(request, repo, sha) {
  const answer = await request('GET', `/repos/${repo}/commits/${sha}/status?per_page=100`);
  if (!answer.ok || answer.json === null || !Array.isArray(answer.json.statuses)) return null;
  return answer.json.statuses.find((status) => status && status.context === CONTEXT) || null;
}

// Posts state and description on sha unless the newest status of CONTEXT already has exactly them; returns whether it
// posted. The 1000 statuses GitHub keeps per commit and context are not filled by the sweep.
async function postStatusIfChanged(request, repo, sha, state, text, targetUrl) {
  const description = statusDescription(text);
  const current = await currentStatus(request, repo, sha);
  if (current && current.state === state && current.description === description) return false;
  const body = { state, context: CONTEXT, description };
  if (targetUrl) body.target_url = targetUrl;
  const answer = await request('POST', `/repos/${repo}/statuses/${sha}`, body);
  if (!answer.ok) throw new Error(`POST /repos/${repo}/statuses/${sha} answered ${answer.status}`);
  return true;
}

function checkEnv(env) {
  const repo = env.GITHUB_REPOSITORY;
  if (typeof repo !== 'string' || !REPO_RE.test(repo)) throw new Error('GITHUB_REPOSITORY is missing or malformed');
  if (!env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN is missing');
  return repo;
}

// A dispatch runs the workflow file of the ref it names; only the default branch's file is trusted.
function checkDispatchRef(env, defaultBranch) {
  if (env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.GITHUB_REF !== `refs/heads/${defaultBranch}`) {
    throw new Error(`a dispatch is evaluated only on the default branch ${defaultBranch}, not on ${env.GITHUB_REF}`);
  }
}

// The pull requests one run evaluates: every open pull request into main for the schedule, else PR_NUMBER.
export async function listTargets({ env, fetchImpl = globalThis.fetch }) {
  const repo = checkEnv(env);
  const request = createApi({ token: env.GITHUB_TOKEN, apiUrl: env.GITHUB_API_URL, fetchImpl });
  if (env.GITHUB_EVENT_NAME === 'schedule') {
    const pulls = await listAll(request, `/repos/${repo}/pulls?state=open&base=main`);
    return pulls.map((pr) => pr.number).filter((number) => Number.isInteger(number) && number > 0);
  }
  if (typeof env.PR_NUMBER !== 'string' || !PR_RE.test(env.PR_NUMBER)) throw new Error('PR_NUMBER is missing or malformed');
  checkDispatchRef(env, await getDefaultBranch(request, repo));
  return [Number(env.PR_NUMBER)];
}

// Evaluates one pull request and posts the status on its current head when it differs from the newest one. Returns
// the outcome, or { skipped } for a pull request that is not open or not into main (no status is posted for it). On a
// pull_request event (the workflow runs it only for the release pull request develop -> main of this repository) it
// never skips: a pull request that is closed or not into main, a head without SHA or a moved head throws, and it throws
// after posting when the gate does not pass, so the job fails and the ruleset "Require workflows to pass" carries the
// verdict; every other trigger only posts the status and ends green.
export async function run({ env, fetchImpl = globalThis.fetch, log = console.log }) {
  const repo = checkEnv(env);
  if (typeof env.PR_NUMBER !== 'string' || !PR_RE.test(env.PR_NUMBER)) throw new Error('PR_NUMBER is missing or malformed');
  const number = env.PR_NUMBER;
  const request = createApi({ token: env.GITHUB_TOKEN, apiUrl: env.GITHUB_API_URL, fetchImpl });
  const onPullRequest = env.GITHUB_EVENT_NAME === 'pull_request';

  const defaultBranch = await getDefaultBranch(request, repo);
  checkDispatchRef(env, defaultBranch);
  const pr = await getJson(request, `/repos/${repo}/pulls/${number}`);
  if (!pr.base || pr.base.ref !== 'main') {
    if (onPullRequest) throw new Error(`pull request #${number} is not into main; the gate does not pass`);
    log(`Pull request #${number} is not into main: nothing to gate.`);
    return { skipped: 'base' };
  }
  if (pr.state !== 'open') {
    if (onPullRequest) throw new Error(`pull request #${number} is not open; the gate does not pass`);
    log(`Pull request #${number} is not open: nothing to gate.`);
    return { skipped: 'state' };
  }
  const head = pr.head && pr.head.sha;
  if (typeof head !== 'string' || !SHA_RE.test(head)) throw new Error(`pull request #${number} names no valid head SHA`);
  if (onPullRequest && env.EVENT_HEAD_SHA !== head) {
    throw new Error(`the head moved: the event names ${env.EVENT_HEAD_SHA}, the pull request is at ${head}`);
  }
  let result;
  try {
    const recorders = parseRecorders(env.A38_RELEASE_RECORDERS);
    const comments = await listAll(request, `/repos/${repo}/issues/${number}/comments`);
    const writers = await findWriters(request, repo, comments, recorders);
    const outcome = evaluate({ head, comments, recorders, writers });
    const posted = await postStatusIfChanged(request, repo, head, outcome.state, outcome.description, env.RUN_URL);
    log(`${CONTEXT} on ${head}: ${outcome.state}${posted ? '' : ', unchanged'} (${outcome.description})`);
    result = { ...outcome, posted };
  } catch (error) {
    try {
      await postStatusIfChanged(request, repo, head, 'error', `The release gate failed: ${error.message}`, env.RUN_URL);
    } catch {
      // No status at all keeps the required check pending, which blocks the merge as well.
    }
    throw error;
  }
  if (onPullRequest && result.state !== 'success') {
    throw new Error(`${CONTEXT} does not pass for ${head} (${result.description}); re-run this job after the records`);
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const main = async () => {
    if (process.env.MODE === 'list') {
      const prs = JSON.stringify(await listTargets({ env: process.env }));
      console.log(`Pull requests to evaluate: ${prs}`);
      if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `prs=${prs}\n`);
      return;
    }
    await run({ env: process.env });
  };
  main().catch((error) => {
    console.error(`::error title=${CONTEXT}::${error.message}`);
    process.exitCode = 1;
  });
}
