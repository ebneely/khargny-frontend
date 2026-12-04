# W66 (row 19): Account > Coupons on the website

Build: `npx next build --webpack` (pages generated; ends at the known standalone EPERM symlink step), `npx next start -p 3157`.
Browser: Playwright 1.65.1 WebKit, `iPhone 15` profile. Script: `.shots/w66/proof.mjs`, result: `.shots/w66/result.txt`.
Data: signed-in reads (`/v1/tourism/customer/me`, `/v1/me`, `/v1/me/khargny-id`, `/v1/tourism/me/options`) and the coupon routes
(`GET /v1/me/coupons?status=`, `GET /v1/me/coupons/:id`) mocked with the backend's shapes; other backend GETs proxied without the
token; every write blocked (only `POST /v1/analytics/events` was attempted, and aborted). The mock proof rotates every 5 s
(production: 60 s) so the refresh is seen.

Walked for each of en/ar × light/dark (100 checks, 0 failed):
- Account shows the Coupons row under Saved (signed in), `dir` ltr/rtl.
- Active list: 25% + OFF/خصم + "Up to 200 EGP"/"لحد 200 ج.م" (place), 150 EGP / 150 ج.م (trip), 30% any place, 1,500 EGP; valid-until line
  exact ("Valid until Thu 31 Dec, 11:59 PM", Arabic with the time in an LTR isolate so it reads 11:59 PM).
- Tabs read Active/Used/Expired (شغالة/اتستخدمت/خلصت); ticket 112 px high, CSS-mask notches, stub at inline-start.
- Used: 2 dimmed, not tappable. Expired: value struck through. Empty: outline + the empty words.
- Coupon sheet: QR 220 px drawn from `proof.qr`, `C-XXXX-XXXX` code, "Show this to the cashier", "3 uses left".
- Proof refresh: the sheet read a new proof by itself just after `refreshAt`; the code and QR changed.

- `/account/coupons/:id` (the `coupon_received` push address), en and ar, light: answers 200, title Coupons/الكوبونات; signed in it
  shows the coupon (ticket, QR, code, cashier line); a guest gets the sign-in group and no coupon (114 checks in all, 0 failed).

Screenshots: `.shots/w66/<lang>-<theme>-{1-account-row,2-active,3-used,4-expired,5-empty,6-sheet,7-refreshed}.png` (28), plus
`.shots/w66/{en,ar}-light-route.png` and `{en,ar}-light-route-guest.png` (32 in all).
Not covered: the stub tear (needs a real redemption while the sheet is open), desktop layout, the live API.
