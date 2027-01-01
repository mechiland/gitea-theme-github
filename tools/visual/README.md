# Visual regression tests

Every pull request, push to `main` and release tag runs this suite on **Gitea 1.27.3, 28.2.0, 28.4.0 and 29.0.0**.
All four jobs must pass before CI builds the release candidate.

Pull requests and pushes to `main` also capture a third, unmodified Gitea instance for the
[interactive preview](../preview/README.md). Only the pinned GitHub theme is a regression reference.
Stock screenshots are for the public comparison and never determine pixel tolerances.

[`baseline.json`](baseline.json) pins v0.2.2 for Gitea 1.27.x and 28.x. Gitea 29.x uses
[`874bacc`](https://github.com/mechiland/gitea-theme-github/commit/874bacc195da7684c371219f36980ac07aec17ae), which
includes the Gitea 29 UI fixes reviewed after v0.4.0.
The runner matches the requested version against the listed series at a dot boundary. It stops before
building if no baseline matches or more than one matches.

The suite builds the selected commit and the candidate, installs their complete
packages into two disposable Gitea containers, and seeds both with the same test data. It uses no developer
database, migrations from GitHub, service credentials or pre-existing Gitea installation. Both servers
bind to random loopback ports and are removed after the test run; their logs remain in the report.

The runner fetches the upstream source matrix required by each checkout when it provides `build/fetch-gitea.mjs`.
These sources share `.cache/gitea-sources` (or `GITEA_SOURCE_ROOT`) so the strict candidate build is checked against
all supported versions, while older approved baselines can still build with their original tooling.

For each version, Playwright compares screenshots of the reference and candidate in the **same browser
and operating system**, using light/dark themes and 1440px/390px viewports. This avoids maintaining PNGs
specific to a developer's OS. The reference commit stays fixed until an intentional visual change is
reviewed; it is not automatically replaced by the PR base or by the candidate.

Coverage includes repository home, issue lists and conversations, blank and YAML issue forms, PR conversations,
unified/split diffs, comment menus, reaction pickers and the inline reply editor. Menu checks also hit-test every
item (including the last one), so clipping/stacking failures cannot pass merely because an element
exists in the DOM. Mobile split diffs check horizontal scroll restoration after the dropdown closes.
On Gitea 29 a multi-line suggestion sits next to another review thread to catch menus painted behind it.

## Gitea 29

Each of the four theme and viewport combinations runs the nine shared tests plus 29 cases in
[`gitea29.spec.mjs`](gitea29.spec.mjs). These check that controls are present and usable even if both
screenshots would otherwise show the same missing control.

| Area | Tested UI |
| --- | --- |
| Navigation and code | Dashboard overview, contribution year selector, keyboard shortcuts, code search, code owners and searchable file and Wiki outlines |
| Review and merge | Single-commit navigation, rendered Markdown diffs, multi-line suggestions, merge queue and protected branch options |
| Releases and packages | Latest and immutable releases, attachment digest, reactions and Terraform module tables |
| Projects and Actions | Workflow editor and entry point, workflow pin and runner group access |
| Administration | Authentication source filter, issue and PR creation permissions, security key rename, device authorization, token scopes and expiry, deploy key and token expiry |
| Migration and Wiki | Mobile navigation, Bitbucket Cloud and Server, SSH migration fields and Wiki directory dialog |

The fixture creates an isolated authentication source with placeholder values, registers a Chromium
virtual security key on localhost and uploads a tiny Terraform module. It enables the SSH settings UI
and a manual-only workflow. Only the HTTP port is exposed on loopback. No runner is registered.
The Wiki test verifies the complete clone URL against its own instance before replacing its random
port with `3000` for the screenshot. Terraform install examples and the submodule link also normalize
the registry port. Both servers receive the same module archive so the displayed file size matches.

## Run locally

Requires Node 24 and Docker. The runner only creates and removes its own `theme-visual-*` containers.

```sh
npm ci
npx playwright install chromium
npm run test:visual                         # Gitea 28.4.0
VISUAL_GITEA_VERSION=1.27.3 npm run test:visual
VISUAL_GITEA_VERSION=29.0.0 npm run test:visual
VISUAL_GITEA_VERSION=29.0.0 npm run test:visual -- gitea29.spec --project=dark-390
npm run test:visual -- --project=light-390 --grep 'PR split menus'
```

`SHOOT_CHROMIUM` can select an installed Chromium executable locally. CI always installs the browser
matching the pinned `playwright` dependency. Screenshots normalize relative timestamps and disable
animations; Git commits have fixed authors/dates, external network requests are blocked in the browser,
and Gitea's footer timing display is disabled.

## Investigate a failure

Download the `visual-gitea-<version>` Actions artifact. It contains the HTML report, reference/actual
PNGs, pixel diffs on comparison failures, traces, JSON results and both Gitea logs. A failed or missing
comparison fails the job; CI never uses `--update-snapshots` to accept new output.

```sh
npx playwright show-report shots/visual/29.0.0/report
npx playwright show-trace <path-to-trace.zip>
```

The pixel threshold permits minor antialiasing differences (80 pixels at a per-pixel threshold of
0.15); it does not permit broad layout/color changes.

## Approve an intentional visual change

First inspect the failing report and actual/diff images for every affected version, theme and viewport.
After reviewing the intended result, update the matching entry in `baseline.json` with the full commit SHA
in `ref` and a description of the approved change. If only one series in a shared entry changes, move it to
its own entry so the other series keep their reference. Commit the baseline change and rerun CI.
That commit must remain in the history fetched by Actions. When a PR introduces its own reference
commit, preserve that commit during merge. Changing the fixture or
test suite itself applies identically to reference and candidate, so it normally needs no baseline change.
