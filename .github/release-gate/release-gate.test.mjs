// Tests of the release gate: node --test .github/release-gate/release-gate.test.mjs
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONTEXT, evaluate, parseRecords, run } from './release-gate.mjs';

const HEAD = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);

function record(kind, head = HEAD, result = 'pass') {
  return `<!-- A38-RELEASE-RECORD:v1 ${JSON.stringify({ kind, head, result })} -->`;
}

function comment(id, login, body, { type = 'User', created = null } = {}) {
  const created_at = created || new Date(Date.UTC(2026, 11, 12, 0, 0, id)).toISOString();
  return { id, created_at, user: { login, type }, body };
}

const BOTH = `Release review and security review passed.\n${record('release-review')}\n${record('cloudflare-security-review')}`;

describe('parseRecords', () => {
  it('reads every well-formed record of a body', () => {
    assert.deepEqual(parseRecords(BOTH), [
      { kind: 'release-review', head: HEAD, result: 'pass' },
      { kind: 'cloudflare-security-review', head: HEAD, result: 'pass' },
    ]);
  });

  it('ignores malformed records', () => {
    const bodies = [
      `<!-- A38-RELEASE-RECORD:v1 {"kind":"release-review","head":"${HEAD.toUpperCase()}","result":"pass"} -->`,
      `<!-- A38-RELEASE-RECORD:v1 {"kind":"release-review","head":"${HEAD.slice(1)}","result":"pass"} -->`,
      `<!-- A38-RELEASE-RECORD:v1 {"kind":"release-review","head":"${HEAD}","result":"passed"} -->`,
      `<!-- A38-RELEASE-RECORD:v1 {"kind":"security-review","head":"${HEAD}","result":"pass"} -->`,
      `<!-- A38-RELEASE-RECORD:v1 {"kind":"release-review","head":"${HEAD}","result":"pass","extra":1} -->`,
      `<!-- A38-RELEASE-RECORD:v1 {"kind":"release-review","head":"${HEAD}"} -->`,
      `<!-- A38-RELEASE-RECORD:v1 {"kind":"release-review","head":"${HEAD}","result":"pass" -->`,
      `<!-- A38-RELEASE-RECORD:v2 {"kind":"release-review","head":"${HEAD}","result":"pass"} -->`,
      `<!-- A38-RELEASE-RECORD:v1 ["release-review","${HEAD}","pass"] -->`,
      `A38-RELEASE-RECORD:v1 {"kind":"release-review","head":"${HEAD}","result":"pass"}`,
    ];
    for (const body of bodies) assert.deepEqual(parseRecords(body), [], body);
    assert.deepEqual(parseRecords(undefined), []);
  });
});

