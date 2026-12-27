# Portfolio

Source for [www.chrisvouga.dev](https://www.chrisvouga.dev): one short page and a one-page résumé PDF.

The goal is to respect a visitor's time. A recruiter or hiring manager should get who, what and how to reach me in under a minute. Add to it reluctantly.

## Knowledge, selection, presentation

| Layer        | Where                                    | What it holds                                                                                                                                                                                                                                                                                      |
| ------------ | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Knowledge    | `src/knowledge/`                         | Every fact about Chris: identity, jobs and achievements, all projects (including the archive), education, bio, method, case studies, writing drafts, project media and history, service descriptions, and dated measured-evidence snapshots (`measured/`). Nothing is deleted to shorten the page. |
| Market       | `src/market/`, `src/data/market/`        | Target roles (one file each in `src/market/roles/`, with the pitch written for them), cited market research and the measured job-posting landscape.                                                                                                                                                |
| Selection    | [`src/content.ts`](src/content.ts)       | Which facts a visitor sees: the default role's pitch, the shown achievements and projects, the résumé's skills line.                                                                                                                                                                               |
| Presentation | `src/pages/index.astro`, `src/resume.ts` | The page and the one-page résumé PDF. Both render the selection, so they cannot disagree.                                                                                                                                                                                                          |

To change a fact, edit `src/knowledge/`. To change what is shown, edit `src/content.ts`. Inline links in facts use Markdown, `[text](url)`. Source screenshots stay in `assets/`; open questions only Chris can answer are in `CONTENT_QUESTIONS.md`; earlier audit notes are in `docs/`.

## How it works

- **Astro static output**: `/`, one case study at `/case-studies/<slug>/`, `/projects/` (every project in the knowledge base, linked quietly from the homepage, `noindex`), `/404.html` and `/chris-vouga-resume.pdf`. No client-side JavaScript, third-party requests or tracking.
- **Typeface**: `src/assets/fonts/site-sans.woff2` is Mona Sans (SIL Open Font License, included beside it) cut down to the weights, widths and characters used, and renamed because the licence reserves the name for unmodified files. A new character has to be in the file to show in this typeface.
- **Pictures**: `bun run stages` draws the project pictures in `src/assets/work/` from live public pages and the in-app captures in `assets/captures/`. The homelab picture is path-traced from [`assets/homelab-render/scene.py`](assets/homelab-render/scene.py). `bun scripts/card.mjs` redraws the social card and icons. The build needs none of them.
- **Résumé PDF**: rendered by Playwright's Chromium during `astro build`. The build fails if it is more than one page.
- **Hosting**: nginx in a Docker image ([`Dockerfile`](Dockerfile), [`nginx.conf`](nginx.conf)), deployed via [the shared hosting workflow](https://github.com/crvouga-organization/personal/tree/main/packages/infra/tofu/hosting). [The manifest](hosting.json) declares the service and [Deploy](.github/workflows/deploy.yml) calls the workflow. Links to the old site's pages redirect: `/projects/<slug>/` to `/projects/`, everything else (`/a/…`, `/roles/`, …) to `/`.
- **Headers**: [`nginx/security-headers.conf`](nginx/security-headers.conf) plus a Content-Security-Policy that [`scripts/csp.ts`](scripts/csp.ts) generates from the built HTML (hashes of the inline styles; no `'unsafe-inline'`).

The [apex redirect](https://github.com/crvouga-organization/personal/tree/main/packages/infra/tofu/hosting/apex) has its own operator-managed state. Deployment checks that HTTPS preserves the path and query string when redirecting to the website.

## Commands

Use Bun 1.4.4 and Node.js 22 or newer. Run `bun install --frozen-lockfile` and `bunx playwright install --only-shell chromium` before `bun run check`. Docker is required for the separate image test.

| Command                     | What it does                                               |
| --------------------------- | ---------------------------------------------------------- |
| `bun run dev`               | Run the Astro development server on port 4321.             |
| `bun run build`             | Build `dist/`, including the PDF (needs Chromium).         |
| `bun run test`              | Résumé and CSP unit tests.                                 |
| `bun run test:site`         | Checks the built `dist/`.                                  |
| `bun run test:docker`       | Builds and runs the image, then checks routes and headers. |
| `bun run health-check-urls` | Checks every external link in `src/content.ts`.            |
| `bun run screenshots`       | Retakes the screenshots of every public site in `assets/`. |
