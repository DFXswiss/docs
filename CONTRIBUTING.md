# Contributing

## Internal content belongs in DFXswiss/intern

Internal work plans, roadmaps, audits and similar are documented only in the private repository [DFXswiss/intern](https://github.com/DFXswiss/intern). This repository contains only what belongs to it and describes only the current state, without history, plans or to-dos.

This section is the single allowed mention of a private repository in this repository.

## Test and review protocol

This repository works by the A38 method as DFXswiss/agent defines it:
[docs/a38.md](https://github.com/DFXswiss/agent/blob/develop/docs/a38.md). Nothing of the method is defined here. The
configuration is `.github/a38.json` and `.github/pr-guard.json`. Local facts of this repository:

- Branches `develop` and `main`, no `staging`; feature pull requests go into `develop`.
- Light checks of a feature pull request: the job `check` of `light-checks.yml`, which runs in full, without a selector
  ([Light checks](#light-checks)). The A38 job `light-checks` maps to it.
- This repository runs no A38 guard workflow; the check run `agent/approval` of agent.dfx.swiss judges A38 here.
- Heavy suites: none.
- Release pull request `develop` -> `main`: only its own checks; no release review, no Cloudflare security review and
  no release gate.
- `.github/workflows/main-from-develop.yml` (check `Main only from develop`) runs on every pull request into `main`,
  without a job condition, and fails unless the head is exactly `develop` of this repository. The `opened` event of a
  release pull request opened with `GITHUB_TOKEN` creates a run that waits for approval (`action_required`) and runs no
  job, so no check passes; the job runs with the next push to `develop` by a person or an App, or when a person closes
  and reopens the pull request.

### Light checks

[`light-checks.yml`](.github/workflows/light-checks.yml) runs `npm test`, checks that
[docs/response-times.csv](docs/response-times.csv) lists exactly the pages of the site, and builds the site. Every check
that needs no service, browser, Docker or long run belongs there, so that none runs for the first time on the release
pull request.

| Head                             | Start                                              | Result on the head                                       |
| -------------------------------- | -------------------------------------------------- | -------------------------------------------------------- |
| Pull request into `develop`      | the Hub dispatches it after Review 1 of the head   | commit status `light checks / check (workflow_dispatch)` |
| `develop`                        | every push                                         | check run `check`                                        |
| Release pull request into `main` | none of its own: its head is the head of `develop` | check run `check` of that push                           |

GitHub shows no check run of a dispatched run on a pull request, therefore the commit status. A merge through the Hub
needs a green run on exactly the merged head (`lifecycle` of `.github/pr-guard.json`).

A later push to `develop` replaces no run: each pushed commit has a run of its own. When the run of the current head of
`develop` failed for a reason outside the change or was cancelled, renew it:

- Re-run it: `gh run rerun <run id>`. The check run `check` of the head takes the new result.
- When the push started no run, dispatch one: `gh workflow run light-checks.yml --ref develop -f head=<head sha>`. The
  result is the commit status.

The same dispatch with `--ref <branch>` starts the checks of a branch by hand. The branch must contain
`light-checks.yml`; an older branch takes `develop` in first.

### Default CI budget

The budget is the one of the [A38 method](https://github.com/DFXswiss/agent/blob/develop/docs/a38.md).
[docs/ci-runner-budget.md](docs/ci-runner-budget.md) shows the measured changes of this repository and how to reproduce
a total.
