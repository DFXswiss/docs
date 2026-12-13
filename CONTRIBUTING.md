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
  both kinds for that recorder (`edited record - post a new record comment`), whatever it holds now: the API cannot
  show the body before the edit, so editing one's own `fail` record blocks instead of erasing it. A comment of a
  listed recorder that carries the marker but holds a record that does not parse blocks both kinds for that recorder
  the same way (`malformed record - post a new record comment`). The recorder lifts their own block per kind with a
  newer clean (unedited, not App-posted) record of that kind; another recorder's record never lifts it. Comments of
  anyone not listed never count and never block, so a stranger cannot hold a release by posting and editing a comment.
- On a `pull_request` event the job fails when the head it judged is not the event's head
  (`github.event.pull_request.head.sha`); the newer head gets its own event.
- Residual gap, stated openly: a deleted comment leaves no trace. A token with write access to issues (a person with
  write access, or a workflow token with `issues: write` on a branch) can delete a recorder's newest `fail` record or
  blocking comment, so that recorder's older entry counts again, or none, and the kind can pass. An edit within the same second as the comment's creation keeps `updated_at` equal to
  `created_at` and is invisible to the gate. After the required `pull_request` run of a head passed, later records (a
  new `fail`, a block) change only the commit status `Release gate (main)`, which can be forged; the passed required
  run stays green. The person who merges therefore checks that status at merge time, or closes and reopens the pull
  request so the required run judges the records again.
- All judging runs of a pull request, the release pull request's own `pull_request` run included, share one
  concurrency group keyed by its number, so an older result never overwrites a newer one.
- Per kind, each listed recorder's newest entry counts (creation time, then comment ID): a clean record for the head
  (`pass` or `fail`; both in one comment count as `fail`) or a block (above). A recorder corrects their own mistake
  with a newer record. The kind passes only when no recorder's newest entry is `fail` or blocked and at least one is
  `pass`; another recorder's `pass` never overrides a `fail` or a block. Records of another head do not count.
- The status is evaluated again on every event of the release pull request, on every created, edited or deleted
  comment that carries a record or carried one before an edit, every 15 minutes for every open pull request into `main` (so a later `fail` record, a
  deleted record or a changed recorder list withdraws a success without a comment event), and by hand on the default
  branch (`gh workflow run release-gate.yml --ref <default branch> -f pr=<number>`; a dispatch on another branch is
  refused). Every trigger evaluates a pull request in one concurrency group, keyed by its number. A head that no run
  has evaluated yet has no status: the required check stays pending and the merge stays blocked.
- On the release pull request's own `pull_request` event (`develop` -> `main` from this repository) the job
  `evaluate` never skips: it fails when the gate does not pass for the head, and when the pull request is closed or not
  into `main`, so the ruleset "Require workflows to pass" carries the verdict. The release pull request is opened with
  `GITHUB_TOKEN`, which starts no `pull_request` run, so at first there is no job to re-run. A ruleset-required
  workflow runs only on `opened`, `synchronize` and `reopened`, so a person first closes and reopens the pull request
  (or pushes a new commit), which starts the run; editing the title or the text starts no required run. After the
  records arrive, the person re-runs that run's failed job (`gh run rerun <run id> --failed`). A record comment alone
  turns only the status green. Every other trigger only posts the status and ends green.
- An error of the evaluation posts `error`, and a missing or failed run posts nothing; both block the merge. Every
  description is built at most 140 characters long, and neither an unchanged result nor an unchanged `error` is posted
  again, so the sweep does not fill the 1000 statuses GitHub keeps per commit. The job runs the gate's plain tests
  (`.github/release-gate/`, about a second) before each evaluation; the mutation check (about 17 s) runs in the PR CI
  of DFXswiss/packages, whose copies of these files are byte-identical, and locally with
  `node .github/release-gate/mutation-check.mjs` before a change of the gate. The job runs only for the release pull request (head `develop` of this
  repository, compared without case; `Main only from develop` rejects every other head), for a comment with a record,
  on its schedule, or by hand, so a feature pull request starts no workflow of its own. A record comment on a pull
  request into `develop` starts the jobs `targets` and `evaluate` for some seconds; they evaluate nothing and post no
  status, since the pull request is not into `main`.
- `.github/workflows/main-from-develop.yml` (check `Main only from develop`) runs on every pull request into `main`,
  without a job condition, and fails unless the head is exactly `develop` of this repository (compared with case);
  otherwise a pull request into `main` from another head would skip the release gate, and a skipped required workflow
  counts as passed. It runs for seconds without checkout and without a secret. Like the gate, it has no run on a head
  created with `GITHUB_TOKEN` until a person creates an event (above).
- The workflow holds only `statuses: write` besides read scopes, checks out only `.github/release-gate` and reads the
  pull request through the API as data; a comment, scheduled or dispatched run uses the gate code of the default
  branch. It is independent of `a38-pr-event.yml` and the A38 guard, whose scope
  (`main` excluded) is unchanged.
- The status alone can be forged: any account that can push a branch can add a workflow there that posts
  `Release gate (main)` with the source GitHub Actions. The administrators therefore set, all required: the status
  checks `Release gate (main)` and `Main only from develop` on `main` with the expected source GitHub Actions; the
  ruleset "Require workflows to pass" on `main`, pinned to `.github/workflows/release-gate.yml` and
  `.github/workflows/main-from-develop.yml` on the default branch; and the variable `A38_RELEASE_RECORDERS`. Where
  that ruleset is unavailable, the gate does not hold against a forged status.
