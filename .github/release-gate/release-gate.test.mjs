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
  CONTEXT,
  describe as describeResults,
  evaluate,
  hasMalformedRecord,
  listTargets,
  parseRecorders,
  parseRecords,
  run,
  statusDescription,
} from './release-gate.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'release-gate.mjs');

const HEAD = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);

function record(kind, head = HEAD, result = 'pass') {
  return `<!-- A38-RELEASE-RECORD:v1 ${JSON.stringify({ kind, head, result })} -->`;
}

function comment(id, login, body, { type = 'User', created = null, edited = false, app = null } = {}) {
  const created_at = created || new Date(Date.UTC(2026, 11, 12, 0, 0, id)).toISOString();
  const updated_at = edited ? new Date(Date.parse(created_at) + 60_000).toISOString() : created_at;
  return { id, created_at, updated_at, performed_via_github_app: app, user: { login, type }, body };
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

describe('describe and statusDescription', () => {
  const values = ['pass', 'fail', 'edited', 'malformed', undefined];

  it('stays within 140 characters for every combination of results, so the posted text is the compared text', () => {
    for (const first of values) {
      for (const second of values) {
        const results = {};
        if (first) results['release-review'] = first;
        if (second) results['cloudflare-security-review'] = second;
        const text = describeResults(HEAD, results);
        assert.ok(text.length <= 140, `${first}/${second}: ${text.length}`);
        assert.equal(statusDescription(text), text);
        assert.ok(text.startsWith(`${HEAD.slice(0, 12)}: `), text);
        assert.ok(!text.endsWith('...'), text);
      }
    }
  });

  it('cuts any longer text to exactly 140 characters', () => {
    assert.equal(statusDescription('x'.repeat(200)), `${'x'.repeat(137)}...`);
    assert.equal(statusDescription('y'.repeat(140)), 'y'.repeat(140));
    assert.equal(statusDescription('y'.repeat(141)).length, 140);
    assert.equal(statusDescription('short'), 'short');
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

  it('passes when both kinds passed on the head', () => {
    const outcome = judge([comment(1, 'alice', BOTH)]);
    assert.equal(outcome.state, 'success');
    assert.deepEqual(outcome.results, { 'release-review': 'pass', 'cloudflare-security-review': 'pass' });
  });

  it('accepts the two records in separate comments of different recorders', () => {
    const comments = [
      comment(1, 'alice', record('release-review')),
      comment(2, 'bob', record('cloudflare-security-review')),
    ];
    assert.equal(judge(comments).state, 'success');
  });

  it('matches the recorder list without case', () => {
    assert.equal(judge([comment(1, 'Alice', BOTH)], { writers: new Set(['Alice']) }).state, 'success');
  });

  it('fails when one kind is missing', () => {
    for (const kind of ['release-review', 'cloudflare-security-review']) {
      const outcome = judge([comment(1, 'alice', record(kind))]);
      assert.equal(outcome.state, 'failure');
      assert.match(outcome.description, /missing/);
    }
  });

  it('fails without any record', () => {
    assert.equal(judge([]).state, 'failure');
  });

  it('fails when the records name another head', () => {
    const body = `${record('release-review', OTHER)}\n${record('cloudflare-security-review', OTHER)}`;
    assert.equal(judge([comment(1, 'alice', body)]).state, 'failure');
  });

  it('fails when the author has no write access', () => {
    assert.equal(judge([comment(1, 'alice', BOTH)], { writers: new Set(['bob']) }).state, 'failure');
  });

  it('fails when the author is not on the recorder list', () => {
    assert.equal(judge([comment(1, 'alice', BOTH)], { recorders: new Set(['bob']) }).state, 'failure');
  });

  it('fails with an empty recorder list', () => {
    assert.equal(judge([comment(1, 'alice', BOTH)], { recorders: new Set() }).state, 'failure');
  });

  it('fails when the author is no User, even one listed as recorder and writer', () => {
    for (const type of ['Bot', 'Organization', 'Mannequin']) {
      const extra = { recorders: new Set(['helper']), writers: new Set(['helper']) };
      assert.equal(judge([comment(1, 'helper', BOTH, { type })], extra).state, 'failure', type);
    }
  });

  it('fails an edited record comment as edited', () => {
    const outcome = judge([comment(1, 'alice', BOTH, { edited: true })]);
    assert.equal(outcome.state, 'failure');
    assert.deepEqual(outcome.results, { 'release-review': 'edited', 'cloudflare-security-review': 'edited' });
    assert.equal(
      outcome.description,
      `${HEAD.slice(0, 12)}: edited record - post a new record comment (release review, Cloudflare security review)`,
    );
  });

  it('fails a record comment posted through a GitHub App as edited', () => {
    const outcome = judge([comment(1, 'alice', BOTH, { app: { id: 1, slug: 'helper' } })]);
    assert.equal(outcome.state, 'failure');
    assert.equal(outcome.results['release-review'], 'edited');
  });

  it('never lets an older pass count again after a newer edited record: both kinds are blocked', () => {
    const comments = [comment(1, 'alice', BOTH), comment(2, 'bob', record('release-review', HEAD, 'fail'), { edited: true })];
    const outcome = judge(comments);
    assert.equal(outcome.state, 'failure');
    assert.deepEqual(outcome.results, { 'release-review': 'edited', 'cloudflare-security-review': 'edited' });
  });

  it('never lets an older pass count again after a newer record posted through an app', () => {
    const comments = [comment(1, 'alice', BOTH), comment(2, 'bob', record('release-review', HEAD, 'fail'), { app: { id: 1 } })];
    assert.equal(judge(comments).state, 'failure');
  });

  it('blocks both kinds for any edited comment of a recorder, whatever it holds now', () => {
    for (const body of [
      'A note.',
      `<!-- A38-RELEASE-RECORD:v1 {"kind":"release-review","head":"${HEAD}","result":"fail" -->`,
      record('release-review', OTHER, 'fail'),
      record('release-review', HEAD, 'pass'),
    ]) {
      const outcome = judge([comment(1, 'alice', BOTH), comment(2, 'bob', body, { edited: true })]);
      assert.deepEqual(outcome.results, { 'release-review': 'edited', 'cloudflare-security-review': 'edited' }, body);
      assert.equal(outcome.state, 'failure', body);
    }
  });

  it('blocks both kinds for an edited comment of a listed recorder without write access', () => {
    const comments = [comment(1, 'alice', BOTH), comment(2, 'carol', 'A note.', { edited: true })];
    const outcome = judge(comments, { recorders: new Set(['alice', 'carol']) });
    assert.deepEqual(outcome.results, { 'release-review': 'edited', 'cloudflare-security-review': 'edited' });
    assert.equal(outcome.state, 'failure');
  });

  it('lets a recorder lift their own block per kind with a newer clean record of that kind', () => {
    const blocked = [comment(1, 'alice', BOTH), comment(2, 'bob', 'A note.', { edited: true })];
    const one = judge([...blocked, comment(3, 'bob', record('release-review'))]);
    assert.deepEqual(one.results, { 'release-review': 'pass', 'cloudflare-security-review': 'edited' });
    assert.equal(one.state, 'failure');
    assert.match(one.description, /edited record - post a new record comment \(Cloudflare security review\)$/);
    const both = judge([...blocked, comment(3, 'bob', record('release-review')), comment(4, 'bob', record('cloudflare-security-review'))]);
    assert.equal(both.state, 'success');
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
      assert.equal(judge([...blocked, later], extra).state, 'failure', later.user.login);
    }
  });

  it("blocks instead of erasing a recorder's own edited fail (A fail, B pass, A edits own fail)", () => {
    const comments = [comment(1, 'alice', record('release-review', HEAD, 'fail'), { edited: true }), comment(2, 'bob', BOTH)];
    const outcome = judge(comments);
    assert.equal(outcome.state, 'failure');
    assert.deepEqual(outcome.results, { 'release-review': 'edited', 'cloudflare-security-review': 'edited' });
  });

  it('keeps a fail when another recorder is blocked as well', () => {
    const comments = [comment(1, 'alice', record('release-review', HEAD, 'fail')), comment(2, 'bob', 'A note.', { edited: true })];
    assert.equal(judge(comments).results['release-review'], 'fail');
  });

  it('blocks both kinds for a malformed record of a recorder, also one without write access', () => {
    const broken = `<!-- A38-RELEASE-RECORD:v1 {"kind":"release-review","head":"${HEAD}","result":"fail" -->`;
    for (const [login, extra] of [
      ['bob', {}],
      ['carol', { recorders: new Set(['alice', 'bob', 'carol']) }],
    ]) {
      const outcome = judge([comment(1, 'alice', BOTH), comment(2, login, broken)], extra);
      assert.deepEqual(outcome.results, { 'release-review': 'malformed', 'cloudflare-security-review': 'malformed' }, login);
      assert.equal(outcome.state, 'failure', login);
      assert.equal(
        outcome.description,
        `${HEAD.slice(0, 12)}: malformed record - post a new record comment (release review, Cloudflare security review)`,
      );
    }
  });

  it('blocks both kinds when a recorder comment with a good record also holds a broken one', () => {
    const body = `${BOTH}\n<!-- A38-RELEASE-RECORD:v1 not json -->`;
    assert.equal(judge([comment(1, 'alice', body)]).state, 'failure');
  });

  it('makes the whole comment malformed when an unframed marker stands next to valid records', () => {
    for (const body of [`${BOTH}\n<!-- A38-RELEASE-RECORD:v1 { -->`, `<!-- A38-RELEASE-RECORD:v1 { --> ${BOTH}`]) {
      const outcome = judge([comment(1, 'alice', body)]);
      assert.deepEqual(outcome.results, { 'release-review': 'malformed', 'cloudflare-security-review': 'malformed' }, body);
      assert.equal(outcome.state, 'failure', body);
    }
  });

  it('lets no unlisted author block with a malformed record', () => {
    const comments = [comment(1, 'alice', BOTH), comment(2, 'mallory', '<!-- A38-RELEASE-RECORD:v1 broken -->')];
    assert.equal(judge(comments, { writers: new Set(['alice', 'mallory']) }).state, 'success');
  });

  it("lifts a malformed block only by the same recorder's newer clean records", () => {
    const broken = comment(1, 'bob', '<!-- A38-RELEASE-RECORD:v1 broken -->');
    assert.equal(judge([broken, comment(2, 'alice', BOTH)]).state, 'failure');
    assert.equal(judge([broken, comment(2, 'bob', BOTH)]).state, 'success');
  });

  it('names the reason of the newest block per kind', () => {
    const edited = comment(1, 'alice', 'A note.', { edited: true });
    const malformed = comment(2, 'bob', '<!-- A38-RELEASE-RECORD:v1 broken -->');
    const both = judge([edited, malformed]);
    assert.deepEqual(both.results, { 'release-review': 'malformed', 'cloudflare-security-review': 'malformed' });
    const split = judge([edited, malformed, comment(3, 'bob', record('release-review'))]);
    assert.deepEqual(split.results, { 'release-review': 'edited', 'cloudflare-security-review': 'malformed' });
    assert.equal(
      split.description,
      `${HEAD.slice(0, 12)}: edited record (release review), malformed record (Cloudflare security review) - ` +
        'post a new record comment',
    );
    assert.ok(split.description.length <= 140, String(split.description.length));
  });

  it('names the newest block also when an earlier-seen recorder holds it', () => {
    const comments = [
      comment(1, 'alice', BOTH),
      comment(2, 'bob', 'A note.', { edited: true }),
      comment(3, 'alice', '<!-- A38-RELEASE-RECORD:v1 broken -->'),
    ];
    assert.deepEqual(judge(comments).results, { 'release-review': 'malformed', 'cloudflare-security-review': 'malformed' });
  });

  it('orders comments without a valid creation time by id', () => {
    const undated = (id, body) => ({ id, created_at: 'not a date', updated_at: 'not a date', user: { login: 'alice', type: 'User' }, body });
    const failLast = [undated(2, record('release-review', HEAD, 'fail')), undated(1, BOTH)];
    assert.equal(judge(failLast).state, 'failure');
    const passLast = [undated(2, BOTH), undated(1, record('release-review', HEAD, 'fail'))];
    assert.equal(judge(passLast).state, 'success');
    const noId = { created_at: undefined, updated_at: undefined, user: { login: 'alice', type: 'User' }, body: record('release-review', HEAD, 'fail') };
    assert.equal(judge([noId, { ...noId, id: 1, body: BOTH }]).state, 'success');
  });

  it('keeps a block that is newer than the clean record', () => {
    const comments = [comment(1, 'alice', BOTH), comment(2, 'bob', BOTH), comment(3, 'alice', 'A note.', { app: { id: 1 } })];
    assert.equal(judge(comments).state, 'failure');
  });

  it('lets no unlisted author block a kind with an edited or app-posted record', () => {
    for (const [login, options] of [
      ['mallory', { edited: true }],
      ['mallory', { app: { id: 1 } }],
      ['helper', { type: 'Bot', edited: true }],
    ]) {
      const comments = [comment(1, 'alice', BOTH), comment(2, login, record('cloudflare-security-review', HEAD, 'fail'), options)];
      const outcome = judge(comments, { writers: new Set(['alice', 'bob', login]) });
      assert.equal(outcome.state, 'success', login);
      assert.equal(outcome.results['cloudflare-security-review'], 'pass', login);
    }
  });

  it("lets a recorder's newer unedited record replace their own edited one", () => {
    assert.equal(judge([comment(1, 'alice', BOTH, { edited: true }), comment(2, 'alice', BOTH)]).state, 'success');
    assert.equal(judge([comment(1, 'alice', BOTH, { edited: true }), comment(2, 'bob', BOTH)]).state, 'failure');
  });

  it('fails when a record says fail', () => {
    const body = `${record('release-review')}\n${record('cloudflare-security-review', HEAD, 'fail')}`;
    const outcome = judge([comment(1, 'alice', body)]);
    assert.equal(outcome.state, 'failure');
    assert.equal(outcome.results['cloudflare-security-review'], 'fail');
  });

  it('lets a newer fail override an older pass', () => {
    assert.equal(judge([comment(1, 'alice', BOTH), comment(2, 'bob', record('release-review', HEAD, 'fail'))]).state, 'failure');
  });

  it('lets a recorder correct their own fail with a newer pass (A fail then A pass passes)', () => {
    const outcome = judge([comment(1, 'alice', record('release-review', HEAD, 'fail')), comment(2, 'alice', BOTH)]);
    assert.equal(outcome.state, 'success');
  });

  it("never lets another recorder's pass override a fail (A fail then B pass fails)", () => {
    const outcome = judge([comment(1, 'alice', record('release-review', HEAD, 'fail')), comment(2, 'bob', BOTH)]);
    assert.equal(outcome.state, 'failure');
    assert.equal(outcome.results['release-review'], 'fail');
  });

  it('lets a recorder turn their own pass into a fail', () => {
    const outcome = judge([comment(1, 'alice', BOTH), comment(2, 'bob', BOTH), comment(3, 'alice', record('release-review', HEAD, 'fail'))]);
    assert.equal(outcome.results['release-review'], 'fail');
  });

  it('never drops an older fail by a taint: older fail, unrelated edited comment, newer pass of another recorder', () => {
    const comments = [
      comment(1, 'alice', record('release-review', HEAD, 'fail')),
      comment(2, 'bob', 'A note.', { edited: true }),
      comment(3, 'bob', BOTH),
    ];
    const outcome = judge(comments);
    assert.equal(outcome.state, 'failure');
    assert.deepEqual(outcome.results, { 'release-review': 'fail', 'cloudflare-security-review': 'pass' });
  });

  it("matches a recorder's records without case", () => {
    const comments = [comment(1, 'Alice', record('release-review', HEAD, 'fail')), comment(2, 'alice', BOTH)];
    assert.equal(judge(comments, { writers: new Set(['Alice', 'alice']) }).state, 'success');
  });

  it('orders by creation time, not by the order of the list', () => {
    const comments = [
      comment(2, 'alice', BOTH, { created: '2026-12-12T10:00:00Z' }),
      comment(1, 'alice', record('release-review', HEAD, 'fail'), { created: '2026-12-12T09:00:00Z' }),
    ];
    assert.equal(judge(comments).state, 'success');
  });

  it('orders comments of the same second by id', () => {
    const created = '2026-12-12T10:00:00Z';
    const comments = [
      comment(8, 'alice', record('release-review', HEAD, 'fail'), { created }),
      comment(7, 'alice', BOTH, { created }),
    ];
    assert.equal(judge(comments).state, 'failure');
  });

  it('counts pass and fail of one kind in one comment as fail', () => {
    assert.equal(judge([comment(1, 'alice', `${BOTH}\n${record('release-review', HEAD, 'fail')}`)]).state, 'failure');
  });

  it('ignores a record of another head in a newer comment', () => {
    assert.equal(judge([comment(1, 'alice', BOTH), comment(2, 'bob', record('release-review', OTHER, 'fail'))]).state, 'success');
  });

  it('fails for an unknown head', () => {
    for (const head of [undefined, '', HEAD.slice(1), HEAD.toUpperCase()]) {
      assert.equal(evaluate({ head, comments: [comment(1, 'alice', BOTH)], recorders, writers }).state, 'failure');
    }
  });

  it('keeps the description within the 140 characters of a status', () => {
    const outcome = judge([]);
    assert.ok(outcome.description.length <= 140, outcome.description);
  });
});

function fakeGitHub({
  pr,
  comments = [],
  permissions = {},
  defaultBranch = 'trunk',
  current = null,
  pulls = [],
  prText = undefined,
  statusAnswer = undefined,
  fail = {},
}) {
  const statuses = [];
  const permissionCalls = [];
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
      const list = current ? [{ context: 'other', state: 'success', description: '' }, current] : [];
      return reply(200, { statuses: list });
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

const ENV = {
  GITHUB_REPOSITORY: 'o/r',
  PR_NUMBER: '7',
  GITHUB_TOKEN: 'token',
  GITHUB_EVENT_NAME: 'issue_comment',
  GITHUB_REF: 'refs/heads/trunk',
  A38_RELEASE_RECORDERS: 'alice,bob',
  EVENT_HEAD_SHA: HEAD,
  RUN_URL: 'https://example.test/run/1',
};
const OPEN_INTO_MAIN = { state: 'open', base: { ref: 'main' }, head: { sha: HEAD, ref: 'develop' } };
const quiet = () => {};
const gate = (gh, env = ENV) => run({ env, fetchImpl: gh.fetchImpl, log: quiet });

describe('run', () => {
  it('posts success on the head when both records of a listed writer exist', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    const outcome = await gate(gh);
    assert.equal(outcome.state, 'success');
    assert.equal(gh.statuses.length, 1);
    assert.equal(gh.statuses[0].context, CONTEXT);
    assert.equal(gh.statuses[0].context, 'Release gate (main)');
    assert.equal(gh.statuses[0].state, 'success');
    assert.equal(gh.statuses[0].target_url, ENV.RUN_URL);
  });

  it('posts failure when the records are missing', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', 'Looks fine.')] });
    assert.equal((await gate(gh)).state, 'failure');
    assert.deepEqual(
      gh.statuses.map((s) => s.state),
      ['failure'],
    );
    assert.deepEqual(gh.permissionCalls, []);
  });

  it('counts maintain and admin as write access', async () => {
    for (const permission of ['maintain', 'admin']) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: permission } });
      assert.equal((await gate(gh)).state, 'success');
    }
  });

  it('does not count read or triage access or a non-collaborator', async () => {
    for (const permissions of [{ alice: 'read' }, { alice: 'triage' }, { alice: 'none' }, {}]) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions });
      assert.equal((await gate(gh)).state, 'failure');
      assert.equal(gh.statuses[0].state, 'failure');
    }
  });

  it('counts no record when the recorder variable is unset, empty or malformed', async () => {
    for (const recorders of [undefined, '', 'alice;bob', '["alice",1]']) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'admin' } });
      const outcome = await gate(gh, { ...ENV, A38_RELEASE_RECORDERS: recorders });
      assert.equal(outcome.state, 'failure', String(recorders));
      assert.deepEqual(
        gh.statuses.map((s) => s.state),
        ['failure'],
      );
      assert.deepEqual(gh.permissionCalls, []);
    }
  });

  it('never reads a recorder list from a file of any branch', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'mallory', BOTH)], permissions: { mallory: 'write' } });
    assert.equal((await gate(gh)).state, 'failure');
    const unset = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    assert.equal((await gate(unset, { ...ENV, A38_RELEASE_RECORDERS: undefined })).state, 'failure');
    for (const calls of [gh.calls, unset.calls]) {
      assert.deepEqual(
        calls.filter((call) => call.includes('/contents/')),
        [],
      );
    }
  });

  it('takes the recorders from the variable as a JSON array', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    assert.equal((await gate(gh, { ...ENV, A38_RELEASE_RECORDERS: '["Alice"]' })).state, 'success');
  });

  it('asks no permission for an author who is no User, unlisted, or whose comment was edited or came through an app', async () => {
    const comments = [
      comment(1, 'helper', BOTH, { type: 'Bot' }),
      comment(2, 'carol', BOTH),
      comment(3, 'alice', BOTH, { edited: true }),
      comment(4, 'bob', BOTH, { app: { id: 1 } }),
    ];
    const gh = fakeGitHub({
      pr: OPEN_INTO_MAIN,
      comments,
      permissions: { helper: 'admin', carol: 'admin', alice: 'admin', bob: 'admin' },
    });
    assert.equal((await gate(gh, { ...ENV, A38_RELEASE_RECORDERS: 'helper,alice,bob' })).state, 'failure');
    assert.deepEqual(gh.permissionCalls, []);
  });

  it('reads every page of comments', async () => {
    const filler = Array.from({ length: 150 }, (_, i) => comment(i + 1, 'carol', `comment ${i}`));
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [...filler, comment(151, 'alice', BOTH)], permissions: { alice: 'write' } });
    assert.equal((await gate(gh)).state, 'success');
  });

  it('reads the next page when a page is exactly full', async () => {
    const filler = Array.from({ length: 100 }, (_, i) => comment(i + 1, 'carol', `comment ${i}`));
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [...filler, comment(101, 'alice', BOTH)], permissions: { alice: 'write' } });
    assert.equal((await gate(gh)).state, 'success');
  });

  it('does not post an unchanged status again', async () => {
    const first = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    const outcome = await gate(first);
    const current = { context: CONTEXT, state: outcome.state, description: outcome.description };
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' }, current });
    assert.equal((await gate(gh)).posted, false);
    assert.deepEqual(gh.statuses, []);
  });

  it('withdraws a success when a later evaluation fails, even with the same description', async () => {
    const first = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [], permissions: {} });
    const failed = await gate(first);
    const current = { context: CONTEXT, state: 'success', description: failed.description };
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [], current });
    assert.equal((await gate(gh)).posted, true);
    assert.deepEqual(
      gh.statuses.map((s) => s.state),
      ['failure'],
    );
  });

  it('posts when the current status cannot be read', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [], fail: { statusRead: true } });
    assert.equal((await gate(gh)).posted, true);
    assert.equal(gh.statuses.length, 1);
  });

  it('posts no status for a pull request into another branch', async () => {
    const gh = fakeGitHub({ pr: { ...OPEN_INTO_MAIN, base: { ref: 'develop' } }, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    assert.deepEqual(await gate(gh), { skipped: 'base' });
    assert.deepEqual(gh.statuses, []);
  });

  it('posts no status for a closed pull request', async () => {
    const gh = fakeGitHub({ pr: { ...OPEN_INTO_MAIN, state: 'closed' }, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    assert.deepEqual(await gate(gh), { skipped: 'state' });
    assert.deepEqual(gh.statuses, []);
  });

  it('fails the run of a pull_request event when the gate does not pass, after posting failure', async () => {
    const env = { ...ENV, GITHUB_EVENT_NAME: 'pull_request' };
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', record('release-review'))], permissions: { alice: 'write' } });
    await assert.rejects(gate(gh, env), /Release gate \(main\) does not pass for a{40}/);
    assert.deepEqual(
      gh.statuses.map((s) => s.state),
      ['failure'],
    );
  });

  it('fails the run of a pull_request event also when the failure was posted before', async () => {
    const env = { ...ENV, GITHUB_EVENT_NAME: 'pull_request' };
    const first = await gate(fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [] }));
    const current = { context: CONTEXT, state: first.state, description: first.description };
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [], current });
    await assert.rejects(gate(gh, env), /does not pass/);
    assert.deepEqual(gh.statuses, []);
  });

  it('ends the run of a pull_request event green when the gate passes', async () => {
    const env = { ...ENV, GITHUB_EVENT_NAME: 'pull_request' };
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    assert.equal((await gate(gh, env)).state, 'success');
  });

  it('fails a pull_request run whose event head is not the judged head, without a status', async () => {
    for (const eventHead of [OTHER, undefined, '']) {
      const env = { ...ENV, GITHUB_EVENT_NAME: 'pull_request', EVENT_HEAD_SHA: eventHead };
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
      await assert.rejects(gate(gh, env), /the head moved/, String(eventHead));
      assert.deepEqual(gh.statuses, []);
    }
  });

  it('ignores the event head on every other trigger', async () => {
    for (const event of ['issue_comment', 'schedule', 'workflow_dispatch']) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
      const outcome = await gate(gh, { ...ENV, GITHUB_EVENT_NAME: event, EVENT_HEAD_SHA: '' });
      assert.equal(outcome.state, 'success', event);
    }
  });

  it('ends the run of every other trigger green when the gate does not pass', async () => {
    for (const event of ['issue_comment', 'schedule', 'workflow_dispatch']) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [] });
      const outcome = await gate(gh, { ...ENV, GITHUB_EVENT_NAME: event });
      assert.equal(outcome.state, 'failure', event);
      assert.deepEqual(
        gh.statuses.map((s) => s.state),
        ['failure'],
      );
    }
  });

  it('fails a pull_request run for a pull request that is closed or not into main, instead of skipping', async () => {
    const env = { ...ENV, GITHUB_EVENT_NAME: 'pull_request' };
    for (const [pr, message] of [
      [{ ...OPEN_INTO_MAIN, state: 'closed' }, /is not open/],
      [{ ...OPEN_INTO_MAIN, base: { ref: 'develop' } }, /is not into main/],
      [{ state: 'open', head: { sha: HEAD } }, /is not into main/],
    ]) {
      const gh = fakeGitHub({ pr, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
      await assert.rejects(gate(gh, env), message);
      assert.deepEqual(gh.statuses, []);
    }
  });

  it('skips a pull request without base on every other trigger', async () => {
    const gh = fakeGitHub({ pr: { state: 'open', head: { sha: HEAD } } });
    assert.deepEqual(await gate(gh), { skipped: 'base' });
  });

  it('fails for a pull request without a valid head SHA, without a status', async () => {
    for (const head of [undefined, { ref: 'develop' }, { sha: 'abc' }]) {
      const gh = fakeGitHub({ pr: { state: 'open', base: { ref: 'main' }, head }, comments: [comment(1, 'alice', BOTH)] });
      await assert.rejects(gate(gh), /names no valid head SHA/);
      assert.deepEqual(gh.statuses, []);
    }
  });

  it('does not post a split block twice', async () => {
    const comments = [
      comment(1, 'alice', 'A note.', { edited: true }),
      comment(2, 'bob', '<!-- A38-RELEASE-RECORD:v1 broken -->'),
      comment(3, 'bob', record('release-review')),
    ];
    const first = fakeGitHub({ pr: OPEN_INTO_MAIN, comments, permissions: { bob: 'write' } });
    assert.equal((await gate(first)).posted, true);
    const posted = first.statuses[0];
    assert.ok(posted.description.length <= 140);
    const second = fakeGitHub({ pr: OPEN_INTO_MAIN, comments, permissions: { bob: 'write' }, current: { context: CONTEXT, ...posted } });
    assert.equal((await gate(second)).posted, false);
    assert.deepEqual(second.statuses, []);
  });

  it('does not post the same error status twice', async () => {
    const first = fakeGitHub({ pr: OPEN_INTO_MAIN, fail: { comments: true } });
    await assert.rejects(gate(first), /answered 502/);
    const posted = first.statuses[0];
    assert.equal(posted.state, 'error');
    assert.ok(posted.description.length <= 140);
    const second = fakeGitHub({ pr: OPEN_INTO_MAIN, fail: { comments: true }, current: { context: CONTEXT, ...posted } });
    await assert.rejects(gate(second), /answered 502/);
    assert.deepEqual(second.statuses, []);
  });

  it('fails for an answer that is not JSON or empty', async () => {
    for (const prText of ['not json', '']) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, prText });
      await assert.rejects(gate(gh), /GET \/repos\/o\/r\/pulls\/7 answered 200/);
    }
  });

  it('posts error and fails when the comments are no list', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, fail: { commentsNoList: true } });
    await assert.rejects(gate(gh), /answered no list/);
    assert.deepEqual(
      gh.statuses.map((s) => s.state),
      ['error'],
    );
  });

  it('posts error and fails beyond the last page it reads', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, fail: { endless: true } });
    await assert.rejects(gate(gh), /has more than 10000 items/);
    assert.equal(gh.calls.filter((call) => call.endsWith('/comments')).length, 100);
    assert.deepEqual(
      gh.statuses.map((s) => s.state),
      ['error'],
    );
  });

  it('fails when the default branch of the repository is unknown', async () => {
    for (const defaultBranch of ['', 'bad branch', null]) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, defaultBranch });
      await assert.rejects(gate(gh), /default branch of the repository is unknown/);
      assert.deepEqual(gh.statuses, []);
    }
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

  it('asks no permission for a candidate comment whose body is no string', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [{ ...comment(1, 'alice', BOTH), body: null }], permissions: { alice: 'write' } });
    assert.equal((await gate(gh)).state, 'failure');
    assert.deepEqual(gh.permissionCalls, []);
  });

  it('posts when the current status answer is no JSON or holds no statuses list', async () => {
    for (const statusAnswer of ['not json', {}, { statuses: 'none' }]) {
      const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [], statusAnswer });
      assert.equal((await gate(gh)).posted, true, JSON.stringify(statusAnswer));
      assert.equal(gh.statuses.length, 1);
    }
  });

  it('skips empty entries in the statuses list', async () => {
    const first = await gate(fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [] }));
    const current = { context: CONTEXT, state: first.state, description: first.description };
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [], statusAnswer: { statuses: [null, { context: 'other' }, current] } });
    assert.equal((await gate(gh)).posted, false);
    assert.deepEqual(gh.statuses, []);
  });

  it('posts without target URL when RUN_URL is unset', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [] });
    await gate(gh, { ...ENV, RUN_URL: undefined });
    assert.equal(gh.statuses.length, 1);
    assert.equal('target_url' in gh.statuses[0], false);
  });

  it('evaluates a dispatch only on the default branch', async () => {
    const options = { pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } };
    const other = fakeGitHub(options);
    const dispatch = { ...ENV, GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/forged' };
    await assert.rejects(gate(other, dispatch), /only on the default branch/);
    assert.deepEqual(other.statuses, []);
    const own = fakeGitHub(options);
    assert.equal((await gate(own, { ...dispatch, GITHUB_REF: 'refs/heads/trunk' })).state, 'success');
  });

  it('posts error and fails when the comments cannot be read', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, fail: { comments: true } });
    await assert.rejects(gate(gh), /answered 502/);
    assert.deepEqual(
      gh.statuses.map((s) => s.state),
      ['error'],
    );
  });

  it('posts error and fails when a permission cannot be read, also when the HTTP 500 body mentions 404', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], fail: { permission: true } });
    await assert.rejects(gate(gh), /answered 500/);
    assert.deepEqual(gh.permissionCalls, ['alice']);
    assert.deepEqual(
      gh.statuses.map((s) => s.state),
      ['error'],
    );
  });

  it('fails when the status cannot be posted', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' }, fail: { status: true } });
    await assert.rejects(gate(gh), /answered 403/);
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
});

