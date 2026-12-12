# RenderQ docs site

The tour, download page and release notes at https://tdoukinitsas.github.io/RenderQ/, built with Nuxt 4. Every page is prerendered to plain HTML.

## Run it

Needs Node 22 or newer.

```bash
npm install
npm run dev        # http://localhost:3000/RenderQ/
npm run generate   # the finished site, in .output/public
```

Pushing a change to `docs-site/` or to the app's `package.json` on `master` publishes the site (`.github/workflows/deploy-docs.yml`).

## Where things are

| To change | Edit |
|-----------|------|
| The feature tour on the home page | `app/data/tour.json` |
| Release notes | `app/data/releases.json` |
| Page titles, descriptions, questions and answers | `app/data/seo.json` |
| The supported applications | `app/data/apps.json` |
| Download buttons and file sizes | `app/composables/useDownloads.ts` |
| Colours, type and layout | `app/assets/styles/main.scss` |

The version number, also in the download links, comes from the app's `package.json`. `scripts/generate-seo.mjs` runs before every build. It writes `sitemap.xml`, `llms.txt` and `llms-full.txt` from the same words as the pages, and stops the build if a picture is missing.

## Add a release

1. Add the release to the top of `releases` in `app/data/releases.json`. Give each big feature a section, and put smaller changes under `more`. An older release can move down to `timeline`, as one line.
2. Add its page to `pages` in `app/data/seo.json`, under the same `slug`.
3. In `app/data/tour.json`, set `isNew` on what the release added and remove it from the rest.
4. Take new screenshots and social cards.

## Screenshots

They are taken by scripts, in the dark theme, with a sample project. From the root of the repository:

```bash
npm run generate:electron
node scripts/screenshots/capture.mjs
node scripts/screenshots/cards.mjs
```

The list of screenshots is at the top of `capture.mjs`. Show one on a page by its name, with `shot` in the JSON files.
