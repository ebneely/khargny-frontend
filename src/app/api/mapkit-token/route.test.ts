import { generateKeyPairSync, verify } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { GET } from './route';

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const ask = (origin?: string, referer?: string) => GET(new Request('https://5argny.com/api/mapkit-token', { headers: { ...(origin ? { origin } : {}), ...(referer ? { referer } : {}) } }));
const part = (t: string, i: number) => JSON.parse(Buffer.from(t.split('.')[i]!, 'base64url').toString());

describe('mapkit token route', () => {
  beforeAll(() => { process.env.MAPKIT_KEY_ID = 'KEY123'; process.env.APPLE_TEAM_ID = 'TEAM456'; process.env.MAPKIT_PRIVATE_KEY = pem.replace(/\n/g, '\n'); });
  afterEach(() => { process.env.MAPKIT_KEY_ID = 'KEY123'; });

  it('signs a token the public key verifies, for 30 minutes, bound to the origin', async () => {
    const res = ask('https://5argny.com');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const { token } = await res.json() as { token: string };
    const [h, c, s] = token.split('.');
    expect(verify('sha256', Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s!, 'base64url'))).toBe(true);
    expect(part(token, 0)).toEqual({ alg: 'ES256', kid: 'KEY123', typ: 'JWT' });
    const claims = part(token, 1);
    expect(claims.iss).toBe('TEAM456');
    expect(claims.origin).toBe('https://5argny.com');
    expect(claims.exp - claims.iat).toBe(1800);
  });
  it('accepts localhost on any port and the Referer when there is no Origin', () => {
    expect(ask('http://localhost:3001').status).toBe(200);
    expect(ask(undefined, 'https://www.5argny.com/map').status).toBe(200);
  });
  it('refuses another origin or none', () => {
    expect(ask('https://evil.example').status).toBe(403);
    expect(ask('http://localhost.evil.example:3000').status).toBe(403);
    expect(ask().status).toBe(403);
  });
  it('answers 503 MAPKIT_UNCONFIGURED when the env is missing', async () => {
    delete process.env.MAPKIT_KEY_ID;
    const res = ask('https://5argny.com');
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'MAPKIT_UNCONFIGURED' });
  });
});
