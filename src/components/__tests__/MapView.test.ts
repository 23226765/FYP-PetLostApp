import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import L from 'leaflet'
import type { Sighting } from '../../types/pet'
import type { HotspotCell } from '../../types/analytics'
import MapView from '../MapView.vue'

const leafletState = vi.hoisted(() => ({
  tileHandlers: {} as Record<string, (event: any) => void>,
  tileOff: vi.fn(),
  pins: [] as Array<{ position: [number, number]; popup: HTMLElement; handlers: Record<string, () => void> }>,
  trajectoryMarkers: [] as Array<{
    position: [number, number]
    handlers: Record<string, () => void>
    openPopup: ReturnType<typeof vi.fn>
  }>,
  clusterLayers: [] as any[],
  clusterOptions: null as any,
  clearLayers: vi.fn(),
  zoomToShowLayer: vi.fn(),
  fitBounds: vi.fn(),
  setView: vi.fn(),
  heatPoints: [] as Array<[number, number, number]>,
  heatOptions: null as Record<string, unknown> | null,
}))

const geolocationMocks = vi.hoisted(() => ({
  getCurrentLocation: vi.fn(),
  isLocationPermissionDenied: vi.fn(() => false),
}))
vi.mock('leaflet.markercluster', () => ({}))
vi.mock('../../services/geolocation', () => geolocationMocks)
vi.mock('leaflet', () => {
  const mapInstance: any = {
    setView: leafletState.setView,
    fitBounds: leafletState.fitBounds,
    panTo: vi.fn(),
    getZoom: vi.fn(() => 13),
    getCenter: vi.fn(() => ({ lat: 22.3, lng: 114.1 })),
    getBounds: vi.fn(() => ({ getWest: () => 113.8, getSouth: () => 22.1, getEast: () => 114.6, getNorth: () => 22.7 })),
    on: vi.fn(),
    invalidateSize: vi.fn(),
    remove: vi.fn(),
    hasLayer: vi.fn(() => true),
    removeLayer: vi.fn(),
  }
  const makeLayerGroup = () => {
    const instance: any = {
      addTo: vi.fn(() => instance),
      addLayer: vi.fn(),
      clearLayers: vi.fn(),
    }
    return instance
  }
  return {
    default: {
      map: vi.fn(() => mapInstance),
      tileLayer: vi.fn(() => {
        const layer: any = { addTo: vi.fn(() => layer), off: leafletState.tileOff, on: vi.fn((event: string, handler: (event: any) => void) => { leafletState.tileHandlers[event] = handler; return layer }) }
        return layer
      }),
      layerGroup: vi.fn(makeLayerGroup),
      markerClusterGroup: vi.fn((options: any) => {
        leafletState.clusterOptions = options
        const instance: any = {
          addTo: vi.fn(() => instance),
          addLayer: vi.fn((marker: any) => {
            leafletState.clusterLayers.push(marker)
            return instance
          }),
          clearLayers: vi.fn(() => {
            leafletState.clusterLayers = []
            leafletState.clearLayers()
          }),
          zoomToShowLayer: vi.fn((marker: any, callback: () => void) => {
            leafletState.zoomToShowLayer(marker)
            callback()
          }),
        }
        return instance
      }),
      marker: vi.fn((position: [number, number], options: any) => {
        const handlers: Record<string, () => void> = {}
        const popup = document.createElement('div')
        leafletState.pins.push({ position, popup, handlers })
        const openPopup = vi.fn()
        const instance: any = {
          bindPopup: vi.fn((html: string) => { popup.innerHTML = html; return instance }),
          on: vi.fn((event: string, handler: () => void) => {
            handlers[event] = handler
            return instance
          }),
          addTo: vi.fn((layer: any) => {
            layer.addLayer?.(instance)
            return instance
          }),
          getPopup: vi.fn(() => ({ getElement: () => popup })),
          getElement: vi.fn(() => null),
          getLatLng: vi.fn(() => ({ lat: position[0], lng: position[1] })),
          openPopup,
          remove: vi.fn(),
        }
        if (String(options?.icon?.html || '').includes('pawradar-trajectory-marker')) {
          leafletState.trajectoryMarkers.push({ position, handlers, openPopup })
        }
        return instance
      }),
      divIcon: vi.fn((options: any) => options),
      polyline: vi.fn(() => ({ addTo: vi.fn() })),
      heatLayer: vi.fn((points: Array<[number, number, number]>, options: Record<string, unknown>) => {
        leafletState.heatPoints = points
        leafletState.heatOptions = options
        const instance = { addTo: vi.fn(() => instance), remove: vi.fn() }
        return instance
      }),
      circle: vi.fn(() => ({
        addTo: vi.fn(),
        setRadius: vi.fn(),
        setLatLng: vi.fn(),
      })),
      latLngBounds: vi.fn(() => ({ pad: vi.fn(() => ({})) })),
    },
  }
})

