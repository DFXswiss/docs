'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { describe, test } = require('node:test');
const { listEndpoints } = require('./routes');
const {
  DEFAULT_MAX_MS,
  FILE,
  ROOT,
  byPath,
  formatCsv,
  formatDuration,
  main,
  parseCsv,
  parseRecords,
  renew,
  summarize,
} = require('./update');

const HEADER = 'endpoint,duration_ms,measured_at,max_ms,max_reason';
const ENDPOINTS = ['POST /v1/b', 'GET /v1/b', 'GET /v1/a/{id}'];
const T1 = '2026-01-01T00:00:00.001Z';
const T2 = '2026-01-01T00:00:00.002Z';
const ABOVE_DEFAULT = DEFAULT_MAX_MS + 1;
const NEEDS_REASON = new RegExp(`above the default of ${DEFAULT_MAX_MS} ms needs a reason: GET /v1/b,`);

// Runs the script on a file of its own and gives its content, output and exit code.
function run({ before, input, args, endpoints = ENDPOINTS }) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'response-times-'));
  try {
    const file = path.join(directory, 'response-times.csv');
    const log = path.join(directory, 'requests.log');
    if (before !== undefined) fs.writeFileSync(file, before);
    if (input !== undefined) fs.writeFileSync(log, input);
    const output = [];
    const code = main(args ?? (input === undefined ? [] : [log]), {
      file,
      endpoints,
      log: (line) => output.push(line),
    });
    return { code, output, text: fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined };
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

const fullCsv = (...rows) => `${[HEADER, ...rows].join('\n')}\n`;
// Rows with the default maximum and no reason.
const csv = (...rows) => fullCsv(...rows.map((row) => `${row},${DEFAULT_MAX_MS},`));

test('the default maximum is 500 ms', () => assert.equal(DEFAULT_MAX_MS, 500));

describe('docs/response-times.csv', () => {
  test('has the form the script writes, in order', () => {
    const text = fs.readFileSync(FILE, 'utf8');
    const rows = parseCsv(text);
    const names = [...rows.keys()];

    assert.equal(formatCsv(rows), text);
    assert.deepEqual(names, [...names].sort(byPath));
    assert.ok(listEndpoints(ROOT).length > 0);
    assert.match(summarize(rows), /^\d+ endpoints, \d+ measured, \d+ over their maximum$/);
  });

  test('gives every page a maximum, and a reason to every maximum above the default', () => {
    const [header, ...lines] = fs.readFileSync(FILE, 'utf8').trimEnd().split('\n');

    assert.equal(header, HEADER);
    assert.equal(lines.length, listEndpoints(ROOT).length);
    for (const line of lines) {
      const [, , , max, reason] = line.split(',');
      assert.match(max, /^[1-9]\d*$/, line);
      assert.ok(Number(max) <= DEFAULT_MAX_MS || reason, line);
    }
  });
});

describe('renewing the file', () => {
  test('gives every endpoint of the code a row, sorted by path and then by method, 0 without a record', () => {
    const { text, code } = run({});

    assert.equal(code, 0);
    assert.equal(text, csv('GET /v1/a/{id},0,0', 'GET /v1/b,0,0', 'POST /v1/b,0,0'));
  });

  test('replaces a row only with a newer record, whatever the order of the lines', () => {
    const before = csv(
      'GET /v1/a/{id},5.0,2026-01-01T00:00:00.001Z',
      'GET /v1/b,7.0,2026-01-01T00:00:00.002Z',
      'POST /v1/b,0,0',
    );
    const tie = [`response-time ${T2} 8.000ms 200 POST /v1/b`, `response-time ${T2} 8.500ms 200 POST /v1/b`];
    const { text } = run({
      before,
      input: [
        `response-time ${T2} 9.000ms 200 GET /v1/a/{id}`,
        `response-time ${T1} 8.000ms 200 GET /v1/a/{id}`,
        `response-time ${T1} 1.000ms 200 GET /v1/b`,
        ...tie,
      ].join('\n'),
    });

    assert.equal(text, csv(`GET /v1/a/{id},9.0,${T2}`, `GET /v1/b,7.0,${T2}`, `POST /v1/b,8.5,${T2}`));
    assert.match(run({ input: tie.reverse().join('\n') }).text, /POST \/v1\/b,8\.5,/);
  });

  test('keeps a row without a new record, adds a new endpoint and drops one the code no longer has', () => {
    const { text } = run({ before: csv(`GET /v1/b,7.0,${T1}`, `GET /v1/gone,3.0,${T1}`) });

    assert.equal(text, csv('GET /v1/a/{id},0,0', `GET /v1/b,7.0,${T1}`, 'POST /v1/b,0,0'));
  });

  test('never writes a path that is no endpoint of the code, and says how many records it left out', () => {
    const { text, output } = run({
      input: [
        `response-time ${T1} 1.0ms 200 GET /v1/a/12345`,
        `response-time ${T1} 1.0ms 401 GET /v1/b`,
        `response-time ${T1} 1.0ms 200 GET /v1/b aborted`,
        `response-time ${T1} 900.0ms 200 GET /v1/b stream`,
        `response-time ${T1} 1.0ms 304 POST /v1/b`,
        `response-time ${T2} 1.0ms 103 POST /v1/b`,
        `response-time ${T2} 1.0ms 600 POST /v1/b`,
        'response-time 2026-02-30T00:00:00.000Z 1.0ms 200 POST /v1/b',
        'response-time 9999-12-31T23:59:59.999Z 1.0ms 200 POST /v1/b',
      ].join('\n'),
    });

    assert.equal(text, csv('GET /v1/a/{id},0,0', 'GET /v1/b,0,0', `POST /v1/b,1.0,${T1}`));
    assert.deepEqual(output, [
      '3 endpoints, 1 measured, 0 over their maximum',
      '9 records read, not taken: 5 refused, failed, aborted or streamed, 1 without a row, 2 with a time that does not exist or is to come',
    ]);
  });

  test('says that it read no record when a file holds none', () => {
    const { output } = run({ input: 'started\n' });

    assert.match(output[1], /^0 records read/);
  });

  test('says how many requests it left out were over the maximum', () => {
    const { text, output } = run({
      input: [
        `response-time ${T1} ${DEFAULT_MAX_MS}.1ms 503 GET /v1/b`,
        `response-time ${T1} 650.0ms 200 GET /v1/b aborted`,
        `response-time ${T1} ${DEFAULT_MAX_MS}.0ms 503 GET /v1/b`,
        `response-time ${T1} 650.0ms 200 HEAD /v1/b`,
        `response-time ${T1} 650.0ms 503 HEAD /v1/b`,
        `response-time ${T1} 650.0ms 400 M-SEARCH unmatched`,
        `response-time ${T1} 900.0ms 200 GET /v1/b stream`,
      ].join('\n'),
    });

    assert.equal(text, csv('GET /v1/a/{id},0,0', 'GET /v1/b,0,0', 'POST /v1/b,0,0'));
    assert.deepEqual(output.slice(1), [
      '7 records read, not taken: 6 refused, failed, aborted or streamed, 1 without a row, 0 with a time that does not exist or is to come',
      `5 of those not taken took longer than the maximum of their endpoint (${DEFAULT_MAX_MS} ms without a row), open streams not counted`,
    ]);
  });

  test('judges a request it left out against the maximum of the row of its endpoint', () => {
    const { output } = run({
      before: fullCsv('GET /v1/a/{id},0,0,800,large export', 'GET /v1/b,0,0,200,', 'POST /v1/b,0,0,500,'),
      input: [
        `response-time ${T1} 650.0ms 503 GET /v1/a/{id}`,
        `response-time ${T1} 800.1ms 503 GET /v1/a/{id}`,
        `response-time ${T1} 200.0ms 503 GET /v1/b`,
        `response-time ${T1} 250.0ms 503 GET /v1/b`,
        `response-time ${T1} 250.0ms 200 HEAD /v1/b`,
        `response-time ${T1} 650.0ms 200 HEAD /v1/b`,
      ].join('\n'),
    });

    assert.match(output[2], /^3 of those not taken/);
  });

  test('keeps the maximum and the reason of a row whatever records come', () => {
    const { text } = run({
      before: fullCsv('GET /v1/a/{id},0,0,800,large export', `GET /v1/b,7.0,${T1},200,`, 'POST /v1/b,0,0,300,small'),
      input: [`response-time ${T2} 800.04ms 200 GET /v1/a/{id}`, `response-time ${T2} 9.0ms 200 GET /v1/b`].join('\n'),
    });

    assert.equal(
      text,
      fullCsv(`GET /v1/a/{id},800.1,${T2},800,large export`, `GET /v1/b,9.0,${T2},200,`, 'POST /v1/b,0,0,300,small'),
    );
  });

  test('judges every value against the maximum of its own row and names each one over it', () => {
    const before = fullCsv(
      `GET /v1/a/{id},650.0,${T1},800,large export`,
      `GET /v1/b,250.0,${T1},200,`,
      `POST /v1/b,${DEFAULT_MAX_MS}.1,${T1},${DEFAULT_MAX_MS},`,
    );
    const output = [
      '3 endpoints, 3 measured, 2 over their maximum',
      'over its maximum: GET /v1/b 250.0 ms > 200 ms',
      `over its maximum: POST /v1/b ${DEFAULT_MAX_MS}.1 ms > ${DEFAULT_MAX_MS} ms`,
    ];

    assert.deepEqual(run({ before }), { code: 0, output, text: before });
    assert.deepEqual(run({ before, args: ['--check'] }), { code: 0, output, text: before });
  });

  describe('names a request over the maximum that is not the value of its row', () => {
    const endpoints = ['GET /v1/b'];
    const slow = `response-time ${T1} 900.0ms 200 GET /v1/b`;
    const fast = `response-time ${T2} 300.0ms 200 GET /v1/b`;
    const named = (ms, time, max = DEFAULT_MAX_MS) =>
      `over its maximum, not the last value: GET /v1/b ${ms} ms > ${max} ms at ${time}`;

    test('a newer one of the same input replaces it, in either order, and a line read twice counts once', () => {
      for (const lines of [
        [slow, fast],
        [fast, slow],
        [slow, slow, fast, slow],
      ]) {
        const { code, output, text } = run({ input: lines.join('\n'), endpoints });

        assert.equal(code, 0);
        assert.equal(text, csv(`GET /v1/b,300.0,${T2}`));
        assert.equal(output[0], '1 endpoints, 1 measured, 0 over their maximum');
        assert.match(output[1], /^\d records read/);
        assert.deepEqual(output.slice(2), [named('900.0', T1)]);
        assert.equal(run({ before: text, input: lines.join('\n'), endpoints }).text, text);
      }
    });

    test('the row is newer, or as new and slower', () => {
      const newer = csv(`GET /v1/b,300.0,${T2}`);
      const slower = csv(`GET /v1/b,950.0,${T1}`);

      for (const before of [newer, slower]) {
        const { output, text } = run({ before, input: slow, endpoints });

        assert.equal(text, before);
        assert.equal(output.at(-1), named('900.0', T1));
      }
    });

    test('names the value of the row only with its row, also when it is read twice or again', () => {
      const input = [slow, slow].join('\n');
      const first = run({ input, endpoints });
      const again = run({ before: first.text, input, endpoints });

      assert.equal(first.text, csv(`GET /v1/b,900.0,${T1}`));
      assert.deepEqual(first.output, [
        '1 endpoints, 1 measured, 1 over their maximum',
        `over its maximum: GET /v1/b 900.0 ms > ${DEFAULT_MAX_MS} ms`,
        '2 records read, not taken: 0 refused, failed, aborted or streamed, 0 without a row, 0 with a time that does not exist or is to come',
      ]);
      assert.deepEqual(again, first);
    });

    test('judges it against the maximum of its row, in the order read', () => {
      const before = fullCsv(`GET /v1/b,300.0,${T2},800,large export`);
      const input = ['900.0', '650.0', '800.04'].map((ms) => `response-time ${T1} ${ms}ms 200 GET /v1/b`).join('\n');
      const { output, text } = run({ before, input, endpoints });

      assert.equal(text, before);
      assert.deepEqual(output.slice(2), [named('900.0', T1, 800), named('800.1', T1, 800)]);
    });
  });

  test('stops at an endpoint whose name the file cannot hold, and writes nothing', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'response-times-'));
    const file = path.join(directory, 'response-times.csv');
    try {
      assert.throws(() => main([], { file, endpoints: ['GET /v1/{id}(a,b)'], log: () => undefined }), /not a row/);
      assert.equal(fs.existsSync(file), false);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  test('changes nothing when it runs again', () => {
    const input = `response-time ${T1} ${DEFAULT_MAX_MS}.04ms 200 GET /v1/b\n`;
    const first = run({ input });

    assert.equal(run({ before: first.text, input }).text, first.text);
    assert.equal(first.output[0], '3 endpoints, 1 measured, 1 over their maximum');
  });
});

describe('--check', () => {
  test('passes on a current file and leaves it alone', () => {
    const before = csv('GET /v1/a/{id},0,0', 'GET /v1/b,0,0', 'POST /v1/b,0,0');

    assert.deepEqual(run({ before, args: ['--check'] }), {
      code: 0,
      output: ['3 endpoints, 0 measured, 0 over their maximum'],
      text: before,
    });
  });

  test('fails on a file without a row for an endpoint, or without a file, and writes nothing', () => {
    const before = csv('GET /v1/b,0,0');
    const { code, text, output } = run({ before, args: ['--check'] });

    assert.equal(code, 1);
    assert.equal(text, before);
    assert.match(output[1], /is not current/);

    const withoutFile = run({ args: ['--check'] });
    assert.equal(withoutFile.code, 1);
    assert.equal(withoutFile.text, undefined);
    assert.match(withoutFile.output[1], /is not current/);
  });

  test('takes no file', () => {
    assert.throws(() => run({ args: ['--check', 'requests.log'] }), /takes no file/);
  });

  test('is the only option', () => {
    for (const option of ['--help', '-h']) {
      assert.throws(() => run({ args: [option] }), new RegExp(`unknown option ${option}:`));
    }
  });
});

describe('--max', () => {
  const before = fullCsv('GET /v1/a/{id},0,0,500,', `GET /v1/b,650.0,${T1},800,large export`, 'POST /v1/b,0,0,500,');

  test('sets the maximum and the reason of one row and keeps the rest', () => {
    const args = ['--max', 'GET /v1/b', '900', 'large', 'export - all', 'rows'];
    const { code, output, text } = run({ before, args });

    assert.equal(code, 0);
    assert.deepEqual(output, ['3 endpoints, 1 measured, 0 over their maximum']);
    assert.equal(text, before.replace('800,large export', '900,large export - all rows'));
  });

  test('clears the reason without a new one and names a value the new maximum puts over it', () => {
    const { output, text } = run({ before, args: ['--max', 'GET /v1/b', '200'] });

    assert.equal(text, before.replace('800,large export', '200,'));
    assert.equal(output[1], 'over its maximum: GET /v1/b 650.0 ms > 200 ms');
  });

  test('takes a reason at or below the default', () => {
    const { text } = run({ before, args: ['--max', 'POST /v1/b', String(DEFAULT_MAX_MS), 'static page'] });

    assert.ok(text.endsWith(`\nPOST /v1/b,0,0,${DEFAULT_MAX_MS},static page\n`), text);
  });

  test('refuses every bad case and writes nothing', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'response-times-'));
    const file = path.join(directory, 'response-times.csv');
    try {
      fs.writeFileSync(file, before);
      const max = (...args) => ['--max', 'GET /v1/b', ...args];
      for (const [args, message] of [
        [['--max'], /needs an endpoint and a maximum/],
        [max(), /needs an endpoint and a maximum/],
        [['--max', 'GET /v1/none', '200'], /no row for GET \/v1\/none/],
        ...['0', '-5', '0200', '1.5', '2e2', 'fast', '', ' 200', '1'.repeat(13)].map((ms) => [
          max(ms, 'reason'),
          /positive integer/,
        ]),
        [max(String(ABOVE_DEFAULT)), NEEDS_REASON],
        [max(String(ABOVE_DEFAULT), ''), NEEDS_REASON],
        ...['a,b', 'a "b"', 'a\nb', 'a\rb', ' a', 'a ', ' '].map((reason) => [max('800', reason), /a reason has no/]),
        [max('800', '--help'), /unknown option --help:/],
        [max('800', 'reason', '--check'), /no --check/],
        [['--check', ...max('800', 'reason')], /no --check/],
        [['requests.log', ...max('800', 'reason')], /takes no file/],
      ]) {
        const options = { file, endpoints: ENDPOINTS, log: () => undefined };
        assert.throws(() => main(args, options), message, JSON.stringify(args));
        assert.equal(fs.readFileSync(file, 'utf8'), before);
      }
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('reading records', () => {
  test('finds a record at the start of a line and behind the prefix of the log, also coloured and in a JSON line', () => {
    const record = `response-time ${T1} 12.345ms 200 GET /v1/a/{id}`;
    const expected = { measuredAt: T1, ms: 12.345, status: 200, endpoint: 'GET /v1/a/{id}', end: '' };
    const lines = [
      record,
      `GET /v1/a/7 200 1.5 ms - 12 ${record} req=0f client=app`,
      `GET /v1/a/response-time - - ms - - ${record} req=0f`,
      `\u001b[0mGET /v1/a/7 \u001b[32m200\u001b[0m 1.5 ms - 12\u001b[0m ${record} req=0f`,
      `[Nest] 1  - 01/01/2026, 12:00:00 AM     LOG [RequestTime] ${record}`,
      `\u001b[32m[Nest] 1  - \u001b[39m01/01/2026, 12:00:00 AM \u001b[32m    LOG\u001b[39m \u001b[38;5;3m[RequestTime] \u001b[39m\u001b[32m${record}\u001b[39m`,
      JSON.stringify({ line: record, timestamp: T2 }),
      `\u001b[32m${record}\u001b[39m`,
      JSON.stringify({ line: `\u001b[32m${record}\u001b[39m` }),
    ];

    assert.deepEqual(
      parseRecords(lines.join('\n')),
      lines.map(() => expected),
    );
  });

  test('finds the record of an unusual method behind the access line', () => {
    const line = `M-SEARCH /v1/b 404 1.5 ms - 12 response-time ${T1} 1.0ms 404 M-SEARCH unmatched req=0f`;

    assert.equal(parseRecords(line)[0].endpoint, 'M-SEARCH unmatched');
    assert.equal(parseRecords(line.replace('unmatched', '/v1/b'))[0].endpoint, 'M-SEARCH /v1/b');
  });

  test('takes how a request ended only as a word of its own', () => {
    const ends = ['', ' aborted', ' stream req=0f', ' streamed'].map(
      (end) => parseRecords(`response-time ${T1} 1.0ms 200 GET /v1/b${end}`)[0].end,
    );

    assert.deepEqual(ends, ['', 'aborted', 'stream', '']);
  });

  test('takes a page without a method', () => {
    assert.equal(parseRecords(`response-time ${T1} 1.0ms 200 /v1/page`)[0].endpoint, '/v1/page');
  });

  test('leaves out a record in text a client sent', () => {
    const forged = `response-time ${T2} 1.0ms 200 GET /v1/b`;
    const lines = [
      `GET /v1/b 200 1.5 ms - 12 req=0f ua="${forged}"`,
      `[Nest] 1  - 01/01/2026, 12:00:00 AM    WARN [ApiExceptionFilter] 400 ua="${forged}"`,
      `[Nest] 1  - 01/01/2026, 12:00:00 AM     LOG [Trace] body=" LOG [RequestTime] ${forged}"`,
      `[Nest] 1  - 01/01/2026, 12:00:00 AM    WARN bad path LOG [RequestTime] ${forged}`,
      `[Nest] 1  - 01/01/2026, 12:00:00 AM     LOG hello LOG [RequestTime] ${forged}`,
      JSON.stringify({ line: `body=${forged}` }),
      JSON.stringify({ line: `body=\n${forged}` }),
      JSON.stringify({ text: forged }),
      `{ ${forged}`,
    ];

    assert.deepEqual(parseRecords(lines.join('\n')), []);
    assert.equal(parseRecords(`response-time ${T1} 5.0ms 200 GET /v1/b ua="${forged}"`)[0].ms, 5);
  });

  test('leaves out a line without a record, with another path, status or duration', () => {
    const lines = [
      'started',
      `response-time ${T1} 1.0ms 200 GET /v1/b\u00fc`,
      `response-time ${T1} 1.0ms 200 GET /v1/b?x=1`,
      `response-time ${T1} 1.0ms 099 GET /v1/b`,
      `response-time ${T1} ${'9'.repeat(22)}ms 200 GET /v1/b`,
    ];

    assert.deepEqual(parseRecords(lines.join('\n')), []);
  });
});

describe('the form of the file', () => {
  test('refuses another header, a missing end of line, a broken row and a second row of an endpoint', () => {
    assert.throws(() => parseCsv('endpoint\n'), /first line/);
    assert.throws(() => parseCsv(`${HEADER}\nGET /v1/b,0,0`), /line break/);
    for (const row of [
      'GET /v1/b,5.0,',
      `GET /v1/b,,${T1}`,
      'GET /v1/b,,',
      `GET /v1/b,0,${T1}`,
      'GET /v1/b,0.0,0',
      'GET /v1/b,5.0,0',
      `GET /v1/b,5,${T1}`,
      'GET /v1/b,5.0,2026-02-30T00:00:00.000Z',
      'GET /v1/b,5.0,9999-12-31T23:59:59.999Z',
      'GET /v1/b?x=1,0,0',
      'GET /v1/b,0,0,',
    ]) {
      assert.throws(() => parseCsv(csv(row)), /not a row/, row);
    }
    assert.throws(() => parseCsv(csv('GET /v1/b,0,0', 'GET /v1/b,0,0')), /two rows/);
  });

  test('refuses a row without a maximum or with one that is no positive integer', () => {
    for (const end of ['', ',', ',,', ',,reason', ',0,', ',0500,', ',-1,', ',1.5,', ',500', ',fast,']) {
      assert.throws(() => parseCsv(fullCsv(`GET /v1/b,0,0${end}`)), /not a row/, end);
    }
  });

  test('takes a maximum above the default only with a reason', () => {
    const endpoints = ['GET /v1/b'];
    const justified = fullCsv(`GET /v1/b,0,0,${ABOVE_DEFAULT},large export`);
    const unjustified = fullCsv(`GET /v1/b,0,0,${ABOVE_DEFAULT},`);

    assert.deepEqual(parseCsv(justified).get('GET /v1/b'), {
      duration: '',
      measuredAt: '',
      maxMs: ABOVE_DEFAULT,
      reason: 'large export',
    });
    assert.equal(run({ before: justified, args: ['--check'], endpoints }).code, 0);
    assert.throws(() => parseCsv(unjustified), NEEDS_REASON);
    assert.throws(() => run({ before: unjustified, args: ['--check'], endpoints }), NEEDS_REASON);
    assert.throws(() => run({ before: unjustified, endpoints }), NEEDS_REASON);
  });

  test('takes a reason without comma, double quote, line break or outer space', () => {
    for (const reason of ['x', 'a: b; c (d) – é', "it's 3 MB"]) {
      assert.equal(parseCsv(fullCsv(`GET /v1/b,0,0,800,${reason}`)).get('GET /v1/b').reason, reason);
    }
    for (const reason of ['a,b', '"a"', 'a"b', ' a', 'a ', 'a\r', 'a\rb', 'a\nb', ' ']) {
      assert.throws(() => parseCsv(fullCsv(`GET /v1/b,0,0,800,${reason}`)), /not a row/, JSON.stringify(reason));
    }
  });

  test('writes one decimal and never hides a value over the maximum by rounding', () => {
    for (const [ms, max, expected] of [
      [18, undefined, '18.0'],
      [0.04, undefined, '0.0'],
      [100.04, undefined, '100.0'],
      [DEFAULT_MAX_MS, undefined, `${DEFAULT_MAX_MS}.0`],
      [DEFAULT_MAX_MS + 0.04, undefined, `${DEFAULT_MAX_MS}.1`],
      [DEFAULT_MAX_MS + 0.06, undefined, `${DEFAULT_MAX_MS}.1`],
      [1234.56, undefined, '1234.6'],
      [500.04, 800, '500.0'],
      [800, 800, '800.0'],
      [800.04, 800, '800.1'],
      [200.04, 200, '200.1'],
    ]) {
      assert.equal(formatDuration(ms, max), expected, `${ms} against ${max}`);
    }
  });

  test('keeps the rows it was given when there is nothing new', () => {
    const rows = parseCsv(csv(`GET /v1/b,5.0,${T1}`));

    assert.deepEqual(renew(rows, ['GET /v1/b'], []).rows, rows);
  });
});

test('reads records from stdin', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'response-times-'));
  const file = path.join(directory, 'response-times.csv');
  try {
    const code = `require('./update').main(['-'], { file: process.argv[1], endpoints: ['GET /v1/b'] })`;
    const input = `response-time ${T1} 5.0ms 200 GET /v1/b\n`;
    const result = spawnSync(process.execPath, ['-e', code, file], { cwd: __dirname, input, encoding: 'utf8' });

    assert.equal(result.stderr, '');
    assert.equal(fs.readFileSync(file, 'utf8'), csv(`GET /v1/b,5.0,${T1}`));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('runs from the command line', () => {
  const result = spawnSync(process.execPath, [path.join(__dirname, 'update.js'), '--check', 'x'], { encoding: 'utf8' });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /takes no file/);
});
