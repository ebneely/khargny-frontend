// b47 #7: which words a refused "Message the host" gets (same keys as the app's trip-errors.ts). The caller keeps PHONE_NOT_VERIFIED for itself.
export type ChatErrorKey = 'ownTrip' | 'tripClosed' | 'offline' | 'openFailed';

export function chatErrorKey(code?: string): ChatErrorKey {
  return code === 'CHAT_OWN_TRIP' ? 'ownTrip' : code === 'TRIP_NOT_FOUND' ? 'tripClosed' : code === 'NETWORK' ? 'offline' : 'openFailed';
}

/**
 * b47 #9: the trip's map choices. Google opens the host's own link, Apple Maps the destination text.
 * Apple's link is null when the trip has no destination text.
 */
export function tripMapsLinks(t: { destination?: string | null; destinationMapsUrl?: string | null; destinationLat?: number | null; destinationLng?: number | null }) {
  const dest = encodeURIComponent((t.destination ?? '').trim());
  // b47 #10: a picked destination has an exact pin: both maps open there
  if (t.destinationLat != null && t.destinationLng != null) {
    const at = `${t.destinationLat},${t.destinationLng}`;
    return { google: `https://www.google.com/maps/search/?api=1&query=${at}`, apple: `https://maps.apple.com/?ll=${at}&q=${dest || at}` };
  }
  return { google: t.destinationMapsUrl || null, apple: dest ? `https://maps.apple.com/?daddr=${dest}` : null };
}
