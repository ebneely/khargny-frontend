# Napkin (khargny-frontend)

## Build and run
- 2026-12-04: in a worktree whose `node_modules` is a junction to another worktree, `npm run build` (Turbopack) panics: "Symlink node_modules is invalid, it points out of the filesystem root". Do instead: `npx next build --webpack`. It compiles and generates every page, then fails only at the standalone copy (EPERM symlink); `.next` is still usable with `next start`.

## Local browser checks
- 2026-12-04: WebKit (iPhone profile) against local `next start` loads no CSS or JS: the production CSP `upgrade-insecure-requests` plus HSTS push `http://localhost` to https. Do instead: in Playwright, serve document responses without `content-security-policy` and `strict-transport-security`, and visit redirecting URLs (e.g. `/en/`, `/map/`) last or not at all; a followed redirect skips the route handler and its HSTS sticks for the rest of the context.
- 2026-12-04: a local build with no `.env` talks to the production API directly, and its CORS refuses localhost, so client-side lists show "We couldn't reach 5argny". Do instead: proxy backend GETs in the Playwright route (`route.fetch` + fulfill with CORS headers) and abort every non-GET.

## Code
- 2026-12-04: `src/components/k/home.tsx` is stored with mixed line endings; the Edit tool rewrote every line to CRLF (111-line diff for a 3-line change). Do instead: check `git ls-files --eol <file>`; for `i/mixed` files, patch with a string replace from `git show HEAD:<file>` and confirm `git diff --stat` before committing.
- 2026-12-04: place pages are ISR with server-hydrated data, so Playwright route mocks never reach their first render. Do instead: run `next start` with `API_INTERNAL_URL` pointing at a local mock; to change the mock, stop the server, delete `.next/server/app/{en,ar}/explorer/<city>/<slug>.*` and `.next/cache/fetch-cache`, and start again (`x-prerender-revalidate` was unreliable: the unprefixed EN URL answered 404 through the locale rewrite).
- 2026-12-04: a constant exported from a `'use client'` file arrives in a server component as a client reference (truthy), not its value. Do instead: put flags a server route reads in a plain module (e.g. `src/components/k/map-on.ts`).
