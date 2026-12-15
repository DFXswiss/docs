// Tests of the release gate: node --test .github/release-gate/release-gate.test.mjs
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CANCEL_POLL_SECONDS,
  CANCEL_WAIT_SECONDS,
  GATE_CONTEXT,
  ITEM_CONTEXTS,
  TEXTS,
  evaluate,
  gateStatuses,
  hasMalformedRecord,
  itemStatus,
  listTargets,
  overallStatus,
  parseRecorders,
  parseRecords,
  pause,
  run,
} from './release-gate.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'release-gate.mjs');

const HEAD = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const RR = ITEM_CONTEXTS['release-review'];
const CSR = ITEM_CONTEXTS['cloudflare-security-review'];

function record(kind, head = HEAD, result = 'pass') {
  return `<!-- A38-RELEASE-RECORD:v1 ${JSON.stringify({ kind, head, result })} -->`;
}

function comment(id, login, body, { type = 'User', created = null, edited = false, app = null } = {}) {
  const created_at = created || new Date(Date.UTC(2026, 11, 12, 0, 0, id)).toISOString();
  const updated_at = edited ? new Date(Date.parse(created_at) + 60_000).toISOString() : created_at;
  return { id, created_at, updated_at, performed_via_github_app: app, user: { login, type }, body };
}

const BOTH = `Release review and security review passed.\n${record('release-review')}\n${record('cloudflare-security-review')}`;
const overall = (results) => gateStatuses(results).at(-1).state;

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

describe('hasMalformedRecord', () => {
  const BROKEN = `<!-- A38-RELEASE-RECORD:v1 {"kind":"release-review","head":"${HEAD}","result":"fail" -->`;

  it('finds a marker that does not parse', () => {
    assert.equal(hasMalformedRecord(BROKEN), true);
    assert.equal(hasMalformedRecord(`${BOTH}\n${BROKEN}`), true);
    assert.equal(hasMalformedRecord('The A38-RELEASE-RECORD:v1 line is missing.'), true);
    assert.equal(hasMalformedRecord(record('release-review', HEAD.toUpperCase())), true);
  });

  it('finds a marker the record frame does not match at all, next to valid records', () => {
    const unframed = '<!-- A38-RELEASE-RECORD:v1 { -->';
    assert.equal(hasMalformedRecord(`${BOTH}\n${unframed}`), true);
    assert.equal(hasMalformedRecord(`${unframed}\n${BOTH}`), true);
    assert.equal(hasMalformedRecord(`${unframed} ${record('release-review')}\n${record('cloudflare-security-review')}`), true);
    assert.equal(hasMalformedRecord('<!-- A38-RELEASE-RECORD:v1 -->'), true);
  });

  it('finds nothing in well-formed records or without the marker', () => {
    assert.equal(hasMalformedRecord(BOTH), false);
    assert.equal(hasMalformedRecord(record('release-review', OTHER, 'fail')), false);
    assert.equal(hasMalformedRecord('A note.'), false);
    assert.equal(hasMalformedRecord(`<!-- A38-RELEASE-RECORD:v2 {"kind":"release-review"} -->`), false);
    assert.equal(hasMalformedRecord(undefined), false);
  });
});

describe('the statuses', () => {
  const results = ['pass', 'fail', 'edited', 'malformed', undefined];

  it('maps each record state to its item status with a fixed text', () => {
    assert.deepEqual(itemStatus(undefined), { state: 'pending', description: 'not recorded yet' });
    assert.deepEqual(itemStatus('pass'), { state: 'success', description: 'passed' });
    assert.deepEqual(itemStatus('fail'), { state: 'failure', description: 'failed' });
    assert.deepEqual(itemStatus('edited'), { state: 'failure', description: 'edited record - post a new record comment' });
    assert.deepEqual(itemStatus('malformed'), {
      state: 'failure',
      description: 'malformed record - post a new record comment',
    });
  });

  it('makes the overall status success only when every item is success, failure when any fails, else pending', () => {
    const pass = { state: 'success' };
    const fail = { state: 'failure' };
    const wait = { state: 'pending' };
    assert.equal(overallStatus([pass, pass]).state, 'success');
    assert.equal(overallStatus([pass, fail]).state, 'failure');
    assert.equal(overallStatus([fail, pass]).state, 'failure');
    assert.equal(overallStatus([wait, fail]).state, 'failure');
    assert.equal(overallStatus([pass, wait]).state, 'pending');
    assert.equal(overallStatus([wait, pass]).state, 'pending');
    assert.equal(overallStatus([wait, wait]).state, 'pending');
    assert.equal(overallStatus([pass, pass]).description, 'all reviews passed');
    assert.equal(overallStatus([fail, pass]).description, 'a review failed or is blocked');
    assert.equal(overallStatus([wait, wait]).description, 'waiting for the review records');
  });

  it('names the three contexts and keeps every combination in order, fixed and printable', () => {
    for (const first of results) {
      for (const second of results) {
        const statuses = gateStatuses({ 'release-review': first, 'cloudflare-security-review': second });
        assert.deepEqual(
          statuses.map((s) => s.context),
          ['release gate / release review', 'release gate / Cloudflare security review', 'release gate'],
        );
        for (const status of statuses) assert.match(status.description, /^[\x20-\x7e]{1,140}$/);
        const states = statuses.slice(0, 2).map((s) => s.state);
        const expected = states.includes('failure') ? 'failure' : states.every((s) => s === 'success') ? 'success' : 'pending';
        assert.equal(statuses[2].state, expected, `${first}/${second}`);
      }
    }
    for (const text of Object.values(TEXTS)) assert.match(text, /^[\x20-\x7e]{1,140}$/);
  });

  it('names no context, check or workflow with A38', () => {
    for (const context of [GATE_CONTEXT, RR, CSR]) assert.doesNotMatch(context, /a38/i);
  });
});

