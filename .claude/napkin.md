# Napkin (khargny-frontend)

## Build and run
- 2026-12-04: in a worktree whose `node_modules` is a junction to another worktree, `npm run build` (Turbopack) panics: "Symlink node_modules is invalid, it points out of the filesystem root". Do instead: `npx next build --webpack`. It compiles and generates every page, then fails only at the standalone copy (EPERM symlink); `.next` is still usable with `next start`.

## Local browser checks
- 2026-12-04: WebKit (iPhone profile) against local `next start` loads no CSS or JS: the production CSP `upgrade-insecure-requests` plus HSTS push `http://localhost` to https. Do instead: in Playwright, serve document responses without `content-security-policy` and `strict-transport-security`, and visit redirecting URLs (e.g. `/en/`, `/map/`) last or not at all; a followed redirect skips the route handler and its HSTS sticks for the rest of the context.
- 2026-12-04: a local build with no `.env` talks to the production API directly, and its CORS refuses localhost, so client-side lists show "We couldn't reach 5argny". Do instead: proxy backend GETs in the Playwright route (`route.fetch` + fulfill with CORS headers) and abort every non-GET.

## Code
- 2026-12-04: PowerShell `.Replace()` edits on TSX silently did nothing (line-ending mismatch) or mangled text ("`${...}`" expanded, "`f" became a form feed); tsc still passed because an unused import is not an error. Do instead: edit source with the Edit tool only, and grep that each intended line is there before committing.
- 2026-12-04: the brief's proof port (3155) was held by another session's proof. Do instead: check `Get-NetTCPConnection -LocalPort <p>` first and use a free port; never stop someone else's process.
- 2026-12-04: a constant exported from a `'use client'` file arrives in a server component as a client reference (truthy), not its value. Do instead: put flags a server route reads in a plain module (e.g. `src/components/k/map-on.ts`).
