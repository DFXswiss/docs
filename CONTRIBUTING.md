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
of a pull request into `main`. It is `success` only when, for exactly that head SHA, the newest counting record of each
kind in a comment of the pull request says `pass`. Each review is recorded by one line in a pull request comment (the
release review comment and the security review comment carry it; a lower-case 40-character head, exactly these three
keys, on one line):

```text
<!-- A38-RELEASE-RECORD:v1 {"kind":"release-review","head":"<head sha>","result":"pass"} -->
<!-- A38-RELEASE-RECORD:v1 {"kind":"cloudflare-security-review","head":"<head sha>","result":"pass"} -->
```

- A record counts only when its comment's author is of type `User` (no bot, app, organization or mannequin), is listed
  in the Actions repository variable `A38_RELEASE_RECORDERS` (a JSON array of logins or a comma-separated list), and
  has write, maintain or admin access; and the comment was never edited (`updated_at` equals `created_at`) and was not
  posted through a GitHub App. Only administrators change the variable; no file of any branch can name a recorder. An
  unset, empty or malformed variable lets no record count.
- Any edited comment of a listed recorder, or any comment posted through a GitHub App in a recorder's name, blocks
  both kinds (`edited record - post a new record comment`), whatever it holds now: the API cannot show the body before
  the edit, so an edit that removed or broke a newer `fail` record never lets an older `pass` count again. A comment of
  a listed recorder that carries the marker but holds a record that does not parse blocks both kinds the same way
  (`malformed record - post a new record comment`). A block of a
  kind is cleared by a newer clean (unedited, not App-posted) `pass` record of that kind from a listed recorder with
  write access, unless a `fail` stands (below). To correct a record, post a new comment. Comments of anyone not listed
  never count and never block, so a stranger cannot hold a release by posting and editing a comment.
- On a `pull_request` event the job fails when the head it judged is not the event's head
  (`github.event.pull_request.head.sha`); the newer head gets its own event.
- Residual gap, stated openly: a deleted comment leaves no trace. A token with write access to issues (a person with
  write access, or a workflow token with `issues: write` on a branch) can delete a recorder's newer `fail` record so an
  older `pass` counts again. An edit within the same second as the comment's creation keeps `updated_at` equal to
  `created_at` and is invisible to the gate.
- Per kind, each listed recorder's newest clean record for the head counts (creation time, then comment ID), so a
  recorder corrects their own mistake with a newer record; a comment with both `pass` and `fail` of one kind counts
  as `fail`. A kind fails while any recorder's newest record is `fail`: a `fail` is never dropped by a later taint, and
  another recorder's `pass` never overrides it. Otherwise the kind passes only when at least one recorder's newest
  record is `pass` and newer than the newest taint. Records of another head and malformed records do not count.
- The status is evaluated again on every event of the release pull request, on every created, edited or deleted
  comment that carries a record or carried one before an edit, every 15 minutes for every open pull request into `main` (so a later `fail` record, a
  deleted record or a changed recorder list withdraws a success without a comment event), and by hand on the default
  branch (`gh workflow run release-gate.yml --ref <default branch> -f pr=<number>`; a dispatch on another branch is
  refused). Every trigger evaluates a pull request in one concurrency group, keyed by its number. A head that no run
  has evaluated yet has no status: the required check stays pending and the merge stays blocked.
- On the release pull request's own `pull_request` event (`develop` -> `main` from this repository) the job
  `evaluate` fails when the gate does not pass for the head, so the ruleset "Require workflows to pass" carries the
  verdict. After the records arrive, a person re-runs that failed job (`gh run rerun <run id> --failed`); a record
  comment alone turns only the status green. Every other trigger only posts the status and ends green.
- An error of the evaluation posts `error`, and a missing or failed run posts nothing; both block the merge. An
  unchanged result is not posted again. The job runs the gate's tests and its mutation check
  (`.github/release-gate/`) before each evaluation; it runs only for the release pull request (head `develop` of this
  repository), for a comment with a record, on its schedule, or by hand, so a feature pull request still starts no
  workflow.
- The workflow holds only `statuses: write` besides read scopes, checks out only `.github/release-gate` and reads the
  pull request through the API as data; a comment, scheduled or dispatched run uses the gate code of the default
  branch. It is independent of `a38-pr-event.yml` and the A38 guard, whose scope
  (`main` excluded) is unchanged.
- The status alone can be forged: any account that can push a branch can add a workflow there that posts
  `Release gate (main)` with the source GitHub Actions. The administrators therefore set, all required: the status
  check `Release gate (main)` on `main` with the expected source GitHub Actions; the ruleset "Require workflows to
  pass" on `main`, pinned to `.github/workflows/release-gate.yml` on the default branch; and the variable
  `A38_RELEASE_RECORDERS`. Where that ruleset is unavailable, the gate does not hold against a forged status.
