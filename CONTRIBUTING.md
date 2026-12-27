# Contributing

## Internal content belongs in DFXswiss/intern

Internal work plans, roadmaps, audits and similar are documented only in the private repository [DFXswiss/intern](https://github.com/DFXswiss/intern). This repository contains only what belongs to it and describes only the current state, without history, plans or to-dos.

This section is the single allowed mention of a private repository in this repository.

## Test and review protocol

The A38 [test and review protocol](https://github.com/DFXswiss/agent/blob/0aa1b5915ff29d78df30b3527d74134fa2a34b08/docs/a38.md#test-and-review-protocol)
([ADR-1065](https://github.com/DFXswiss/agent/blob/0aa1b5915ff29d78df30b3527d74134fa2a34b08/docs/platform/adr/1065-a38-test-and-review-protocol.md))
applies on top of the existing rules of this repository (A38 via `.github/a38.json` and `.github/pr-guard.json`); it
replaces and weakens none. This repository's row:

- Branches `develop` and `main`, no `staging`; feature pull requests go into `develop`.
- Light checks of a feature pull request: the job `check` of `light-checks.yml`, which runs in full, without a selector
  ([Light checks](#light-checks)). The A38 job `light-checks` maps to it.
- A38 is judged by the gate of the Hub of agent.dfx.swiss, not by a workflow of this repository: its check run
  `agent/approval` turns green only when every A38 rule holds on the current head. Draft and Ready are the author's;
  nothing sets Ready automatically ([ADR-871](https://github.com/DFXswiss/agent/blob/c048c1e6491d39f8014e64a710b0dc295666914a/docs/platform/adr/871-agent-dfx-swiss-the-only-approval-authority.md)
  section 7, phase 3). This repository runs no A38 guard workflow. A change below `.github/workflows/` is never
  approved by the Hub; a person merges it.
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

All automatic CI triggered by one push to a branch or one pull request update must use **at most 10 runner-minutes in
total**. Sum the running time of all jobs across workflows, including parallel jobs and automatic follow-ups. Queue
time does not count.

Choose automatic checks by the risk of the change, the value of early feedback and the runner time they cost.
Prioritize fast checks that catch consequential failures and avoid duplicate work. Move all work beyond the budget to
manually triggered workflows. Required checks remain required even when run manually.
[docs/ci-runner-budget.md](docs/ci-runner-budget.md) shows the measured changes and how to reproduce a total.
