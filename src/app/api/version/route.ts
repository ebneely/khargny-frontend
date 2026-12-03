// Row 29: the website's own build, the pattern the dashboard's /api/version set: the version from package.json and the
// same build stamp /api/build shows (SEO_BUILD_DATE, set by next.config at build time). The dashboard's System probe
// reads this; the Settings page shows the same line to people.
import pkg from '../../../../package.json';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({ version: pkg.version, builtAt: process.env.SEO_BUILD_DATE ?? null }, { headers: { 'Cache-Control': 'no-store' } });
}