describe('evaluate', () => {
  const writers = new Set(['alice', 'bob']);

  it('passes when both kinds passed on the head', () => {
    const outcome = evaluate({ head: HEAD, comments: [comment(1, 'alice', BOTH)], writers });
    assert.equal(outcome.state, 'success');
    assert.deepEqual(outcome.results, { 'release-review': 'pass', 'cloudflare-security-review': 'pass' });
  });

  it('accepts the two records in separate comments of different writers', () => {
    const comments = [
      comment(1, 'alice', record('release-review')),
      comment(2, 'bob', record('cloudflare-security-review')),
    ];
    assert.equal(evaluate({ head: HEAD, comments, writers }).state, 'success');
  });

  it('fails when one kind is missing', () => {
    for (const kind of ['release-review', 'cloudflare-security-review']) {
      const outcome = evaluate({ head: HEAD, comments: [comment(1, 'alice', record(kind))], writers });
      assert.equal(outcome.state, 'failure');
      assert.match(outcome.description, /missing/);
    }
  });

  it('fails without any record', () => {
    assert.equal(evaluate({ head: HEAD, comments: [], writers }).state, 'failure');
  });

  it('fails when the records name another head', () => {
    const body = `${record('release-review', OTHER)}\n${record('cloudflare-security-review', OTHER)}`;
    assert.equal(evaluate({ head: HEAD, comments: [comment(1, 'alice', body)], writers }).state, 'failure');
  });

  it('fails when the records come from an account without write access', () => {
    assert.equal(evaluate({ head: HEAD, comments: [comment(1, 'mallory', BOTH)], writers }).state, 'failure');
  });

  it('fails when the records come from a bot, even one listed as writer', () => {
    const comments = [comment(1, 'helper[bot]', BOTH, { type: 'Bot' })];
    assert.equal(evaluate({ head: HEAD, comments, writers: new Set(['helper[bot]']) }).state, 'failure');
  });

  it('fails when a record says fail', () => {
    const body = `${record('release-review')}\n${record('cloudflare-security-review', HEAD, 'fail')}`;
    const outcome = evaluate({ head: HEAD, comments: [comment(1, 'alice', body)], writers });
    assert.equal(outcome.state, 'failure');
    assert.equal(outcome.results['cloudflare-security-review'], 'fail');
  });

  it('lets a newer fail override an older pass', () => {
    const comments = [comment(1, 'alice', BOTH), comment(2, 'bob', record('release-review', HEAD, 'fail'))];
    assert.equal(evaluate({ head: HEAD, comments, writers }).state, 'failure');
  });

  it('lets a newer pass override an older fail', () => {
    const comments = [comment(1, 'alice', record('release-review', HEAD, 'fail')), comment(2, 'bob', BOTH)];
    assert.equal(evaluate({ head: HEAD, comments, writers }).state, 'success');
  });

  it('orders by creation time, not by the order of the list', () => {
    const comments = [
      comment(2, 'bob', record('release-review', HEAD, 'fail'), { created: '2026-12-12T10:00:00Z' }),
      comment(1, 'alice', BOTH, { created: '2026-12-12T09:00:00Z' }),
    ];
    assert.equal(evaluate({ head: HEAD, comments, writers }).state, 'failure');
  });

  it('orders comments of the same second by id', () => {
    const created = '2026-12-12T10:00:00Z';
    const comments = [
      comment(8, 'bob', record('release-review', HEAD, 'fail'), { created }),
      comment(7, 'alice', BOTH, { created }),
    ];
    assert.equal(evaluate({ head: HEAD, comments, writers }).state, 'failure');
  });

  it('counts pass and fail of one kind in one comment as fail', () => {
    const body = `${BOTH}\n${record('release-review', HEAD, 'fail')}`;
    assert.equal(evaluate({ head: HEAD, comments: [comment(1, 'alice', body)], writers }).state, 'failure');
  });

  it('ignores a record of another head in a newer comment', () => {
    const comments = [comment(1, 'alice', BOTH), comment(2, 'bob', record('release-review', OTHER, 'fail'))];
    assert.equal(evaluate({ head: HEAD, comments, writers }).state, 'success');
  });

  it('fails for an unknown head', () => {
    for (const head of [undefined, '', HEAD.slice(1), HEAD.toUpperCase()]) {
      assert.equal(evaluate({ head, comments: [comment(1, 'alice', BOTH)], writers }).state, 'failure');
    }
  });

  it('keeps the description within the 140 characters of a status', () => {
    const outcome = evaluate({ head: HEAD, comments: [], writers });
    assert.ok(outcome.description.length <= 140, outcome.description);
  });
});

function fakeGitHub({ pr, comments = [], permissions = {}, fail = {} }) {
  const statuses = [];
  const permissionCalls = [];
  const calls = [];
  const reply = (status, body) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetchImpl = async (url, init = {}) => {
    const { pathname, searchParams } = new URL(url);
    const method = init.method || 'GET';
    calls.push(`${method} ${pathname}`);
    assert.equal(init.headers.Authorization, 'Bearer token');
    if (method === 'GET' && pathname === '/repos/o/r/pulls/7') return reply(200, pr);
    if (method === 'GET' && pathname === '/repos/o/r/issues/7/comments') {
      if (fail.comments) return reply(502, { message: 'Bad Gateway' });
      const page = Number(searchParams.get('page'));
      const perPage = Number(searchParams.get('per_page'));
      return reply(200, comments.slice((page - 1) * perPage, page * perPage));
    }
    const permission = pathname.match(/^\/repos\/o\/r\/collaborators\/([^/]+)\/permission$/);
    if (method === 'GET' && permission) {
      const login = decodeURIComponent(permission[1]);
      permissionCalls.push(login);
      if (fail.permission) return reply(500, { message: 'Server Error' });
      if (!(login in permissions)) return reply(404, { message: 'Not Found' });
      return reply(200, { permission: permissions[login] });
    }
    if (method === 'POST' && pathname === `/repos/o/r/statuses/${HEAD}`) {
      if (fail.status) return reply(403, { message: 'Resource not accessible by integration' });
      statuses.push(JSON.parse(init.body));
      return reply(201, {});
    }
    return reply(599, { message: `unexpected ${method} ${pathname}` });
  };
  return { fetchImpl, statuses, permissionCalls, calls };
}

const ENV = { GITHUB_REPOSITORY: 'o/r', PR_NUMBER: '7', GITHUB_TOKEN: 'token', RUN_URL: 'https://example.test/run/1' };
const OPEN_INTO_MAIN = { state: 'open', base: { ref: 'main' }, head: { sha: HEAD, ref: 'develop' } };
const quiet = () => {};

