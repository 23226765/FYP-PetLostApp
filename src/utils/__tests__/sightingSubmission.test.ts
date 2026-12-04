import { describe, expect, it } from 'vitest'
import { buildSightingPayload, isValidSightingCoordinates } from '../sightingSubmission'

describe('sighting submission payload', () => {
  it('blocks submission until a valid point is selected', () => {
    expect(isValidSightingCoordinates(null)).toBe(false)
    expect(() =>
      buildSightingPayload({
        coordinates: null,
        locationName: 'Mong Kok',
        submissionId: 'sighting_test_001',
      }),
    ).toThrow('Select and confirm')
  })

  it('sends the confirmed point in GeoJSON longitude/latitude order', () => {
    expect(
      buildSightingPayload({
        coordinates: [114.1694, 22.3193],
        locationName: ' Mong Kok MTR Exit E2 ',
        note: ' Seen walking north ',
        submissionId: 'sighting_test_002',
      }),
    ).toEqual({
      location: { type: 'Point', coordinates: [114.1694, 22.3193] },
      locationName: 'Mong Kok MTR Exit E2',
      note: 'Seen walking north',
      imageIds: [],
      submissionId: 'sighting_test_002',
    })
  })

  it('includes valid structured fields and sightedAt while stripping empty or unknown enum values', () => {
    expect(
      buildSightingPayload({
        coordinates: [114.1694, 22.3193],
        locationName: 'Sha Tin Park',
        condition: 'scared',
        movement: 'moving',
        confidence: 'likely',
        sightedAt: '2026-09-18T08:15:00.000Z',
        note: 'Running near bridge',
        submissionId: 'sighting_test_003',
      }),
    ).toEqual({
      location: { type: 'Point', coordinates: [114.1694, 22.3193] },
      locationName: 'Sha Tin Park',
      condition: 'scared',
      movement: 'moving',
      confidence: 'likely',
      sightedAt: '2026-09-18T08:15:00.000Z',
      note: 'Running near bridge',
      imageIds: [],
      submissionId: 'sighting_test_003',
    })

    const stripped = buildSightingPayload({
      coordinates: [114.1694, 22.3193],
      locationName: 'Sha Tin Park',
      condition: '' as const,
      movement: 'invalid_value' as never,
      confidence: '' as const,
      submissionId: 'sighting_test_004',
    })
    expect('condition' in stripped).toBe(false)
    expect('movement' in stripped).toBe(false)
    expect('confidence' in stripped).toBe(false)
    expect('sightedAt' in stripped).toBe(false)
  })
})
