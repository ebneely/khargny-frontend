// Row 95: the running server's build stamp (set by next.config at build time). An open tab compares it with the stamp
// its own JavaScript was built with, and loads the new build the next time it can without interrupting anyone.
export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json({ build: process.env.SEO_BUILD_DATE ?? null }, { headers: { 'Cache-Control': 'no-store' } });
}
