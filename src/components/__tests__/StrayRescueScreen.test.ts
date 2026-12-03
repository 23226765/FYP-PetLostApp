import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { StrayReport } from '../../types/stray'
import StrayRescueScreen from '../StrayRescueScreen.vue'
import { i18n } from '../../i18n'

const apiMocks = vi.hoisted(() => ({
  getNearbyStrays: vi.fn(),
  reportStray: vi.fn(),
  setStraySaved: vi.fn(),
  uploadManagedImage: vi.fn(),
  discardManagedImage: vi.fn(),
}))
vi.mock('../../services/api', () => apiMocks)

const stray: StrayReport = {
  id: 'stray-one', species: 'Cat', animalType: '', description: 'Calm ginger cat by the market',
  photo: 'https://example.test/cat.jpg', photos: ['https://example.test/cat.jpg'],
  condition: 'healthy', district: 'Wan Chai', location: 'Market entrance',
  coordinates: [114.17, 22.28], rescueStatus: 'reported', reporterName: 'Finder',
  locationPrecision: 'exact',
  author: { id: 'finder-id', name: 'Finder', avatar: '' }, canViewContact: false,
  reportedBy: 'finder-id', reportedAgo: '2m ago', observedAt: '2026-09-18T08:00:00.000Z',
  createdAt: '2026-09-18T08:00:00.000Z', updatedAt: '2026-09-18T08:00:00.000Z',
  statusUpdatedAt: '2026-09-18T08:00:00.000Z', commentCount: 2, isSaved: false, canManage: true, canEdit: true, canDelete: true, canUpdateStatus: true,
}

async function render(initial: StrayReport[] = [stray], pending?: Promise<StrayReport[]>) {
  apiMocks.getNearbyStrays.mockReturnValue(pending || Promise.resolve(initial))
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/', component: { template: '<div />' } },
    { path: '/strays/:id', component: { template: '<div />' } },
  ] })
  await router.push('/'); await router.isReady()
  const wrapper = mount(StrayRescueScreen, {
    props: { user: { id: 'finder-id', name: 'Finder', email: 'finder@example.test' }, radiusKm: 5, userLocation: { lat: 22.28, lng: 114.17 } },
    global: { plugins: [router], stubs: {
      AppIcon: { template: '<span />' },
      MapView: { props: ['strays'], template: '<div class="map-stub">{{ strays.length }}</div>' },
      SightingLocationPicker: { name: 'SightingLocationPicker', props: ['modelValue', 'disabled'], emits: ['update:modelValue'], template: '<button class="location-stub" type="button" :disabled="disabled" @click="$emit(\'update:modelValue\', [114.18, 22.29])">Select location</button>' },
    } },
  })
  await flushPromises()
  return { wrapper, router }
}

