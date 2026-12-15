// Mutation proof of the release gate: node .github/release-gate/mutation-check.mjs
//
// Copies release-gate.mjs and its tests into a temporary directory, weakens one decision of the gate at a time and
// runs the tests against each mutant. Every mutant must make the tests fail; the unchanged copy must pass. A mutation
// whose text is not found exactly once in the source also fails the check, so the list cannot go stale unnoticed.
// The mutants run in parallel, as many at once as the machine has CPUs, each in its own directory; a run that times
// out, ends by a signal or does not start counts as not killed, and any other error fails the check.

import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE = readFileSync(join(HERE, 'release-gate.mjs'), 'utf8');

export const MUTATIONS = [
  // Records and recorders.
  ['ignore the head of a record', 'if (record.head !== head) continue;', ''],
  ['count every account as writer', 'isCandidate(comment, recorders) && writers.has(comment.user.login)', 'isCandidate(comment, recorders)'],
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
  ['accept any head format in a record', "typeof value.head !== 'string' || !SHA_RE.test(value.head)", 'false'],
  ['accept any result in a record', "value.result === 'pass' || value.result === 'fail'", 'true'],
  ['accept extra keys in a record', ".sort().join(',') !== 'head,kind,result'", ".sort().join(',') === ''"],
  ['count read access as write', 'WRITE_PERMISSIONS.has(answer.json.permission)', 'true'],
  [
    'treat a permission error as no access',
    'if (!answer.ok || answer.json === null) throw new Error(`GET ${permissionPath}',
    'if (false) throw new Error(`GET ${permissionPath}',
  ],
  [
    'treat any 404 in the answer as no collaborator',
    'if (answer.status === 404) continue;',
    "if (answer.status === 404 || JSON.stringify(answer.json).includes('404')) continue;",
  ],
  // Taints and the decision per kind.
  [
    'ignore edited comments of recorders',
    'if (comment.updated_at !== comment.created_at || comment.performed_via_github_app',
    'if (comment.performed_via_github_app',
  ],
  ['ignore app-posted comments of recorders', " || comment.performed_via_github_app != null) return 'edited';", ") return 'edited';"],
  ['taint comments of unlisted authors', 'if (!recorders.has(comment.user.login.toLowerCase())) return null;', ''],
  ['ignore malformed records of recorders', "if (hasMalformedRecord(comment.body)) return 'malformed';", ''],
  ['call a malformed record edited', "return 'malformed';", "return 'edited';"],
  ['take a well-formed record for malformed', '- 1 > parseRecords(body).length', '- 1 >= parseRecords(body).length'],
  ['take any marker comment for well-formed', '- 1 > parseRecords(body).length', '- 1 > 1000'],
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
  ['take fail as pass', "set.has('fail') ? 'fail' : 'pass'", "'pass'"],
  ['oldest record decides', 'return ta - tb;', 'return tb - ta;'],
  ['keep the order of the list', '[...comments].sort(compareComments)', '[...comments]'],
  // The item statuses: every state.
  ['make a passed item pending', "if (result === 'pass') return { state: 'success'", "if (result === 'pass') return { state: 'pending'"],
  ['make a failed item pass', "if (result === 'fail') return { state: 'failure'", "if (result === 'fail') return { state: 'success'"],
  ['make an edited item pass', "if (result === 'edited') return { state: 'failure'", "if (result === 'edited') return { state: 'success'"],
  ['make a malformed item pass', "if (result === 'malformed') return { state: 'failure'", "if (result === 'malformed') return { state: 'success'"],
  ['make a missing item pass', "return { state: 'pending', description: TEXTS.missing };", "return { state: 'success', description: TEXTS.missing };"],
  ['give a malformed item the edited text', "{ state: 'failure', description: TEXTS.malformed }", "{ state: 'failure', description: TEXTS.edited }"],
  // The overall status: every state.
  ['ignore a failed item in the overall status', "items.some((item) => item.state === 'failure')", 'false'],
  ['need only one successful item', "items.every((item) => item.state === 'success')", "items.some((item) => item.state === 'success')"],
  ['make the overall status pass while waiting', "return { state: 'pending', description: TEXTS.gatePending };", "return { state: 'success', description: TEXTS.gatePending };"],
  ['leave the overall status out', '[...items, { context: GATE_CONTEXT, ...overallStatus(items) }]', '[...items]'],
  // Posting.
  ['keep any existing status', 'now.state === status.state && ', ''],
  ['post an unchanged status again', 'const same = now && now.state', 'const same = false && now.state'],
  ['ignore a changed link', 'if (same && now.target_url === targetUrl) continue;', 'if (same) continue;'],
  ['read the oldest status of a context', "typeof status.context === 'string' && !current.has(status.context)", "typeof status.context === 'string'"],
  ['post without the link to the pull request', 'description: status.description, target_url: targetUrl };', 'description: status.description };'],
  ['trust any server address', 'env.GITHUB_SERVER_URL && SERVER_RE.test(env.GITHUB_SERVER_URL)', 'env.GITHUB_SERVER_URL'],
  [
    'ignore a refused status',
    'if (!answer.ok) throw new Error(`POST /repos/${repo}/statuses',
    'if (false) throw new Error(`POST /repos/${repo}/statuses',
  ],
  ['post no error status', "state: 'error', description: TEXTS.gateError", "state: 'success', description: TEXTS.gateError"],
  // The release pull request's own run.
  ['end a failing release pull request run green', "if (onPullRequest && result.state === 'failure') {", 'if (false) {'],
  ['fail the run of every trigger', "onPullRequest && result.state === 'failure'", "result.state === 'failure'"],
  ['treat a pending release run like a failure', "if (onPullRequest && result.state === 'failure') {", "if (onPullRequest && result.state !== 'success') {"],
  ['end a pending release run green', "if (onPullRequest && result.state === 'pending') await cancelOwnRun", 'if (false) await cancelOwnRun'],
  ['cancel the run of every trigger', "onPullRequest && result.state === 'pending'", "result.state === 'pending'"],
  ['ignore a refused cancel', 'if (!answer.ok) throw new Error(`POST ${path}', 'if (false) throw new Error(`POST ${path}'],
  ['accept a malformed run id', "typeof runId !== 'string' || !RUN_RE.test(runId)", 'false'],
  ['wait shorter for the cancel', 'export const CANCEL_WAIT_SECONDS = 300;', 'export const CANCEL_WAIT_SECONDS = 30;'],
  ['do not wait for the cancel', 'for (let waited = 0; waited < CANCEL_WAIT_SECONDS; waited += CANCEL_POLL_SECONDS) await sleep', 'for (let waited = 0; false; waited += CANCEL_POLL_SECONDS) await sleep'],
  ['end green when the cancel does not land', 'throw new Error(`the cancel of run ${runId} did not land', 'return; new Error(`the cancel of run ${runId} did not land'],
  ['judge a moved head', 'onPullRequest && env.EVENT_HEAD_SHA !== head', 'false'],
  ['check the event head on every trigger', 'onPullRequest && env.EVENT_HEAD_SHA', 'env.EVENT_HEAD_SHA'],
  [
    'skip a pull request not into main on a pull_request event',
    'if (onPullRequest) throw new Error(`pull request #${number} is not into main',
    'if (false) throw new Error(`pull request #${number} is not into main',
  ],
  [
    'skip a closed pull request on a pull_request event',
    'if (onPullRequest) throw new Error(`pull request #${number} is not open',
    'if (false) throw new Error(`pull request #${number} is not open',
  ],
  [
    'accept a pull request without a valid head SHA',
    "if (typeof head !== 'string' || !SHA_RE.test(head)) throw new Error(`pull request #${number} names no valid head SHA`);",
    '',
  ],
  // Inputs, targets and the script.
  ['gate pull requests into any branch', "pr.base.ref !== 'main'", 'false'],
  ['gate closed pull requests', "pr.state !== 'open'", 'false'],
  ['read only the first page of a list', 'if (batch.length < PER_PAGE) return items;', 'return items;'],
  ['evaluate a dispatch from any branch', 'env.GITHUB_REF !== `refs/heads/${defaultBranch}`', 'false'],
  ['skip the dispatch check of an evaluation', '  checkDispatchRef(env, defaultBranch);\n', ''],
  ['sweep nothing on the schedule', "if (env.GITHUB_EVENT_NAME === 'schedule') {", 'if (false) {'],
  [
    'accept a malformed pull request number',
    "!PR_RE.test(env.PR_NUMBER)) throw new Error('PR_NUMBER is missing or malformed');\n  const number",
    "false) throw new Error('PR_NUMBER is missing or malformed');\n  const number",
  ],
  ['exit 0 when the script fails', 'process.exitCode = 1;', 'process.exitCode = 0;'],
  ['write no prs output', 'appendFileSync(process.env.GITHUB_OUTPUT, `prs=${prs}\\n`)', "appendFileSync(process.env.GITHUB_OUTPUT, '')"],
];

