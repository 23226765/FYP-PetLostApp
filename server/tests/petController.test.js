import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import Pet from '../models/Pet.js'
import Sighting from '../models/Sighting.js'
import User from '../models/User.js'
import Notification from '../models/Notification.js'
import UserBlock from '../models/UserBlock.js'
import {
  getPet,
  getNearbyPets,
  listMyPets,
  listMySightings,
  listPets,
  listSightings,
  confirmSighting,
  reportPet,
  smartMatch,
  submitSighting,
  validateSightingLocation,
} from '../controllers/petController.js'

const originalUserBlockFind = UserBlock.find
before(() => { UserBlock.find = () => ({ select: async () => [] }) })
after(() => { UserBlock.find = originalUserBlockFind })

function responseRecorder() {
  return {
    statusCode: 200,
    payload: null,
    status(code) {
      this.statusCode = code
      return this
    },
    json(payload) {
      this.payload = payload
      return this
    },
  }
}

test('current-user pets are paginated, ownership-scoped, and omit contact details', async () => {
  const originalCountDocuments = Pet.countDocuments
  const originalFind = Pet.find
  const originalUserFind = User.find
  const ownerId = new mongoose.Types.ObjectId()
  const ownedPet = petRecord({ reportedBy: ownerId, ownerPhone: '+852 5555 0101' })
  const countFilters = []

  try {
    Pet.countDocuments = async (filter) => {
      countFilters.push(filter)
      return filter.status === 'reunited' ? 1 : 3
    }
    Pet.find = (filter) => {
      assert.equal(String(filter.reportedBy), String(ownerId))
      return {
        sort() { return this },
        skip(value) { assert.equal(value, 1); return this },
        limit(value) { assert.equal(value, 1); return Promise.resolve([ownedPet]) },
      }
    }
    User.find = () => { throw new Error('profile listing must not query private contact fields') }

    const response = responseRecorder()
    await listMyPets(
      { user: { _id: ownerId }, query: { page: '2', limit: '1' } },
      response,
      failOnNext,
    )

    assert.equal(countFilters.length, 2)
    assert.deepEqual(response.payload.pagination, { page: 2, limit: 1, total: 3, totalPages: 3 })
    assert.deepEqual(response.payload.summary, { total: 3, reunited: 1, active: 2 })
    assert.equal(response.payload.pets.length, 1)
    assert.equal('ownerPhone' in response.payload.pets[0], false)
    assert.equal(response.payload.pets[0].canViewContact, false)
  } finally {
    Pet.countDocuments = originalCountDocuments
    Pet.find = originalFind
    User.find = originalUserFind
  }
})

function failOnNext(error) {
  throw error
}

function petRecord(overrides = {}) {
  return {
    _id: new mongoose.Types.ObjectId(),
    name: 'Maple',
    species: 'Dog',
    breed: 'Golden Retriever',
    district: 'Sha Tin',
    photo: 'https://example.test/maple.jpg',
    photos: ['https://example.test/maple.jpg'],
    description: 'Fictional seeded pet',
    ownerName: 'FYP Owner',
    ownerPhone: '+852 5555 0101',
    status: 'lost',
    locationName: 'Sha Tin Park',
    location: { type: 'Point', coordinates: [114.188, 22.381] },
    lastSeen: new Date('2026-09-10T10:00:00.000Z'),
    createdAt: new Date('2026-09-10T10:00:00.000Z'),
    ...overrides,
  }
}

test('authenticated radar list excludes owner and preserves status/pagination filters', async () => {
  const originalCountDocuments = Pet.countDocuments
  const originalFind = Pet.find
  const originalUserFind = User.find
  const ownerId = new mongoose.Types.ObjectId()
  const otherPet = petRecord({ reportedBy: new mongoose.Types.ObjectId() })
  let countFilter
  let findFilter

  try {
    Pet.countDocuments = async (filter) => {
      countFilter = filter
      return 1
    }
    Pet.find = (filter) => {
      findFilter = filter
      const query = {
        sort() { return this },
        skip() { return this },
        limit() { return Promise.resolve([otherPet]) },
      }
      return query
    }
    User.find = () => ({
      select: async () => [
        {
          _id: otherPet.reportedBy,
          phone: '+852 5555 0199',
          privacy: { contactVisibility: 'authenticated' },
        },
      ],
    })

    const response = responseRecorder()
    await listPets(
      { user: { _id: ownerId }, query: { status: 'lost', page: '1', limit: '10' } },
      response,
      failOnNext,
    )

    assert.equal(String(countFilter.reportedBy.$ne), String(ownerId))
    assert.equal(String(findFilter.reportedBy.$ne), String(ownerId))
    assert.equal(findFilter.status, 'lost')
    assert.equal(response.payload.pets.length, 1)
    assert.deepEqual(response.payload.pagination, {
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
    })
  } finally {
    Pet.countDocuments = originalCountDocuments
    Pet.find = originalFind
    User.find = originalUserFind
  }
})

