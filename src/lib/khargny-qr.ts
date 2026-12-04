import { encode } from 'uqr';

/** Row 233: the website draws the 5argny QR exactly as the app does (Account.tsx Qr): uqr encode, ECC M, quiet zone 4,
 * one black path on white in a viewBox of one unit per module. stroke:none because web.css gives every svg an icon stroke. */
export const khargnyQrSvg = (id: string) => qrSvg(`5argny:${id}`);

/** Any text as that QR (row 19: the coupon proof). */
export function qrSvg(value: string): string {
  const rows = encode(value, { ecc: 'M', border: 4 }).data;
  let d = '';
  rows.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x} ${y}h1v1h-1z`; }));
  const n = rows.length;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" style="display:block;width:100%;height:100%;stroke:none"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