describe('run', () => {
  it('posts success on the head when both records of a writer exist', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    const outcome = await run({ env: ENV, fetchImpl: gh.fetchImpl, log: quiet });
    assert.equal(outcome.state, 'success');
    assert.equal(gh.statuses.length, 1);
    assert.equal(gh.statuses[0].context, CONTEXT);
    assert.equal(gh.statuses[0].context, 'Release gate (main)');
    assert.equal(gh.statuses[0].state, 'success');
    assert.equal(gh.statuses[0].target_url, ENV.RUN_URL);
  });

  it('posts failure when the records are missing', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', 'Looks fine.')] });
    const outcome = await run({ env: ENV, fetchImpl: gh.fetchImpl, log: quiet });
    assert.equal(outcome.state, 'failure');
    assert.deepEqual(
      gh.statuses.map((s) => s.state),
      ['failure'],
    );
    assert.deepEqual(gh.permissionCalls, []);
  });

  it('counts maintain and admin as write access', async () => {
    for (const permission of ['maintain', 'admin']) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: permission } });
      assert.equal((await run({ env: ENV, fetchImpl: gh.fetchImpl, log: quiet })).state, 'success');
    }
  });

  it('does not count read or triage access or a non-collaborator', async () => {
    for (const permissions of [{ alice: 'read' }, { alice: 'triage' }, { alice: 'none' }, {}]) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions });
      assert.equal((await run({ env: ENV, fetchImpl: gh.fetchImpl, log: quiet })).state, 'failure');
      assert.equal(gh.statuses[0].state, 'failure');
    }
  });

  it('asks no permission for a bot', async () => {
    const gh = fakeGitHub({
      pr: OPEN_INTO_MAIN,
      comments: [comment(1, 'helper[bot]', BOTH, { type: 'Bot' })],
      permissions: { 'helper[bot]': 'admin' },
    });
    assert.equal((await run({ env: ENV, fetchImpl: gh.fetchImpl, log: quiet })).state, 'failure');
    assert.deepEqual(gh.permissionCalls, []);
  });

  it('reads every page of comments', async () => {
    const filler = Array.from({ length: 150 }, (_, i) => comment(i + 1, 'carol', `comment ${i}`));
    const comments = [...filler, comment(151, 'alice', BOTH)];
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments, permissions: { alice: 'write' } });
    assert.equal((await run({ env: ENV, fetchImpl: gh.fetchImpl, log: quiet })).state, 'success');
  });

  it('reads the next page when a page is exactly full', async () => {
    const filler = Array.from({ length: 100 }, (_, i) => comment(i + 1, 'carol', `comment ${i}`));
    const comments = [...filler, comment(101, 'alice', BOTH)];
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments, permissions: { alice: 'write' } });
    assert.equal((await run({ env: ENV, fetchImpl: gh.fetchImpl, log: quiet })).state, 'success');
  });

  it('posts no status for a pull request into another branch', async () => {
    const pr = { ...OPEN_INTO_MAIN, base: { ref: 'develop' } };
    const gh = fakeGitHub({ pr, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    assert.deepEqual(await run({ env: ENV, fetchImpl: gh.fetchImpl, log: quiet }), { skipped: 'base' });
    assert.deepEqual(gh.statuses, []);
  });

  it('posts no status for a closed pull request', async () => {
    const pr = { ...OPEN_INTO_MAIN, state: 'closed' };
    const gh = fakeGitHub({ pr, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    assert.deepEqual(await run({ env: ENV, fetchImpl: gh.fetchImpl, log: quiet }), { skipped: 'state' });
    assert.deepEqual(gh.statuses, []);
  });

  it('posts error and fails when the comments cannot be read', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, fail: { comments: true } });
    await assert.rejects(run({ env: ENV, fetchImpl: gh.fetchImpl, log: quiet }), /answered 502/);
    assert.deepEqual(
      gh.statuses.map((s) => s.state),
      ['error'],
    );
  });

  it('posts error and fails when a permission cannot be read', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], fail: { permission: true } });
    await assert.rejects(run({ env: ENV, fetchImpl: gh.fetchImpl, log: quiet }), /answered 500/);
    assert.deepEqual(
      gh.statuses.map((s) => s.state),
      ['error'],
    );
  });

  it('fails when the status cannot be posted', async () => {
    const gh = fakeGitHub({
      pr: OPEN_INTO_MAIN,
      comments: [comment(1, 'alice', BOTH)],
      permissions: { alice: 'write' },
      fail: { status: true },
    });
    await assert.rejects(run({ env: ENV, fetchImpl: gh.fetchImpl, log: quiet }), /answered 403/);
  });

  it('refuses malformed input before any request', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN });
    for (const env of [
      { ...ENV, PR_NUMBER: '7; rm' },
      { ...ENV, PR_NUMBER: '0' },
      { ...ENV, PR_NUMBER: undefined },
      { ...ENV, GITHUB_REPOSITORY: 'o/r/../x' },
      { ...ENV, GITHUB_TOKEN: '' },
    ]) {
      await assert.rejects(run({ env, fetchImpl: gh.fetchImpl, log: quiet }), /missing or malformed|is missing/);
    }
    assert.deepEqual(gh.calls, []);
  });
});
