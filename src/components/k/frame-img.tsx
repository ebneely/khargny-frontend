/* eslint-disable @next/next/no-img-element -- photos come from the storage CDN in their sizes, like every k thumbnail */
import type { ImgHTMLAttributes } from 'react';
import { frameStyle, type Focus } from '@/lib/photo-frame';

/**
 * A thumbnail with its frame (row 11). No frame: exactly the <img> it always was. With a frame, a .frame-clip span of
 * the same size and radius (web.css) clips the zoom, since these rows' images have no clipping box of their own.
 */
export function FrameImg({ f, ...img }: ImgHTMLAttributes<HTMLImageElement> & { f?: Focus | null }) {
  if (!f) return <img {...img} />;
  return <span className="frame-clip"><img {...img} style={{ ...img.style, ...frameStyle(f) }} /></span>;
}
