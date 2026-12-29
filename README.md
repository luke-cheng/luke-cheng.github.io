# Luke-Cheng.github.io

A static-first personal portfolio powered by Chrome's on-device AI.

## Current app

This site uses Next.js App Router with static export. `npm run build` writes the deployable site to `out/`.
Routes live in `app/`; shared UI, browser hooks, and build-time blog data are organized under `app/_components/`, `app/_hooks/`, and `app/_lib/`.

- `/` — portfolio overview
- `/work/` — work experience
- `/interests/` — interests and activities
- `/about/` — background and personal interests
- `/chat/` — portfolio AI conversation
- `/thoughts/` — blog index, newest first
- `/thoughts/[slug]/` — an article draft rendered as static HTML, elaborated in the visitor's browser when Chrome's on-device AI is available

Blog routes and their draft HTML are generated at build time from `blogs/` in [`luke-cheng/luke-cheng`](https://github.com/luke-cheng/luke-cheng). That repository is also the source of `LukeCheng.md`. The Pages workflow checks it out to the ignored `content-source/` directory, uses it to generate the static pages, and publishes one copy as `/portfolio.md` for the browser's on-device AI. The site can be hosted as static files; it does not require a running Next.js server.

Blog posts use Markdown with optional `name` and `description` front matter.

- Build time: GitHub Actions checks every post and uses [`actions/ai-inference`](https://github.com/actions/ai-inference) to generate missing `name` or `description` metadata. Generated metadata is validated, passed to Next.js during static generation, and not published.
- Resolution order: front matter, then generated metadata, then the Markdown filename for the title. `description` may be omitted.
- Runtime: Chrome's Prompt API receives only the Markdown body after front matter is removed. It rewrites and elaborates the draft to Markdown in the visitor's browser. The page then renders that Markdown as sanitized HTML and adds the resolved title as the article heading.
- Cross-repository dates: `createdDate` and `updatedDate` are derived from the content repository's Git history. If Git history is unavailable, `createdDate` falls back to front matter `date`, and `updatedDate` falls back to `createdDate`.

Add a `COPILOT_GITHUB_TOKEN` Actions secret to enable build-time title and description inference. The workflow only installs and invokes the Copilot CLI when inference is needed.

## Publishing content

Updating `LukeCheng.md` or a Markdown file under `blogs/` in the content repository sends a `content-updated` repository-dispatch event here. The Pages workflow then downloads those files before it builds the static site. The content repository needs a `PAGES_REPOSITORY_DISPATCH_TOKEN` Actions secret containing a fine-grained personal access token that can dispatch to `luke-cheng/luke-cheng.github.io`.

For local builds, clone the content repository into `content-source/`, or point `CONTENT_DIR` at an existing checkout:

```sh
git clone https://github.com/luke-cheng/luke-cheng.git content-source
CONTENT_DIR=content-source npm run build
```

## Development

```sh
npm install
npm run dev
npm run build
npm test
npx playwright test
```
