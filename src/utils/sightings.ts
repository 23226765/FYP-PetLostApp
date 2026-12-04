import {
  SIGHTING_CONDITIONS,
  SIGHTING_CONFIDENCES,
  SIGHTING_MOVEMENTS,
  type Sighting,
  type SightingCondition,
  type SightingConfidence,
  type SightingMovement,
} from '../types/pet'

const CONDITION_SET: ReadonlySet<string> = new Set(SIGHTING_CONDITIONS)
const MOVEMENT_SET: ReadonlySet<string> = new Set(SIGHTING_MOVEMENTS)
const CONFIDENCE_SET: ReadonlySet<string> = new Set(SIGHTING_CONFIDENCES)

export function normalizeSightingCondition(value: unknown): SightingCondition | undefined {
  return typeof value === 'string' && CONDITION_SET.has(value)
    ? (value as SightingCondition)
    : undefined
}

export function normalizeSightingMovement(value: unknown): SightingMovement | undefined {
  return typeof value === 'string' && MOVEMENT_SET.has(value)
    ? (value as SightingMovement)
    : undefined
}

export function normalizeSightingConfidence(value: unknown): SightingConfidence | undefined {
  return typeof value === 'string' && CONFIDENCE_SET.has(value)
    ? (value as SightingConfidence)
    : undefined
}

export function normalizeSightingEntry(sighting: Sighting): Sighting {
  const hasCondition = Object.prototype.hasOwnProperty.call(sighting, 'condition')
  const hasMovement = Object.prototype.hasOwnProperty.call(sighting, 'movement')
  const hasConfidence = Object.prototype.hasOwnProperty.call(sighting, 'confidence')
  if (!hasCondition && !hasMovement && !hasConfidence) return sighting

  const condition = normalizeSightingCondition(sighting.condition)
  const movement = normalizeSightingMovement(sighting.movement)
  const confidence = normalizeSightingConfidence(sighting.confidence)

  if (
    condition === sighting.condition
    && movement === sighting.movement
    && confidence === sighting.confidence
  ) {
    return sighting
  }

  const normalized: Sighting = { ...sighting }
  if (condition) normalized.condition = condition
  else delete normalized.condition
  if (movement) normalized.movement = movement
  else delete normalized.movement
  if (confidence) normalized.confidence = confidence
  else delete normalized.confidence
  return normalized
}

function reportTime(sighting: Sighting): number {
  const value = sighting.sightedAt || sighting.createdAt
  const timestamp = value ? new Date(value).getTime() : 0
  return Number.isFinite(timestamp) ? timestamp : 0
}

export function normalizeSightingHistory(items: readonly Sighting[]): Sighting[] {
  const byId = new Map<string, Sighting>()
  for (const sighting of items) {
    const id = String(sighting.id || '').trim()
    if (!id || byId.has(id)) continue
    byId.set(id, normalizeSightingEntry(sighting))
  }

  return [...byId.values()].sort(
    (left, right) => reportTime(left) - reportTime(right) || left.id.localeCompare(right.id),
  )
}
