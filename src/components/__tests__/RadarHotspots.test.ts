import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RadarScreen from '../RadarScreen.vue'
import { i18n } from '../../i18n'
import type { HotspotResponse } from '../../types/analytics'

const api = vi.hoisted(() => ({ getHotspots: vi.fn() }))
vi.mock('../../services/api', () => api)
const response = (limited: boolean): HotspotResponse => ({ cells: [{ coordinates: [114.188, 22.381], locationPrecision: 'approximate', count: 6, sightingCount: 3, strayCount: 3, intensity: 0.9 }], summary: {
  total: 3210, sightings: 1605, strays: 1605, cellCount: limited ? 1600 : 1,
  returnedCellCount: limited ? 1500 : 1, returnedTotal: limited ? 3010 : 3210,
  cellsTruncated: limited, maxCells: 1500, gridSizeMeters: 750, radiusKm: 20, windowDays: 30,
} })
const createWrapper = () => mount(RadarScreen, { props: { pets: [], radiusKm: 20, species: 'All', breed: '', district: '', unreadCount: 0, userLocation: { lat: 22.381, lng: 114.188 } }, global: { plugins: [i18n], stubs: { AppIcon: true, MapView: true, PetCard: true } } })
async function showHotspots(wrapper: ReturnType<typeof createWrapper>) {
  await wrapper.get('.toggle button:nth-child(2)').trigger('click')
  await wrapper.get('.layer-buttons button:nth-child(2)').trigger('click')
  await flushPromises()
}

describe('honest hotspot coverage', () => {
  beforeEach(() => { vi.resetAllMocks(); i18n.global.locale.value = 'en' })

  it('uses decorative neutral skeletons only while the existing list request is loading', async () => {
    const wrapper = createWrapper()
    await wrapper.setProps({ loading: true })
    expect(wrapper.findAll('.feed-skeleton')).toHaveLength(2)
    expect(wrapper.findAll('.feed-skeleton').every(item => item.attributes('aria-hidden') === 'true')).toBe(true)
    expect(wrapper.get('.loading-copy').attributes('role')).toBe('status')
    expect(api.getHotspots).not.toHaveBeenCalled()
    await wrapper.setProps({ loading: false })
    expect(wrapper.find('.feed-skeleton').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each(['en', 'zh-HK', 'zh-CN'] as const)('%s separates full totals from a capped map', async (locale) => {
    i18n.global.locale.value = locale
    api.getHotspots.mockResolvedValue(response(true))
    const wrapper = createWrapper()
    await showHotspots(wrapper)
    expect(wrapper.get('.analytics-card strong').text()).toContain('3210')
    const coverage = wrapper.get('.hotspot-limit').text()
    expect(coverage).toBe(i18n.global.t('hotspotCoverage.limited', { shown: 1500, total: 1600 }))
    expect(coverage).not.toContain('hotspotCoverage.')
    expect(wrapper.getComponent({ name: 'MapView' }).props('heatCells')).toEqual(response(true).cells)
    wrapper.unmount()
  })

  it('omits the limit notice for complete cell output and removes old totals after a query failure', async () => {
    api.getHotspots.mockResolvedValueOnce(response(false)).mockRejectedValueOnce(new Error('isolated network fixture'))
    const wrapper = createWrapper()
    await showHotspots(wrapper)
    expect(wrapper.find('.hotspot-limit').exists()).toBe(false)
    await wrapper.setProps({ radiusKm: 10 })
    await flushPromises()
    expect(wrapper.find('.analytics-card strong').exists()).toBe(false)
    expect(wrapper.getComponent({ name: 'MapView' }).props('heatCells')).toEqual([])
    wrapper.unmount()
  })

  it.each([
    ['en', '0 pets missing nearby · 1 reunited', '1 pet missing nearby · 1 reunited'],
    ['zh-HK', '附近有 0 隻走失寵物 · 1 隻已團聚', '附近有 1 隻走失寵物 · 1 隻已團聚'],
    ['zh-CN', '附近有 0 只走失宠物 · 1 只已团聚', '附近有 1 只走失宠物 · 1 只已团聚'],
  ] as const)('separates reunited pets from missing-nearby counts in %s', async (locale, zeroMissingText, mixedText) => {
    i18n.global.locale.value = locale
    const basePet = { id: 'p1', name: 'Maple', species: 'Dog' as const, breed: 'Collie', photo: '', owner: 'Owner', description: '', canViewContact: false, status: 'reunited' as const, location: 'Sha Tin', locationPrecision: 'approximate' as const, lastSeen: 'Today', postedAgo: '1h', mapX: 50, mapY: 50 }
    const wrapper = createWrapper()
    await wrapper.setProps({ pets: [basePet] })
    expect(wrapper.get('.count').text()).toBe(zeroMissingText)
    await wrapper.setProps({ pets: [basePet, { ...basePet, id: 'p2', status: 'lost' }] })
    expect(wrapper.get('.count').text()).toBe(mixedText)
    wrapper.unmount()
  })
})
