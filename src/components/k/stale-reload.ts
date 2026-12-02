// A tab left open across a deploy reloads into the new build on its next real page change. A sheet that comes up over
// a page (a place, a trip, a host: history.state.kSheet, or a sheet path) is not a page change: reloading there would
// throw the open sheet and the page under it away.
export function reloadOnNavigate(o: { stale: boolean; previous: string; pathname: string; sheet: boolean }): boolean {
  return o.stale && !o.sheet && o.previous !== o.pathname;
}
