# CI runner budget

The [budget](../CONTRIBUTING.md#default-ci-budget) is 600 runner-seconds per push or pull request update. It covers
the branches this repository has, `develop` and `main` (there is no `staging`): each push to them, including the
release pull request `develop` → `main` and every automatic follow-up, and the default checks of a pull request update
into them. The [workflow table](ci-workflows.md) shows which workflows can start.

## Measured changes

| Change                                                                                                        | Runs and jobs                                                             | Runner time |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------: |
| Push to `develop` [ed56550](https://github.com/DFXswiss/docs/commit/ed56550ae6fbfc8b3a305ca6d32fa1604ced439a) | DEV deploy 48, Auto release PR 7; release PR #172 opened, its run held    |        55 s |
| Push to `develop` [11d1b7f](https://github.com/DFXswiss/docs/commit/11d1b7fab140260c49b85eeafaf2dc5caca48a97) | DEV deploy 41, Auto release PR 10, Main source branch 4 (release PR #163) |        55 s |
| Update of a feature pull request into `develop` (#170, head 9cfa1a5)                                          | none                                                                      |         0 s |
| Push to `main` (head 6a95767)                                                                                 | none; PRD deploy is disabled on GitHub                                    |         0 s |

On 11d1b7f the retired guard workflows also ran (`a38 pr event` 4 s, `dfx pr guard` 19 s, 78 s in total); they no
longer exist and start nothing. A feature pull request starts no workflow: this repository has no PR CI, and
`.github/pr-guard.json` names no `lifecycle.light_workflows`, so the Hub dispatches nothing after Review 1. The build
of a change runs once, in DEV deploy after the push to `develop`.

A release pull request opened by `GITHUB_TOKEN` (Auto release PR) starts its `Main only from develop` run as
`action_required`: it waits for approval, has no job and uses no runner. That is no pass. The check runs on the next
push to `develop` or when a person closes and reopens the pull request (CONTRIBUTING.md). An edit or label change of
the release pull request starts the same single job again.

[ci-budget.mjs](../scripts/checks/ci-budget.mjs) records these changes. Its tests fail when a change exceeds 600 s,
when a measurement is unknown or incomplete, and when a workflow starts on a trigger that no recorded change covers.
A job counts zero only when it completed as skipped, or as cancelled before a runner was assigned. A job without an
ID or a final status, a job page short of the run's job count and a repeated job ID with other fields all fail. Each
recorded change must hold a run of every workflow its kind starts. There are three exceptions. A held run counts as
recorded. A retired workflow's run counts only toward the earlier total. A workflow that did not start for that
change, for example the release pull request check when none was open, is named in `absent` with the reason.
A recorded total is the measurement of one change, not a limit for every change.

## Reproduce a total

1. Identify the change by branch, SHA and time. Include every automatic follow-up, matching the pull request number,
   head, base and event. A SHA alone can include unrelated runs. Count a shared run only once.
2. Fetch all pages of jobs for the first attempt of each automatic run. Count each job ID once. Include failures and
   time spent before cancellation. Queue time, skipped jobs and jobs without a runner contribute zero. Report
   unfinished work as partial. List manual runs and retries (attempt 2 and later) separately.
3. Sum each assigned job's `completed_at - started_at` in seconds, including overlaps, and compare the sum with 600.
   Do not use the per-workflow means of the workflow table as evidence.

```bash
set -euo pipefail
for run in 50355869511 50355869423 50356034724; do
  gh api --paginate "repos/DFXswiss/docs/actions/runs/$run/attempts/1/jobs?per_page=100" --jq '.jobs[]' || exit 1
done | jq -s '
  unique_by(.id)
  | if any(.status != "completed") then error("incomplete jobs") else . end
  | map(select(.conclusion != "skipped" and (.runner_id // 0) > 0))
  | map((.completed_at | fromdateiso8601) - (.started_at | fromdateiso8601))
  | add // 0'
```

The result for ed56550 is 55 runner-seconds.
