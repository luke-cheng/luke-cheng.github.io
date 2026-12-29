# Luke's Personal Website

## Architecture

- Next.js App Router with static export (`output: "export"`); builds produce `out/`.
- Build-time content comes from `content-source/LukeCheng.md` and `content-source/blogs/`.
- GitHub Pages hosts the static site. The content repository is checked out during builds.
- Chrome's on-device Prompt API handles runtime AI only. It is not used by the build.

## Content model

- Portfolio Markdown is the source of factual information.
- Blog front matter supplies optional build-time `name` and `description` metadata.
- GitHub Actions generates missing metadata before `next build`.
- The runtime Prompt API receives the blog Markdown body only, with front matter removed.
- The runtime Prompt API returns Markdown. The app renders it to sanitized HTML.
- The resolved blog title is displayed separately and is not part of the runtime-generated body.

## Content dates

- Blog created and updated dates come from Git history in the checked-out content repository.
- `fetch-depth: 0` is required for accurate cross-repository dates.
- Front matter `date` is a fallback for a missing created date.

## Reliability

- Static routes and original article content must remain usable when on-device AI is unavailable.
- Sanitize every Markdown or AI-generated HTML path before injection.
- Keep build metadata strict and validate AI inference responses.
- Test metadata parsing and resolution; add route-level Playwright coverage for static behavior.

## Framework constraints

- Read the relevant Next.js 16 documentation in `node_modules/next/dist/docs/` before changing framework APIs.
- Browser support is currently Chrome 148+ as declared by `package.json` and the site UI.
