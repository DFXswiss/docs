| Workflow                                                         | main | staging | develop | Ø mm:ss |
| ---------------------------------------------------------------- | ---- | ------- | ------- | ------- |
| [Auto release PR](../.github/workflows/auto-release-pr.yaml)     | —    | —       | push    | 00:07   |
| [DEV deploy](../.github/workflows/dev.yaml)                      | —    | —       | push    | 00:44   |
| [Main source branch](../.github/workflows/main-from-develop.yml) | PR   | —       | —       | 00:04   |
| [PRD deploy](../.github/workflows/prd.yaml)                      | —    | —       | —       | —       |
