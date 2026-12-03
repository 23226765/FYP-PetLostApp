import mongoose from 'mongoose'
import { imageError } from './imageErrors.js'
import { isContentVisible } from './moderationVisibility.js'

const id = (value) => String(value?._id ?? value ?? '').toLowerCase()
export function submissionConflict() {
  return Object.assign(new Error('Submission ID was already used for different content.'), { status: 409, code: 'SUBMISSION_CONFLICT' })
}
export function assertPetReplay(doc, values) {
  if (!isContentVisible(doc)) throw imageError('IMAGE_NOT_FOUND')
  const coords = doc.location?.coordinates
  const sameCoords = Array.isArray(coords) && coords.length === 2
    && Number(coords[0]) === Number(values.location.coordinates[0])
    && Number(coords[1]) === Number(values.location.coordinates[1])
  if (
    doc.name !== values.name
    || doc.species !== values.species
    || (doc.breed || '') !== (values.breed || '')
    || (doc.district || '') !== (values.district || '')
    || (doc.description || '') !== (values.description || '')
    || (doc.details || '') !== (values.details || '')
    || (doc.reward || '') !== (values.reward || '')
    || (doc.ownerName || '') !== (values.ownerName || '')
    || (doc.ownerPhone || '') !== (values.ownerPhone || '')
    || (doc.locationName || '') !== (values.locationName || '')
    || !sameCoords
    || (doc.imageIds || []).length > 0
    || Boolean(doc.photo)
  ) throw submissionConflict()
}
export function assertCommentReplay(doc, values) {
  if (!isContentVisible(doc)) throw Object.assign(new Error('Comment unavailable.'), { status: 404 })
  if (id(doc.stray) !== id(values.stray) || doc.text !== values.text) throw submissionConflict()
}
export function assertMessageReplay(doc, values, imageIds) {
  if (id(doc.pet) !== id(values.pet) || id(doc.participant) !== id(values.participant)
    || (doc.text || '') !== values.text || id(doc.sharedStray) !== id(values.sharedStray)
    || (doc.imageIds || []).map(id).join(',') !== imageIds.map(id).join(',')
    || (doc.photo && !(doc.imageIds || []).length)) throw submissionConflict()
}

/** Validate the actual atomic winner, including duplicate-key race recovery. */
export async function upsertSubmission(Model, filter, values, validate) {
  const candidateId = new mongoose.Types.ObjectId()
  const timestamp = new Date()
  let doc
  try {
    // Existing winners (including hidden/conflicting rows) must remain intact.
    // Disable Mongoose's automatic updatedAt write and timestamp inserts only.
    doc = await Model.findOneAndUpdate(filter, { $setOnInsert: { ...values, _id: candidateId, createdAt: timestamp, updatedAt: timestamp } },
      { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true, timestamps: false }).select('+imageIds +moderationStatus')
  } catch (error) {
    if (error.code !== 11000) throw error
    doc = await Model.findOne(filter).select('+imageIds +moderationStatus')
    if (!doc) throw error
  }
  validate(doc)
  return { doc, duplicate: id(doc) !== id(candidateId) }
}