test('authenticated nearby radar applies the same owner and status exclusion', async () => {
  const originalAggregate = Pet.aggregate
  const originalUserFind = User.find
  const ownerId = new mongoose.Types.ObjectId()
  const otherPet = petRecord({
    reportedBy: new mongoose.Types.ObjectId(),
    distanceMeters: 420,
  })
  let capturedPipeline

  try {
    Pet.aggregate = async (pipeline) => {
      capturedPipeline = pipeline
      return [{ items: [otherPet], totals: [{ count: 1 }] }]
    }
    User.find = () => ({
      select: async () => [
        {
          _id: otherPet.reportedBy,
          phone: '+852 5555 0199',
          privacy: { contactVisibility: 'authenticated' },
        },
      ],
    })

    const response = responseRecorder()
    await getNearbyPets(
      {
        user: { _id: ownerId },
        query: { lat: '22.381', lng: '114.188', radiusKm: '5', status: 'lost' },
      },
      response,
      failOnNext,
    )

    const geoNear = capturedPipeline[0].$geoNear
    assert.equal(String(geoNear.query.reportedBy.$ne), String(ownerId))
    assert.deepEqual(capturedPipeline[1].$match, { status: 'lost' })
    assert.equal(response.payload.pets.length, 1)
    assert.equal(response.payload.pagination.total, 1)
  } finally {
    Pet.aggregate = originalAggregate
    User.find = originalUserFind
  }
})

test('sightings hide reporter identity for every viewer while preserving content and submitter edit access', async () => {
  const originalFindOne = Pet.findOne
  const originalFind = Sighting.find
  const originalUserFind = User.find
  const ownerId = new mongoose.Types.ObjectId()
  const reporterId = new mongoose.Types.ObjectId()
  const unrelatedId = new mongoose.Types.ObjectId()
  const petId = new mongoose.Types.ObjectId()
  const sightingId = new mongoose.Types.ObjectId()
  const sighting = {
    _id: sightingId,
    pet: petId,
    reportedBy: reporterId,
    location: { type: 'Point', coordinates: [114.19, 22.38] },
    locationName: 'Sha Tin Park',
    note: 'Near the fountain',
    photo: 'https://example.test/private-sighting.jpg',
    reporterName: 'FYP Finder',
    reporterPhone: '+852 5555 0102',
    confirmedBy: [reporterId],
    createdAt: new Date('2026-09-18T08:00:00.000Z'),
  }

  try {
    Pet.findOne = () => ({
      select: async () => ({ _id: petId, reportedBy: ownerId, district: 'Sha Tin' }),
    })
    Sighting.find = () => ({ sort: async () => [sighting, { ...sighting }] })
    User.find = () => { throw new Error('Sighting history must not load reporter contact profiles') }

    for (const userId of [ownerId, reporterId]) {
      const response = responseRecorder()
      await listSightings({ params: { id: String(petId) }, user: { _id: userId } }, response, failOnNext)
      assert.equal(response.payload.sightings[0].id, String(sightingId))
      for (const field of ['reportedBy', 'reporterName', 'reporterPhone', 'canViewContact', 'confirmedBy']) {
        assert.equal(field in response.payload.sightings[0], false, field)
      }
      assert.equal(response.payload.sightings[0].canEdit, String(userId) === String(reporterId))
      assert.equal(response.payload.sightings[0].confirmationCount, 1)
      assert.equal(response.payload.sightings[0].confirmedByMe, String(userId) === String(reporterId))
      assert.equal(response.payload.sightings[0].locationPrecision, 'exact')
      assert.deepEqual(response.payload.sightings[0].coordinates, [114.19, 22.38])
      assert.equal(response.payload.sightings.length, 1)
      assert.equal(response.payload.sightings[0].note, 'Near the fountain')
      assert.equal(response.payload.sightings[0].photo, sighting.photo)
    }

    const unrelatedResponse = responseRecorder()
    await listSightings(
      { params: { id: String(petId) }, user: { _id: unrelatedId } },
      unrelatedResponse,
      failOnNext,
    )
    assert.equal(unrelatedResponse.payload.sightings[0].id, String(sightingId))
    assert.equal(unrelatedResponse.payload.sightings[0].canEdit, false)
    assert.equal('reporterName' in unrelatedResponse.payload.sightings[0], false)
    assert.equal('reporterPhone' in unrelatedResponse.payload.sightings[0], false)
    assert.equal(unrelatedResponse.payload.sightings[0].locationPrecision, 'approximate')
    assert.equal(unrelatedResponse.payload.sightings[0].locationName, 'Sha Tin')
    assert.notDeepEqual(unrelatedResponse.payload.sightings[0].coordinates, [114.19, 22.38])
    assert.equal('note' in unrelatedResponse.payload.sightings[0], false)
    assert.equal('photo' in unrelatedResponse.payload.sightings[0], false)

    const adminResponse = responseRecorder()
    await listSightings(
      {
        params: { id: String(petId) },
        user: { _id: new mongoose.Types.ObjectId(), role: 'shelter_admin' },
      },
      adminResponse,
      failOnNext,
    )
    assert.equal(adminResponse.payload.sightings[0].locationPrecision, 'approximate')
    assert.equal('reporterName' in adminResponse.payload.sightings[0], false)
    assert.equal('note' in adminResponse.payload.sightings[0], false)
    assert.equal('photo' in adminResponse.payload.sightings[0], false)
    assert.equal(adminResponse.payload.sightings[0].canEdit, false)

    const guestResponse = responseRecorder()
    await listSightings({ params: { id: String(petId) } }, guestResponse, failOnNext)
    const guestSighting = guestResponse.payload.sightings[0]
    assert.equal(guestSighting.locationPrecision, 'approximate')
    assert.equal(guestSighting.locationName, 'Sha Tin')
    assert.equal(guestSighting.canEdit, false)
    for (const forbidden of ['note', 'photo', 'reportedBy', 'reporterName', 'reporterPhone', 'canViewContact', 'confirmedBy']) {
      assert.equal(forbidden in guestSighting, false)
    }

    for (const userId of [ownerId, reporterId]) {
      const response = responseRecorder()
      await listSightings({ params: { id: String(petId) }, query: { view: 'public' }, user: { _id: userId } }, response, failOnNext)
      assert.equal(response.payload.sightings[0].canEdit, String(userId) === String(reporterId))
      assert.equal(response.payload.sightings[0].locationPrecision, 'approximate')
      for (const field of ['note', 'photo', 'reportedBy', 'reporterName', 'reporterPhone', 'canViewContact', 'confirmedBy']) {
        assert.equal(field in response.payload.sightings[0], false, field)
      }
    }
  } finally {
    Pet.findOne = originalFindOne
    Sighting.find = originalFind
    User.find = originalUserFind
  }
})

