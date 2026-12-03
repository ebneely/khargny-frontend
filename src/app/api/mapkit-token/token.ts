import { sign } from 'node:crypto';

export const TOKEN_TTL_S = 30 * 60;

/** Only our own sites may ask for a token: the token itself is bound to that origin (Apple checks the `origin` claim). */
export const allowedOrigin = (o: string) => o === 'https://5argny.com' || o === 'https://www.5argny.com' || /^http:\/\/localhost:\d+$/.test(o);

const b64 = (v: Buffer | object) => (Buffer.isBuffer(v) ? v : Buffer.from(JSON.stringify(v))).toString('base64url');

/** A MapKit JS token: ES256 over header.claims, the signature as raw r||s (JWS), not DER. */
export function signMapkitToken(o: { keyId: string; teamId: string; privateKey: string; origin: string; now?: number }): string {
  const iat = Math.floor((o.now ?? Date.now()) / 1000);
  const data = `${b64({ alg: 'ES256', kid: o.keyId, typ: 'JWT' })}.${b64({ iss: o.teamId, iat, exp: iat + TOKEN_TTL_S, origin: o.origin })}`;
  // the key is one env line: `\n` written out is accepted
  const key = o.privateKey.replace(/\n/g, '\n');
  return `${data}.${b64(sign('sha256', Buffer.from(data), { key, dsaEncoding: 'ieee-p1363' }))}`;
}
