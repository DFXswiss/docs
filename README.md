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

The script reads lines with a record `response-time <time> <duration>ms <status> <page>`, where the page is named as it
is built (`/en/faq.html`, `/en/`). It replaces a row only with a newer record (of two of the same millisecond the slower
one counts), keeps the other rows, gives a page the code adds a row and drops the row of a page the code no longer has;
`--check` says whether the file is current. Only a page the code has reaches the file. Failed and aborted loads and
records with a time that does not exist or is still to come are left out and counted in the output, those over 100 ms on
a line of their own.

## Pull requests (A38)

Pull requests follow the A38 method as DFXswiss/agent defines it in
[docs/a38.md](https://github.com/DFXswiss/agent/blob/develop/docs/a38.md). This repository's configuration is
[`.github/a38.json`](.github/a38.json) (required local jobs and exclusions) and
[`.github/pr-guard.json`](.github/pr-guard.json) (target branches the Hub enforces, the light checks it starts and
requires, and the allowed auto-merge base).