describe('dedicated Map Leaflet lifecycle', () => {
  beforeEach(() => { vi.clearAllMocks(); leafletState.pins = [] })
  afterEach(() => vi.unstubAllGlobals())
  const props = { pets: [], discoveryPets: [], center: { lat: 22.36, lng: 114.16 }, initialZoom: 10, clusterPets: true, fillHeight: true, showUserLocation: false, showRadius: false }
  const instance = () => vi.mocked(L.map).mock.results.at(-1)!.value

  it('fits the supported overview, emits its initial camera and uses discovery clusters without GPS or radius', async () => {
    const { getCurrentLocation } = await import('../../services/geolocation')
    const bounds = { west: 113.82, south: 22.15, east: 114.5, north: 22.57 }
    const wrapper = mount(MapView, { props: { ...props, initialBounds: bounds } })
    try {
      await flushPromises()
      expect(L.map).toHaveBeenCalledTimes(1)
      expect(L.map).toHaveBeenCalledWith(expect.any(HTMLElement), expect.objectContaining({ center: [22.36, 114.16], zoom: 10 }))
      expect(instance().fitBounds).toHaveBeenCalledWith([[22.15, 113.82], [22.57, 114.5]], { padding: [12, 12], animate: false })
      expect(vi.mocked(L.markerClusterGroup).mock.calls[0][0]).toEqual(expect.objectContaining({ maxClusterRadius: 42, showCoverageOnHover: false }))
      expect(L.circle).not.toHaveBeenCalled()
      expect(getCurrentLocation).not.toHaveBeenCalled()
      expect(wrapper.emitted('view-change')?.[0][0]).toEqual(expect.objectContaining({ initial: true, zoom: 13 }))
      expect(wrapper.get('.map-wrap').classes()).toContain('full-height')
    } finally { wrapper.unmount() }
  })

  it('coalesces container resize invalidation and removes map, tile handlers, observer and queued frame', async () => {
    const frames = new Map<number, FrameRequestCallback>()
    let frameId = 0, observerCallback!: ResizeObserverCallback
    const disconnect = vi.fn(), observe = vi.fn()
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => { frames.set(++frameId, callback); return frameId }))
    vi.stubGlobal('cancelAnimationFrame', vi.fn((id: number) => frames.delete(id)))
    vi.stubGlobal('ResizeObserver', class { constructor(callback: ResizeObserverCallback) { observerCallback = callback } observe = observe; disconnect = disconnect })
    const wrapper = mount(MapView, { props })
    await flushPromises()
    const map = instance()
    expect(observe).toHaveBeenCalledWith(wrapper.get('.leaflet-map').element)
    observerCallback([], {} as ResizeObserver); observerCallback([], {} as ResizeObserver)
    expect(frames.size).toBe(1)
    const [id, callback] = [...frames][0]; frames.delete(id); callback(0)
    expect(map.invalidateSize).toHaveBeenCalledTimes(1)
    observerCallback([], {} as ResizeObserver)
    const afterResize = [...frames.values()][0]
    wrapper.unmount()
    expect(map.remove).toHaveBeenCalledTimes(1)
    expect(leafletState.tileOff).toHaveBeenCalledTimes(1)
    expect(disconnect).toHaveBeenCalledTimes(1)
    expect(frames.size).toBe(0)
    afterResize(0)
    expect(map.invalidateSize).toHaveBeenCalledTimes(1)
  })

  it('does not create an orphan map when navigation unmounts before async initialization settles', async () => {
    const wrapper = mount(MapView, { props })
    wrapper.unmount(); await flushPromises()
    expect(L.map).not.toHaveBeenCalled()
  })

  it('emits committed pan/zoom bounds and recreates only once after a detail round trip', async () => {
    const onViewChange = vi.fn()
    const wrapper = mount(MapView, { props: { ...props, onViewChange } })
    await flushPromises()
    const map = instance()
    const move = vi.mocked(map.on).mock.calls.find((call: unknown[]) => call[0] === 'moveend')?.[1] as () => void
    expect(move).toBeTypeOf('function')
    move()
    expect(wrapper.emitted('view-change')?.at(-1)?.[0]).toEqual(expect.objectContaining({ initial: false, lat: 22.3, lng: 114.1 }))
    wrapper.unmount()
    const restored = mount(MapView, { props: { ...props, center: { lat: 22.4, lng: 114.2 }, initialZoom: 15 } })
    await flushPromises()
    expect(L.map).toHaveBeenCalledTimes(2)
    expect(L.map).toHaveBeenLastCalledWith(expect.any(HTMLElement), expect.objectContaining({ center: [22.4, 114.2], zoom: 15 }))
    restored.unmount()
    move()
    expect(onViewChange).toHaveBeenCalledTimes(2)
  })
})