describe('parseRecorders', () => {
  it('reads a JSON array or a comma-separated list in lower case', () => {
    assert.deepEqual(parseRecorders('["Alice","bob-2"]'), new Set(['alice', 'bob-2']));
    assert.deepEqual(parseRecorders(' Alice , bob-2 '), new Set(['alice', 'bob-2']));
    assert.deepEqual(parseRecorders('alice'), new Set(['alice']));
  });

  it('gives no recorder for an unset, empty or malformed value', () => {
    for (const value of [
      undefined,
      null,
      '',
      '   ',
      '[]',
      '[',
      '{"recorders":["alice"]}',
      '["alice",1]',
      '["alice","al ice"]',
      'alice;bob',
      'alice,,bob',
      'alice,bob,',
      'alice, -bob',
      'alice bob',
    ]) {
      assert.deepEqual(parseRecorders(value), new Set(), String(value));
    }
  });
});

describe('evaluate', () => {
  const writers = new Set(['alice', 'bob']);
  const recorders = new Set(['alice', 'bob']);
  const judge = (comments, extra = {}) => evaluate({ head: HEAD, comments, recorders, writers, ...extra });
  const BROKEN = '<!-- A38-RELEASE-RECORD:v1 broken -->';

  it('passes when both kinds passed on the head', () => {
    const results = judge([comment(1, 'alice', BOTH)]);
    assert.deepEqual(results, { 'release-review': 'pass', 'cloudflare-security-review': 'pass' });
    assert.equal(overall(results), 'success');
  });

  it('accepts the two records in separate comments of different recorders', () => {
    const comments = [comment(1, 'alice', record('release-review')), comment(2, 'bob', record('cloudflare-security-review'))];
    assert.equal(overall(judge(comments)), 'success');
  });

  it('matches the recorder list without case', () => {
    assert.equal(overall(judge([comment(1, 'Alice', BOTH)], { writers: new Set(['Alice']) })), 'success');
  });

  it('leaves a kind without record pending', () => {
    for (const kind of ['release-review', 'cloudflare-security-review']) {
      const results = judge([comment(1, 'alice', record(kind))]);
      assert.equal(Object.keys(results).length, 1);
      assert.equal(overall(results), 'pending');
    }
    assert.deepEqual(judge([]), {});
    assert.equal(overall(judge([])), 'pending');
  });

  it('counts no record of another head, without write access, unlisted, of an empty list or of a non-User', () => {
    const otherHead = `${record('release-review', OTHER)}\n${record('cloudflare-security-review', OTHER)}`;
    assert.deepEqual(judge([comment(1, 'alice', otherHead)]), {});
    assert.deepEqual(judge([comment(1, 'alice', BOTH)], { writers: new Set(['bob']) }), {});
    assert.deepEqual(judge([comment(1, 'alice', BOTH)], { recorders: new Set(['bob']) }), {});
    assert.deepEqual(judge([comment(1, 'alice', BOTH)], { recorders: new Set() }), {});
    for (const type of ['Bot', 'Organization', 'Mannequin']) {
      const extra = { recorders: new Set(['helper']), writers: new Set(['helper']) };
      assert.deepEqual(judge([comment(1, 'helper', BOTH, { type })], extra), {}, type);
    }
  });

  it('blocks both kinds for an edited or App-posted comment of a recorder', () => {
    for (const options of [{ edited: true }, { app: { id: 1, slug: 'helper' } }]) {
      const results = judge([comment(1, 'alice', BOTH, options)]);
      assert.deepEqual(results, { 'release-review': 'edited', 'cloudflare-security-review': 'edited' });
      assert.equal(overall(results), 'failure');
    }
  });

  it('never lets an older pass count again after a newer edited or App-posted record', () => {
    for (const options of [{ edited: true }, { app: { id: 1 } }]) {
      const results = judge([comment(1, 'alice', BOTH), comment(2, 'bob', record('release-review', HEAD, 'fail'), options)]);
      assert.deepEqual(results, { 'release-review': 'edited', 'cloudflare-security-review': 'edited' });
    }
  });

  it('blocks both kinds for any edited comment of a recorder, whatever it holds now', () => {
    for (const body of [
      'A note.',
      `<!-- A38-RELEASE-RECORD:v1 {"kind":"release-review","head":"${HEAD}","result":"fail" -->`,
      record('release-review', OTHER, 'fail'),
      record('release-review', HEAD, 'pass'),
    ]) {
      const results = judge([comment(1, 'alice', BOTH), comment(2, 'bob', body, { edited: true })]);
      assert.deepEqual(results, { 'release-review': 'edited', 'cloudflare-security-review': 'edited' }, body);
    }
  });

  it('blocks both kinds for an edited comment of a listed recorder without write access', () => {
    const comments = [comment(1, 'alice', BOTH), comment(2, 'carol', 'A note.', { edited: true })];
    assert.equal(overall(judge(comments, { recorders: new Set(['alice', 'carol']) })), 'failure');
  });

  it('lets a recorder lift their own block per kind with a newer clean record of that kind', () => {
    const blocked = [comment(1, 'alice', BOTH), comment(2, 'bob', 'A note.', { edited: true })];
    const one = judge([...blocked, comment(3, 'bob', record('release-review'))]);
    assert.deepEqual(one, { 'release-review': 'pass', 'cloudflare-security-review': 'edited' });
    assert.equal(overall(one), 'failure');
    const both = judge([...blocked, comment(3, 'bob', record('release-review')), comment(4, 'bob', record('cloudflare-security-review'))]);
    assert.equal(overall(both), 'success');
  });

  it('does not lift a block by a record that does not count or by another recorder', () => {
    const blocked = [comment(1, 'alice', BOTH), comment(2, 'bob', 'A note.', { edited: true })];
    for (const [later, extra] of [
      [comment(3, 'alice', BOTH), {}],
      [comment(3, 'carol', BOTH), { recorders: new Set(['alice', 'bob', 'carol']) }],
      [comment(3, 'mallory', BOTH), { writers: new Set(['alice', 'bob', 'mallory']) }],
      [comment(3, 'bob', BOTH, { edited: true }), {}],
      [comment(3, 'bob', record('release-review', OTHER)), {}],
    ]) {
      assert.equal(overall(judge([...blocked, later], extra)), 'failure', later.user.login);
    }
  });

  it("blocks instead of erasing a recorder's own edited fail (A fail, B pass, A edits own fail)", () => {
    const comments = [comment(1, 'alice', record('release-review', HEAD, 'fail'), { edited: true }), comment(2, 'bob', BOTH)];
    assert.deepEqual(judge(comments), { 'release-review': 'edited', 'cloudflare-security-review': 'edited' });
  });

  it('keeps a fail when another recorder is blocked as well', () => {
    const comments = [comment(1, 'alice', record('release-review', HEAD, 'fail')), comment(2, 'bob', 'A note.', { edited: true })];
    assert.equal(judge(comments)['release-review'], 'fail');
  });

  it('blocks both kinds for a malformed record of a recorder, also one without write access', () => {
    const broken = `<!-- A38-RELEASE-RECORD:v1 {"kind":"release-review","head":"${HEAD}","result":"fail" -->`;
    for (const [login, extra] of [
      ['bob', {}],
      ['carol', { recorders: new Set(['alice', 'bob', 'carol']) }],
    ]) {
      const results = judge([comment(1, 'alice', BOTH), comment(2, login, broken)], extra);
      assert.deepEqual(results, { 'release-review': 'malformed', 'cloudflare-security-review': 'malformed' }, login);
    }
  });

  it('makes the whole comment malformed when a broken or unframed marker stands next to valid records', () => {
    for (const body of [
      `${BOTH}\n<!-- A38-RELEASE-RECORD:v1 not json -->`,
      `${BOTH}\n<!-- A38-RELEASE-RECORD:v1 { -->`,
      `<!-- A38-RELEASE-RECORD:v1 { --> ${BOTH}`,
    ]) {
      assert.deepEqual(judge([comment(1, 'alice', body)]), { 'release-review': 'malformed', 'cloudflare-security-review': 'malformed' });
    }
  });

  it('lets no unlisted author block with an edited, App-posted or malformed comment', () => {
    for (const [login, options, body] of [
      ['mallory', { edited: true }, record('cloudflare-security-review', HEAD, 'fail')],
      ['mallory', { app: { id: 1 } }, record('cloudflare-security-review', HEAD, 'fail')],
      ['helper', { type: 'Bot', edited: true }, record('cloudflare-security-review', HEAD, 'fail')],
      ['mallory', {}, BROKEN],
    ]) {
      const results = judge([comment(1, 'alice', BOTH), comment(2, login, body, options)], { writers: new Set(['alice', 'bob', login]) });
      assert.equal(overall(results), 'success', login);
    }
  });

  it("lifts a block only by the same recorder's newer clean records", () => {
    assert.equal(overall(judge([comment(1, 'bob', BROKEN), comment(2, 'alice', BOTH)])), 'failure');
    assert.equal(overall(judge([comment(1, 'bob', BROKEN), comment(2, 'bob', BOTH)])), 'success');
    assert.equal(overall(judge([comment(1, 'alice', BOTH, { edited: true }), comment(2, 'alice', BOTH)])), 'success');
    assert.equal(overall(judge([comment(1, 'alice', BOTH, { edited: true }), comment(2, 'bob', BOTH)])), 'failure');
  });

  it('names the reason of the newest block per kind', () => {
    const edited = comment(1, 'alice', 'A note.', { edited: true });
    const malformed = comment(2, 'bob', BROKEN);
    assert.deepEqual(judge([edited, malformed]), { 'release-review': 'malformed', 'cloudflare-security-review': 'malformed' });
    const split = judge([edited, malformed, comment(3, 'bob', record('release-review'))]);
    assert.deepEqual(split, { 'release-review': 'edited', 'cloudflare-security-review': 'malformed' });
    const statuses = gateStatuses(split);
    assert.equal(statuses[0].description, TEXTS.edited);
    assert.equal(statuses[1].description, TEXTS.malformed);
  });

  it('names the newest block also when an earlier-seen recorder holds it', () => {
    const comments = [comment(1, 'alice', BOTH), comment(2, 'bob', 'A note.', { edited: true }), comment(3, 'alice', BROKEN)];
    assert.deepEqual(judge(comments), { 'release-review': 'malformed', 'cloudflare-security-review': 'malformed' });
  });

  it('keeps a block that is newer than the clean record', () => {
    const comments = [comment(1, 'alice', BOTH), comment(2, 'bob', BOTH), comment(3, 'alice', 'A note.', { app: { id: 1 } })];
    assert.equal(overall(judge(comments)), 'failure');
  });

  it('fails when a record says fail, and a newer fail overrides an older pass', () => {
    const body = `${record('release-review')}\n${record('cloudflare-security-review', HEAD, 'fail')}`;
    assert.deepEqual(judge([comment(1, 'alice', body)]), { 'release-review': 'pass', 'cloudflare-security-review': 'fail' });
    assert.equal(overall(judge([comment(1, 'alice', BOTH), comment(2, 'bob', record('release-review', HEAD, 'fail'))])), 'failure');
  });

  it('lets a recorder correct their own fail with a newer pass (A fail then A pass passes)', () => {
    assert.equal(overall(judge([comment(1, 'alice', record('release-review', HEAD, 'fail')), comment(2, 'alice', BOTH)])), 'success');
  });

  it("never lets another recorder's pass override a fail (A fail then B pass fails)", () => {
    const results = judge([comment(1, 'alice', record('release-review', HEAD, 'fail')), comment(2, 'bob', BOTH)]);
    assert.equal(results['release-review'], 'fail');
    assert.equal(overall(results), 'failure');
  });

  it('lets a recorder turn their own pass into a fail', () => {
    const comments = [comment(1, 'alice', BOTH), comment(2, 'bob', BOTH), comment(3, 'alice', record('release-review', HEAD, 'fail'))];
    assert.equal(judge(comments)['release-review'], 'fail');
  });

  it('never drops an older fail by a taint: older fail, unrelated edited comment, newer pass of another recorder', () => {
    const comments = [
      comment(1, 'alice', record('release-review', HEAD, 'fail')),
      comment(2, 'bob', 'A note.', { edited: true }),
      comment(3, 'bob', BOTH),
    ];
    assert.deepEqual(judge(comments), { 'release-review': 'fail', 'cloudflare-security-review': 'pass' });
  });

  it("matches a recorder's records without case", () => {
    const comments = [comment(1, 'Alice', record('release-review', HEAD, 'fail')), comment(2, 'alice', BOTH)];
    assert.equal(overall(judge(comments, { writers: new Set(['Alice', 'alice']) })), 'success');
  });

  it('orders by creation time, not by the order of the list, then by id', () => {
    const late = [
      comment(2, 'alice', BOTH, { created: '2026-12-12T10:00:00Z' }),
      comment(1, 'alice', record('release-review', HEAD, 'fail'), { created: '2026-12-12T09:00:00Z' }),
    ];
    assert.equal(overall(judge(late)), 'success');
    const created = '2026-12-12T10:00:00Z';
    const sameSecond = [comment(8, 'alice', record('release-review', HEAD, 'fail'), { created }), comment(7, 'alice', BOTH, { created })];
    assert.equal(overall(judge(sameSecond)), 'failure');
  });

  it('orders comments without a valid creation time or id as 0', () => {
    const undated = (id, body) => ({ id, created_at: 'not a date', updated_at: 'not a date', user: { login: 'alice', type: 'User' }, body });
    assert.equal(overall(judge([undated(2, record('release-review', HEAD, 'fail')), undated(1, BOTH)])), 'failure');
    assert.equal(overall(judge([undated(2, BOTH), undated(1, record('release-review', HEAD, 'fail'))])), 'success');
    const noId = { user: { login: 'alice', type: 'User' }, body: record('release-review', HEAD, 'fail') };
    assert.equal(overall(judge([noId, { ...noId, id: 1, body: BOTH }])), 'success');
  });

  it('counts pass and fail of one kind in one comment as fail, and ignores a record of another head', () => {
    assert.equal(overall(judge([comment(1, 'alice', `${BOTH}\n${record('release-review', HEAD, 'fail')}`)])), 'failure');
    assert.equal(overall(judge([comment(1, 'alice', BOTH), comment(2, 'bob', record('release-review', OTHER, 'fail'))])), 'success');
  });
});

