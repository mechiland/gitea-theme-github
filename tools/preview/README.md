# Theme preview

[Open the gallery](https://migaoshuo.com/gitea-theme-github/). Use the divider or its arrow keys
to compare the same scene in stock Gitea and the GitHub theme. Copy link preserves the version,
scene, color scheme, device, divider position and language.

## Generate locally

Use Node 24 and Docker, then run the following from the repository root.

```sh
npm ci
npx playwright install chromium
VISUAL_PREVIEW=1 VISUAL_GITEA_VERSION=29.0.0 npm run test:visual
npm run preview:build -- 29.0.0
npm run preview:check
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist/preview
```

For the full site, repeat the capture command for the other versions in
[`visual.yml`](../../.github/workflows/visual.yml) and run `npm run preview:build` without arguments.
Use an HTTP server to open the gallery so the browser can fetch the manifest.

## Where the screenshots go

- The visual suite keeps its approved reference and candidate. Preview mode also starts a fresh Gitea
  container with `gitea-auto`, no custom templates or icons, and the same disposable seed data.
  The six extra overview pages run only in preview mode. Each scene uses the same viewport and
  light or dark preference on both sides.
- Only paired PNGs go to `shots/preview/<version>/`. The reports, logs and traces under `shots/visual/`
  stay separate. Both `shots/` and `dist/` are ignored by Git.
- [The scene list](scenes.mjs) specifies the published slugs, translations, capture keys and minimum
  versions. A capture key defaults to the slug. The runner derives keys from test titles in lowercase
  with non-alphanumeric runs replaced by a hyphen. The second screenshot of a comment menu gets
  the suffix `-reactions`. Keep public slugs stable when renaming tests.
- The builder copies only listed pairs into a clean `dist/preview/`. Missing images, wrong dimensions
  and identical stock and theme captures fail the build. The browser check exercises the site
  under a project subpath without contacting GitHub.

## Deployment

Choose GitHub Actions as the Pages source and restrict the `github-pages` environment to `main`.
Pull requests build and check the gallery. Only a successful push to `main` in the upstream repository
can deploy it, once all visual, build, preview and compatibility jobs have passed. The deployment
checks that its commit is still current. Release tags skip the gallery. No branch stores generated images.
