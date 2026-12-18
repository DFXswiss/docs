# DFX Docs

Documents for DFX.swiss

## Pull requests (A38)

Pull requests into `develop` follow the A38 quality rules in
[docs/a38.md](https://github.com/DFXswiss/agent/blob/0cfe11589ef4de25efc5acbd70884ab6360f64b1/docs/a38.md)
and are judged by the gate of the Hub of agent.dfx.swiss: its check run `agent/approval` turns green only when every A38
rule holds on the current head. Draft and Ready are the author's; nothing sets Ready automatically. This repository runs
no A38 guard
workflow; a change of its workflows is merged by a person. This repository's configuration is
[`.github/a38.json`](.github/a38.json) (required local jobs and exclusions) and
[`.github/pr-guard.json`](.github/pr-guard.json) (target branches the Hub enforces and the allowed auto-merge base).
