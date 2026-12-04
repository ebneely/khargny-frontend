// Owner 2026-12-04 (W49): the Map is hidden on the web until it is fixed. Flip this ONE constant to bring it back: the
// tab, the /map/ route, Home's "Near you" map and the place page's map card all read it. A plain module (not Shell.tsx,
// which is 'use client'): the server /map/ route must read the real boolean, not a client reference.
export const MAP_ON = false;
