import type { CSSProperties } from 'react';

/** A photo's frame (row 11): the point (0..1) kept at the centre of every crop, and a zoom 1..3. Display data only, never a crop. */
export type Focus = { x: number; y: number; zoom: number };

const within = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

/** The API's `focus` field, or null for anything that is not a whole, in-range frame (an older backend sends nothing). */
export function focusOf(v: unknown): Focus | null {
  const f = v as Partial<Focus> | null | undefined;
  return f && within(f.x, 0, 1) && within(f.y, 0, 1) && within(f.zoom, 1, 3) ? { x: f.x, y: f.y, zoom: f.zoom } : null;
}

/**
 * The style for an <img> inside an `overflow: hidden` box: cover, the focal point as object-position, and a scale around
 * that same point. No focus = no style at all, so an unframed photo renders exactly as before.
 */
export function frameStyle(focus: Focus | null | undefined): CSSProperties | undefined {
  if (!focus) return undefined;
  const at = `${focus.x * 100}% ${focus.y * 100}%`;
  return { objectFit: 'cover', objectPosition: at, ...(focus.zoom > 1 ? { transform: `scale(${focus.zoom})`, transformOrigin: at } : {}) };
}
