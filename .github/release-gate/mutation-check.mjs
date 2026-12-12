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
  ['count every account as writer', 'writers.has(comment.user.login)', 'true'],
  ['count bots', "comment.user.type !== 'Bot' && ", ''],
  ['take fail as pass', "set.has('fail') ? 'fail' : 'pass'", "'pass'"],
  ['need only one of the two kinds', 'KINDS.every(', 'KINDS.some('],
  ['oldest record decides', 'return ta - tb;', 'return tb - ta;'],
  ['keep the order of the list', '[...comments].sort(compareComments)', '[...comments]'],
  ['accept any head format in a record', "typeof value.head !== 'string' || !SHA_RE.test(value.head)", 'false'],
  ['accept any result in a record', "value.result === 'pass' || value.result === 'fail'", 'true'],
  ['accept extra keys in a record', ".sort().join(',') !== 'head,kind,result'", ".sort().join(',') === ''"],
  ['gate pull requests into any branch', "pr.base.ref !== 'main'", 'false'],
  ['gate closed pull requests', "pr.state !== 'open'", 'false'],
  ['read only the first page of comments', 'if (batch.length < PER_PAGE) return comments;', 'return comments;'],
  ['count read access as write', 'WRITE_PERMISSIONS.has(answer.json.permission)', 'true'],
  ['skip the bot filter when asking permissions', "if (comment.user.type === 'Bot') continue;", ''],
  [
    'treat a permission error as no access',
    'if (!answer.ok || answer.json === null) throw new Error(`GET ${permissionPath}',
    'if (false) throw new Error(`GET ${permissionPath}',
  ],
  ['post no error status', "'error', `The release gate failed", "'success', `The release gate failed"],
  ['ignore a refused status', 'if (!answer.ok) throw new Error(`POST', 'if (false) throw new Error(`POST'],
  ['accept a malformed pull request number', "!PR_RE.test(env.PR_NUMBER)", 'false'],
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