function fakeGitHub({
  pr,
  comments = [],
  permissions = {},
  defaultBranch = 'trunk',
  current = [],
  pulls = [],
  prText = undefined,
  statusAnswer = undefined,
  fail = {},
}) {
  const statuses = [];
  const permissionCalls = [];
  const cancels = [];
  const calls = [];
  const reply = (status, body) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const page = (items, searchParams) => {
    const number = Number(searchParams.get('page'));
    const perPage = Number(searchParams.get('per_page'));
    return reply(200, items.slice((number - 1) * perPage, number * perPage));
  };
  const fetchImpl = async (url, init = {}) => {
    const { pathname, searchParams } = new URL(url);
    const method = init.method || 'GET';
    calls.push(`${method} ${pathname}`);
    assert.equal(init.headers.Authorization, 'Bearer token');
    if (method === 'GET' && pathname === '/repos/o/r') return reply(200, { default_branch: defaultBranch });
    if (method === 'GET' && pathname === '/repos/o/r/pulls/7') {
      if (prText !== undefined) return new Response(prText, { status: 200 });
      return reply(200, pr);
    }
    if (method === 'GET' && pathname === '/repos/o/r/pulls') {
      assert.equal(searchParams.get('state'), 'open');
      assert.equal(searchParams.get('base'), 'main');
      return page(pulls, searchParams);
    }
    if (method === 'GET' && pathname.startsWith('/repos/o/r/contents/')) {
      // A recorder list in a file of any branch: the gate must never read it.
      const text = JSON.stringify({ recorders: ['alice', 'bob', 'mallory'] });
      return reply(200, { encoding: 'base64', content: Buffer.from(text).toString('base64') });
    }
    if (method === 'GET' && pathname === '/repos/o/r/issues/7/comments') {
      if (fail.comments) return reply(502, { message: 'Bad Gateway' });
      if (fail.commentsNoList) return reply(200, { message: 'no list' });
      if (fail.endless) return reply(200, Array.from({ length: 100 }, (_, i) => comment(i + 1, 'carol', 'filler')));
      return page(comments, searchParams);
    }
    const permission = pathname.match(/^\/repos\/o\/r\/collaborators\/([^/]+)\/permission$/);
    if (method === 'GET' && permission) {
      const login = decodeURIComponent(permission[1]);
      permissionCalls.push(login);
      if (fail.permission) return reply(500, { message: 'Server Error (upstream answered 404, HTTP 404 Not Found)' });
      if (!(login in permissions)) return reply(404, { message: 'Not Found' });
      return reply(200, { permission: permissions[login] });
    }
    if (method === 'GET' && pathname === `/repos/o/r/commits/${HEAD}/status`) {
      if (fail.statusRead) return reply(500, { message: 'Server Error' });
      if (typeof statusAnswer === 'string') return new Response(statusAnswer, { status: 200 });
      if (statusAnswer !== undefined) return reply(200, statusAnswer);
      return reply(200, { statuses: current });
    }
    if (method === 'POST' && pathname === `/repos/o/r/statuses/${HEAD}`) {
      if (fail.status) return reply(403, { message: 'Resource not accessible by integration' });
      statuses.push(JSON.parse(init.body));
      return reply(201, {});
    }
    const cancel = pathname.match(/^\/repos\/o\/r\/actions\/runs\/([^/]+)\/cancel$/);
    if (method === 'POST' && cancel) {
      cancels.push(cancel[1]);
      if (fail.cancel) return reply(409, { message: 'Cannot cancel a workflow run that is completed.' });
      return reply(202, {});
    }
    return reply(599, { message: `unexpected ${method} ${pathname}` });
  };
  return { fetchImpl, statuses, permissionCalls, cancels, calls };
}

