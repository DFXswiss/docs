// Mutation proof of the release gate: node .github/release-gate/mutation-check.mjs
//
// Copies release-gate.mjs and its tests into a temporary directory, weakens one decision of the gate at a time and
// runs the tests against each mutant. Every mutant must make the tests fail; the unchanged copy must pass. A mutation
// whose text is not found exactly once in the source also fails the check, so the list cannot go stale unnoticed.

import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE = readFileSync(join(HERE, 'release-gate.mjs'), 'utf8');

export const MUTATIONS = [
  ['ignore the head of a record', 'if (record.head !== head) continue;', ''],
  ['count every account as writer', 'isCandidate(comment, recorders) && writers.has(comment.user.login)', 'isCandidate(comment, recorders)'],
  [
    'ignore edited comments of recorders',
    'if (comment.updated_at !== comment.created_at || comment.performed_via_github_app',
    'if (comment.performed_via_github_app',
  ],
  ['ignore app-posted comments of recorders', " || comment.performed_via_github_app != null) return 'edited';", ") return 'edited';"],
  ['taint comments of unlisted authors', 'if (!recorders.has(comment.user.login.toLowerCase())) return null;', ''],
  ['taint nothing', 'const taint = taintOf(comment, recorders);', 'const taint = null;'],
  ['skip tainted comments', 'for (const kind of KINDS) newest.get(kind).set(tainter, { result: taint, pos });', ''],
  ['block only one kind', 'for (const kind of KINDS) newest.get(kind).set(tainter, ', 'for (const kind of KINDS.slice(0, 1)) newest.get(kind).set(tainter, '],
  ['keep blocks apart from the recorder', 'const tainter = comment.user.login.toLowerCase();', "const tainter = '#taint';"],
  ['treat a block like a pass', 'else if (blocks.length > 0) results[kind] =', 'else if (false) results[kind] ='],
  ['show the oldest block', 'b.pos > a.pos ? b : a', 'b.pos < a.pos ? b : a'],
  ['need no pass at all', "else if (entries.some((entry) => entry.result === 'pass')) results[kind] = 'pass';", "else results[kind] = 'pass';"],
  ['let a fail be hidden', "if (entries.some((entry) => entry.result === 'fail')) results[kind] = 'fail';", "if (false) results[kind] = 'fail';"],
  ["let another recorder's pass override a fail", 'newest.get(kind).set(login, ', "newest.get(kind).set('*', "],
  [
    "keep a recorder's oldest record",
    'for (const [kind, set] of seen) newest.get(kind).set(login, ',
    'for (const [kind, set] of seen) if (!newest.get(kind).has(login)) newest.get(kind).set(login, ',
  ],
  ['ignore malformed records of recorders', "if (hasMalformedRecord(comment.body)) return 'malformed';", ''],
  ['call a malformed record edited', "return 'malformed';", "return 'edited';"],
  ['take a well-formed record for malformed', '- 1 > parseRecords(body).length', '- 1 >= parseRecords(body).length'],
  ['take any marker comment for well-formed', '- 1 > parseRecords(body).length', '- 1 > 1000'],
  ['describe a malformed record like any other result', 'malformed.length > 0', 'false'],
  [
    'treat any 404 in the answer as no collaborator',
    'if (answer.status === 404) continue;',
    "if (answer.status === 404 || JSON.stringify(answer.json).includes('404')) continue;",
  ],
  ['judge a moved head', "env.GITHUB_EVENT_NAME === 'pull_request' && env.EVENT_HEAD_SHA !== head", 'false'],
  ['check the event head on every trigger', "env.GITHUB_EVENT_NAME === 'pull_request' && env.EVENT_HEAD_SHA", 'env.EVENT_HEAD_SHA'],
  ['describe an edited record like any other result', 'edited.length > 0', 'false'],
  ['count authors who are no User', "if (comment.user.type !== 'User') return false;", ''],
  ['count comments posted through an app', 'if (comment.performed_via_github_app != null) return false;', ''],
  ['count edited comments', 'if (comment.updated_at !== comment.created_at) return false;', ''],
  ['count authors not on the recorder list', 'return recorders.has(comment.user.login.toLowerCase());', 'return true;'],
  ['take the recorders from elsewhere than the variable', 'parseRecorders(env.A38_RELEASE_RECORDERS)', "parseRecorders('alice,bob,mallory')"],
  [
    'accept invalid recorder entries',
    "if (!logins.every((login) => typeof login === 'string' && LOGIN_RE.test(login))) return new Set();",
    '',
  ],
  ['let unparsable JSON name a recorder', '} catch {\n      return new Set();', "} catch {\n      return new Set(['mallory']);"],
  ['keep the case of recorder logins', '.map((login) => login.toLowerCase())', ''],
  [
    'ask permissions for every marker comment',
    'if (!isCandidate(comment, recorders)) continue;\n    if (typeof comment.body',
    'if (typeof comment.body',
  ],
  ['take fail as pass', "set.has('fail') ? 'fail' : 'pass'", "'pass'"],
  ['need only one of the two kinds', 'KINDS.every(', 'KINDS.some('],
  ['oldest record decides', 'return ta - tb;', 'return tb - ta;'],
  ['keep the order of the list', '[...comments].sort(compareComments)', '[...comments]'],
  ['accept any head format in a record', "typeof value.head !== 'string' || !SHA_RE.test(value.head)", 'false'],
  ['accept any result in a record', "value.result === 'pass' || value.result === 'fail'", 'true'],
  ['accept extra keys in a record', ".sort().join(',') !== 'head,kind,result'", ".sort().join(',') === ''"],
  ['gate pull requests into any branch', "pr.base.ref !== 'main'", 'false'],
  ['gate closed pull requests', "pr.state !== 'open'", 'false'],
  ['read only the first page of a list', 'if (batch.length < PER_PAGE) return items;', 'return items;'],
  ['count read access as write', 'WRITE_PERMISSIONS.has(answer.json.permission)', 'true'],
  [
    'treat a permission error as no access',
    'if (!answer.ok || answer.json === null) throw new Error(`GET ${permissionPath}',
    'if (false) throw new Error(`GET ${permissionPath}',
  ],
  ['evaluate a dispatch from any branch', 'env.GITHUB_REF !== `refs/heads/${defaultBranch}`', 'false'],
  ['skip the dispatch check of an evaluation', '  checkDispatchRef(env, defaultBranch);\n', ''],
  ['sweep nothing on the schedule', "if (env.GITHUB_EVENT_NAME === 'schedule') {", 'if (false) {'],
  ['keep any existing status', 'current.state === outcome.state && ', ''],
  ['post an unchanged status again', 'if (current && current.state', 'if (false && current.state'],
  ['end a failing release pull request run green', "if (env.GITHUB_EVENT_NAME === 'pull_request' && result.state !== 'success') {", 'if (false) {'],
  ['fail the run of every trigger', "env.GITHUB_EVENT_NAME === 'pull_request' && result.state", 'result.state'],
  ['fail the release pull request run also when it passes', "&& result.state !== 'success') {", ') {'],
  ['post no error status', "'error', `The release gate failed", "'success', `The release gate failed"],
  ['ignore a refused status', 'if (!answer.ok) throw new Error(`POST', 'if (false) throw new Error(`POST'],
  [
    'accept a malformed pull request number',
    "!PR_RE.test(env.PR_NUMBER)) throw new Error('PR_NUMBER is missing or malformed');\n  const number",
    "false) throw new Error('PR_NUMBER is missing or malformed');\n  const number",
  ],
  ['pass for an unknown head', "return { state: 'failure', description: 'The head SHA", "return { state: 'success', description: 'The head SHA"],
];