const TEST_TIMEOUT_MS = 60_000;
const WORKERS = Math.max(1, availableParallelism());

// Runs the tests in dir and resolves with their exit code, or null for a timeout, a signal or a runner that did not
// start.
function runTests(dir) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--test', join(dir, 'release-gate.test.mjs')], { stdio: 'ignore' });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, TEST_TIMEOUT_MS);
    child.on('error', () => {
      clearTimeout(timer);
      resolve(null);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve(timedOut ? null : code);
    });
  });
}

function occurrences(text, part) {
  return text.split(part).length - 1;
}

async function check(root) {
  let failed = false;
  const prepare = (name, source) => {
    const dir = join(root, name);
    mkdirSync(dir);
    copyFileSync(join(HERE, 'release-gate.test.mjs'), join(dir, 'release-gate.test.mjs'));
    writeFileSync(join(dir, 'release-gate.mjs'), source);
    return dir;
  };
  const baseline = await runTests(prepare('unchanged', SOURCE));
  console.log(`unchanged source: tests exit ${baseline} (${baseline === 0 ? 'pass' : 'FAIL'})`);
  if (baseline !== 0) failed = true;

  const jobs = [];
  MUTATIONS.forEach(([name, from, to], index) => {
    const count = occurrences(SOURCE, from);
    if (count !== 1) {
      console.log(`STALE  ${name}: the text occurs ${count} times`);
      failed = true;
      return;
    }
    jobs.push({ index, name, source: SOURCE.split(from).join(to) });
  });
  const statuses = new Map();
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      statuses.set(job.index, await runTests(prepare(`mutant-${job.index}`, job.source)));
    }
  };
  // A rejected worker rejects the whole check, which then fails.
  await Promise.all(Array.from({ length: Math.min(WORKERS, jobs.length) }, worker));
  for (const job of jobs) {
    const status = statuses.has(job.index) ? statuses.get(job.index) : null;
    // node --test exits 1 when a test fails; a timeout or a crash of the runner is no proof and fails the check.
    const killed = status === 1;
    console.log(`${killed ? 'killed  ' : 'SURVIVED'} ${job.name}: tests exit ${status}`);
    if (!killed) failed = true;
  }
  return failed;
}

const root = mkdtempSync(join(tmpdir(), 'release-gate-mutation-'));
let failed = true;
try {
  console.log(`Running ${MUTATIONS.length} mutants, ${WORKERS} at once.`);
  failed = await check(root);
} catch (error) {
  console.log(`ERROR  ${error && error.message}`);
  failed = true;
} finally {
  rmSync(root, { recursive: true, force: true });
}

console.log(failed ? 'Mutation check failed.' : `Mutation check passed: all ${MUTATIONS.length} mutants killed.`);
process.exitCode = failed ? 1 : 0;
