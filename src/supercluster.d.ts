// supercluster ships no types; only what map-cluster.ts uses.
declare module 'supercluster' {
  type Feature<P> = { type: 'Feature'; properties: P; geometry: { type: 'Point'; coordinates: [number, number] } };
  export default class Supercluster<P extends object = object> {
    constructor(options?: { radius?: number; maxZoom?: number; extent?: number });
    load(points: Feature<P>[]): this;
    getClusters(bbox: [number, number, number, number], zoom: number): { geometry: { coordinates: number[] }; properties: object }[];
    getClusterExpansionZoom(clusterId: number): number;
  }
}
