# DFX Docs

Documents for DFX.swiss

## Load times

The last measured time of every page is in [docs/response-times.csv](docs/response-times.csv): one row per page,
`duration_ms` measured from the navigation to the visible content, `measured_at` in UTC, both `0` (never measured, not
0 ms) while no such measurement is recorded. The site itself records none. The file is renewed from recorded lines,
never by hand:

```sh
node scripts/response-times/update.js requests.log
```

Every page has a maximum response time of its own, `max_ms`, by default 500 ms. A maximum above the default needs its
reason in `max_reason`; without one the check of the list fails. Every measured value is judged against the maximum of
its own row. The script names each page whose value in the list is over it and, when it reads records, also each
successful load over it that is not the value in the list, with its time. The script also sets the maximum of a page,
with the reason behind it (no comma, double quote or line break):

```sh
node scripts/response-times/update.js --max "/en/faq.html" 800 "<reason>"
```

The rule and its method are those of
[DFXswiss/agent](https://github.com/DFXswiss/agent/blob/develop/docs/a38.md#response-times).

The script reads lines with a record `response-time <time> <duration>ms <status> <page>`, where the page is named as it
is built (`/en/faq.html`, `/en/`). It replaces a row only with a newer record (of two of the same millisecond the slower
one counts), keeps the other rows and every maximum with its reason, gives a page the code adds a row with the default
maximum and drops the row of a page the code no longer has; `--check` says whether the file is current. Only a page the
code has reaches the file. Failed and aborted loads and records with a time that does not exist or is still to come are
left out and counted in the output, those over the maximum of their page on a line of their own.

## Pull requests (A38)

Pull requests follow the A38 method as DFXswiss/agent defines it in
[docs/a38.md](https://github.com/DFXswiss/agent/blob/develop/docs/a38.md). This repository's configuration is
[`.github/a38.json`](.github/a38.json) (required local jobs and exclusions) and
[`.github/pr-guard.json`](.github/pr-guard.json) (target branches the Hub enforces, the light checks it starts and
requires, and the allowed auto-merge base).
