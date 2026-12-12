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
// says `pass` and was posted by an account that is no bot and has write, maintain or admin access. Everything else
// (no record, a record of another head, a malformed record, a newer `fail`, an unreadable API answer) leaves the
// status `failure` or `error`, or posts none, which keeps the required check pending: the merge stays blocked.
//
// Node.js without dependencies; the tests are release-gate.test.mjs, the mutation proof mutation-check.mjs.

import { pathToFileURL } from 'node:url';

export const CONTEXT = 'Release gate (main)';
export const MARKER = 'A38-RELEASE-RECORD:v1';
export const KINDS = Object.freeze(['release-review', 'cloudflare-security-review']);
export const PER_PAGE = 100;
export const MAX_PAGES = 100;

const KIND_LABELS = Object.freeze({
  'release-review': 'release review',
  'cloudflare-security-review': 'Cloudflare security review',
});
const RECORD_RE = /<!--\s*A38-RELEASE-RECORD:v1\s+(\{[^\n]*?\})\s*-->/g;
const SHA_RE = /^[0-9a-f]{40}$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const PR_RE = /^[1-9][0-9]{0,9}$/;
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

function isRecord(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  if (Object.keys(value).sort().join(',') !== 'head,kind,result') return false;
  if (!KINDS.includes(value.kind)) return false;
  if (typeof value.head !== 'string' || !SHA_RE.test(value.head)) return false;
  return value.result === 'pass' || value.result === 'fail';
}

function compareComments(a, b) {
  const ta = Date.parse(a.created_at) || 0;
  const tb = Date.parse(b.created_at) || 0;
  if (ta !== tb) return ta - tb;
  return (Number(a.id) || 0) - (Number(b.id) || 0);
}

function countsAsWriter(comment, writers) {
  if (!comment || !comment.user || typeof comment.user.login !== 'string') return false;
  return comment.user.type !== 'Bot' && writers.has(comment.user.login);
}

// The gate's decision for one head. comments: the issue comments of the pull request as the API returns them;
// writers: the logins with write, maintain or admin access. The newest comment (created_at, then id) that holds a
// record of a kind for this head decides that kind; a comment with both pass and fail for one kind counts as fail.
export function evaluate({ head, comments, writers }) {
  if (typeof head !== 'string' || !SHA_RE.test(head)) {
    return { state: 'failure', description: 'The head SHA of the pull request is unknown.', results: {} };
  }
  const results = {};
  for (const comment of [...comments].sort(compareComments)) {
    if (!countsAsWriter(comment, writers)) continue;
    const seen = new Map();
    for (const record of parseRecords(comment.body)) {
      if (record.head !== head) continue;
      if (!seen.has(record.kind)) seen.set(record.kind, new Set());
      seen.get(record.kind).add(record.result);
    }
    for (const [kind, set] of seen) results[kind] = set.has('fail') ? 'fail' : 'pass';
  }
  const passed = KINDS.every((kind) => results[kind] === 'pass');
  const parts = KINDS.map((kind) => `${KIND_LABELS[kind]} ${results[kind] || 'missing'}`);
  const description = `${head.slice(0, 12)}: ${parts.join(', ')}`;
  return { state: passed ? 'success' : 'failure', description, results };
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

export async function listComments(request, repo, number) {
  const comments = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const batch = await getJson(request, `/repos/${repo}/issues/${number}/comments?per_page=${PER_PAGE}&page=${page}`);
    if (!Array.isArray(batch)) throw new Error('the comments of the pull request are no list');
    comments.push(...batch);
    if (batch.length < PER_PAGE) return comments;
  }
  throw new Error(`the pull request has more than ${PER_PAGE * MAX_PAGES} comments`);
}

// The logins of the comments that carry the marker, filtered to write, maintain or admin access. A 404 of the
// permission API means no collaborator; any other failure stops the gate.
export async function findWriters(request, repo, comments) {
  const logins = new Set();
  for (const comment of comments) {
    if (!comment || !comment.user || typeof comment.user.login !== 'string') continue;
    if (comment.user.type === 'Bot') continue;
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

async function postStatus(request, repo, sha, state, description, targetUrl) {
  const body = { state, context: CONTEXT, description: description.slice(0, 140) };
  if (targetUrl) body.target_url = targetUrl;
  const answer = await request('POST', `/repos/${repo}/statuses/${sha}`, body);
  if (!answer.ok) throw new Error(`POST /repos/${repo}/statuses/${sha} answered ${answer.status}`);
}

// Evaluates one pull request and posts the status on its current head. Returns the outcome, or { skipped } for a pull
// request that is not open or not into main (no status is posted for it).
export async function run({ env, fetchImpl = globalThis.fetch, log = console.log }) {
  const repo = env.GITHUB_REPOSITORY;
  if (typeof repo !== 'string' || !REPO_RE.test(repo)) throw new Error('GITHUB_REPOSITORY is missing or malformed');
  if (typeof env.PR_NUMBER !== 'string' || !PR_RE.test(env.PR_NUMBER)) throw new Error('PR_NUMBER is missing or malformed');
  if (!env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN is missing');
  const number = env.PR_NUMBER;
  const request = createApi({ token: env.GITHUB_TOKEN, apiUrl: env.GITHUB_API_URL, fetchImpl });

  const pr = await getJson(request, `/repos/${repo}/pulls/${number}`);
  if (!pr.base || pr.base.ref !== 'main') {
    log(`Pull request #${number} is not into main: nothing to gate.`);
    return { skipped: 'base' };
  }
  if (pr.state !== 'open') {
    log(`Pull request #${number} is not open: nothing to gate.`);
    return { skipped: 'state' };
  }
  const head = pr.head && pr.head.sha;
  try {
    const comments = await listComments(request, repo, number);
    const writers = await findWriters(request, repo, comments);
    const outcome = evaluate({ head, comments, writers });
    await postStatus(request, repo, head, outcome.state, outcome.description, env.RUN_URL);
    log(`${CONTEXT} on ${head}: ${outcome.state} (${outcome.description})`);
    return outcome;
  } catch (error) {
    if (typeof head === 'string' && SHA_RE.test(head)) {
      try {
        await postStatus(request, repo, head, 'error', `The release gate failed: ${error.message}`, env.RUN_URL);
      } catch {
        // No status at all keeps the required check pending, which blocks the merge as well.
      }
    }
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run({ env: process.env }).catch((error) => {
    console.error(`::error title=${CONTEXT}::${error.message}`);
    process.exitCode = 1;
  });
}
