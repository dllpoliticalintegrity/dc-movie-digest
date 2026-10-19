import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { TheaterMapProps } from '@/components/map/TheaterMap'

// Leaflet needs a real browser; stand in a stub that exposes the props the page passes.
const seen: { props?: TheaterMapProps } = {}
vi.mock('@/components/map/TheaterMap', () => ({
  TheaterMap: (props: TheaterMapProps) => {
    seen.props = props
    return (
      <div data-testid="map">
        <button onClick={() => props.onSelectCluster('Cluster 2')}>pick cluster 2</button>
        <span data-testid="focus">{props.focusTheater ?? ''}</span>
      </div>
    )
  },
}))

const { MapPage } = await import('./MapPage')

function renderPage() {
  return render(<MemoryRouter><MapPage /></MemoryRouter>)
}

describe('MapPage', () => {
  it('passes every geocoded theater to the map, tagged with its cluster', () => {
    renderPage()
    const theaters = seen.props!.theaters
    const suns = theaters.find(t => t.slug === 'suns-cinema')!
    expect(suns.covered).toBe(true)
    expect(suns.clusterName).toBe('Cluster 2')
    expect(theaters.find(t => t.slug === 'afi-silver')!.cluster).toBeNull()
    expect(theaters.find(t => t.slug === 'angelika-mosaic')!.covered).toBe(true)
    expect(theaters.find(t => t.slug === 'arlington-drafthouse')!.covered).toBe(false)
  })

  it('lists theaters in the District and in Maryland and Virginia', () => {
    renderPage()
    const aside = screen.getByRole('complementary', { name: 'theaters' })
    expect(within(aside).getByText(/In the District/)).toBeInTheDocument()
    expect(within(aside).getByText(/Maryland & Virginia/)).toBeInTheDocument()
    expect(within(aside).getByRole('button', { name: 'show AFI Silver Theatre and Cultural Center on the map' })).toBeInTheDocument()
  })

  it('picking a cluster narrows the list to the theaters inside it', () => {
    renderPage()
    fireEvent.click(screen.getByText('pick cluster 2'))
    const panel = screen.getByTestId('cluster-panel')
    expect(panel).toHaveTextContent('Columbia Heights, Mt. Pleasant')
    expect(within(panel).getByText('Suns Cinema')).toBeInTheDocument()
    expect(within(panel).queryByText('AFI Silver')).toBeNull()
    fireEvent.click(within(panel).getByText('← all theaters'))
    expect(screen.queryByTestId('cluster-panel')).toBeNull()
  })

  it('choosing a theater in the list focuses it on the map', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'show Suns Cinema on the map' }))
    expect(screen.getByTestId('focus')).toHaveTextContent('suns-cinema')
  })
})