test('my sightings retain exact details and editable status without reporter identity', async () => {
  const originalFind = Sighting.find, originalUserFind = User.find
  const reporterId = new mongoose.Types.ObjectId(), ownerId = new mongoose.Types.ObjectId()
  const sighting = {
    _id: new mongoose.Types.ObjectId(), reportedBy: reporterId,
    reporterName: 'Private Reporter', reporterPhone: '+852 5555 0188', confirmedBy: [reporterId],
    pet: petRecord({ reportedBy: ownerId }),
    location: { type: 'Point', coordinates: [114.19, 22.38] }, locationName: 'Exact place',
    note: 'User-written note', photo: '/api/uploads/managed/fixture/content', createdAt: new Date(),
  }
  try {
    Sighting.find = (filter) => {
      assert.equal(String(filter.reportedBy), String(reporterId))
      return { populate: async () => [sighting] }
    }
    User.find = () => ({ select: async () => [] })
    const response = responseRecorder()
    await listMySightings({ user: { _id: reporterId } }, response, failOnNext)
    const entry = response.payload.sightings[0]
    assert.equal(entry.canEdit, true)
    assert.equal(entry.locationPrecision, 'exact')
    assert.deepEqual(entry.coordinates, sighting.location.coordinates)
    assert.equal(entry.note, sighting.note)
    assert.equal(entry.photo, sighting.photo)
    for (const field of ['reportedBy', 'reporterName', 'reporterPhone', 'canViewContact', 'confirmedBy']) {
      assert.equal(field in entry, false, field)
    }
  } finally { Sighting.find = originalFind; User.find = originalUserFind }
})

test('confirmation responses expose counts and viewer capabilities without confirmer or reporter IDs', async () => {
  const originalExists = Pet.exists, originalUpdate = Sighting.findOneAndUpdate
  const reporterId = new mongoose.Types.ObjectId(), ownerId = new mongoose.Types.ObjectId()
  const petId = new mongoose.Types.ObjectId(), sightingId = new mongoose.Types.ObjectId()
  try {
    Pet.exists = async () => ({ _id: petId })
    Sighting.findOneAndUpdate = async (_filter, update) => ({
      reportedBy: reporterId, reporterName: 'Private Reporter', reporterPhone: '+852 5555 0188',
      confirmedBy: [reporterId, update.$addToSet.confirmedBy],
    })
    for (const viewer of [reporterId, ownerId, new mongoose.Types.ObjectId()]) {
      const response = responseRecorder()
      await confirmSighting({ params: { id: String(petId), sightingId: String(sightingId) }, user: { _id: viewer } }, response, failOnNext)
      assert.deepEqual(response.payload, { confirmationCount: 2, confirmedByMe: true, canEdit: viewer === reporterId })
    }
  } finally { Pet.exists = originalExists; Sighting.findOneAndUpdate = originalUpdate }
})

test('forced-public pet detail remains approximate and contact-free for its owner', async () => {
  const originalFindOne = Pet.findOne
  const originalUserFind = User.find
  const ownerId = new mongoose.Types.ObjectId()
  const record = petRecord({ reportedBy: ownerId })

  try {
    Pet.findOne = async () => record
    User.find = () => ({
      select: async () => [{
        _id: ownerId,
        name: 'FYP Owner',
        phone: '+852 5555 0101',
        privacy: { contactVisibility: 'authenticated' },
      }],
    })

    const exactResponse = responseRecorder()
    await getPet(
      { params: { id: String(record._id) }, query: {}, user: { _id: ownerId } },
      exactResponse,
      failOnNext,
    )
    assert.equal(exactResponse.payload.pet.locationPrecision, 'exact')
    assert.equal(exactResponse.payload.pet.location, 'Sha Tin Park')
    assert.deepEqual(exactResponse.payload.pet.coordinates, [114.188, 22.381])

    const publicResponse = responseRecorder()
    await getPet(
      { params: { id: String(record._id) }, query: { view: 'public' }, user: { _id: ownerId } },
      publicResponse,
      failOnNext,
    )
    assert.equal(publicResponse.payload.pet.locationPrecision, 'approximate')
    assert.equal(publicResponse.payload.pet.location, 'Sha Tin')
    assert.notDeepEqual(publicResponse.payload.pet.coordinates, [114.188, 22.381])
    assert.equal(publicResponse.payload.pet.canViewContact, false)
    assert.equal('ownerPhone' in publicResponse.payload.pet, false)
  } finally {
    Pet.findOne = originalFindOne
    User.find = originalUserFind
  }
})

