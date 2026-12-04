# Napkin (khargny-frontend)

## Build and run
- 2026-12-04: in a worktree whose `node_modules` is a junction to another worktree, `npm run build` (Turbopack) panics: "Symlink node_modules is invalid, it points out of the filesystem root". Do instead: `npx next build --webpack`. It compiles and generates every page, then fails only at the standalone copy (EPERM symlink); `.next` is still usable with `next start`.

## Local browser checks
- 2026-12-04: WebKit (iPhone profile) against local `next start` loads no CSS or JS: the production CSP `upgrade-insecure-requests` plus HSTS push `http://localhost` to https. Do instead: in Playwright, serve document responses without `content-security-policy` and `strict-transport-security`, and visit redirecting URLs (e.g. `/en/`, `/map/`) last or not at all; a followed redirect skips the route handler and its HSTS sticks for the rest of the context.
- 2026-12-04: a local build with no `.env` talks to the production API directly, and its CORS refuses localhost, so client-side lists show "We couldn't reach 5argny". Do instead: proxy backend GETs in the Playwright route (`route.fetch` + fulfill with CORS headers) and abort every non-GET.

- 2026-12-04: a fake signed-in token in a Playwright proof is wiped by the app as soon as any proxied read answers 401 (usePhoneMe's GET /v1/me, useMe's GET /v1/tourism/customer/me), so taps fall back to the sign-in sheet. Do instead: mock both `/v1/me` and `/v1/tourism/customer/me` (and `/v1/tourism/me/options`) whenever the proof seeds `khg.trips.token`. Also: the unprefixed `/explorer/...` is English; `/en/...` answers 308 and the route handler can't fulfil a redirect.

## Code
- 2026-12-04: a constant exported from a `'use client'` file arrives in a server component as a client reference (truthy), not its value. Do instead: put flags a server route reads in a plain module (e.g. `src/components/k/map-on.ts`).
