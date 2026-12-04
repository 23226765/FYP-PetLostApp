import { i18n } from './index'

const DISTRICT_KEYS: Record<string, string> = {
  'Central and Western': 'districts.centralWestern',
  'Wan Chai': 'districts.wanChai',
  Eastern: 'districts.eastern',
  Southern: 'districts.southern',
  'Yau Tsim Mong': 'districts.yauTsimMong',
  'Sham Shui Po': 'districts.shamShuiPo',
  'Kowloon City': 'districts.kowloonCity',
  'Wong Tai Sin': 'districts.wongTaiSin',
  'Kwun Tong': 'districts.kwunTong',
  'Kwai Tsing': 'districts.kwaiTsing',
  'Tsuen Wan': 'districts.tsuenWan',
  'Tuen Mun': 'districts.tuenMun',
  'Yuen Long': 'districts.yuenLong',
  North: 'districts.north',
  'Tai Po': 'districts.taiPo',
  'Sha Tin': 'districts.shaTin',
  'Sai Kung': 'districts.saiKung',
  Islands: 'districts.islands',
}

export function districtLabel(value: string) {
  const key = DISTRICT_KEYS[value]
  return key ? i18n.global.t(key) : value
}

export function petStatusLabel(value: string) {
  const keyByValue: Record<string, string> = {
    lost: 'pets.lost',
    sighted: 'pets.sighted',
    reunited: 'pets.reunited',
  }
  return keyByValue[value] ? i18n.global.t(keyByValue[value]) : value
}

export function speciesLabel(value: string) {
  const keyByValue: Record<string, string> = {
    Dog: 'pets.dog', Dogs: 'pets.dog',
    Cat: 'pets.cat', Cats: 'pets.cat',
    Other: 'pets.other',
    All: 'radar.all',
  }
  return keyByValue[value] ? i18n.global.t(keyByValue[value]) : value
}

export function strayAnimalLabel(species: string, animalType?: string) {
  const specifiedType = typeof animalType === 'string' ? animalType.trim() : ''
  return species === 'Other' ? specifiedType || i18n.global.t('strayAnimal.fallback') : speciesLabel(species)
}

export function rescueStatusLabel(value: string) {
  const keyByValue: Record<string, string> = {
    'Needs Rescue': 'strays.needsRescue',
    needs_rescue: 'strays.needsRescue',
    reported: 'strays.spotted',
    Spotted: 'strays.spotted',
    spotted: 'strays.spotted',
    'In Care': 'strays.inCare',
    in_care: 'strays.inCare',
    rescue_dispatched: 'strays.helpDispatched',
    rescued: 'strays.inCare',
    Resolved: 'strays.resolved',
    resolved: 'strays.resolved',
  }
  return keyByValue[value] ? i18n.global.t(keyByValue[value]) : value
}

export function strayConditionLabel(value: string) {
  const keyByValue: Record<string, string> = {
    healthy: 'strays.healthy',
    injured: 'strays.injured',
    critical: 'strays.critical',
    unknown: 'strays.unknownCondition',
  }
  return keyByValue[value.toLowerCase()] ? i18n.global.t(keyByValue[value.toLowerCase()]) : value
}

export function sightingConditionLabel(value?: string) {
  if (typeof value !== 'string') return ''
  const keyByValue: Record<string, string> = {
    healthy: 'sightings.conditions.healthy',
    scared: 'sightings.conditions.scared',
    injured: 'sightings.conditions.injured',
    unknown: 'sightings.conditions.unknown',
  }
  return keyByValue[value] ? i18n.global.t(keyByValue[value]) : ''
}

export function sightingMovementLabel(value?: string) {
  if (typeof value !== 'string') return ''
  const keyByValue: Record<string, string> = {
    staying: 'sightings.movements.staying',
    moving: 'sightings.movements.moving',
    secured: 'sightings.movements.secured',
    unknown: 'sightings.movements.unknown',
  }
  return keyByValue[value] ? i18n.global.t(keyByValue[value]) : ''
}

