'use strict';

/*
 * Renews docs/response-times.csv: one row per endpoint with its last measured and its maximum response time.
 *
 *   node scripts/response-times/update.js [file ...]   renew the file from recorded requests ("-" reads stdin)
 *   node scripts/response-times/update.js --check      fail when the file is not what this script writes
 *   node scripts/response-times/update.js --max "<endpoint>" <ms> [reason ...]
 *                                                      set the maximum of one row and its reason
 *
 * Every endpoint has a maximum response time of its own, `max_ms` of its row; a new row gets DEFAULT_MAX_MS. A maximum
 * above that default needs its reason in `max_reason`: without one the file is refused, by --check and by every other
 * run. A reason holds no comma, double quote or line break. --max sets both, without a reason it clears the one there
 * is, and a refused --max writes nothing.
 *
 * Every measured value is judged against the maximum of its own row. The summary counts the rows whose value is over
 * it, and a line for each names them. A successful, complete request of an endpoint with a row that was over the
 * maximum but is not the value of the row, because another record of the input or the row itself is newer (or as new
 * and slower), gets a line of its own with its time. Records with the same endpoint, time and written duration are one
 * request, so a line read twice is named once and the value of the row not again. None of this changes the exit code.
 *
 * A record starts a log line or stands directly behind what the server itself writes there (BEFORE); the line may be
 * plain text or one JSON object per line with the text in `line`, as a log store exports it:
 *
 *   response-time 2026-01-31T08:58:08.537Z 18.042ms 200 GET /v1/example/{id}
 *
 * The record of a page names no method (`200 /example/{id}`), but like that of an endpoint the pattern of the route,
 * never the path that was opened.
 *
 * A newer record replaces the row (of two of the same millisecond the slower one counts), a row without a newer one
 * stays, an endpoint the code adds gets a row, and a row whose endpoint left the code goes. No record changes the
 * maximum of a row or its reason. An endpoint without a record keeps `0,0` (never measured, not 0 ms). Only endpoints
 * the code registers (routes.js) reach the file, so no path a client sent can. Not taken, but counted in the output: a
 * refused or failed request (a status below 200 or from 400), which did not do the work of its endpoint, one that ended
 * `aborted` or was an open `stream`, a name without a row (a HEAD request, `<method> unmatched`, a removed endpoint)
 * and a time that does not exist or is still to come (the clock of the server ahead of this one). How many of them took
 * longer than the maximum of their endpoint (the default for a name without a row) is a line of its own, so the file
 * never hides them silently; an open stream is not among those, its time is no answer time.
 */

const fs = require('node:fs');
const path = require('node:path');
const { listEndpoints } = require('./routes');

const ROOT = path.resolve(__dirname, '../..');
const FILE = path.join(ROOT, 'docs', 'response-times.csv');
const HEADER = 'endpoint,duration_ms,measured_at,max_ms,max_reason';
const DEFAULT_MAX_MS = 500;
const USAGE = 'update.js [file ...], update.js --check or update.js --max "<endpoint>" <ms> [reason ...]';