test('Smart Match keeps exact scoring internal and returns only a distance band', async () => {
  const originalPetFind = Pet.find
  const originalSightingAggregate = Sighting.aggregate
  const originalUserFind = User.find
  const record = petRecord({ reportedBy: new mongoose.Types.ObjectId() })

  try {
    Pet.find = async () => [record]
    Sighting.aggregate = async () => []
    User.find = () => ({ select: async () => [] })
    const response = responseRecorder()
    await smartMatch(
      {
        body: {
          species: 'Dog',
          breed: 'Golden Retriever',
          coordinates: [114.19, 22.382],
        },
      },
      response,
      failOnNext,
    )

    const payload = JSON.parse(JSON.stringify(response.payload))
    assert.equal(payload.matches.length, 1)
    assert.equal('distanceKm' in payload.matches[0].breakdown, false)
    assert.match(payload.matches[0].breakdown.distanceBand, /^(within_1_km|1_to_3_km|3_to_5_km|over_5_km)$/)
    assert.equal(payload.matches[0].locationPrecision, 'approximate')
    assert.notDeepEqual(payload.matches[0].coordinates, record.location.coordinates)
  } finally {
    Pet.find = originalPetFind
    Sighting.aggregate = originalSightingAggregate
    User.find = originalUserFind
  }
})

test('sighting GeoJSON validation rejects missing, malformed, reversed, and string coordinates', () => {
  assert.equal(validateSightingLocation(undefined).error, 'A confirmed sighting location is required.')
  assert.match(validateSightingLocation({ type: 'LineString', coordinates: [114, 22] }).error, /Point/)
  assert.match(validateSightingLocation({ type: 'Point', coordinates: ['114.1', 22.3] }).error, /numbers/)
  assert.match(validateSightingLocation({ type: 'Point', coordinates: [22.3, 114.1] }).error, /latitude/)
  assert.match(validateSightingLocation({ type: 'Point', coordinates: [181, 22.3] }).error, /longitude/)
  assert.match(validateSightingLocation({ type: 'Point', coordinates: [114.1, Number.NaN] }).error, /numbers/)
  assert.deepEqual(
    validateSightingLocation({ type: 'Point', coordinates: [114.1694, 22.3193] }),
    { coordinates: [114.1694, 22.3193] },
  )
})

test('pet reports are owned by the authenticated user and ignore spoofed ownership fields', async () => {
  const originalCreate = Pet.create
  const originalUserFind = User.find
  const originalUserAggregate = User.aggregate
  const originalBulkWrite = Notification.bulkWrite
  const ownerId = new mongoose.Types.ObjectId()
  let createdData

  try {
    Pet.create = async (data) => {
      createdData = data
      return petRecord({
        _id: new mongoose.Types.ObjectId(),
        ...data,
        createdAt: new Date('2026-09-20T08:00:00.000Z'),
      })
    }
    User.aggregate = async () => []
    User.find = () => ({
      select: async () => [{
        _id: ownerId,
        name: 'Authenticated Owner',
        phone: '+852 5555 0111',
        privacy: { contactVisibility: 'private' },
      }],
    })
    Notification.bulkWrite = async () => undefined

    const response = responseRecorder()
    await reportPet({
      user: {
        _id: ownerId,
        name: 'Authenticated Owner',
        phone: '+852 5555 0111',
      },
      body: {
        name: 'Maple',
        species: 'Dog',
        district: 'Sha Tin',
        locationName: 'Sha Tin Park',
        coordinates: [114.188, 22.381],
        ownerName: 'Spoofed Owner',
        ownerPhone: '+852 5555 0999',
        reportedBy: new mongoose.Types.ObjectId().toString(),
      },
    }, response, failOnNext)

    assert.equal(response.statusCode, 201)
    assert.equal(String(createdData.reportedBy), String(ownerId))
    assert.equal(createdData.ownerName, 'Authenticated Owner')
    assert.equal(createdData.ownerPhone, '+852 5555 0111')
    assert.deepEqual(createdData.location, { type: 'Point', coordinates: [114.188, 22.381] })
  } finally {
    Pet.create = originalCreate
    User.find = originalUserFind
    User.aggregate = originalUserAggregate
    Notification.bulkWrite = originalBulkWrite
  }
})

test('pet reports reject invalid/coercible coordinate pairs before any persistence', async () => {
  const originalCreate = Pet.create
  const originalFind = Pet.findOne
  let writes = 0
  try {
    Pet.create = async () => { writes++; throw new Error('Must not write') }
    Pet.findOne = async () => { throw new Error('Must reject before DB queries') }
    for (const coordinates of [undefined, null, [], [114], [114, 22, 1], [null, null], ['', ''], ['114', 22], [true, false], [NaN, 22], [114, Infinity], [181, 22], [114, -91], [22, 114]]) {
      const response = responseRecorder()
      await reportPet({ user: { _id: new mongoose.Types.ObjectId() }, body: {
        name: 'Fictional pet', species: 'Dog', district: 'Sha Tin', locationName: 'Selected park', coordinates,
      } }, response, failOnNext)
      assert.equal(response.statusCode, 400, JSON.stringify(coordinates))
      assert.equal(response.payload.code, 'PET_LOCATION_INVALID')
    }
    assert.equal(writes, 0)
  } finally { Pet.create = originalCreate; Pet.findOne = originalFind }
})

