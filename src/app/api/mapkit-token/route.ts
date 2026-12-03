import { allowedOrigin, signMapkitToken } from './token';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/** The map's short-lived token (30 min). The browser asks again when MapKit needs a new one. */
export function GET(req: Request): Response {
  // a same-origin GET carries no Origin header in some browsers; the Referer's origin says the same thing
  let origin = req.headers.get('origin');
  if (!origin) { try { origin = new URL(req.headers.get('referer') ?? '').origin; } catch { origin = null; } }
  if (!origin || !allowedOrigin(origin)) return reply({ error: 'FORBIDDEN_ORIGIN' }, 403);
  const { MAPKIT_KEY_ID: keyId, APPLE_TEAM_ID: teamId, MAPKIT_PRIVATE_KEY: privateKey } = process.env;
  if (!keyId || !teamId || !privateKey) return reply({ error: 'MAPKIT_UNCONFIGURED' }, 503);
  try {
    return reply({ token: signMapkitToken({ keyId, teamId, privateKey, origin }) });
  } catch {
    return reply({ error: 'MAPKIT_UNCONFIGURED' }, 503); // a key that does not parse is a setup fault, not a crash
  }
}
