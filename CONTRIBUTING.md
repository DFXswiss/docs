# Contributing

## Internal content belongs in DFXswiss/intern

Rule of the owner, verbatim:

> interne arbeitspläne, und co, das dokumentieren wir alles im intern repo.
> die anderen 7 repos sollen nur das beinhalten was wirklich in dieses repo gehört und sollen nur die ist situation abbilden. keine historie, keine "geplant" und so

In English: Internal work plans, roadmaps, audits and similar are documented only in the private repository [DFXswiss/intern](https://github.com/DFXswiss/intern). This repository contains only what belongs to it and describes only the current state: no history, no "planned"/roadmap/TODO content.

This section is the single allowed mention of a private repository in this repository.

## Test and review protocol

The A38 [test and review protocol](https://github.com/DFXswiss/agent/blob/1b72cc376872b26da45aa2c7dd8deb73d7aa9293/docs/a38.md#test-and-review-protocol)
([ADR-1065](https://github.com/DFXswiss/agent/blob/1b72cc376872b26da45aa2c7dd8deb73d7aa9293/docs/platform/adr/1065-a38-test-and-review-protocol.md))
applies on top of the existing rules of this repository (A38 via `.github/a38.json` and `.github/pr-guard.json`); it
replaces and weakens none. This repository's row:

- Branches `develop` and `main`, no `staging`; feature pull requests go into `develop`.
- Light checks of a feature pull request: none. The A38 job `build` maps to the job `deploy` of `dev.yaml`, which runs
  only on a push to `develop`; no workflow builds or tests a pull request (`a38-pr-event.yml` only signals the A38
  guard for the release pull request).
- Heavy suites: none.
- Release pull request `develop` -> `main`: before every merge, on exactly its head, the release review and the
  Cloudflare security review, each passed. A new head needs both again.

## Release gate (main)

`.github/workflows/release-gate.yml` enforces the two reviews with the commit status `Release gate (main)` on the head
of a pull request into `main`. It is `success` only when, for exactly that head SHA, the newest record of each kind in a
comment of the pull request says `pass` and was posted by an account that is no bot and has write, maintain or admin
access. Each review is recorded by one line in a pull request comment (the release review comment and the security
review comment carry it; a lower-case 40-character head, exactly these three keys, on one line):

```text
<!-- A38-RELEASE-RECORD:v1 {"kind":"release-review","head":"<head sha>","result":"pass"} -->
<!-- A38-RELEASE-RECORD:v1 {"kind":"cloudflare-security-review","head":"<head sha>","result":"pass"} -->
```

- A newer record of a kind for the head replaces an older one (creation time, then comment ID); `fail` blocks, and a
  comment with both `pass` and `fail` of one kind counts as `fail`. Records of another head, malformed records and
  records of bots or of accounts without write access do not count.
- The status is evaluated again on every event of the release pull request, on every created, edited or deleted
  comment that carries a record, and by hand (`gh workflow run release-gate.yml -f pr=<number>`). A head that no run
  has evaluated, such as a head of `develop` pushed with `GITHUB_TOKEN`, has no status: the required check stays
  pending and the merge stays blocked. Post the records for that head, or dispatch the gate once they exist.
- An error of the evaluation posts `error`, and a missing or failed run posts nothing; both block the merge. The job
  runs the gate's tests and its mutation check (`.github/release-gate/`) before each evaluation; it runs only for the
  release pull request (head `develop` of this repository), for a comment with a record, or by hand, so a feature pull
  request still starts no workflow.
- The workflow holds only `statuses: write` besides read scopes, checks out only `.github/release-gate` and reads the
  pull request through the API as data. It is independent of `a38-pr-event.yml` and the A38 guard, whose scope
  (`main` excluded) is unchanged.
- The gate is a required status check of `main` set by the administrators.
