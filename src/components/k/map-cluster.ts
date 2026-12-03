// The pins' clustering: supercluster with today's settings (radius 50, no clusters from zoom 13), as one small adapter.
import Supercluster from 'supercluster';
import { clusterRadius, visibleNames, type Bounds } from './map-math';

export type MapPin = { id: string; lat: number; lng: number; name: string };
export type Item = { kind: 'pin'; id: string; lat: number; lng: number; name: string } | { kind: 'cluster'; id: number; lat: number; lng: number; count: number; r: number };

export function makeClusters(pins: readonly MapPin[]) {
  const sc = new Supercluster<{ pin: MapPin }>({ radius: 50, maxZoom: 12, extent: 512 });
  sc.load(pins.map((pin) => ({ type: 'Feature' as const, properties: { pin }, geometry: { type: 'Point' as const, coordinates: [pin.lng, pin.lat] as [number, number] } })));
  return {
    /** What shows in `b` at `zoom`: clusters and single pins (names capped at 150 around the middle). */
    at(b: Bounds, zoom: number): Item[] {
      const out = sc.getClusters([b.west, b.south, b.east, b.north], Math.max(0, Math.floor(zoom)));
      const cl: Item[] = [], pins: Extract<Item, { kind: 'pin' }>[] = [];
      for (const f of out) {
        const [lng, lat] = f.geometry.coordinates as [number, number], p = f.properties as { cluster?: boolean; cluster_id?: number; point_count?: number; pin?: MapPin };
        if (p.cluster) cl.push({ kind: 'cluster', id: p.cluster_id!, lat, lng, count: p.point_count!, r: clusterRadius(p.point_count!) });
        else if (p.pin) pins.push({ kind: 'pin', id: p.pin.id, lat, lng, name: p.pin.name });
      }
      return [...cl, ...visibleNames(pins, { lat: (b.south + b.north) / 2, lng: (b.west + b.east) / 2 })];
    },
    /** The zoom at which a cluster breaks up. */
    expansion: (id: number) => sc.getClusterExpansionZoom(id),
  };
}