test('valid selected coordinates preserve lng/lat order and retries create one sighting', async () => {
  const originalFindOne = Pet.findOne
  const originalCreate = Sighting.create
  const originalSightingFindOne = Sighting.findOne
  const originalUserFind = User.find
  const originalUserAggregate = User.aggregate
  const originalBulkWrite = Notification.bulkWrite
  const petId = new mongoose.Types.ObjectId()
  const ownerId = new mongoose.Types.ObjectId()
  const reporterId = new mongoose.Types.ObjectId()
  const sightingId = new mongoose.Types.ObjectId()
  let storedSighting = null
  let createCount = 0
  let saveCount = 0
  const originalSave = Sighting.prototype.save
  const originalUpdateOne = Pet.updateOne
  const connection = Sighting.db
  const originalName = connection.name, originalReady = connection.readyState, originalStartSession = connection.startSession
  const pet = petRecord({
    _id: petId,
    reportedBy: ownerId,
    async save() { saveCount += 1 },
  })

  try {
    connection.name = 'petlostapp'; connection.readyState = 1
    connection.startSession = async () => ({ withTransaction: async (callback) => callback(), endSession: async () => {} })
    Pet.findOne = () => ({ session() { return this }, then(resolve) { return Promise.resolve(pet).then(resolve) } })
    Pet.updateOne = async (_filter, _update, { session }) => { assert.ok(session); saveCount++; return { matchedCount: 1 } }
    Sighting.findOne = () => ({
      select() { return this }, session() { return this }, then(resolve) { return Promise.resolve(storedSighting).then(resolve) },
    })
    Sighting.prototype.save = async function ({ session }) {
      assert.ok(session)
      createCount += 1
      this._id = sightingId
      this.createdAt = new Date('2026-09-18T08:00:00.000Z')
      storedSighting = this
      return storedSighting
    }
    User.aggregate = async () => []
    User.find = () => ({
      select: async () => [
        {
          _id: ownerId,
          phone: '+852 5555 0101',
          privacy: { contactVisibility: 'private' },
        },
      ],
    })
    Notification.bulkWrite = async () => undefined

    const request = {
      params: { id: String(petId) },
      user: { _id: reporterId, name: 'Finder', phone: '+852 5555 0102' },
      body: {
        location: { type: 'Point', coordinates: [114.1694, 22.3193] },
        locationName: 'Mong Kok MTR Exit E2',
        note: 'Seen walking north',
        reporterName: 'Spoofed Reporter',
        reporterPhone: '+852 5555 0999',
        submissionId: 'sighting_test_retry_001',
      },
    }

    const firstResponse = responseRecorder()
    await submitSighting(request, firstResponse, failOnNext)
    assert.equal(firstResponse.statusCode, 201)
    assert.equal(firstResponse.payload.sighting.canEdit, true)
    for (const field of ['reportedBy', 'reporterName', 'reporterPhone', 'canViewContact', 'confirmedBy']) {
      assert.equal(field in firstResponse.payload.sighting, false, field)
    }
    assert.deepEqual(storedSighting.location.toObject(), {
      type: 'Point',
      coordinates: [114.1694, 22.3193],
    })
    assert.equal(storedSighting.locationName, 'Mong Kok MTR Exit E2')
    assert.equal(String(storedSighting.reportedBy), String(reporterId))
    assert.equal(storedSighting.reporterName, 'Finder')
    assert.equal(storedSighting.reporterPhone, '+852 5555 0102')

    const retryResponse = responseRecorder()
    await submitSighting(request, retryResponse, failOnNext)
    assert.equal(retryResponse.statusCode, 200)
    assert.equal(retryResponse.payload.duplicate, true)
    assert.equal(retryResponse.payload.sighting.canEdit, true)
    for (const field of ['reportedBy', 'reporterName', 'reporterPhone', 'canViewContact', 'confirmedBy']) {
      assert.equal(field in retryResponse.payload.sighting, false, field)
    }
    assert.equal(createCount, 1)
    assert.equal(saveCount, 1)
  } finally {
    Pet.findOne = originalFindOne
    Sighting.create = originalCreate
    Sighting.findOne = originalSightingFindOne
    User.find = originalUserFind
    User.aggregate = originalUserAggregate
    Notification.bulkWrite = originalBulkWrite
    Sighting.prototype.save = originalSave
    Pet.updateOne = originalUpdateOne
    connection.name = originalName; connection.readyState = originalReady; connection.startSession = originalStartSession
  }
})

test('missing selected location is rejected without inserting a fallback coordinate', async () => {
  const originalFindOne = Pet.findOne
  const originalCreate = Sighting.create
  let createCount = 0
  try {
    Pet.findOne = async () => petRecord()
    Sighting.create = async () => {
      createCount += 1
    }
    const response = responseRecorder()
    await submitSighting(
      {
        params: { id: String(new mongoose.Types.ObjectId()) },
        body: {
          locationName: 'Mong Kok',
          note: 'The note must not determine coordinates',
          submissionId: 'sighting_missing_location_001',
        },
      },
      response,
      failOnNext,
    )
    assert.equal(response.statusCode, 400)
    assert.equal(response.payload.error, 'A confirmed sighting location is required.')
    assert.equal(createCount, 0)
  } finally {
    Pet.findOne = originalFindOne
    Sighting.create = originalCreate
  }
})