describe('listTargets', () => {
  const pulls = Array.from({ length: 101 }, (_, i) => ({ number: i + 1 }));

  it('lists every open pull request into main for the schedule', async () => {
    const gh = fakeGitHub({ pulls });
    const env = { ...ENV, GITHUB_EVENT_NAME: 'schedule', PR_NUMBER: '' };
    assert.deepEqual(await listTargets({ env, fetchImpl: gh.fetchImpl }), pulls.map((pr) => pr.number));
  });

  it('lists only positive integer numbers', async () => {
    const odd = [{ number: 1 }, { number: '2' }, { number: 2.5 }, { number: -1 }, { number: 0 }, { number: null }, {}, { number: 3 }];
    const gh = fakeGitHub({ pulls: odd });
    const env = { ...ENV, GITHUB_EVENT_NAME: 'schedule', PR_NUMBER: '' };
    assert.deepEqual(await listTargets({ env, fetchImpl: gh.fetchImpl }), [1, 3]);
  });

  it('names the event pull request otherwise', async () => {
    const gh = fakeGitHub({});
    assert.deepEqual(await listTargets({ env: ENV, fetchImpl: gh.fetchImpl }), [7]);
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
      const base = { ...ENV, GITHUB_API_URL: url, GITHUB_OUTPUT: join(dir, 'output') };
      return await body(base, join(dir, 'output'));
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

  it('posts the status and exits 0 in evaluate mode', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [comment(1, 'alice', BOTH)], permissions: { alice: 'write' } });
    await withServer(gh, async (env) => {
      const result = await runScript({ ...env, MODE: 'evaluate' });
      assert.equal(result.code, 0, result.stderr);
      assert.deepEqual(
        gh.statuses.map((s) => s.state),
        ['success'],
      );
    });
  });

  it('exits 1 with an error annotation when the evaluation fails', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, fail: { comments: true } });
    await withServer(gh, async (env) => {
      const result = await runScript({ ...env, MODE: 'evaluate' });
      assert.equal(result.code, 1);
      assert.match(result.stderr, /::error title=Release gate \(main\)::GET \/repos\/o\/r\/issues\/7\/comments/);
      assert.deepEqual(
        gh.statuses.map((s) => s.state),
        ['error'],
      );
    });
  });

  it('exits 1 on the release pull request event when the gate does not pass', async () => {
    const gh = fakeGitHub({ pr: OPEN_INTO_MAIN, comments: [] });
    await withServer(gh, async (env) => {
      const result = await runScript({ ...env, MODE: 'evaluate', GITHUB_EVENT_NAME: 'pull_request' });
      assert.equal(result.code, 1);
      assert.match(result.stderr, /does not pass/);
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
