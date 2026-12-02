/**
 * Which team collections (/c/<slug>) search engines may index. Same rule as the landing pages: at least 5 real places,
 * and here each must have a photo (a collection page is a photo list). Below that the page stays reachable (shared
 * links and the app open it) but is `noindex` and out of the sitemap; a 404 like a thin city would break those links.
 */
export const MIN_COLLECTION_PLACES = 5;

export type CollectionPlace = {
  slug?: string;
  cityId?: string;
  updatedAt?: string;
  coverImage?: string | null;
  gallery?: { images?: { url?: string | null }[] } | null;
};
export type CollectionRaw = { by?: string; places?: CollectionPlace[] };

const hasPhoto = (place: CollectionPlace) => Boolean(place.coverImage || place.gallery?.images?.some((image) => image?.url));

export const collectionPhotoPlaces = (raw: CollectionRaw | null | undefined) =>
  (raw?.places ?? []).filter((place) => place.slug && place.cityId && hasPhoto(place));

export function isIndexableCollection(raw: CollectionRaw | null | undefined): boolean {
  return raw?.by === '5argny' && collectionPhotoPlaces(raw).length >= MIN_COLLECTION_PLACES;
}