test('listPets and getNearbyPets reject invalid or operator-object species and status filters with 400', async () => {
  const originalCountDocuments = Pet.countDocuments
  const originalFind = Pet.find
  const originalAggregate = Pet.aggregate
  let dbCalls = 0

  try {
    Pet.countDocuments = async () => { dbCalls++; return 0 }
    Pet.find = () => { dbCalls++; throw new Error('Must reject invalid query before Pet.find') }
    Pet.aggregate = async () => { dbCalls++; throw new Error('Must reject invalid query before Pet.aggregate') }

    const invalidSpecies = [{ $ne: 'Dog' }, { $regex: '.*' }, ['Dog'], 'Bird']
    const invalidStatuses = [{ $ne: 'reunited' }, { $gt: '' }, ['lost'], 'archived']

    for (const species of invalidSpecies) {
      const listResponse = responseRecorder()
      await listPets({ query: { species } }, listResponse, failOnNext)
      assert.equal(listResponse.statusCode, 400)

      const nearbyResponse = responseRecorder()
      await getNearbyPets({ query: { lat: '22.381', lng: '114.188', species } }, nearbyResponse, failOnNext)
      assert.equal(nearbyResponse.statusCode, 400)
    }

    for (const status of invalidStatuses) {
      const listResponse = responseRecorder()
      await listPets({ query: { status } }, listResponse, failOnNext)
      assert.equal(listResponse.statusCode, 400)

      const nearbyResponse = responseRecorder()
      await getNearbyPets({ query: { lat: '22.381', lng: '114.188', status } }, nearbyResponse, failOnNext)
      assert.equal(nearbyResponse.statusCode, 400)
    }

    assert.equal(dbCalls, 0)
  } finally {
    Pet.countDocuments = originalCountDocuments
    Pet.find = originalFind
    Pet.aggregate = originalAggregate
  }
})

test('photo-free reportPet uses atomic upsertSubmission with E11000 recovery, replay checks, and single notification', async () => {
  const originalFindOneAndUpdate = Pet.findOneAndUpdate
  const originalFindOne = Pet.findOne
  const originalUserFind = User.find
  const originalUserAggregate = User.aggregate
  const originalBulkWrite = Notification.bulkWrite
  const ownerId = new mongoose.Types.ObjectId()
  const recipientId = new mongoose.Types.ObjectId()
  let stored = null
  let simulateDuplicateKeyOnce = false
  let notificationCalls = 0

  const baseBody = {
    name: 'Maple',
    species: 'Dog',
    breed: 'Shiba Inu',
    district: 'Sha Tin',
    description: 'Red collar',
    details: 'Friendly',
    reward: '500',
    locationName: 'Sha Tin Park',
    coordinates: [114.188, 22.381],
    submissionId: 'pet_retry_submission_001',
  }
  const ownerUser = {
    _id: ownerId,
    name: 'Authenticated Owner',
    phone: '+852 5555 0111',
  }

  try {
    Pet.findOneAndUpdate = (_filter, update) => ({
      select: async () => {
        if (simulateDuplicateKeyOnce) {
          simulateDuplicateKeyOnce = false
          const err = new Error('E11000 duplicate key error')
          err.code = 11000
          throw err
        }
        if (!stored) stored = { ...update.$setOnInsert }
        return stored
      },
    })
    Pet.findOne = () => ({
      select: async () => stored,
    })
    User.find = () => ({
      select: async () => [{
        _id: ownerId,
        name: ownerUser.name,
        phone: ownerUser.phone,
        privacy: { contactVisibility: 'private' },
      }],
    })
    User.aggregate = async () => [{ _id: recipientId, alertRadiusKm: 5, distanceMeters: 500 }]
    Notification.bulkWrite = async () => { notificationCalls += 1 }

    const first = responseRecorder()
    await reportPet({ user: ownerUser, body: baseBody }, first, failOnNext)
    assert.equal(first.statusCode, 201)
    assert.equal(first.payload.duplicate, false)
    assert.equal(notificationCalls, 1)

    // Sequential identical replay returns 200 duplicate without re-notifying.
    const replay = responseRecorder()
    await reportPet({ user: ownerUser, body: baseBody }, replay, failOnNext)
    assert.equal(replay.statusCode, 200)
    assert.equal(replay.payload.duplicate, true)
    assert.equal(replay.payload.pet.id, first.payload.pet.id)
    assert.equal(notificationCalls, 1)

    // Concurrent E11000 duplicate-key race recovers the winner as 200 duplicate without re-notifying.
    simulateDuplicateKeyOnce = true
    const raced = responseRecorder()
    await reportPet({ user: ownerUser, body: baseBody }, raced, failOnNext)
    assert.equal(raced.statusCode, 200)
    assert.equal(raced.payload.duplicate, true)
    assert.equal(raced.payload.pet.id, first.payload.pet.id)
    assert.equal(notificationCalls, 1)

    // Reusing submissionId for different content rejects with 409 SUBMISSION_CONFLICT.
    let conflictError = null
    await reportPet(
      { user: ownerUser, body: { ...baseBody, name: 'Different Pet' } },
      responseRecorder(),
      (err) => { conflictError = err },
    )
    assert.equal(conflictError?.status, 409)
    assert.equal(conflictError?.code, 'SUBMISSION_CONFLICT')
    assert.equal(notificationCalls, 1)

    // Replaying a hidden pet fails closed with 404 IMAGE_NOT_FOUND.
    stored.moderationStatus = 'hidden'
    let hiddenError = null
    await reportPet(
      { user: ownerUser, body: baseBody },
      responseRecorder(),
      (err) => { hiddenError = err },
    )
    assert.equal(hiddenError?.status, 404)
    assert.equal(hiddenError?.code, 'IMAGE_NOT_FOUND')
    assert.equal(notificationCalls, 1)
  } finally {
    Pet.findOneAndUpdate = originalFindOneAndUpdate
    Pet.findOne = originalFindOne
    User.find = originalUserFind
    User.aggregate = originalUserAggregate
    Notification.bulkWrite = originalBulkWrite
  }
})

