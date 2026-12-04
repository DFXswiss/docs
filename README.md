# DFX Docs

Documents for DFX.swiss

## Build and CI

`npm ci && npm run build` builds the site into `src/.vuepress/dist` (Node.js 24).

The GitHub Actions workflows run on GitHub-hosted runners only:

- `pr.yaml` (check "Build"): every pull request into `develop` or `main` must build. It also runs on every push to
  `develop`, so the release pull request `develop` -> `main` has the check on its head. It reads no secret and deploys
  nothing.
- `dev.yaml` / `prd.yaml`: a push to `develop` / `main` (or `workflow_dispatch`) builds the site and deploys it to
  Cloudflare Pages (`dfx-docs-dev` / `dfx-docs-prd`).
- `auto-release-pr.yaml`: a push to `develop` opens the release pull request `develop` -> `main` if none is open.

Every run stays under ten minutes; make a slow job faster instead of raising its `timeout-minutes`. Every action from
outside this repository is pinned to a full commit SHA.