const ENV = {
  GITHUB_REPOSITORY: 'o/r',
  PR_NUMBER: '7',
  GITHUB_TOKEN: 'token',
  GITHUB_EVENT_NAME: 'issue_comment',
  GITHUB_REF: 'refs/heads/trunk',
  GITHUB_RUN_ID: '123',
  A38_RELEASE_RECORDERS: 'alice,bob',
  EVENT_HEAD_SHA: HEAD,
};
const PR_EVENT = { ...ENV, GITHUB_EVENT_NAME: 'pull_request' };
const OPEN_INTO_MAIN = { state: 'open', base: { ref: 'main' }, head: { sha: HEAD, ref: 'develop' } };
const quiet = () => {};

function gateRun(gh, env = ENV) {
  const sleeps = [];
  const promise = run({ env, fetchImpl: gh.fetchImpl, log: quiet, sleep: async (ms) => sleeps.push(ms) });
  gh.sleeps = sleeps;
  return promise;
}
const gate = gateRun;
const posted = (gh, context = GATE_CONTEXT) => gh.statuses.filter((s) => s.context === context);

describe('run', () => {
  it('posts the two items and the overall status, each linking the pull request, on success', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    const outcome = await gate(gh);
    assert.equal(outcome.state, 'success');
    assert.equal(outcome.posted, 3);
    assert.deepEqual(gh.statuses, [
      { state: 'success', context: RR, description: 'passed', target_url: 'https://github.com/o/r/pull/7' },
      { state: 'success', context: CSR, description: 'passed', target_url: 'https://github.com/o/r/pull/7' },
      { state: 'success', context: 'release gate', description: 'all reviews passed', target_url: 'https://github.com/o/r/pull/7' },
    ]);
  });

  it('posts pending with "not recorded yet" when the records are missing', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', 'Looks fine.')] });
    assert.equal((await gate(gh)).state, 'pending');
    assert.deepEqual(
      gh.statuses.map((s) => [s.context, s.state, s.description]),
      [
        [RR, 'pending', 'not recorded yet'],
        [CSR, 'pending', 'not recorded yet'],
        ['release gate', 'pending', 'waiting for the review records'],
      ],
    );
    assert.deepEqual(gh.permissionCalls, []);
  });

  it('posts failure with the fixed reason for a fail record or a block', async () => {
    const body = `${record('release-review')}\n${record('cloudflare-security-review', HEAD, 'fail')}`;
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', body)], permissions: { alice: 'write' } });
    assert.equal((await gate(gh)).state, 'failure');
    assert.deepEqual(
      gh.statuses.map((s) => [s.state, s.description]),
      [
        ['success', 'passed'],
        ['failure', 'failed'],
        ['failure', 'a review failed or is blocked'],
      ],
    );
    const blocked = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH, { edited: true })] });
    await gate(blocked);
    assert.equal(posted(blocked, RR)[0].description, 'edited record - post a new record comment');
  });

  it('links the pull request on the configured server, and on github.com for an unusable one', async () => {
    for (const [server, link] of [
      ['https://ghe.example.org', 'https://ghe.example.org/o/r/pull/7'],
      ['http://ghe.example.org', 'https://github.com/o/r/pull/7'],
      ['javascript:alert(1)', 'https://github.com/o/r/pull/7'],
      [undefined, 'https://github.com/o/r/pull/7'],
    ]) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN });
      await gate(gh, { ...ENV, GITHUB_SERVER_URL: server });
      assert.deepEqual(new Set(gh.statuses.map((s) => s.target_url)), new Set([link]), String(server));
    }
  });

  it('counts maintain and admin as write access, but not read, triage or a non-collaborator', async () => {
    for (const permission of ['maintain', 'admin']) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: permission } });
      assert.equal((await gate(gh)).state, 'success');
    }
    for (const permissions of [{ alice: 'read' }, { alice: 'triage' }, { alice: 'none' }, {}]) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions });
      assert.equal((await gate(gh)).state, 'pending');
    }
  });

  it('counts no record when the recorder variable is unset, empty or malformed', async () => {
    for (const recorders of [undefined, '', 'alice;bob', '["alice",1]']) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'admin' } });
      assert.equal((await gate(gh, { ...ENV, A38_RELEASE_RECORDERS: recorders })).state, 'pending', String(recorders));
      assert.deepEqual(gh.permissionCalls, []);
    }
  });

  it('never reads a recorder list from a file of any branch, and reads the variable as a JSON array', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'mallory', BOTH)], permissions: { mallory: 'write' } });
    assert.equal((await gate(gh)).state, 'pending');
    assert.deepEqual(
      gh.calls.filter((call) => call.includes('/contents/')),
      [],
    );
    const array = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    assert.equal((await gate(array, { ...ENV, A38_RELEASE_RECORDERS: '["Alice"]' })).state, 'success');
  });

  it('asks no permission for a non-User, an unlisted author, an edited or App comment, or a body that is no string', async () => {
    const comments = [
      comment(1, 'helper', BOTH, { type: 'Bot' }),
      comment(2, 'carol', BOTH),
      comment(3, 'alice', BOTH, { edited: true }),
      comment(4, 'bob', BOTH, { app: { id: 1 } }),
    ];
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments, permissions: { helper: 'admin', carol: 'admin', alice: 'admin', bob: 'admin' } });
    assert.equal((await gate(gh, { ...ENV, A38_RELEASE_RECORDERS: 'helper,alice,bob' })).state, 'failure');
    assert.deepEqual(gh.permissionCalls, []);
    const noBody = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [{ ...comment(1, 'alice', BOTH), body: null }], permissions: { alice: 'write' } });
    assert.equal((await gate(noBody)).state, 'pending');
    assert.deepEqual(noBody.permissionCalls, []);
  });

  it('ignores a comment without user or without a string login, in judging and in permission lookups', async () => {
    const odd = [
      { id: 2, created_at: '2026-12-12T00:00:02Z', updated_at: '2026-12-12T00:00:02Z', user: null, body: record('release-review', HEAD, 'fail') },
      { id: 3, created_at: '2026-12-12T00:00:03Z', updated_at: '2026-12-12T00:00:09Z', user: { login: 7, type: 'User' }, body: 'x' },
    ];
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH), ...odd], permissions: { alice: 'write' } });
    assert.equal((await gate(gh)).state, 'success');
    assert.deepEqual(gh.permissionCalls, ['alice']);
  });

  it('reads every page of comments, also after an exactly full page', async () => {
    for (const length of [150, 100]) {
      const filler = Array.from({ length }, (_, i) => comment(i + 1, 'carol', `comment ${i}`));
      const comments = [...filler, comment(length + 1, 'alice', BOTH)];
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments, permissions: { alice: 'write' } });
      assert.equal((await gate(gh)).state, 'success', String(length));
    }
  });

  it('posts only the statuses that changed', async () => {
    const first = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    await gate(first);
    const same = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' }, current: first.statuses });
    assert.equal((await gate(same)).posted, 0);
    assert.deepEqual(same.statuses, []);
    const oneChanged = fakeGitHub({
      pr: OPEN_INTO_MAIN,
      comments: [comment(1, 'alice', BOTH)],
      permissions: { alice: 'write' },
      current: [first.statuses[0], first.statuses[1], { ...first.statuses[2], state: 'pending' }],
    });
    assert.equal((await gate(oneChanged)).posted, 1);
    assert.deepEqual(
      oneChanged.statuses.map((s) => s.context),
      ['release gate'],
    );
  });

  it('posts a status whose state changed although its text is the same', async () => {
    const current = [{ context: GATE_CONTEXT, state: 'success', description: 'waiting for the review records' }];
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [], current });
    await gate(gh);
    assert.deepEqual(
      posted(gh).map((s) => s.state),
      ['pending'],
    );
  });

  it('posts a status whose link changed although state and text are the same', async () => {
    const link = 'https://github.com/o/r/pull/7';
    const items = [
      { context: RR, state: 'pending', description: 'not recorded yet', target_url: link },
      { context: CSR, state: 'pending', description: 'not recorded yet', target_url: link },
    ];
    const gate = { context: GATE_CONTEXT, state: 'pending', description: 'waiting for the review records' };
    for (const [current, expected] of [
      [[...items, { ...gate, target_url: link }], 0],
      [[...items, { ...gate, target_url: 'https://github.com/o/r/actions/runs/1' }], 1],
      [[...items, gate], 1],
    ]) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [], current });
      assert.equal((await gateRun(gh)).posted, expected, JSON.stringify(current[2]));
      for (const status of gh.statuses) assert.equal(status.target_url, link);
    }
  });

  it('reads the newest status of a context only, and skips empty or nameless entries', async () => {
    const link = 'https://github.com/o/r/pull/7';
    const pending = { context: GATE_CONTEXT, state: 'pending', description: 'waiting for the review records', target_url: link };
    const items = [
      { context: RR, state: 'pending', description: 'not recorded yet', target_url: link },
      { context: CSR, state: 'pending', description: 'not recorded yet', target_url: link },
    ];
    const statusAnswer = { statuses: [null, { context: 5 }, ...items, pending, { ...pending, state: 'success', description: 'x' }] };
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [], statusAnswer });
    assert.equal((await gate(gh)).posted, 0);
    const older = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [], statusAnswer: { statuses: [{ ...pending, state: 'success' }, ...items, pending] } });
    assert.equal((await gate(older)).posted, 1);
  });

  it('posts everything when the current statuses cannot be read, are no JSON or hold no list', async () => {
    for (const options of [{ fail: { statusRead: true } }, { statusAnswer: 'not json' }, { statusAnswer: {} }, { statusAnswer: { statuses: 'none' } }]) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [], ...options });
      assert.equal((await gate(gh)).posted, 3, JSON.stringify(options));
    }
  });

  it('posts no status for a pull request into another branch, without base, or closed, on other triggers', async () => {
    for (const [pr, skipped] of [
      [{ ...OPEN_INTO_MAIN, base: { ref: 'develop' } }, 'base'],
      [{ state: 'open', head: { sha: HEAD } }, 'base'],
      [{ ...OPEN_INTO_MAIN, state: 'closed' }, 'state'],
    ]) {
      const gh = fakeGitHub({ pr, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
      assert.deepEqual(await gate(gh), { skipped });
      assert.deepEqual(gh.statuses, []);
    }
  });

  it('fails for a pull request without a valid head SHA, without a status', async () => {
    for (const head of [undefined, { ref: 'develop' }, { sha: 'abc' }]) {
      const gh = fakeGitHub({ pr: { state: 'open', base: { ref: 'main' }, head }, comments: [comment(1, 'alice', BOTH)] });
      await assert.rejects(gate(gh), /names no valid head SHA/);
      assert.deepEqual(gh.statuses, []);
    }
  });

  it('posts error on the overall status and fails when the comments or a permission cannot be read', async () => {
    for (const [options, message] of [
      [{ fail: { comments: true } }, /answered 502/],
      [{ fail: { commentsNoList: true } }, /answered no list/],
      [{ fail: { endless: true } }, /has more than 10000 items/],
      [{ comments: [comment(1, 'alice', BOTH)], fail: { permission: true } }, /answered 500/],
    ]) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, ...options });
      await assert.rejects(gate(gh), message);
      assert.deepEqual(gh.statuses, [
        { state: 'error', context: 'release gate', description: 'the gate could not read the pull request', target_url: 'https://github.com/o/r/pull/7' },
      ]);
    }
  });

  it('reads 100 pages and no more', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, fail: { endless: true } });
    await assert.rejects(gate(gh), /has more than 10000 items/);
    assert.equal(gh.calls.filter((call) => call.endsWith('/comments')).length, 100);
  });

  it('does not post the same error status twice', async () => {
    const current = [{ context: GATE_CONTEXT, state: 'error', description: TEXTS.gateError, target_url: 'https://github.com/o/r/pull/7' }];
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, fail: { comments: true }, current });
    await assert.rejects(gate(gh), /answered 502/);
    assert.deepEqual(gh.statuses, []);
  });

  it('fails for an answer that is not JSON or empty, and for an unknown default branch', async () => {
    for (const prText of ['not json', '']) {
      await assert.rejects(gate(fakeGitHub({ pr: OPEN_INTO_MAIN, prText })), /GET \/repos\/o\/r\/pulls\/7 answered 200/);
    }
    for (const defaultBranch of ['', 'bad branch', null]) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, defaultBranch });
      await assert.rejects(gate(gh), /default branch of the repository is unknown/);
      assert.deepEqual(gh.statuses, []);
    }
  });

  it('evaluates a dispatch only on the default branch', async () => {
    const options = { pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } };
    const dispatch = { ...ENV, GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/forged' };
    const other = fakeGitHub(options);
    await assert.rejects(gate(other, dispatch), /only on the default branch/);
    assert.deepEqual(other.statuses, []);
    assert.equal((await gate(fakeGitHub(options), { ...dispatch, GITHUB_REF: 'refs/heads/trunk' })).state, 'success');
  });

  it('fails when a status cannot be posted', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' }, fail: { status: true } });
    await assert.rejects(gate(gh), /POST \/repos\/o\/r\/statuses\/a{40} answered 403/);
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
      await assert.rejects(gate(gh, env), /missing or malformed|is missing/);
    }
    assert.deepEqual(gh.calls, []);
  });

  it('ends every other trigger green, also on failure and while pending, without a cancel', async () => {
    for (const event of ['issue_comment', 'schedule', 'workflow_dispatch']) {
      for (const comments of [[], [comment(1, 'alice', record('release-review', HEAD, 'fail'))]]) {
        const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments, permissions: { alice: 'write' } });
        const outcome = await gate(gh, { ...ENV, GITHUB_EVENT_NAME: event, EVENT_HEAD_SHA: '' });
        assert.ok(['pending', 'failure'].includes(outcome.state), event);
        assert.deepEqual(gh.cancels, []);
      }
    }
  });
});