function runTests(dir) {
  const result = spawnSync(process.execPath, ['--test', join(dir, 'release-gate.test.mjs')], {
    encoding: 'utf8',
    timeout: 60_000,
  });
  return result.status;
}

function occurrences(text, part) {
  return text.split(part).length - 1;
}

const dir = mkdtempSync(join(tmpdir(), 'release-gate-mutation-'));
let failed = false;
try {
  copyFileSync(join(HERE, 'release-gate.test.mjs'), join(dir, 'release-gate.test.mjs'));
  writeFileSync(join(dir, 'release-gate.mjs'), SOURCE);
  const baseline = runTests(dir);
  console.log(`unchanged source: tests exit ${baseline} (${baseline === 0 ? 'pass' : 'FAIL'})`);
  if (baseline !== 0) failed = true;

  for (const [name, from, to] of MUTATIONS) {
    const count = occurrences(SOURCE, from);
    if (count !== 1) {
      console.log(`STALE  ${name}: the text occurs ${count} times`);
      failed = true;
      continue;
    }
    writeFileSync(join(dir, 'release-gate.mjs'), SOURCE.split(from).join(to));
    const status = runTests(dir);
    // node --test exits 1 when a test fails; a timeout or a crash of the runner is no proof and fails the check.
    const killed = status === 1;
    console.log(`${killed ? 'killed  ' : 'SURVIVED'} ${name}: tests exit ${status}`);
    if (!killed) failed = true;
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(failed ? 'Mutation check failed.' : `Mutation check passed: all ${MUTATIONS.length} mutants killed.`);
process.exitCode = failed ? 1 : 0;
