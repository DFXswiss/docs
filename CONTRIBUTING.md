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

The workflow `release gate` (`.github/workflows/release-gate.yml`) enforces the two reviews on the head of a pull
request into `main` with three commit statuses, each linking the pull request:

| Status | pending | success | failure |
| --- | --- | --- | --- |
| `release gate / release review` | `not recorded yet` | `passed` | `failed`, `edited record - post a new record comment` or `malformed record - post a new record comment` |
| `release gate / Cloudflare security review` | `not recorded yet` | `passed` | as above |
| `release gate` | `waiting for the review records` | `all reviews passed`: both items success | `a review failed or is blocked`: an item is failure |

An evaluation that cannot read the pull request posts `error` on `release gate` (`the gate could not read the pull
request`). Every text is fixed, printable ASCII and at most 140 characters, and a status is posted only when its state,
text or link (the pull request) changed, so the sweep does not fill the 1000 statuses GitHub keeps per commit and context. No check, status,
job or workflow name contains the protocol's name, and no job is named like a required status (a skipped job of that
name would count as passed). Each review is recorded by one line in a pull request comment (the release review comment
and the security review comment carry it; a lower-case 40-character head, exactly these three keys, on one line):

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
- Per kind, each listed recorder's newest entry counts (creation time, then comment ID): a clean record for the head
  (`pass` or `fail`; both in one comment count as `fail`) or a block (above). A recorder corrects their own mistake
  with a newer record. The kind passes only when no recorder's newest entry is `fail` or blocked and at least one is
  `pass`; another recorder's `pass` never overrides a `fail` or a block. Records of another head do not count. The item
  of a kind is pending without any entry, success for `pass` and failure for `fail` or a block.
- The statuses are evaluated again on every created, edited or deleted comment that carries a record or carried one
  before an edit, every 15 minutes for every open pull request into `main` (so a later `fail` record, a deleted record
  or a changed recorder list changes them without a comment event), by hand on the default branch
  (`gh workflow run release-gate.yml --ref <default branch> -f pr=<number>`; a dispatch on another branch is refused),
  and on the release pull request's own events (below). All judging runs of a pull request share one concurrency
  group, keyed by its number, so an older result never overwrites a newer one. `evaluate` and `judge` share that
  group, and GitHub keeps only one waiting run per group: a waiting `judge` is dropped when a newer `evaluate` queues,
  so a cancelled required run while all three statuses are success means: close and reopen the pull request once
  more. A head that no run has evaluated yet
  has no status: the required check stays pending and the merge stays blocked.
- On the release pull request's own `pull_request` event (`develop` -> `main` from this repository) the job `judge`
  never skips. It posts the statuses and ends green only on overall success; it fails on a failure, for a pull request
  that is closed or not into `main`, for a head without SHA and for a head that is not the event's head
  (`github.event.pull_request.head.sha`). While the gate is pending it cancels its own run through the API, so its
  check shows cancelled instead of green, and it fails when the cancel does not land within 300 s; only this job holds
  `actions: write`. The ruleset "Require workflows to pass" carries this verdict. The release pull request is opened
  with `GITHUB_TOKEN`, which starts no `pull_request` run. A ruleset-required workflow runs only on `opened`,
  `synchronize` and `reopened`, so after the records arrive a person closes and reopens the pull request (or pushes a
  new commit), which starts `judge` again; editing the title or the text starts no required run. A record comment
  alone changes only the statuses. Every other trigger only posts the statuses and ends green.
- An error of the evaluation posts `error` on `release gate`, and a missing or failed run posts nothing; both block the
  merge. The jobs run the gate's plain tests (`.github/release-gate/`, about a second) before each evaluation; the
  mutation check (its mutants in parallel, one per CPU; 29-45 s in PR CI so far) runs in the PR CI of
  DFXswiss/packages, whose copies of these files are byte-identical, and locally with `node .github/release-gate/mutation-check.mjs` before a change of the gate.
- The jobs run only for the release pull request (head `develop` of this repository, compared without case;
  `Main only from develop` rejects every other head), for a comment with a record, on the schedule, or by hand, so a
  feature pull request starts no workflow of its own. A record comment on a pull request into `develop` starts the jobs
  `targets` and `evaluate` for some seconds; they post nothing, since the pull request is not into `main`.
- `.github/workflows/main-from-develop.yml` (check `Main only from develop`) runs on every pull request into `main`,
  without a job condition, and fails unless the head is exactly `develop` of this repository (compared with case);
  otherwise a pull request into `main` from another head would skip the release gate, and a skipped required workflow
  counts as passed. It runs for seconds without checkout and without a secret. Like the gate, it has no run on a head
  created with `GITHUB_TOKEN` until a person closes and reopens the pull request.
- The workflow holds `statuses: write` besides read scopes, and only its job `judge` also `actions: write`; it checks
  out only `.github/release-gate` and reads the pull request through the API as data; a comment, scheduled or
  dispatched run uses the gate code of the default branch. It is independent of `a38-pr-event.yml` and the A38 guard,
  whose scope (`main` excluded) is unchanged.
- Residual gaps, stated openly: a deleted comment leaves no trace. A token with write access to issues (a person with
  write access, or a workflow token with `issues: write` on a branch) can delete a recorder's newest `fail` record or
  blocking comment, so that recorder's older entry counts again, or none, and the kind can pass. An edit within the
  same second as the comment's creation keeps `updated_at` equal to `created_at` and is invisible to the gate. After the
  required `pull_request` run of a head passed, later records (a new `fail`, a block) change only the commit statuses,
  which can be forged; the passed required run stays green. The person who merges therefore checks the status
  `release gate` at merge time, or closes and reopens the pull request so the required run judges the records again.
- The statuses alone can be forged: any account that can push a branch can add a workflow there that posts them with
  the source GitHub Actions. The administrators therefore set, all required: the status checks `release gate` and
  `Main only from develop` on `main` with the expected source GitHub Actions; the ruleset "Require workflows to pass"
  on `main`, pinned to `.github/workflows/release-gate.yml` and `.github/workflows/main-from-develop.yml` on the default
  branch; and the variable `A38_RELEASE_RECORDERS`. Where that ruleset is unavailable, the gate does not hold against a
  forged status.
