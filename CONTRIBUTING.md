# Contributing

## Internal content belongs in DFXswiss/intern

Rule of the owner, verbatim:

> interne arbeitspläne, und co, das dokumentieren wir alles im intern repo.
> die anderen 7 repos sollen nur das beinhalten was wirklich in dieses repo gehört und sollen nur die ist situation abbilden. keine historie, keine "geplant" und so

In English: Internal work plans, roadmaps, audits and similar are documented only in the private repository [DFXswiss/intern](https://github.com/DFXswiss/intern). This repository contains only what belongs to it and describes only the current state: no history, no "planned"/roadmap/TODO content.

This section is the single allowed mention of a private repository in this repository.

## Test and review protocol

The A38 [test and review protocol](https://github.com/DFXswiss/agent/blob/0aa1b5915ff29d78df30b3527d74134fa2a34b08/docs/a38.md#test-and-review-protocol)
([ADR-1065](https://github.com/DFXswiss/agent/blob/0aa1b5915ff29d78df30b3527d74134fa2a34b08/docs/platform/adr/1065-a38-test-and-review-protocol.md))
applies on top of the existing rules of this repository (A38 via `.github/a38.json` and `.github/pr-guard.json`); it
replaces and weakens none. This repository's row:

- Branches `develop` and `main`, no `staging`; feature pull requests go into `develop`.
- Light checks of a feature pull request: none. The A38 job `build` maps to the job `deploy` of `dev.yaml`, which runs
  only on a push to `develop`; no workflow builds or tests a pull request (`a38-pr-event.yml` only signals the A38
  guard for the release pull request).
- Heavy suites: none.
- Release pull request `develop` -> `main`: only its own checks; no release review, no Cloudflare security review and
  no release gate.
- `.github/workflows/main-from-develop.yml` (check `Main only from develop`) runs on every pull request into `main`,
  without a job condition, and fails unless the head is exactly `develop` of this repository. The `opened` event of a
  release pull request opened with `GITHUB_TOKEN` starts no run of it; a run starts with the next push to `develop` by
  a person or an App, or when a person closes and reopens the pull request.

### Default CI budget

All automatic CI triggered by one push to a branch or one pull request update must use **at most 10 runner-minutes in
total**. Sum the running time of all jobs across workflows, including parallel jobs and automatic follow-ups. Queue
time does not count.

Choose automatic checks by the risk of the change, the value of early feedback and the runner time they cost.
Prioritize fast checks that catch consequential failures and avoid duplicate work. Move all work beyond the budget to
manually triggered workflows. Required checks remain required even when run manually.
