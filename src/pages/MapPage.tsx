import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Page } from '@/components/layout/Page'
import { TheaterMap, type MapTheater } from '@/components/map/TheaterMap'
import { ALL_THEATERS, THEATERS } from '@/lib/theaters'
import { clusterAt, clusterLabel, type ClusterCollection } from '@/lib/geo'
import clustersJson from '@/data/dc-neighborhood-clusters.json'

const clusters = clustersJson as unknown as ClusterCollection
const covered = new Set(THEATERS.map(t => t.slug))

/** Every theater with coordinates, tagged with the DC neighborhood cluster it sits in. */
function mapTheaters(): MapTheater[] {
  return ALL_THEATERS
    .filter((t): t is typeof t & { lat: number; lng: number } => typeof t.lat === 'number' && typeof t.lng === 'number')
    .map(t => {
      const c = clusterAt(t.lat, t.lng, clusters)
      return { ...t, covered: covered.has(t.slug), cluster: c ? clusterLabel(c.properties) : null, clusterName: c?.properties.NAME ?? null }
    })
    .sort((a, b) => Number(b.covered) - Number(a.covered) || a.short_name.localeCompare(b.short_name))
}

const theaters = mapTheaters()

/** Explore theaters on a map of DC's neighborhood clusters. */
export function MapPage() {
  const [selectedCluster, setSelectedCluster] = useState<string | null>(null)
  const [focus, setFocus] = useState<string | null>(null)

  const selected = clusters.features.find(f => f.properties.NAME === selectedCluster) ?? null
  const inDC = theaters.filter(t => t.cluster !== null)
  const outside = theaters.filter(t => t.cluster === null)
  const listed = selected ? theaters.filter(t => t.clusterName === selectedCluster) : null

  return (
    <Page wide>
      <h1 className="font-serif text-3xl font-bold text-cream">Map</h1>
      <p className="font-serif text-base mt-2 text-cream/90">
        Every theater we cover, on DC's neighborhood clusters. Click a theater for what's on next, or a cluster to see the theaters in it.
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_18rem]">
        <TheaterMap
          theaters={theaters}
          clusters={clusters}
          selectedCluster={selectedCluster}
          onSelectCluster={setSelectedCluster}
          focusTheater={focus}
        />

        <aside className="font-mono text-xs" aria-label="theaters">
          {selected ? (
            <div data-testid="cluster-panel">
              <div className="text-[10px] uppercase tracking-widest text-muted">{selected.properties.NAME}</div>
              <h2 className="font-serif text-lg text-cream leading-tight mt-0.5">{clusterLabel(selected.properties)}</h2>
              <button onClick={() => setSelectedCluster(null)} className="underline text-muted hover:text-marquee mt-1">← all theaters</button>
              {listed && listed.length > 0 ? (
                <TheaterList theaters={listed} onFocus={setFocus} />
              ) : (
                <p className="text-muted mt-3">No theaters we cover in this cluster.</p>
              )}
            </div>
          ) : (
            <>
              <h2 className="text-[10px] uppercase tracking-widest text-marquee border-b border-line pb-1">In the District · {inDC.length}</h2>
              <TheaterList theaters={inDC} onFocus={setFocus} showCluster />
              <h2 className="text-[10px] uppercase tracking-widest text-marquee border-b border-line pb-1 mt-5">Maryland &amp; Virginia · {outside.length}</h2>
              <TheaterList theaters={outside} onFocus={setFocus} />
            </>
          )}
        </aside>
      </div>
    </Page>
  )
}

function TheaterList({ theaters, onFocus, showCluster = false }: { theaters: MapTheater[]; onFocus: (slug: string) => void; showCluster?: boolean }) {
  return (
    <ul className="mt-2 space-y-2">
      {theaters.map(t => (
        <li key={t.slug} className={t.covered ? '' : 'opacity-60'}>
          <button onClick={() => onFocus(t.slug)} className="text-left text-cream hover:text-marquee" aria-label={`show ${t.name} on the map`}>
            {t.short_name}
          </button>
          <div className="text-[10px] text-muted">
            {showCluster && t.cluster ? t.cluster.split(',')[0] : t.neighborhood}
            {t.covered
              ? <> · <Link to={`/theaters/${t.slug}`} className="underline hover:text-marquee">schedule</Link></>
              : ' · no listings yet'}
          </div>
        </li>
      ))}
    </ul>
  )
}
