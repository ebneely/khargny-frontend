/** Apple Maps on an iPhone or iPad, the geo: scheme on Android, Google Maps everywhere else. */
export function openMapsHref(p: { lat: number; lng: number }, name: string): string {
  const at = `${p.lat},${p.lng}`;
  if (typeof navigator === 'undefined') return `https://www.google.com/maps/search/?api=1&query=${at}`;
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (iOS) return `https://maps.apple.com/?ll=${at}&q=${encodeURIComponent(name)}`;
  if (/Android/i.test(ua)) return `geo:${at}?q=${at}(${encodeURIComponent(name)})`;
  return `https://www.google.com/maps/search/?api=1&query=${at}`;
}