describe("the release pull request's own run", () => {
  it('ends green only on overall success', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    assert.equal((await gate(gh, PR_EVENT)).state, 'success');
    assert.deepEqual(gh.cancels, []);
  });

  it('fails on a real failure after posting it, also when it was posted before', async () => {
    const comments = [comment(1, 'alice', record('release-review', HEAD, 'fail'))];
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments, permissions: { alice: 'write' } });
    await assert.rejects(gate(gh, PR_EVENT), /release gate fails for a{40}/);
    assert.equal(posted(gh)[0].state, 'failure');
    const again = fakeGitHub({ pr: OPEN_INTO_MAIN, comments, permissions: { alice: 'write' }, current: gh.statuses });
    await assert.rejects(gate(again, PR_EVENT), /fails for/);
    assert.deepEqual(again.statuses, []);
    assert.deepEqual(again.cancels, []);
  });

  it('cancels its own run while pending, waits 300 s for the cancel, then fails', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [] });
    await assert.rejects(gate(gh, PR_EVENT), /the cancel of run 123 did not land within 300 s/);
    assert.deepEqual(gh.cancels, ['123']);
    assert.equal(posted(gh)[0].state, 'pending');
    assert.equal(CANCEL_WAIT_SECONDS, 300);
    assert.equal(gh.sleeps.length, CANCEL_WAIT_SECONDS / CANCEL_POLL_SECONDS);
    assert.ok(gh.sleeps.every((ms) => ms === CANCEL_POLL_SECONDS * 1000));
  });

  it('waits with a real pause between the checks', async () => {
    const start = Date.now();
    await pause(20);
    assert.ok(Date.now() - start >= 15);
  });

  it('fails at once when the cancel is refused', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [], fail: { cancel: true } });
    await assert.rejects(gate(gh, PR_EVENT), /POST \/repos\/o\/r\/actions\/runs\/123\/cancel answered 409/);
    assert.deepEqual(gh.sleeps, []);
  });

  it('fails without a cancel for a missing or malformed run id', async () => {
    for (const runId of [undefined, '', 'abc', '0', '12/34']) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [] });
      await assert.rejects(gate(gh, { ...PR_EVENT, GITHUB_RUN_ID: runId }), /GITHUB_RUN_ID is missing or malformed/);
      assert.deepEqual(gh.cancels, []);
    }
  });

  it('fails for a pull request that is closed or not into main, instead of skipping', async () => {
    for (const [pr, message] of [
      [{ ...OPEN_INTO_MAIN, state: 'closed' }, /is not open/],
      [{ ...OPEN_INTO_MAIN, base: { ref: 'develop' } }, /is not into main/],
      [{ state: 'open', head: { sha: HEAD } }, /is not into main/],
    ]) {
      const gh = fakeGitHub({ pr, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
      await assert.rejects(gate(gh, PR_EVENT), message);
      assert.deepEqual(gh.statuses, []);
    }
  });

  it('fails when its event head is not the judged head, without a status', async () => {
    for (const eventHead of [OTHER, undefined, '']) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
      await assert.rejects(gate(gh, { ...PR_EVENT, EVENT_HEAD_SHA: eventHead }), /the head moved/, String(eventHead));
      assert.deepEqual(gh.statuses, []);
    }
  });
});

