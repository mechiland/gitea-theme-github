# Changelog

## 0.4.1 - 2027-01-01

This patch keeps Gitea 29 features accessible on small screens and adds visual regression checks for Gitea 29.0.0 in [#14](https://github.com/mechiland/gitea-theme-github/pull/14).

### Fixes

- Keep the full comment menu clickable when another thread contains a multi-line suggestion in a mobile split diff. Improve suggested changes, rendered diffs, reactions and searchable file and Wiki outlines.
- Show workflow pins without hovering and label project workflows on phones. Add repository creation and migration to the mobile navigation drawer.
- Fit device authorization, token permissions and user filters to narrow screens. Keep Terraform module parameters aligned with their column headings.

### Compatibility

The same package supports Gitea 1.27.x, 28.x and 29.x. The visual suite now covers Gitea 1.27.3, 28.2.0, 28.4.0 and 29.0.0. Gitea 29 runs 29 additional scenarios in light and dark mode at both desktop and phone widths.

### Upgrading from 0.4.0

Download `gitea-theme-github-0.4.1-gitea1.27-28-29.tar.gz` or the matching `.zip`. Back up local customizations and extract the complete package over your existing installation. Reload the templates with `gitea manager reload-templates` or restart Gitea.

[Full comparison](https://github.com/mechiland/gitea-theme-github/compare/v0.4.0...v0.4.1)

## 0.4.0 - 2027-01-01

One package now supports Gitea 1.27.x, 28.x and 29.x. Thanks to [@indigo423](https://github.com/indigo423) for the Gitea 29 support and expanded compatibility checks in [#13](https://github.com/mechiland/gitea-theme-github/pull/13).

### Fixes

- Fix the Wiki error on Gitea 29 and restore links on file, blame and commit pages. Add the table of contents to Wiki pages and rendered files.
- Update dialogs, release pages, migration cards, dashboard lists and settings forms for Gitea 29. Keep the mobile header on one row when repository names are long.
- Hide the issue and pull request timeline behind sign-in and archived-repository notices.

### Compatibility

- Test the same archive on Gitea 1.27.3, 28.0.0–28.4.0 and 29.0.0. Check native theme markup, link targets and translations against Gitea’s own pages. Visual regression tests cover 1.27.3, 28.2.0 and 28.4.0.
- On Gitea 29, the single-commit view in a pull request uses Gitea’s own commit bar.

### Upgrading from 0.3.1

Download `gitea-theme-github-0.4.0-gitea1.27-28-29.tar.gz` or the matching `.zip`. Update any scripts that use the old `-gitea1.27-28` filename suffix.

Back up local template customizations. Extract the full package, including the new `templates/repo/toc_popup.tmpl`, over the existing installation. Run `gitea manager reload-templates` or restart Gitea.

[Full comparison](https://github.com/mechiland/gitea-theme-github/compare/v0.3.1...v0.4.0)

## 0.3.1 - 2026-12-01

### Fixes

- Preserve plain-text pasting when copying selected code from file and blame pages on Gitea 28.4. Render the upstream code table markup for each supported Gitea version. See [#12](https://github.com/mechiland/gitea-theme-github/pull/12).
- Restore field spacing and alignment in YAML issue forms. See [#11](https://github.com/mechiland/gitea-theme-github/pull/11).

### Compatibility

- Verify one installable package on Gitea 1.27.3 and 28.0.0–28.4.0. Visual CI covers Gitea 1.27.3, 28.2.0, and 28.4.0.

### Upgrading from 0.3.0

Extract the new package over the existing installation, then run `gitea manager reload-templates` or restart Gitea.

[Full comparison](https://github.com/mechiland/gitea-theme-github/compare/v0.3.0...v0.3.1)

## 0.3.0 - 2026-11-02

### Compatibility

- Keep one installable package for Gitea 1.27.x and 28.x, verified on 1.27.3, 28.0.0, 28.1.0, 28.2.0 and 28.3.0.
- Correct avatar alignment on forced password changes while preserving each Gitea version's native navbar layout. See [#9](https://github.com/mechiland/gitea-theme-github/pull/9).

### Build and CI

- Share the supported-version matrix across source checks, package metadata and CI. Scan CSS variables and page scopes against every target, and isolate live caches by version and instance.
- Gate releases on visual regression checks and the five-version container/browser matrix. All versions test the same archive, and publication verifies their SHA-256 reports.
- Add visual comparisons against an approved baseline on Gitea 1.27.3 and 28.2.0, including PR review menus and reply editors. See [#8](https://github.com/mechiland/gitea-theme-github/pull/8).

### Upgrading from 0.2.2

Extract the new package over the existing installation, then run `gitea manager reload-templates` (or restart Gitea) to load the template changes and refresh the CSS cache key. No runtime templates or icons were added or removed. The package now includes `COMPATIBILITY.json` with the supported series, tested versions and build revision.

[Full comparison](https://github.com/mechiland/gitea-theme-github/compare/v0.2.2...v0.3.0)
