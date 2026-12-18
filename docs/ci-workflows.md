| Workflow                                                         | main       | staging | develop                     | Ø mm:ss |
| ---------------------------------------------------------------- | ---------- | ------- | --------------------------- | ------- |
| [A38 guard](../.github/workflows/a38-guard.yml)                  | —          | —       | schedule + comment + CI run | 00:25   |
| [A38 PR event](../.github/workflows/a38-pr-event.yml)            | release PR | —       | —                           | 00:03   |
| [Auto release PR](../.github/workflows/auto-release-pr.yaml)     | —          | —       | push                        | 00:07   |
| [DEV deploy](../.github/workflows/dev.yaml)                      | —          | —       | push                        | 00:44   |
| [Main source branch](../.github/workflows/main-from-develop.yml) | PR         | —       | —                           | 00:04   |
| [PRD deploy](../.github/workflows/prd.yaml)                      | —          | —       | —                           | —       |
