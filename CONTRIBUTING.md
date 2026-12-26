# Contributing

## Internal content belongs in DFXswiss/intern

Internal work plans, roadmaps, audits and similar are documented only in the private repository [DFXswiss/intern](https://github.com/DFXswiss/intern). This repository contains only what belongs to it and describes only the current state, without history, plans or to-dos.

This section is the single allowed mention of a private repository in this repository.

## Pull request text

Every pull request text starts with a short summary in English and the same summary in German, at most four sentences
per language. Both blocks are required, also in a draft and in a pull request that changes only Markdown. The full
explanation goes in `<details>`. The `DE:` block is the one German text of a pull request; its title, its details and
its commit messages are English.

- `EN:` comes first, then a blank line, then `DE:`. Each label starts its line, once, in bold or plain, with its text
  behind it or on the next line.
- The `DE:` block says the same as the `EN:` block in natural German with correct umlauts, not word for word.
- A pull request without both blocks is not ready. The task that owns the pull request adds a missing block on the spot;
  it is no review finding, and it alone holds no merge.

The same rule in the two lines the pull request text checks read:

Visible summary: at most four sentences of English, then at most four sentences of German, labeled `EN:` / `DE:` on their own lines.
Required summary: both `EN:` and `DE:`, in every pull request, also a Markdown-only one and a draft.

```
**EN:** <what the change does, in plain sentences>

**DE:** <the same in German>

<details>
<summary>Details</summary>

Full explanation.

</details>
```

## Test and review protocol

The A38 [test and review protocol](https://github.com/DFXswiss/agent/blob/0aa1b5915ff29d78df30b3527d74134fa2a34b08/docs/a38.md#test-and-review-protocol)
([ADR-1065](https://github.com/DFXswiss/agent/blob/0aa1b5915ff29d78df30b3527d74134fa2a34b08/docs/platform/adr/1065-a38-test-and-review-protocol.md))
applies on top of the existing rules of this repository (A38 via `.github/a38.json` and `.github/pr-guard.json`); it
replaces and weakens none. This repository's row:

- Branches `develop` and `main`, no `staging`; feature pull requests go into `develop`.
- Light checks of a feature pull request: none. The A38 job `build` maps to the job `deploy` of `dev.yaml`, which runs
  only on a push to `develop`; no workflow builds or tests a pull request.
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

### Default CI budget

All automatic CI triggered by one push to a branch or one pull request update must use **at most 10 runner-minutes in
total**. Sum the running time of all jobs across workflows, including parallel jobs and automatic follow-ups. Queue
time does not count.

Choose automatic checks by the risk of the change, the value of early feedback and the runner time they cost.
Prioritize fast checks that catch consequential failures and avoid duplicate work. Move all work beyond the budget to
manually triggered workflows. Required checks remain required even when run manually.
[docs/ci-runner-budget.md](docs/ci-runner-budget.md) shows the measured changes and how to reproduce a total.
