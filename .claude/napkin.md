# Napkin (khargny-frontend)

## Build and run
- 2026-12-04: in a worktree whose `node_modules` is a junction to another worktree, `npm run build` (Turbopack) panics: "Symlink node_modules is invalid, it points out of the filesystem root". Do instead: `npx next build --webpack`. It compiles and generates every page, then fails only at the standalone copy (EPERM symlink); `.next` is still usable with `next start`.

## Local browser checks
- 2026-12-04: WebKit (iPhone profile) against local `next start` loads no CSS or JS: the production CSP `upgrade-insecure-requests` plus HSTS push `http://localhost` to https. Do instead: in Playwright, serve document responses without `content-security-policy` and `strict-transport-security`, and visit redirecting URLs (e.g. `/en/`, `/map/`) last or not at all; a followed redirect skips the route handler and its HSTS sticks for the rest of the context.
- 2026-12-04: the site's toast puts each sentence in its own element, so `innerText` reads "that.Try again" (no space). Do instead: compare toast text with whitespace removed.
- 2026-12-04: a local build with no `.env` talks to the production API directly, and its CORS refuses localhost, so client-side lists show "We couldn't reach 5argny". Do instead: proxy backend GETs in the Playwright route (`route.fetch` + fulfill with CORS headers) and abort every non-GET.

## Code
- 2026-12-04: "8:30 PM" inside Arabic (RTL) text renders as "PM 8:30". Do instead: wrap the Latin time in `<bdi dir="ltr">`, and look at the AR screenshot, not just innerText (which reads it in the right order).
- 2026-12-04: a constant exported from a `'use client'` file arrives in a server component as a client reference (truthy), not its value. Do instead: put flags a server route reads in a plain module (e.g. `src/components/k/map-on.ts`).
