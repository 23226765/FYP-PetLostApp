import type { SightingPayload } from '../services/api'
import type { SightingCondition, SightingConfidence, SightingMovement } from '../types/pet'
import { i18n } from '../i18n'
import {
  normalizeSightingCondition,
  normalizeSightingConfidence,
  normalizeSightingMovement,
} from './sightings'

export function isValidSightingCoordinates(
  coordinates: unknown,
): coordinates is [number, number] {
  return (
    Array.isArray(coordinates) &&
    coordinates.length === 2 &&
    typeof coordinates[0] === 'number' &&
    typeof coordinates[1] === 'number' &&
    Number.isFinite(coordinates[0]) &&
    Number.isFinite(coordinates[1]) &&
    coordinates[0] >= -180 &&
    coordinates[0] <= 180 &&
    coordinates[1] >= -90 &&
    coordinates[1] <= 90
  )
}

export function buildSightingPayload(input: {
  coordinates: unknown
  locationName: string
  condition?: SightingCondition | ''
  movement?: SightingMovement | ''
  confidence?: SightingConfidence | ''
  sightedAt?: string
  note?: string
  imageIds?: string[]
  submissionId: string
}): SightingPayload {
  if (!isValidSightingCoordinates(input.coordinates)) {
    throw new Error(i18n.global.t('validation.sightingLocation'))
  }
  const locationName = input.locationName.trim()
  if (!locationName) throw new Error(i18n.global.t('validation.locationName'))

  const condition = normalizeSightingCondition(input.condition)
  const movement = normalizeSightingMovement(input.movement)
  const confidence = normalizeSightingConfidence(input.confidence)
  const sightedAt = typeof input.sightedAt === 'string' && input.sightedAt.trim()
    ? input.sightedAt.trim()
    : undefined

  return {
    location: {
      type: 'Point',
      coordinates: [...input.coordinates],
    },
    locationName,
    ...(condition ? { condition } : {}),
    ...(movement ? { movement } : {}),
    ...(confidence ? { confidence } : {}),
    ...(sightedAt ? { sightedAt } : {}),
    note: input.note?.trim() || undefined,
    imageIds: input.imageIds || [],
    submissionId: input.submissionId,
  }
}