export function sightingConfidenceLabel(value?: string) {
  if (typeof value !== 'string') return ''
  const keyByValue: Record<string, string> = {
    certain: 'sightings.confidences.certain',
    likely: 'sightings.confidences.likely',
    unsure: 'sightings.confidences.unsure',
  }
  return keyByValue[value] ? i18n.global.t(keyByValue[value]) : ''
}

const STRAY_SPECIES_ENUMS = new Set(['Dog', 'Cat', 'Other'])
const PET_STATUS_ENUMS = new Set(['lost', 'sighted', 'reunited'])

export function moderationTargetTitle(target: { type: string; available: boolean; title: string }) {
  if (!target.available) return i18n.global.t('moderation.unavailable')
  const title = target.title.trim()
  if (!title) return i18n.global.t('moderation.untitled')
  if (target.type === 'stray' && STRAY_SPECIES_ENUMS.has(title)) return speciesLabel(title)
  if (target.type === 'sighting' && title === 'Sighting report') return i18n.global.t('moderation.targets.sighting')
  if (target.type === 'comment' && title === 'Comment') return i18n.global.t('moderation.targets.comment')
  if (target.type === 'message' && title === 'Message') return i18n.global.t('moderation.targets.message')
  return target.title
}

export function moderationTargetSubtitle(target: { type: string; subtitle: string }) {
  if (!target.subtitle?.trim()) return ''
  return target.subtitle
    .split(' · ')
    .map((segment, index) => {
      const part = segment.trim()
      if (!part) return segment
      if (target.type === 'pet') {
        if (index === 0 && STRAY_SPECIES_ENUMS.has(part)) return speciesLabel(part)
        if (part in DISTRICT_KEYS) return districtLabel(part)
        if (PET_STATUS_ENUMS.has(part)) return petStatusLabel(part)
        return segment
      }
      if (target.type === 'stray') {
        if (part in DISTRICT_KEYS) return districtLabel(part)
        return rescueStatusLabel(part)
      }
      if (target.type === 'user') {
        if (part === 'Shelter administrator') return i18n.global.t('moderation.roles.shelterAdmin')
        if (part === 'Community member') return i18n.global.t('sightings.communityMember')
        return segment
      }
      return segment
    })
    .join(' · ')
}

export function formatRelativeDate(value: string | Date | undefined | null) {
  if (!value) return i18n.global.t('common.unknown')
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value)
  if (Number.isNaN(timestamp)) return String(value)
  const elapsed = Math.max(0, Date.now() - timestamp)
  const minutes = Math.floor(elapsed / 60_000)
  if (minutes < 1) return i18n.global.t('common.now')
  if (minutes < 60) return i18n.global.t('common.minutesAgo', { count: minutes }, minutes)
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return i18n.global.t('common.hoursAgo', { count: hours }, hours)
  const days = Math.floor(hours / 24)
  if (days === 1) return i18n.global.t('common.yesterday')
  if (days <= 14) return i18n.global.t('common.daysAgo', { count: days }, days)
  return i18n.global.d(new Date(timestamp), 'short')
}

export function formatDateTime(value: string | Date | undefined | null, timeZone?: string) {
  if (!value) return i18n.global.t('common.unknown')
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : i18n.global.d(date, { key: 'dateTime', ...(timeZone ? { timeZone } : {}) })
}

export function calendarDayKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  if (!Number.isFinite(date.getTime())) return 'unknown'
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

export function chatDayLabel(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  if (!Number.isFinite(date.getTime())) return i18n.global.t('common.unknown')
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  if (calendarDayKey(date) === calendarDayKey(today)) return i18n.global.t('common.today')
  if (calendarDayKey(date) === calendarDayKey(yesterday)) return i18n.global.t('common.yesterday')
  return i18n.global.d(date, 'short')
}

export function formatClockTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  return Number.isFinite(date.getTime()) ? i18n.global.d(date, 'time') : i18n.global.t('common.unknown')
}
