# Napkin (khargny-frontend)

## Build and run
- 2026-12-04: in a worktree whose `node_modules` is a junction to another worktree, `npm run build` (Turbopack) panics: "Symlink node_modules is invalid, it points out of the filesystem root". Do instead: `npx next build --webpack`. It compiles and generates every page, then fails only at the standalone copy (EPERM symlink); `.next` is still usable with `next start`.

## Local browser checks
- 2026-12-04: WebKit (iPhone profile) against local `next start` loads no CSS or JS: the production CSP `upgrade-insecure-requests` plus HSTS push `http://localhost` to https. Do instead: in Playwright, serve document responses without `content-security-policy` and `strict-transport-security`, and visit redirecting URLs (e.g. `/en/`, `/map/`) last or not at all; a followed redirect skips the route handler and its HSTS sticks for the rest of the context.
- 2026-12-04: a local build with no `.env` talks to the production API directly, and its CORS refuses localhost, so client-side lists show "We couldn't reach 5argny". Do instead: proxy backend GETs in the Playwright route (`route.fetch` + fulfill with CORS headers) and abort every non-GET.

- 2026-12-04: a mocked signed-in page lost its token: `usePhoneMe` (GET /v1/me) and proxied reads answer 401 to a fake bearer and the site forgets it; CORS with credentials also refuses `*`. Do instead: mock `/v1/me` too, strip `authorization` on proxied backend GETs, and answer `access-control-allow-origin: http://localhost:<port>`.
- 2026-12-04: `page.reload()` brings the open sheet stack back (the page behind is inert), so clicking a row behind it times out. Do instead: after a reload, click the opener only if the sheet is not already there.

## Code
- 2026-12-04: Arabic lines with an English "11:59 PM" reorder to "PM 11:59" in RTL. Do instead: wrap the time in U+2066..U+2069 (LTR isolate).
- 2026-12-04: a constant exported from a `'use client'` file arrives in a server component as a client reference (truthy), not its value. Do instead: put flags a server route reads in a plain module (e.g. `src/components/k/map-on.ts`).
