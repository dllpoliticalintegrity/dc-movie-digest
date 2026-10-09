import { describe, it, expect } from 'vitest'
import { pointInRing, pointInGeometry, clusterAt, type ClusterCollection } from './geo'
import clustersJson from '@/data/dc-neighborhood-clusters.json'
import { theaterBySlug } from './theaters'

const clusters = clustersJson as unknown as ClusterCollection
const square = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]
const hole = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]

describe('geo', () => {
  it('tests points against rings, polygons with holes, and multipolygons', () => {
    expect(pointInRing(5, 5, square)).toBe(true)
    expect(pointInRing(11, 5, square)).toBe(false)
    expect(pointInGeometry(5, 5, { type: 'Polygon', coordinates: [square, hole] })).toBe(false)
    expect(pointInGeometry(2, 2, { type: 'Polygon', coordinates: [square, hole] })).toBe(true)
    expect(pointInGeometry(25, 25, { type: 'MultiPolygon', coordinates: [[square], [square.map(([x, y]) => [x + 20, y + 20])]] })).toBe(true)
  })

  it('bundles all 46 DC neighborhood clusters', () => {
    expect(clusters.features).toHaveLength(46)
    expect(clusters.features.every(f => f.properties.NAME.startsWith('Cluster '))).toBe(true)
  })

  it('places theaters in the right cluster, and none outside the District', () => {
    const at = (slug: string) => {
      const t = theaterBySlug(slug)!
      return clusterAt(t.lat!, t.lng!, clusters)?.properties.NBH_NAMES ?? null
    }
    expect(at('suns-cinema')).toContain('Mt. Pleasant')
    expect(at('avalon')).toContain('Chevy Chase')
    expect(at('miracle-theatre')).toContain('Capitol Hill')
    expect(at('atlantic-plumbing')).toMatch(/Shaw/)
    expect(at('freer')).toContain('National Mall')
    expect(at('afi-silver')).toBeNull()
    expect(at('alamo-crystal-city')).toBeNull()
  })
})