function report(id: string, coordinates: [number, number], sightedAt: string): Sighting {
  return {
    id,
    petId: 'maple-id',
    coordinates,
    locationPrecision: 'exact',
    locationName: id,
    sightedAt,
    createdAt: sightedAt,
    canEdit: false,
  }
}

function mountMap(sightings: Sighting[], focusedSightingId?: string) {
  return mount(MapView, {
    props: {
      pets: [],
      sightings,
      focusedSightingId,
      center: { lat: 22.3, lng: 114.17 },
      radiusKm: 0,
    },
  })
}

describe('MapView sighting trajectory', () => {
  beforeEach(() => {
    leafletState.tileHandlers = {}
    leafletState.tileOff.mockClear()
    leafletState.pins = []
    leafletState.trajectoryMarkers = []
    leafletState.clusterLayers = []
    leafletState.clusterOptions = null
    leafletState.clearLayers.mockClear()
    leafletState.zoomToShowLayer.mockClear()
    leafletState.fitBounds.mockClear()
    leafletState.setView.mockClear()
    leafletState.heatPoints = []
    leafletState.heatOptions = null
  })

  it.each(['en', 'zh-HK', 'zh-CN'] as const)('%s reports tile failures independently and clears only after failed tiles recover/unload', async locale => {
    const { i18n } = await import('../../i18n')
    i18n.global.locale.value = locale
    const wrapper = mount(MapView, { props: { pets: [], center: { lat: 22.3, lng: 114.1 }, showUserLocation: false,
      discoveryPets: [{ id: 'public-tile-test', name: 'Synthetic', species: 'Dog', breed: '', status: 'lost', district: '', photo: '', coordinates: [114.1, 22.3], locationPrecision: 'approximate', locationSource: 'stored_report' }] } })
    await flushPromises()
    expect(wrapper.find('.tile-notice').exists()).toBe(false)
    const first = document.createElement('img'), second = document.createElement('img')
    leafletState.tileHandlers.tileerror({ tile: first }); leafletState.tileHandlers.tileerror({ tile: second })
    await flushPromises()
    expect(wrapper.get('.tile-notice').text()).toBe(i18n.global.t('mapStatus.tilesFailed'))
    expect(leafletState.pins).toHaveLength(1)
    expect(wrapper.text()).not.toContain(i18n.global.t('mapStatus.markersFailed'))
    leafletState.tileHandlers.tileload({ tile: first }); await flushPromises()
    expect(wrapper.find('.tile-notice').exists()).toBe(true)
    leafletState.tileHandlers.tileunload({ tile: second }); await flushPromises()
    expect(wrapper.find('.tile-notice').exists()).toBe(false)
    wrapper.unmount(); expect(leafletState.tileOff).toHaveBeenCalledTimes(1)
    i18n.global.locale.value = 'en'
  })

  it('clusters minimal discovery markers at their supplied public points without distance or user pins', async () => {
    const wrapper = mount(MapView, { props: { pets: [], center: { lat: 22.3, lng: 114.1 }, clusterPets: true, fillHeight: true, showUserLocation: false, showRadius: false,
      discoveryPets: [{ id: 'public-one', name: '<Public pet>', species: 'Dog', breed: '', status: 'lost', district: 'Sha Tin', photo: '', coordinates: [114.1, 22.3], locationPrecision: 'approximate', locationSource: 'stored_report' }] } })
    await flushPromises()
    expect(leafletState.pins).toHaveLength(1)
    const pin = leafletState.pins[0]
    expect(pin.position).toEqual([22.3, 114.1])
    expect(pin.popup.textContent).toContain('<Public pet>')
    expect(pin.popup.querySelector('public')).toBeNull()
    expect(pin.popup.textContent).not.toContain('km')
    pin.handlers.popupopen()
    pin.popup.querySelector<HTMLButtonElement>('button')?.click()
    expect(wrapper.emitted('open-marker')).toEqual([['public-one']])
    wrapper.unmount()
  })

  it('creates three separate marker positions for three distinct locations', async () => {
    mountMap([
      report('one', [114.16, 22.28], '2026-09-18T08:00:00Z'),
      report('two', [114.17, 22.29], '2026-09-18T09:00:00Z'),
      report('three', [114.18, 22.3], '2026-09-18T10:00:00Z'),
    ])
    await flushPromises()
    expect(leafletState.trajectoryMarkers.map((marker) => marker.position)).toEqual([
      [22.28, 114.16],
      [22.29, 114.17],
      [22.3, 114.18],
    ])
    expect(new Set(leafletState.trajectoryMarkers.map((marker) => marker.position.join(','))).size).toBe(3)
  })

  it('places three identical reports in a cluster capable of showing count three', async () => {
    const samePoint: [number, number] = [114.1694, 22.3193]
    mountMap([
      report('one', samePoint, '2026-09-18T08:00:00Z'),
      report('two', samePoint, '2026-09-18T09:00:00Z'),
      report('three', samePoint, '2026-09-18T10:00:00Z'),
    ])
    await flushPromises()
    expect(leafletState.clusterLayers).toHaveLength(3)
    const icon = leafletState.clusterOptions.iconCreateFunction({ getChildCount: () => 3 })
    expect(icon.html).toContain('>3</span>')
    expect(leafletState.clusterOptions.zoomToBoundsOnClick).toBe(true)
    expect(leafletState.clusterOptions.spiderfyOnMaxZoom).toBe(true)
  })

  it('links marker clicks to timeline ids and timeline focus back to the marker', async () => {
    const wrapper = mountMap([
      report('first-id', [114.16, 22.28], '2026-09-18T08:00:00Z'),
      report('second-id', [114.17, 22.29], '2026-09-18T09:00:00Z'),
    ])
    await flushPromises()
    leafletState.trajectoryMarkers[1].handlers.click()
    expect(wrapper.emitted('sighting-open')?.[0]).toEqual(['second-id'])

    await wrapper.setProps({ focusedSightingId: 'first-id' })
    await flushPromises()
    expect(leafletState.zoomToShowLayer).toHaveBeenCalledTimes(1)
    expect(leafletState.trajectoryMarkers[0].openPopup).toHaveBeenCalledTimes(1)
  })

  it('replaces markers on refresh instead of duplicating them', async () => {
    const sightings = [
      report('one', [114.16, 22.28], '2026-09-18T08:00:00Z'),
      report('two', [114.17, 22.29], '2026-09-18T09:00:00Z'),
      report('three', [114.18, 22.3], '2026-09-18T10:00:00Z'),
    ]
    const wrapper = mountMap(sightings)
    await flushPromises()
    await wrapper.setProps({ sightings: sightings.map((item) => ({ ...item })) })
    await flushPromises()
    expect(leafletState.clearLayers).toHaveBeenCalled()
    expect(leafletState.clusterLayers).toHaveLength(3)
  })

  it('renders one Leaflet heat point for each aggregate hotspot cell', async () => {
    const cell: HotspotCell = {
      coordinates: [114.187, 22.379],
      locationPrecision: 'approximate',
      count: 4,
      sightingCount: 3,
      strayCount: 1,
      intensity: 0.82,
    }
    mount(MapView, {
      props: {
        pets: [],
        heatCells: [cell],
        showHeatmap: true,
        center: { lat: 22.3, lng: 114.17 },
        radiusKm: 5,
      },
    })
    await flushPromises()

    expect(leafletState.heatPoints).toEqual([[22.379, 114.187, 0.82]])
    expect(leafletState.heatOptions).toEqual(expect.objectContaining({ max: 1, radius: 28 }))
  })

  it('initializes immediately at HK_CENTER without blocking on pending geolocation and skips GPS when permission is already denied', async () => {
    vi.clearAllMocks()
    let finishGps!: (coords: { lat: number; lng: number }) => void
    geolocationMocks.isLocationPermissionDenied.mockReturnValue(false)
    geolocationMocks.getCurrentLocation.mockReturnValueOnce(new Promise((resolve) => { finishGps = resolve }))

    const wrapper = mount(MapView, { props: { pets: [], center: null, radiusKm: 5 } })
    await flushPromises()
    // Map renders immediately at HK_CENTER while geolocation is still pending.
    expect(L.map).toHaveBeenCalledTimes(1)
    expect(L.map).toHaveBeenCalledWith(expect.any(HTMLElement), expect.objectContaining({ center: [22.2825, 114.1897] }))
    expect(geolocationMocks.getCurrentLocation).toHaveBeenCalledTimes(1)

    finishGps({ lat: 22.35, lng: 114.12 })
    await flushPromises()
    expect(leafletState.setView).toHaveBeenCalledWith([22.35, 114.12])
    wrapper.unmount()

    // When permission was already denied in this session, remounting skips getCurrentLocation completely.
    vi.clearAllMocks()
    geolocationMocks.isLocationPermissionDenied.mockReturnValue(true)
    const deniedWrapper = mount(MapView, { props: { pets: [], center: null, radiusKm: 5 } })
    await flushPromises()
    expect(L.map).toHaveBeenCalledTimes(1)
    expect(geolocationMocks.getCurrentLocation).not.toHaveBeenCalled()
    expect(deniedWrapper.get('.location-notice').text()).toBeTruthy()
    deniedWrapper.unmount()
    geolocationMocks.isLocationPermissionDenied.mockReturnValue(false)
  })

  it.each(['en', 'zh-HK', 'zh-CN'] as const)('catches L.map initialization errors cleanly with localized feedback in %s', async (locale) => {
    const { i18n } = await import('../../i18n')
    i18n.global.locale.value = locale
    vi.mocked(L.map).mockImplementationOnce(() => { throw new Error('Container init failed') })
    const wrapper = mount(MapView, { props: { pets: [], center: { lat: 22.3, lng: 114.17 } } })
    await flushPromises()
    expect(wrapper.get('.map-init-notice').text()).toBe(i18n.global.t('mapStatus.initFailed'))
    wrapper.unmount()
    i18n.global.locale.value = 'en'
  })
})