const TIME = String.raw`\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z`;
const ENDPOINT = String.raw`(?:[A-Z-]+ )?/[\w/{}.*-]*`;
// What the server writes in front of a record: nothing, the prefix of Nest's logger or morgan's access line. A record
// anywhere else in a line is text a client may have sent (a user agent, a body in a trace), so it does not count. What
// no reader can tell is a line break a client sent and a server wrote raw into a plain-text log; in a JSON line it can.
const BEFORE = String.raw`(?:\[Nest\] \d+\s+- [\d/.,:\s]+(?:[AP]M\s+)?LOG \[RequestTime\] |[A-Z-]+ \S+ (?:\d{3}|-) (?:[\d.]+|-) ms - (?:\d+|-) )?`;
// The name ends at a space or at the end of the line, so a path with another character is no record instead of a
// shorter path.
const RECORD = new RegExp(
  `^${BEFORE}response-time (${TIME}) (\\d{1,12}(?:\\.\\d+)?)ms ([1-9]\\d{2}) (${ENDPOINT}|[A-Z-]+ unmatched)(?: (aborted|stream))?(?=\\s|$)`,
);
// eslint-disable-next-line no-control-regex -- the colour codes of a terminal
const COLOUR = /\x1b\[[0-9;]*m/g;
const MAXIMUM = String.raw`[1-9]\d{0,11}`;
const REASON = String.raw`[^\s,"](?:[^,"\r\n\u2028\u2029]*[^\s,"])?`;
const ROW = new RegExp(`^(${ENDPOINT}),(?:(\\d+\\.\\d),(${TIME})|0,0),(${MAXIMUM}),(${REASON})?$`);

const pathOf = (endpoint) => endpoint.slice(endpoint.indexOf('/'));
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byPath = (a, b) => compare(pathOf(a), pathOf(b)) || compare(a, b);

// One decimal, and never a value over the maximum of its row that reads as one within it.
function formatDuration(ms, maxMs = DEFAULT_MAX_MS) {
  const rounded = ms.toFixed(1);
  return ms > maxMs && Number(rounded) <= maxMs ? (maxMs + 0.1).toFixed(1) : rounded;
}

function parseCsv(text) {
  const [header, ...lines] = text.split('\n');
  if (header !== HEADER) throw new Error(`the first line must be ${HEADER}`);
  if (lines.pop() !== '') throw new Error('the file must end with a line break');

  const rows = new Map();
  for (const line of lines) {
    const match = ROW.exec(line);
    if (!match || (match[3] && !isPastTime(match[3]))) throw new Error(`not a row: ${line}`);
    const [, endpoint, duration = '', measuredAt = '', maxMs, reason = ''] = match;
    if (rows.has(endpoint)) throw new Error(`two rows for ${endpoint}`);
    const row = { duration, measuredAt, maxMs: Number(maxMs), reason };
    if (row.maxMs > DEFAULT_MAX_MS && !row.reason)
      throw new Error(`a maximum above the default of ${DEFAULT_MAX_MS} ms needs a reason: ${line}`);
    rows.set(endpoint, row);
  }
  return rows;
}

function formatCsv(rows) {
  const lines = [...rows].map(
    ([endpoint, row]) => `${endpoint},${row.duration || 0},${row.measuredAt || 0},${row.maxMs},${row.reason}`,
  );
  return `${[HEADER, ...lines].join('\n')}\n`;
}

// The text of a log line, also of one a log store wrapped into a JSON object.
function textOf(line) {
  if (!line.startsWith('{')) return line;
  try {
    return String(JSON.parse(line).line);
  } catch {
    return line;
  }
}

// A day that does not exist (30 February) is moved by Date instead of refused; a time in the future could never be
// replaced by a later record.
function isPastTime(time) {
  const date = new Date(time);
  return !Number.isNaN(date.getTime()) && date.toISOString() === time && date.getTime() <= Date.now();
}

function parseRecords(text) {
  const records = [];
  for (const line of text.split('\n')) {
    const match = RECORD.exec(textOf(line).replace(COLOUR, ''));
    if (!match) continue;
    records.push({
      measuredAt: match[1],
      ms: Number(match[2]),
      status: Number(match[3]),
      endpoint: match[4],
      end: match[5] ?? '',
    });
  }
  return records;
}

function renew(rows, endpoints, records) {
  const added = { duration: '', measuredAt: '', maxMs: DEFAULT_MAX_MS, reason: '' };
  const next = new Map([...endpoints].sort(byPath).map((e) => [e, rows.get(e) ?? added]));
  const skipped = { incomplete: 0, slow: 0, time: 0, unknown: 0 };
  const slow = new Map(); // the taken requests over the maximum of their row, each one once

  for (const record of records) {
    const row = next.get(record.endpoint);
    const isComplete = record.status >= 200 && record.status < 400 && !record.end;
    const isPast = isPastTime(record.measuredAt);
    if (row && isComplete && isPast) {
      const { endpoint, measuredAt } = record;
      const duration = formatDuration(record.ms, row.maxMs);
      if (record.ms > row.maxMs)
        slow.set(`${endpoint} ${measuredAt} ${duration}`, { endpoint, duration, measuredAt, maxMs: row.maxMs });
      // Of two records of one millisecond the slower one counts, whatever the order of the lines.
      const isSameTime = measuredAt === row.measuredAt;
      if (measuredAt > row.measuredAt || (isSameTime && record.ms > Number(row.duration)))
        next.set(endpoint, { ...row, duration, measuredAt });
      continue;
    }
    skipped[!isPast ? 'time' : isComplete ? 'unknown' : 'incomplete'] += 1;
    if (record.end !== 'stream' && record.ms > (row?.maxMs ?? DEFAULT_MAX_MS)) skipped.slow += 1;
  }
  // The value of a row is named with its row.
  const replaced = [...slow.values()].filter(({ endpoint, duration, measuredAt }) => {
    const row = next.get(endpoint);
    return measuredAt !== row.measuredAt || duration !== row.duration;
  });
  return { rows: next, skipped, replaced };
}

// The measured rows over the maximum of their own row.
const overMaximum = (rows) => [...rows].filter(([, row]) => Number(row.duration) > row.maxMs);

function summarize(rows) {
  const measured = [...rows.values()].filter((row) => row.duration !== '');
  return `${rows.size} endpoints, ${measured.length} measured, ${overMaximum(rows).length} over their maximum`;
}

function report(rows, log) {
  log(summarize(rows));
  for (const [endpoint, row] of overMaximum(rows))
    log(`over its maximum: ${endpoint} ${row.duration} ms > ${row.maxMs} ms`);
}

const isOption = (arg) => arg.startsWith('-') && arg !== '-';

// The rows with the maximum and the reason of one of them set.
function setMaximum(rows, [endpoint, ms, ...words]) {
  if (endpoint === undefined || ms === undefined) throw new Error(`--max needs an endpoint and a maximum: ${USAGE}`);
  if (!rows.has(endpoint)) throw new Error(`no row for ${endpoint}`);
  if (!new RegExp(`^${MAXIMUM}$`).test(ms))
    throw new Error(`the maximum must be a positive integer of at most 12 digits, in ms: ${ms}`);
  const option = words.find(isOption);
  if (option) throw new Error(`unknown option ${option}: ${USAGE}`);
  const reason = words.join(' ');
  if (reason && !new RegExp(`^${REASON}$`).test(reason))
    throw new Error('a reason has no comma, double quote, line break or space at its start or end');
  return new Map(rows).set(endpoint, { ...rows.get(endpoint), maxMs: Number(ms), reason });
}

function main(args, { file = FILE, endpoints = listEndpoints(ROOT), log = console.log } = {}) {
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : `${HEADER}\n`;
  const isCheck = args.includes('--check');
  if (args.includes('--max')) {
    if (isCheck || args[0] !== '--max') throw new Error(`--max takes no file and no --check: ${USAGE}`);
    const rows = setMaximum(parseCsv(before), args.slice(1));
    const after = formatCsv(rows);
    parseCsv(after); // a maximum that needs a reason and has none stops the run
    report(rows, log);
    fs.writeFileSync(file, after);
    return 0;
  }

  const sources = args.filter((arg) => arg !== '--check');
  const option = sources.find(isOption);
  if (option) throw new Error(`unknown option ${option}: ${USAGE}`);
  if (isCheck && sources.length) throw new Error('--check takes no file');

  const records = sources.flatMap((source) => parseRecords(fs.readFileSync(source === '-' ? 0 : source, 'utf8')));
  const { rows, skipped, replaced } = renew(parseCsv(before), endpoints, records);
  const after = formatCsv(rows);
  parseCsv(after); // an endpoint whose name the file cannot hold stops the run
  report(rows, log);

  if (isCheck) {
    if (after === before) return 0;
    log('docs/response-times.csv is not current: run node scripts/response-times/update.js');
    return 1;
  }
  if (sources.length) {
    log(
      `${records.length} records read, not taken: ${skipped.incomplete} refused, failed, aborted or streamed, ` +
        `${skipped.unknown} without a row, ${skipped.time} with a time that does not exist or is to come`,
    );
    if (skipped.slow)
      log(
        `${skipped.slow} of those not taken took longer than the maximum of their endpoint ` +
          `(${DEFAULT_MAX_MS} ms without a row), open streams not counted`,
      );
    for (const { endpoint, duration, measuredAt, maxMs } of replaced)
      log(`over its maximum, not the last value: ${endpoint} ${duration} ms > ${maxMs} ms at ${measuredAt}`);
  }
  fs.writeFileSync(file, after);
  return 0;
}

module.exports = {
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
};

if (require.main === module) process.exitCode = main(process.argv.slice(2));