describe('listTargets', () => {
  const pulls = Array.from({ length: 101 }, (_, i) => ({ number: i + 1 }));

  it('lists every open pull request into main for the schedule, positive integers only', async () => {
    const env = { ...ENV, GITHUB_EVENT_NAME: 'schedule', PR_NUMBER: '' };
    assert.deepEqual(await listTargets({ env, fetchImpl: fakeGitHub({ pulls }).fetchImpl }), pulls.map((pr) => pr.number));
    const odd = [{ number: 1 }, { number: '2' }, { number: 2.5 }, { number: -1 }, { number: 0 }, { number: null }, {}, { number: 3 }];
    assert.deepEqual(await listTargets({ env, fetchImpl: fakeGitHub({ pulls: odd }).fetchImpl }), [1, 3]);
  });

  it('names the event pull request otherwise', async () => {
    assert.deepEqual(await listTargets({ env: ENV, fetchImpl: fakeGitHub({}).fetchImpl }), [7]);
  });

  it('refuses a dispatch from another branch and a malformed number', async () => {
    const gh = fakeGitHub({});
    const dispatch = { ...ENV, GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/forged' };
    await assert.rejects(listTargets({ env: dispatch, fetchImpl: gh.fetchImpl }), /only on the default branch/);
    await assert.rejects(listTargets({ env: { ...ENV, PR_NUMBER: 'x' }, fetchImpl: gh.fetchImpl }), /malformed/);
  });
});

// The script as the workflow runs it: a separate process against a local HTTP server that answers like fakeGitHub.
async function serve(gh) {
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length > 0 ? Buffer.concat(chunks).toString('utf8') : undefined;
    try {
      const answer = await gh.fetchImpl(`http://fake${req.url}`, {
        method: req.method,
        headers: { Authorization: req.headers.authorization },
        body,
      });
      res.writeHead(answer.status, { 'content-type': 'application/json' });
      res.end(await answer.text());
    } catch (error) {
      res.writeHead(598, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message: String(error) }));
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

function runScript(env) {
  return new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT], { env: { PATH: process.env.PATH, ...env }, timeout: 30_000 }, (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, stdout, stderr });
    });
  });
}

