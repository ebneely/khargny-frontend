/**
 * A city with too few places has no landing page (the API refuses it), but its address is real: visitors,
 * old links and place breadcrumbs still arrive there. It hands them to Explore on that city instead of a 404,
 * and keeps what they had chosen: the area (`area` or `region`), the category and the search.
 */
export function thinCityTarget(citySlug: string, prefix: string, search: string): string {
  const from = new URLSearchParams(search);
  const to = new URLSearchParams({ city: citySlug });
  const area = from.get('area') || from.get('region');
  if (area) to.set('area', area);
  // Explore reads `cat` as a category name, slug or id; the city page's `category` is an id.
  if (from.get('category')) to.set('cat', from.get('category')!);
  if (from.get('q')) to.set('q', from.get('q')!);
  return `${prefix}/explorer/?${to}`;
}
