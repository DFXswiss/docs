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
| Release pull request #172 opened (by Auto release PR after ed56550)                                           | Main source branch held, no job                                           |         0 s |
| Update of a feature pull request into `develop` (#170, head 9cfa1a5)                                          | none                                                                      |         0 s |
| Push to `main` (head 6a95767)                                                                                 | none; PRD deploy is disabled on GitHub                                    |         0 s |

On 11d1b7f the retired guard workflows also ran (`a38 pr event` 4 s, `dfx pr guard` 19 s, 78 s in total); they no
longer exist and start nothing. The recorded changes are older than the Light checks workflow and hold no run of it. It
adds one job to a push to `develop` and one to each reviewed head of a feature pull request, which the Hub dispatches
after Review 1. The job installs, tests and builds the site and ends at its limit of 10 minutes at the latest.

A release pull request opened by `GITHUB_TOKEN` (Auto release PR) starts its `Main only from develop` run as
`action_required`: it waits for approval, has no job and uses no runner. That is no pass. The check runs on the next
push to `develop` or when a person closes and reopens the pull request (CONTRIBUTING.md). An edit or label change of
the release pull request starts the same single job again.

[ci-budget.mjs](../scripts/checks/ci-budget.mjs) records these changes. Its tests fail when a change exceeds 600 s,
when a measurement is unknown or incomplete, and when a workflow starts on a trigger that no recorded change covers.
A job counts zero only when it completed as skipped or cancelled with `runner_id` 0. Any other job without a runner,
start or end time is unknown and fails, as do a job without an ID or a final status, a job page short of the run's
job count and a repeated job ID with other fields. A pull request event into `main` (opened, reopened, edited, labeled) is
also recorded as a change of its own, including one a push to `develop` caused. Each
recorded change must hold a run of every workflow its kind starts. There are three exceptions. A held run counts as
recorded. A retired workflow's run counts only toward the earlier total. A workflow that did not start for that
change, for example the release pull request check when none was open, is named in `absent` with the reason.
A recorded total is the measurement of one change, not a limit for every change.

## Reproduce a total

1. Identify the change by branch, SHA and time. Include every automatic follow-up, matching the pull request number,
   head, base and event. A SHA alone can include unrelated runs. Count a shared run only once.
2. Fetch all pages of jobs for the first attempt of each automatic run. Count each job ID once. Include failures and
   time spent before cancellation. Queue time contributes zero, as do skipped jobs and jobs cancelled with `runner_id` 0. Any other job without a runner, start or end time is unknown: report it, never count it as zero. Report
   unfinished work as partial. List manual runs and retries (attempt 2 and later) separately.
3. Sum each assigned job's `completed_at - started_at` in seconds, including overlaps, and compare the sum with 600.
   Do not use the per-workflow means of the workflow table as evidence.

```bash
set -euo pipefail
for run in 50355869511 50355869423 50356034724; do
  gh api --paginate "repos/DFXswiss/docs/actions/runs/$run/attempts/1/jobs?per_page=100" |
    jq -s --arg run "$run" '{run: $run, count: .[0].total_count, jobs: (map(.jobs) | add)}' || exit 1
done | jq -s '
  map((.jobs | map(.id) | unique | length) as $n
    | if $n != .count then error("run \(.run): \($n) of \(.count) jobs") else .jobs end)
  | add // []
  | group_by(.id)
  | map(if (unique | length) > 1 then error("job \(.[0].id) conflicts") else .[0] end)
  | map(if .status != "completed" then error("job \(.id) is not final")
      elif (.conclusion == "skipped" or .conclusion == "cancelled") and .runner_id == 0 then 0
      elif (.runner_id // 0) > 0 and .started_at and .completed_at
      then (.completed_at | fromdateiso8601) - (.started_at | fromdateiso8601)
      else error("job \(.id) has no runner evidence") end)
  | add // 0'
```

The result for ed56550 is 55 runner-seconds.