describe('the script as a process', () => {
  async function withServer(gh, body) {
    const { server, url } = await serve(gh);
    const dir = mkdtempSync(join(tmpdir(), 'release-gate-cli-'));
    try {
      return await body({ ...ENV, GITHUB_API_URL: url, GITHUB_OUTPUT: join(dir, 'output') }, join(dir, 'output'));
    } finally {
      server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('writes prs= for the event pull request in list mode and exits 0', async () => {
    await withServer(fakeGitHub({}), async (env, output) => {
      const result = await runScript({ ...env, MODE: 'list' });
      assert.equal(result.code, 0, result.stderr);
      assert.equal(readFileSync(output, 'utf8'), 'prs=[7]\n');
    });
  });

  it('prints the pull requests and exits 0 in list mode without GITHUB_OUTPUT', async () => {
    await withServer(fakeGitHub({}), async (env, output) => {
      const result = await runScript({ ...env, MODE: 'list', GITHUB_OUTPUT: '' });
      assert.equal(result.code, 0, result.stderr);
      assert.match(result.stdout, /Pull requests to evaluate: \[7\]/);
      assert.throws(() => readFileSync(output, 'utf8'));
    });
  });

  it('writes prs= for every open pull request into main on the schedule', async () => {
    await withServer(fakeGitHub({ pulls: [{ number: 4 }, { number: 9 }] }), async (env, output) => {
      const result = await runScript({ ...env, MODE: 'list', GITHUB_EVENT_NAME: 'schedule', PR_NUMBER: '' });
      assert.equal(result.code, 0, result.stderr);
      assert.equal(readFileSync(output, 'utf8'), 'prs=[4,9]\n');
    });
  });

  it('posts the statuses and exits 0 in evaluate mode', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    await withServer(gh, async (env) => {
      const result = await runScript({ ...env, MODE: 'evaluate' });
      assert.equal(result.code, 0, result.stderr);
      assert.deepEqual(
        gh.statuses.map((s) => s.state),
        ['success', 'success', 'success'],
      );
    });
  });

  it('exits 1 with an error annotation when the evaluation fails', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, fail: { comments: true } });
    await withServer(gh, async (env) => {
      const result = await runScript({ ...env, MODE: 'evaluate' });
      assert.equal(result.code, 1);
      assert.match(result.stderr, /::error title=release gate::GET \/repos\/o\/r\/issues\/7\/comments/);
    });
  });

  it('exits 1 on the release pull request event when the gate fails', async () => {
    // The cancel is refused: a mutant that turns the failure into pending exits at once instead of waiting
    // CANCEL_WAIT_SECONDS, and the stderr assertion below still kills it. Only this process test runs a pull_request event.
    const gh = fakeGitHub({
      pr: OPEN_INTO_MAIN,
      comments: [comment(1, 'alice', record('release-review', HEAD, 'fail'))],
      permissions: { alice: 'write' },
      fail: { cancel: true },
    });
    await withServer(gh, async (env) => {
      const result = await runScript({ ...env, MODE: 'evaluate', GITHUB_EVENT_NAME: 'pull_request' });
      assert.equal(result.code, 1);
      assert.match(result.stderr, /release gate fails for/);
      assert.deepEqual(gh.cancels, []);
    });
  });

  it('exits 1 in list mode for a malformed pull request number', async () => {
    await withServer(fakeGitHub({}), async (env, output) => {
      const result = await runScript({ ...env, MODE: 'list', PR_NUMBER: 'x' });
      assert.equal(result.code, 1);
      assert.throws(() => readFileSync(output, 'utf8'));
    });
  });
});