describe('Stray community feed and report flow', () => {
  beforeEach(() => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fixture')
    i18n.global.locale.value = 'en'
    Object.values(apiMocks).forEach((mock) => mock.mockReset())
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  })

  it('initializes the observation input in Hong Kong time across the UTC date boundary', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-29T20:30:00.000Z'))
    try {
      const { wrapper } = await render([])
      await wrapper.get('.report-button').trigger('click')
      const input = wrapper.get('input[type="datetime-local"]')
      expect((input.element as HTMLInputElement).value).toMatch(/^2026-10-30T04:30/)
      expect(input.attributes('max')).toMatch(/^2026-10-30T04:30/)
      wrapper.unmount()
    } finally { vi.useRealTimers() }
  })

  it.each(['en', 'zh-HK', 'zh-CN'] as const)('renders counts and the specific animal name in %s', async locale => {
    i18n.global.locale.value = locale
    const { wrapper } = await render([{ ...stray, species: 'Other', animalType: 'Tiger', commentCount: 1 }])
    expect(wrapper.text()).toContain('Tiger')
    expect(wrapper.text()).toContain(i18n.global.t('strays.nearbyReports', { count: 1 }, 1))
    expect(wrapper.get('.view-comments').text()).toBe(i18n.global.t('strays.commentsCount', { count: 1 }, 1))
    expect(wrapper.get('.write-comment').text()).toBe(i18n.global.t('feedUsability.writeComment'))
    if (locale === 'en') {
      expect(wrapper.text()).toContain('1 nearby report')
      expect(wrapper.get('.view-comments').text()).toBe('1 comment')
      expect(wrapper.text()).not.toContain('1 nearby reports')
    }
    wrapper.unmount()
    i18n.global.locale.value = 'en'
  })

  it.each([undefined, NaN, -1, 0])('omits invalid rescue distances and keeps approximate zero (%s)', async distanceKm => {
    const { wrapper } = await render([{ ...stray, distanceKm, locationPrecision: 'approximate' }])
    expect(wrapper.find('.feed-distance').exists()).toBe(distanceKm === 0)
    if (distanceKm === 0) expect(wrapper.get('.feed-distance').text()).toBe(i18n.global.t('feedDesign.approxDistance', { distance: i18n.global.t('common.kilometres', { count: 0 }) }))
    wrapper.unmount()
  })

  it('removes noninteractive skeletons once the existing rescue request completes', async () => {
    let finish!: (data: StrayReport[]) => void
    const pending = new Promise<StrayReport[]>(resolve => { finish = resolve })
    const { wrapper, router } = await render([], pending)
    expect(wrapper.findAll('.feed-skeleton')).toHaveLength(2)
    expect(wrapper.find('.feed-skeleton button').exists()).toBe(false)
    expect(router.currentRoute.value.path).toBe('/')
    finish([stray]); await flushPromises()
    expect(wrapper.find('.feed-skeleton').exists()).toBe(false)
    expect(wrapper.findAll('.stray-card')).toHaveLength(1)
    wrapper.unmount()
  })

  it('stages filters until Apply, resets them, and retains filters and Map selection while inactive', async () => {
    const { wrapper } = await render()
    await wrapper.get('.filter-trigger').trigger('click')
    const selects = wrapper.findAll('.filters select')
    await selects[0].setValue('Cat'); await selects[1].setValue('reported'); await selects[2].setValue('Wan Chai')
    expect(apiMocks.getNearbyStrays).toHaveBeenCalledTimes(1)
    await wrapper.get('.apply-filters').trigger('click'); await flushPromises()
    expect(apiMocks.getNearbyStrays).toHaveBeenCalledTimes(2)
    expect(apiMocks.getNearbyStrays.mock.calls.at(-1)?.[0]).toMatchObject({ species: 'Cat', status: 'reported', district: 'Wan Chai' })
    await wrapper.get('.view-toggle button:nth-child(2)').trigger('click')
    await wrapper.setProps({ active: false }); await wrapper.setProps({ active: true }); await flushPromises()
    expect(wrapper.find('.map-stub').exists()).toBe(true)
    expect(apiMocks.getNearbyStrays.mock.calls.at(-1)?.[0]).toMatchObject({ species: 'Cat', district: 'Wan Chai' })
    await wrapper.get('.reset-filters').trigger('click'); await flushPromises()
    expect(apiMocks.getNearbyStrays.mock.calls.at(-1)?.[0]).toMatchObject({ species: undefined, status: undefined, district: undefined })
    wrapper.unmount()
  })

  it('puts actions before the caption, shows only the cover photo, and does not navigate from nested keyboard actions', async () => {
    apiMocks.setStraySaved.mockResolvedValue(true)
    const { wrapper, router } = await render([{ ...stray, photos: [stray.photo, 'https://example.test/cat-2.jpg'] }])
    const children = wrapper.get('.stray-card').element.children
    expect([...children].map(element => element.className)).toEqual(['post-author', 'photo-wrap', 'card-actions', 'card-body'])
    expect(wrapper.findAll('.photo-wrap img')).toHaveLength(1)
    expect(wrapper.get('.photo-wrap img').attributes('src')).toBe(stray.photo)
    expect(wrapper.find('.photo-wrap .condition').exists()).toBe(false)
    expect(wrapper.find('.photo-wrap .photo-position').exists()).toBe(false)
    const save = wrapper.findAll('.card-actions button')[1]
    await save.trigger('keydown', { key: 'Enter' }); await save.trigger('click'); await flushPromises()
    expect(router.currentRoute.value.path).toBe('/')
    expect(apiMocks.setStraySaved).toHaveBeenCalledTimes(1)
    await wrapper.findAll('.card-actions button')[2].trigger('click'); await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/strays/stray-one?share=1')
    wrapper.unmount()
  })

  it('View comments opens the existing thread without share intent; Save retains its pressed state', async () => {
    const { wrapper, router } = await render()
    expect(wrapper.findAll('.card-actions button')[0].text()).toBe(i18n.global.t('feedUsability.viewComments'))
    await wrapper.findAll('.card-actions button')[0].trigger('keydown', { key: 'Enter' })
    await wrapper.findAll('.card-actions button')[0].trigger('click'); await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/strays/stray-one#comments')
    expect(wrapper.findAll('.card-actions button')[1].attributes('aria-pressed')).toBe('false')
    expect(apiMocks.getNearbyStrays).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('opens the same comment thread from the existing server count without loading per-card data', async () => {
    const { wrapper, router } = await render()
    expect(wrapper.get('.view-comments').text()).toBe('2 comments')
    await wrapper.get('.view-comments').trigger('keydown', { key: 'Enter' })
    expect(router.currentRoute.value.fullPath).toBe('/')
    await wrapper.get('.view-comments').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/strays/stray-one#comments')
    expect(apiMocks.getNearbyStrays).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('opens the existing composer from Write a comment without bubbling or submitting', async () => {
    const { wrapper, router } = await render()
    await wrapper.get('.write-comment').trigger('keydown', { key: 'Enter' })
    expect(router.currentRoute.value.fullPath).toBe('/')
    await wrapper.get('.write-comment').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/strays/stray-one#write-comment')
    expect(apiMocks.getNearbyStrays).toHaveBeenCalledTimes(1)
    expect(apiMocks.reportStray).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('keeps blocked reports readable without offering Write a comment', async () => {
    const { wrapper, router } = await render([{ ...stray, interactionBlocked: true }])
    expect(wrapper.find('.write-comment').exists()).toBe(false)
    await wrapper.get('.view-comments').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/strays/stray-one#comments')
    wrapper.unmount()
  })

  it('makes the complete caption clearly accessible through the existing detail route', async () => {
    const { wrapper, router } = await render([{ ...stray, description: 'Fictional caption '.repeat(40) }])
    expect(wrapper.get('.caption-more').text()).toContain('View')
    await wrapper.get('.caption-more').trigger('keydown', { key: 'Enter' })
    expect(router.currentRoute.value.path).toBe('/')
    await wrapper.get('.caption-more').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/strays/stray-one')
    wrapper.unmount()
  })

  it('opens the canonical post route and preserves one filtered record across List/Map', async () => {
    const { wrapper, router } = await render()
    expect(wrapper.findAll('.stray-card')).toHaveLength(1)
    await wrapper.get('.stray-card').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/strays/stray-one')
  })

  it('persists a private bookmark through the API', async () => {
    apiMocks.setStraySaved.mockResolvedValue(true)
    const { wrapper } = await render()
    const saveButton = wrapper.findAll('.card-actions button')[1]
    await saveButton.trigger('click'); await flushPromises()
    expect(apiMocks.setStraySaved).toHaveBeenCalledWith('stray-one', true)
    expect(saveButton.text()).toContain('Saved')
  })

  it('uploads multipart bytes and submits only its image ID with confirmed lng/lat', async () => {
    localStorage.setItem('token', 'fictional-fixture-token')
    apiMocks.uploadManagedImage.mockResolvedValue({ id: '123456789012345678901234', url: '/api/uploads/managed/123456789012345678901234/preview' })
    apiMocks.reportStray.mockResolvedValue(stray)
    const { wrapper } = await render([])
    await wrapper.get('.report-button').trigger('click')
    const input = wrapper.get('input[type=file]')
    Object.defineProperty(input.element, 'files', { value: [new File(['png'], 'test.png', { type:'image/png' })] })
    await input.trigger('change')
    await wrapper.get('.location-stub').trigger('click')
    const selects = wrapper.findAll('.report-sheet select')
    await selects[0].setValue('Cat'); await selects[1].setValue('healthy')
    await selects[2].setValue('Wan Chai')
    const textInput = wrapper.find('.report-sheet input[placeholder="Street, landmark, or park"]')
    await textInput.setValue('Market entrance')
    await wrapper.get('.report-sheet textarea').setValue('Calm ginger cat near the entrance')
    await wrapper.get('input[type="datetime-local"]').setValue('2026-01-01T00:01:02.345')
    await wrapper.get('.report-sheet').trigger('submit'); await flushPromises()
    expect(apiMocks.uploadManagedImage).toHaveBeenCalledWith(expect.objectContaining({ size: 3, type: 'image/png' }), 'stray', expect.any(String), expect.objectContaining({ signal: expect.objectContaining({ aborted: false }) }))
    expect(apiMocks.reportStray).toHaveBeenCalledWith(expect.objectContaining({
      coordinates: [114.18, 22.29], imageIds: ['123456789012345678901234'],
      observedAt: '2025-12-31T16:01:02.345Z',
    }))
  })

  it.each(['', '2099-01-01T00:00'])('keeps the rescue draft and does not upload/submit an invalid or future time (%s)', async value => {
    localStorage.setItem('token', 'fictional-time-validation')
    const { wrapper } = await render([])
    await wrapper.get('.report-button').trigger('click')
    const input = wrapper.get('input[type=file]')
    Object.defineProperty(input.element, 'files', { value: [new File(['png'], 'test.png', { type:'image/png' })] })
    await input.trigger('change')
    await wrapper.get('.location-stub').trigger('click')
    await wrapper.get('.report-sheet textarea').setValue('Preserved rescue draft')
    await wrapper.get('input[type="datetime-local"]').setValue(value)
    await wrapper.get('.report-sheet').trigger('submit'); await flushPromises()
    expect(wrapper.get('.form-error').text()).toBe(i18n.global.t('messageRepair.observedTime'))
    expect(wrapper.get('.report-sheet textarea').element).toHaveProperty('value', 'Preserved rescue draft')
    expect(wrapper.find('.picker .thumb img').exists()).toBe(true)
    expect(apiMocks.uploadManagedImage).not.toHaveBeenCalled()
    expect(apiMocks.reportStray).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('requires and displays a specific animal type for the Other category', async () => {
    const parrot = { ...stray, id: 'stray-parrot', species: 'Other' as const, animalType: 'Parrot' }
    const { wrapper } = await render([parrot])
    expect(wrapper.get('.card-title strong').text()).toBe('Parrot')

    await wrapper.get('.report-button').trigger('click')
    const selects = wrapper.findAll('.report-sheet select')
    await selects[0].setValue('Other')
    const animalTypeInput = wrapper.get('.report-sheet input[maxlength="80"]')
    await animalTypeInput.setValue('Rabbit')
    expect((animalTypeInput.element as HTMLInputElement).value).toBe('Rabbit')
  })

  it('snapshots confirmed coordinates during upload, locks sheet dismissal, and ignores late navigation after unmount', async () => {
    localStorage.setItem('token', 'fictional-snapshot-token')
    apiMocks.discardManagedImage.mockResolvedValue(undefined)
    let finishUpload!: (value: { id: string; url: string }) => void
    let finishReport!: (value: StrayReport) => void
    apiMocks.uploadManagedImage.mockReturnValue(new Promise((resolve) => { finishUpload = resolve }))
    apiMocks.reportStray.mockReturnValue(new Promise((resolve) => { finishReport = resolve }))
    const { wrapper, router } = await render([])
    await wrapper.get('.report-button').trigger('click')
    const input = wrapper.get('input[type=file]')
    Object.defineProperty(input.element, 'files', { value: [new File(['png'], 'test.png', { type: 'image/png' })] })
    await input.trigger('change')
    await wrapper.get('.location-stub').trigger('click')
    const selects = wrapper.findAll('.report-sheet select')
    await selects[0].setValue('Cat'); await selects[1].setValue('healthy'); await selects[2].setValue('Wan Chai')
    await wrapper.find('.report-sheet input[placeholder="Street, landmark, or park"]').setValue('Market entrance')
    await wrapper.get('.report-sheet textarea').setValue('Calm ginger cat near the entrance')
    await wrapper.get('input[type="datetime-local"]').setValue('2026-01-01T00:01:02.345')

    await wrapper.get('.report-sheet').trigger('submit')
    await flushPromises()
    expect(wrapper.get('.location-stub').attributes('disabled')).toBeDefined()
    expect(wrapper.get('.detail-heading button').attributes('disabled')).toBeDefined()
    // Simulate backdrop click and mid-upload coordinate clear; neither may close sheet or null submitted coordinates.
    await wrapper.get('.scrim').trigger('click')
    expect(wrapper.find('.report-sheet').exists()).toBe(true)
    wrapper.findComponent({ name: 'SightingLocationPicker' }).vm.$emit('update:modelValue', null)
    await flushPromises()

    finishUpload({ id: '123456789012345678901234', url: '/api/uploads/managed/123456789012345678901234/preview' })
    await flushPromises()
    expect(apiMocks.reportStray).toHaveBeenCalledWith(expect.objectContaining({
      coordinates: [114.18, 22.29],
      imageIds: ['123456789012345678901234'],
    }))

    // Unmounting before reportStray settles must not hijack router navigation.
    wrapper.unmount()
    finishReport({ ...stray, id: 'late-stray' })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('shows visible feed error on bookmark failure without leaking into the report modal and blocks duplicate taps', async () => {
    let rejectSave!: (error: Error) => void
    apiMocks.setStraySaved.mockReturnValueOnce(new Promise((_resolve, reject) => { rejectSave = reject }))
    const { wrapper } = await render()
    const saveButton = wrapper.findAll('.card-actions button')[1]
    await saveButton.trigger('click')
    expect(saveButton.attributes('disabled')).toBeDefined()
    await saveButton.trigger('click')
    expect(apiMocks.setStraySaved).toHaveBeenCalledTimes(1)

    rejectSave(new Error('Network down'))
    await flushPromises()
    expect(wrapper.get('.save-error').text()).toBe(i18n.global.t('errors.updateSaved'))
    expect(saveButton.attributes('disabled')).toBeUndefined()
    // Opening the report modal must not show the bookmark error inside form-error.
    await wrapper.get('.report-button').trigger('click')
    expect(wrapper.find('.form-error').exists()).toBe(false)
    wrapper.unmount()
  })
})