test('submitSighting validates structured enum fields and sightedAt, persisting valid values while rejecting invalid/future inputs with 400', async () => {
  const originalFindOne = Pet.findOne
  const originalSightingFindOne = Sighting.findOne
  const originalSave = Sighting.prototype.save
  const originalUpdateOne = Pet.updateOne
  const originalUserFind = User.find
  const originalUserAggregate = User.aggregate
  const originalBulkWrite = Notification.bulkWrite
  const connection = Sighting.db
  const originalName = connection.name
  const originalReady = connection.readyState
  const originalStartSession = connection.startSession

  const petId = new mongoose.Types.ObjectId()
  const ownerId = new mongoose.Types.ObjectId()
  const reporterId = new mongoose.Types.ObjectId()
  const pet = petRecord({ _id: petId, reportedBy: ownerId })
  const savedDocs = []

  try {
    connection.name = 'petlostapp'
    connection.readyState = 1
    connection.startSession = async () => ({
      withTransaction: async (callback) => callback(),
      endSession: async () => {},
    })
    Pet.findOne = () => ({ session() { return this }, then(resolve) { return Promise.resolve(pet).then(resolve) } })
    Pet.updateOne = async () => ({ matchedCount: 1 })
    Sighting.findOne = () => ({ select() { return this }, session() { return this }, then(resolve) { return Promise.resolve(null).then(resolve) } })
    Sighting.prototype.save = async function () {
      this._id = new mongoose.Types.ObjectId()
      this.createdAt = new Date('2026-09-18T10:00:00.000Z')
      savedDocs.push(this)
      return this
    }
    User.aggregate = async () => []
    User.find = () => ({ select: async () => [] })
    Notification.bulkWrite = async () => undefined

    const baseBody = {
      location: { type: 'Point', coordinates: [114.1694, 22.3193] },
      locationName: 'Mong Kok MTR Exit E2',
      note: 'Heading toward Nathan Road',
    }
    const reporter = { _id: reporterId, name: 'Finder', phone: '+852 5555 0102' }

    // 1. Valid structured fields + past sightedAt succeed.
    const validTime = '2026-09-18T08:30:00.000Z'
    const okRes = responseRecorder()
    await submitSighting(
      {
        params: { id: String(petId) },
        user: reporter,
        body: {
          ...baseBody,
          condition: 'scared',
          movement: 'moving',
          confidence: 'likely',
          sightedAt: validTime,
          submissionId: 'sighting_structured_ok_01',
        },
      },
      okRes,
      failOnNext,
    )
    assert.equal(okRes.statusCode, 201)
    assert.equal(okRes.payload.sighting.condition, 'scared')
    assert.equal(okRes.payload.sighting.movement, 'moving')
    assert.equal(okRes.payload.sighting.confidence, 'likely')
    assert.equal(new Date(okRes.payload.sighting.sightedAt).toISOString(), validTime)
    assert.equal(savedDocs[0].condition, 'scared')
    assert.equal(savedDocs[0].movement, 'moving')
    assert.equal(savedDocs[0].confidence, 'likely')

    // 2. Omitted or empty structured fields remain backward compatible.
    const legacyRes = responseRecorder()
    await submitSighting(
      {
        params: { id: String(petId) },
        user: reporter,
        body: {
          ...baseBody,
          condition: '',
          movement: undefined,
          submissionId: 'sighting_legacy_ok_02',
        },
      },
      legacyRes,
      failOnNext,
    )
    assert.equal(legacyRes.statusCode, 201)
    assert.equal('condition' in legacyRes.payload.sighting, false)
    assert.equal('movement' in legacyRes.payload.sighting, false)
    assert.equal('confidence' in legacyRes.payload.sighting, false)
    assert.equal(savedDocs.length, 2)

    // 3. Invalid enum values, arrays, and Mongo operator objects are rejected with 400 before persistence.
    const invalidBodies = [
      { ...baseBody, condition: 'panicking' },
      { ...baseBody, condition: { $ne: 'healthy' } },
      { ...baseBody, condition: ['healthy'] },
      { ...baseBody, movement: 'flying' },
      { ...baseBody, movement: { $gt: '' } },
      { ...baseBody, confidence: 'definitely' },
      { ...baseBody, confidence: 100 },
    ]
    for (const body of invalidBodies) {
      const res = responseRecorder()
      await submitSighting({ params: { id: String(petId) }, user: reporter, body }, res, failOnNext)
      assert.equal(res.statusCode, 400, JSON.stringify(body))
      assert.equal(res.payload.code, 'FIELD_INVALID')
    }

    // 4. Future, malformed, impossible-calendar, or non-string sightedAt rejected with 400.
    const futureIso = new Date(Date.now() + 3600_000).toISOString()
    const invalidTimes = [
      futureIso,
      'not-a-date',
      '2026-02-30T10:00:00.000Z',
      { $gt: 0 },
      1726656000000,
    ]
    for (const sightedAt of invalidTimes) {
      const res = responseRecorder()
      await submitSighting(
        { params: { id: String(petId) }, user: reporter, body: { ...baseBody, sightedAt } },
        res,
        failOnNext,
      )
      assert.equal(res.statusCode, 400, JSON.stringify(sightedAt))
      assert.equal(res.payload.code, 'OBSERVED_TIME_INVALID')
    }
    assert.equal(savedDocs.length, 2)
  } finally {
    Pet.findOne = originalFindOne
    Sighting.findOne = originalSightingFindOne
    Sighting.prototype.save = originalSave
    Pet.updateOne = originalUpdateOne
    User.find = originalUserFind
    User.aggregate = originalUserAggregate
    Notification.bulkWrite = originalBulkWrite
    connection.name = originalName
    connection.readyState = originalReady
    connection.startSession = originalStartSession
  }
})

