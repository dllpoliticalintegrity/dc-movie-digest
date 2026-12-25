import { useCallback, useEffect, useMemo, useRef } from 'react'
import { MapContainer, TileLayer, GeoJSON, CircleMarker, Popup, Tooltip, useMap } from 'react-leaflet'
import type { CircleMarker as LeafletCircleMarker, Layer, PathOptions } from 'leaflet'
import { geoJSON as leafletGeoJSON } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Theater } from '@/lib/theaters'
import type { ClusterCollection, ClusterFeature } from '@/lib/geo'
import { clusterLabel } from '@/lib/geo'
import { TheaterPopup } from './TheaterPopup'

const MARQUEE = '#f2b134'
const MUTED = '#9a927f'
const CREAM = '#f3ecd8'

export type MapTheater = Theater & { lat: number; lng: number; covered: boolean; cluster: string | null; clusterName: string | null }

export interface TheaterMapProps {
  theaters: MapTheater[]
  clusters: ClusterCollection
  selectedCluster: string | null
  onSelectCluster: (name: string | null) => void
  focusTheater: string | null
}

/** Leaflet map: DC neighborhood clusters as outlines, theaters as markers with schedule popups. */
export function TheaterMap({ theaters, clusters, selectedCluster, onSelectCluster, focusTheater }: TheaterMapProps) {
  const markers = useRef<Record<string, LeafletCircleMarker | null>>({})
  const dcBounds = useMemo(() => leafletGeoJSON(clusters as never).getBounds(), [clusters])

  const style = useCallback((f?: { properties?: { NAME?: string } }): PathOptions => {
    const selected = f?.properties?.NAME === selectedCluster
    return {
      color: MARQUEE,
      weight: selected ? 2 : 0.8,
      opacity: selected ? 0.9 : 0.45,
      fillColor: MARQUEE,
      fillOpacity: selected ? 0.14 : 0.02,
    }
  }, [selectedCluster])

  const onEachCluster = useCallback((feature: ClusterFeature, layer: Layer) => {
    layer.bindTooltip(clusterLabel(feature.properties), { sticky: true, className: 'dcmd-tooltip' })
    layer.on('click', () => onSelectCluster(feature.properties.NAME))
  }, [onSelectCluster])

  return (
    <MapContainer
      bounds={dcBounds}
      boundsOptions={{ padding: [12, 12] }}
      scrollWheelZoom
      maxZoom={16}
      className="isolate h-[60vh] min-h-[360px] w-full border border-line max-sm:h-[52vh]"
      attributionControl
    >
      {/* Esri World Dark Gray Canvas: keyless; CARTO's dark tiles now require an API key. */}
      <TileLayer
        url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
        attribution='Basemap &copy; <a href="https://www.esri.com/">Esri</a>, HERE, Garmin, &copy; OpenStreetMap contributors · Neighborhood Clusters: DC Office of Planning'
        maxZoom={16}
      />
      <TileLayer
        url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}"
        maxZoom={16}
        pane="shadowPane"
      />
      <GeoJSON data={clusters as never} style={style as never} onEachFeature={onEachCluster as never} />
      {theaters.map(t => (
        <CircleMarker
          key={t.slug}
          ref={el => { markers.current[t.slug] = el }}
          center={[t.lat, t.lng]}
          radius={t.covered ? 7 : 5}
          pathOptions={{
            color: t.covered ? CREAM : MUTED,
            weight: 1.5,
            fillColor: t.covered ? MARQUEE : MUTED,
            fillOpacity: t.covered ? 0.95 : 0.4,
          }}
        >
          <Tooltip direction="top" offset={[0, -6]} className="dcmd-tooltip">{t.short_name}</Tooltip>
          <Popup className="dcmd-popup" maxWidth={320}>
            <TheaterPopup theater={t} covered={t.covered} cluster={t.cluster} />
          </Popup>
        </CircleMarker>
      ))}
      <FocusTheater theaters={theaters} slug={focusTheater} markers={markers} />
    </MapContainer>
  )
}

/** Fly to a theater picked from the list and open its popup. */
function FocusTheater({ theaters, slug, markers }: {
  theaters: MapTheater[]; slug: string | null; markers: React.RefObject<Record<string, LeafletCircleMarker | null>>
}) {
  const map = useMap()
  useEffect(() => {
    if (!slug) return
    const t = theaters.find(x => x.slug === slug)
    if (!t) return
    map.flyTo([t.lat, t.lng], Math.max(map.getZoom(), 14), { duration: 0.6 })   // the Esri canvas tiles stop at zoom 16
    const marker = markers.current?.[slug]
    const id = window.setTimeout(() => marker?.openPopup(), 650)
    return () => window.clearTimeout(id)
  }, [slug, theaters, map, markers])
  return null
}
