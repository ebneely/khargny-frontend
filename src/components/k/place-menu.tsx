'use client';
// A place's services menu (GET /v1/places/:slug/menu, rows 1 and 12): the first five items as a preview on the
// page, every item in the place's own sheet — the same rules the app's PlaceMenuSection draws by. Nothing while it
// loads or fails, and no empty state: a place without a menu looks exactly as it did.
import { usePlaceMenu } from '@/lib/api/hooks/use-places';
import { menuPreviewSections, menuPrice } from '@5argny/core/rules/menu';
import { fill } from '@5argny/core/copy';
import type { PlaceMenuItem, PlaceMenu, PlaceMenuSection } from '@/lib/api/types';
import { PosterVideo } from '@/components/media/PosterVideo';
import { frameStyle } from '@/lib/photo-frame';
import { L } from './icons';
import { Group } from './bits';
import { useReveal } from './states';
import { useK } from './KProvider';
import type { KPlace } from './data';

/** One item: a 56 px square (its photo, or a tag when it has none), the name with the price under it, dimmed with
 *  a line when it is unavailable; a video item also carries its poster, and the file loads only when tapped. */
function MenuRow({ item }: { item: PlaceMenuItem }) {
  const { c, lang } = useK();
  const name = (lang === 'en' && item.nameEn) || item.nameAr;
  return (
    <div className={`row menu-row${item.available ? '' : ' off'}`}>
      {item.image?.small ? (item.image.focus
        // row 11: a framed photo sits in the same 56 px box, which clips its zoom
        // eslint-disable-next-line @next/next/no-img-element
        ? <span className="menu-img" style={{ overflow: 'hidden' }}><img src={item.image.small} alt="" width={56} height={56} loading="lazy" decoding="async" style={frameStyle(item.image.focus)} /></span>
        /* eslint-disable-next-line @next/next/no-img-element -- menu photos come from the storage CDN at their own size */
        : <img src={item.image.small} alt="" width={56} height={56} loading="lazy" decoding="async" />
      ) : <span className="menu-img"><L n="tag" /></span>}
      <span className="grow">
        <b className="menu-name">{name}</b>
        <span className="menu-price">{menuPrice(item.price, lang)}</span>
        {!item.available ? <span className="menu-off">{c.menu.unavailable}</span> : null}
      </span>
      {item.video ? <PosterVideo video={item.video} small className="pm-video" style={{ width: 56, aspectRatio: '1 / 1', borderRadius: 10 }} label={fill(c.place.playVideo, { n: name })} closeLabel={c.common.close} /> : null}
    </div>
  );
}

/** The sections in the order the menu carries them, each with its heading and items; the preview passes its own
 *  cut, the sheet passes the whole menu. */
function MenuBody({ sections }: { sections: PlaceMenuSection[] }) {
  const { c, lang } = useK();
  return <>{sections.map((s, i) => {
    const name = (lang === 'en' && s.nameEn) || s.nameAr;
    return <div key={s.id ?? `other-${i}`}>
      <h3 className="menu-head" style={i === 0 ? { marginTop: 0 } : undefined}>{name ?? c.menu.other}</h3>
      {s.items.map((item) => <MenuRow key={item.id} item={item} />)}
    </div>;
  })}</>;
}

/** Every section and item, in the place's own sheet (See all services). */
function FullMenu({ menu }: { menu: PlaceMenu }) {
  return <MenuBody sections={menu.sections} />;
}

/** The place's services on its page: the first five items, then See all services in the place's own sheet. */
export function PlaceMenu({ p }: { p: KPlace }) {
  const { c, openSheet } = useK();
  const m = c.menu;
  const q = usePlaceMenu(p.slug, p.hasMenu);
  const reveal = useReveal(q.isPending);
  const menu = q.data ?? null;
  if (!p.hasMenu || !menu || !menu.sections.length) return null;
  const preview = menuPreviewSections(menu.sections);
  const shown = preview.reduce((n, s) => n + s.items.length, 0);
  const total = menu.sections.reduce((n, s) => n + s.items.length, 0);
  return <div id="full-menu" className={reveal}><Group title={m.title}>
    <MenuBody sections={preview} />
    {total > shown ? <div style={{ marginTop: 10 }}><button className="row press" data-act="menu-all" style={{ width: '100%', textAlign: 'start' }} onClick={() => openSheet(m.title, <FullMenu menu={menu} />)}><span className="grow">{m.full}</span><L n="chevron-right" /></button></div> : null}
  </Group></div>;
}