test('listSightings exposes non-PII structured enums to all viewers while keeping note and photo strictly owner/reporter-only', async () => {
  const originalFindOne = Pet.findOne
  const originalFind = Sighting.find
  const originalUserFind = User.find
  const ownerId = new mongoose.Types.ObjectId()
  const reporterId = new mongoose.Types.ObjectId()
  const unrelatedId = new mongoose.Types.ObjectId()
  const petId = new mongoose.Types.ObjectId()

  const structuredSighting = {
    _id: new mongoose.Types.ObjectId(),
    pet: petId,
    reportedBy: reporterId,
    location: { type: 'Point', coordinates: [114.19, 22.38] },
    locationName: 'Exact park bench',
    condition: 'injured',
    movement: 'staying',
    confidence: 'certain',
    note: 'Private owner/reporter detail',
    photo: '/api/uploads/managed/aaaaaaaaaaaaaaaaaaaaaaaa/content',
    reporterName: 'Private Finder',
    reporterPhone: '+852 5555 0102',
    confirmedBy: [],
    createdAt: new Date('2026-09-18T08:00:00.000Z'),
  }
  const legacySighting = {
    _id: new mongoose.Types.ObjectId(),
    pet: petId,
    reportedBy: reporterId,
    location: { type: 'Point', coordinates: [114.191, 22.381] },
    locationName: 'Old sighting without enums',
    condition: 'unexpected_legacy_value',
    note: 'Legacy private note',
    photo: '',
    confirmedBy: [],
    createdAt: new Date('2026-09-18T09:00:00.000Z'),
  }

  try {
    Pet.findOne = () => ({
      select: async () => ({ _id: petId, reportedBy: ownerId, district: 'Sha Tin' }),
    })
    Sighting.find = () => ({ sort: async () => [structuredSighting, legacySighting] })
    User.find = () => { throw new Error('Must not load reporter profiles') }

    const viewerCases = [
      { label: 'owner', req: { params: { id: String(petId) }, user: { _id: ownerId } }, canSeePrivate: true },
      { label: 'reporter', req: { params: { id: String(petId) }, user: { _id: reporterId } }, canSeePrivate: true },
      { label: 'unrelated', req: { params: { id: String(petId) }, user: { _id: unrelatedId } }, canSeePrivate: false },
      { label: 'shelter_admin', req: { params: { id: String(petId) }, user: { _id: new mongoose.Types.ObjectId(), role: 'shelter_admin' } }, canSeePrivate: false },
      { label: 'guest', req: { params: { id: String(petId) } }, canSeePrivate: false },
      { label: 'forced_public', req: { params: { id: String(petId) }, query: { view: 'public' }, user: { _id: ownerId } }, canSeePrivate: false },
    ]

    for (const { label, req, canSeePrivate } of viewerCases) {
      const response = responseRecorder()
      await listSightings(req, response, failOnNext)
      assert.equal(response.statusCode, 200, label)
      const [first, second] = response.payload.sightings

      // Structured non-PII enums are visible to every viewer.
      assert.equal(first.condition, 'injured', label)
      assert.equal(first.movement, 'staying', label)
      assert.equal(first.confidence, 'certain', label)

      // Legacy or unrecognized enum values are cleanly omitted.
      assert.equal('condition' in second, false, label)
      assert.equal('movement' in second, false, label)
      assert.equal('confidence' in second, false, label)

      // Audit #2 privacy boundary stays intact.
      if (canSeePrivate) {
        assert.equal(first.note, 'Private owner/reporter detail', label)
        assert.equal(first.photo, structuredSighting.photo, label)
      } else {
        assert.equal('note' in first, false, label)
        assert.equal('photo' in first, false, label)
      }
      for (const forbidden of ['reportedBy', 'reporterName', 'reporterPhone', 'canViewContact', 'confirmedBy']) {
        assert.equal(forbidden in first, false, `${label}:${forbidden}`)
      }
    }
  } finally {
    Pet.findOne = originalFindOne
    Sighting.find = originalFind
    User.find = originalUserFind
  }
})
