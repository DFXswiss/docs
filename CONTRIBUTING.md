# Contributing

## Internal content belongs in DFXswiss/intern

Internal work plans, roadmaps, audits and similar are documented only in the private repository [DFXswiss/intern](https://github.com/DFXswiss/intern). This repository contains only what belongs to it and describes only the current state, without history, plans or to-dos.

This section is the single allowed mention of a private repository in this repository.

## Test and review protocol

This repository works by the A38 method as DFXswiss/agent defines it:
[docs/a38.md](https://github.com/DFXswiss/agent/blob/develop/docs/a38.md). Nothing of the method is defined here. The
configuration is `.github/a38.json` and `.github/pr-guard.json`. Local facts of this repository:

- Branches `develop` and `main`, no `staging`; feature pull requests go into `develop`.
- Light checks of a feature pull request: none. The A38 job `build` maps to the job `deploy` of `dev.yaml`, which runs
  only on a push to `develop`; no workflow builds or tests a pull request.
- This repository runs no A38 guard workflow; the check run `agent/approval` of agent.dfx.swiss judges A38 here.
- Heavy suites: none.
- Release pull request `develop` -> `main`: only its own checks; no release review, no Cloudflare security review and
  no release gate.
- `.github/workflows/main-from-develop.yml` (check `Main only from develop`) runs on every pull request into `main`,
  without a job condition, and fails unless the head is exactly `develop` of this repository. The `opened` event of a
  release pull request opened with `GITHUB_TOKEN` creates a run that waits for approval (`action_required`) and runs no
  job, so no check passes; the job runs with the next push to `develop` by a person or an App, or when a person closes
  and reopens the pull request.

### Default CI budget

The budget is the one of the [A38 method](https://github.com/DFXswiss/agent/blob/develop/docs/a38.md).
[docs/ci-runner-budget.md](docs/ci-runner-budget.md) shows the measured changes of this repository and how to reproduce
a total.
