import { afterEach, describe, expect, it, vi } from 'vitest'
import { i18n, translateApiError } from '..'
import {
  districtLabel,
  formatDateTime,
  formatRelativeDate,
  moderationTargetSubtitle,
  moderationTargetTitle,
  petStatusLabel,
  speciesLabel,
} from '../formatters'

describe('locale-aware presentation formatters', () => {
  afterEach(() => {
    vi.useRealTimers()
    i18n.global.locale.value = 'en'
  })

  it('translates enum and district labels without changing stored values', () => {
    const stored = { status: 'lost', species: 'Dog', district: 'Central and Western' }
    i18n.global.locale.value = 'zh-HK'

    expect(petStatusLabel(stored.status)).toBe('走失')
    expect(speciesLabel(stored.species)).toBe('狗')
    expect(districtLabel(stored.district)).toBe('中西區')
    expect(stored).toEqual({
      status: 'lost',
      species: 'Dog',
      district: 'Central and Western',
    })
  })

  it('formats relative counts and dates using the active locale', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-19T12:00:00.000Z'))
    i18n.global.locale.value = 'zh-CN'

    expect(formatRelativeDate('2026-09-19T11:55:00.000Z')).toBe('5 分钟前')
    expect(formatDateTime('2026-01-02T03:04:00.000Z')).toContain('2026')
  })

  it('localizes stable rate-limit error codes in every supported locale', () => {
    const error = Object.assign(new Error('Backend fallback text'), { apiCode: 'RATE_LIMITED' })

    i18n.global.locale.value = 'en'
    expect(translateApiError(error)).toBe('Too many requests. Please wait a moment and try again.')

    i18n.global.locale.value = 'zh-HK'
    expect(translateApiError(error)).toBe('要求次數過多，請稍候再試。')

    i18n.global.locale.value = 'zh-CN'
    expect(translateApiError(error)).toBe('请求次数过多，请稍后再试。')
  })

  it.each([
    ['en', 'Dog', 'Kowloon City · Help dispatched', 'Dog · Golden Retriever · Sha Tin · Lost', 'Shelter administrator', 'Community member'],
    ['zh-HK', '狗', '九龍城區 · 已派出救援', '狗 · Golden Retriever · 沙田區 · 走失', '收容所管理員', '社區成員'],
    ['zh-CN', '狗', '九龙城区 · 已派出救援', '狗 · Golden Retriever · 沙田区 · 走失', '收容所管理员', '社区成员'],
  ] as const)('localizes moderation enum tokens in %s while preserving authored pet names and breeds', (locale, strayTitle, straySub, petSub, adminRole, memberRole) => {
    i18n.global.locale.value = locale
    expect(moderationTargetTitle({ type: 'stray', available: true, title: 'Dog' })).toBe(strayTitle)
    expect(moderationTargetTitle({ type: 'stray', available: true, title: 'Parrot' })).toBe('Parrot')
    // A pet literally named "Dog" must stay verbatim.
    expect(moderationTargetTitle({ type: 'pet', available: true, title: 'Dog' })).toBe('Dog')
    expect(moderationTargetTitle({ type: 'sighting', available: true, title: 'Sighting report' })).toBe(i18n.global.t('moderation.targets.sighting'))
    expect(moderationTargetTitle({ type: 'comment', available: true, title: 'Comment' })).toBe(i18n.global.t('moderation.targets.comment'))
    expect(moderationTargetTitle({ type: 'message', available: true, title: 'Message' })).toBe(i18n.global.t('moderation.targets.message'))
    expect(moderationTargetSubtitle({ type: 'stray', subtitle: 'Kowloon City · rescue_dispatched' })).toBe(straySub)
    expect(moderationTargetSubtitle({ type: 'pet', subtitle: 'Dog · Golden Retriever · Sha Tin · lost' })).toBe(petSub)
    expect(moderationTargetSubtitle({ type: 'user', subtitle: 'Shelter administrator' })).toBe(adminRole)
    expect(moderationTargetSubtitle({ type: 'user', subtitle: 'Community member' })).toBe(memberRole)
  })
})
