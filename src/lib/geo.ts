/** Minimal GeoJSON geometry helpers for the map: which DC neighborhood cluster a theater sits in. */

export type Position = [number, number] | number[]   // [lng, lat]
type Ring = Position[]
export type PolygonGeometry =
  | { type: 'Polygon'; coordinates: Ring[] }
  | { type: 'MultiPolygon'; coordinates: Ring[][] }

export type ClusterProperties = { NAME: string; NBH_NAMES: string; TYPE: string }
export type ClusterFeature = { type: 'Feature'; properties: ClusterProperties; geometry: PolygonGeometry }
export type ClusterCollection = { type: 'FeatureCollection'; attribution?: string; features: ClusterFeature[] }

/** Ray casting: is [lng, lat] inside the closed ring? */
export function pointInRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Inside the outer ring and outside every hole. */
function pointInPolygon(lng: number, lat: number, rings: Ring[]): boolean {
  if (rings.length === 0 || !pointInRing(lng, lat, rings[0])) return false
  return !rings.slice(1).some(hole => pointInRing(lng, lat, hole))
}

export function pointInGeometry(lng: number, lat: number, geom: PolygonGeometry): boolean {
  if (geom.type === 'Polygon') return pointInPolygon(lng, lat, geom.coordinates)
  return geom.coordinates.some(poly => pointInPolygon(lng, lat, poly))
}

/** The cluster containing the point, or null outside the District. */
export function clusterAt(lat: number, lng: number, clusters: ClusterCollection): ClusterFeature | null {
  return clusters.features.find(f => pointInGeometry(lng, lat, f.geometry)) ?? null
}

/** "Shaw, Logan Circle" — the neighborhoods a cluster covers, which mean more to people than "Cluster 7". */
export function clusterLabel(props: ClusterProperties): string {
  return props.NBH_NAMES
}
