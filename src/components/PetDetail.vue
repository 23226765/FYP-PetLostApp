<template>
  <div class="detail">
    <div class="hero">
      <PostPhotoGallery class="pet-gallery" :key="pet.id" :photo="pet.photo" :photos="pet.photos" :alt="pet.name" />
      <button class="back" :aria-label="t('common.back')" @click="emit('close')">
        <AppIcon name="back" :size="20" />
      </button>
      <button
        class="save"
        :class="{ saved: isSaved(pet.id) }"
        type="button"
        :aria-label="isSaved(pet.id) ? t('pets.removeSaved', { name: pet.name }) : t('pets.savePost', { name: pet.name })"
        :aria-pressed="isSaved(pet.id)"
        @click="toggleSave(pet.id)"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          :fill="isSaved(pet.id) ? 'currentColor' : 'none'"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" />
        </svg>
      </button>
      <button class="share" :aria-label="t('pets.sharePoster')" @click="emit('poster')">
        <AppIcon name="share" :size="19" />
      </button>
      <span class="badge" :class="currentStatus">
        {{ statusLabel }}
      </span>
    </div>

    <div class="sheet">
      <div class="grab" />
      <div v-if="showCelebration" class="celebration-banner" role="status">
        <span aria-hidden="true">🎉</span>
        <div>
          <strong>{{ t('pets.homeTitle', { name: pet.name }) }}</strong>
          <p>{{ t('pets.closedHelp') }}</p>
        </div>
      </div>
      <div class="title-row">
        <div>
          <h2>{{ pet.name }}</h2>
          <PostPhotoEditor v-if="isOwner" type="pet" :id="pet.id" :photos="storedPostPhotos(pet.photo, pet.photos)" @updated="updatePetImages" />
          <p class="sub"><template v-if="pet.breed">{{ pet.breed }} · </template>{{ speciesLabel(pet.species) }}</p>
        </div>
        <span v-if="isValidDistance(pet.distanceKm)" class="distance">
          <AppIcon name="pin" :size="15" />
          {{ pet.locationPrecision === 'approximate' ? t('feedDesign.approxDistance', { distance: t('common.kilometres', { count: pet.distanceKm }) }) : t('radar.distanceAway', { distance: pet.distanceKm }) }}
        </span>
      </div>

      <div class="facts">
        <div class="fact">
          <span class="label">{{ t('pets.lastSeenLabel') }}</span>
          <span class="value">{{ pet.lastSeenAt ? formatRelativeDate(pet.lastSeenAt) : pet.lastSeen }}</span>
        </div>
        <div class="fact">
          <span class="label">{{ t('pets.locationLabel') }}</span>
          <span class="value">{{ pet.location }}</span>
        </div>
        <div v-if="pet.district" class="fact">
          <span class="label">{{ t('pets.districtLabel') }}</span>
          <span class="value">{{ districtLabel(pet.district) }}</span>
        </div>
        <div v-if="pet.reward" class="fact">
          <span class="label">{{ t('pets.rewardLabel') }}</span>
          <span class="value reward">{{ pet.reward }}</span>
        </div>
      </div>

      <section class="sighting-history" aria-labelledby="sighting-history-title">
        <div class="sighting-history-heading">
          <h3 id="sighting-history-title" ref="sightingHistoryHeading" tabindex="-1">{{ t('sightings.history') }}</h3>
          <button v-if="currentStatus !== 'reunited'" class="history-report" type="button" @click="emit('found')">{{ t('feedUsability.reportSighting') }}</button>
        </div>
        <p v-if="sightingsLoading" class="timeline-state" role="status">
          {{ t('sightings.loadingHistory') }}
        </p>
        <p v-else-if="sightingsError" class="timeline-state error" role="alert">
          {{ sightingsError }}
        </p>
        <p v-else-if="sightings.length === 0" class="timeline-state">{{ t('sightings.noHistory') }}</p>
        <template v-else>
          <div class="trajectory-card">
            <div class="trajectory-heading">
              <strong>{{ t('sightings.routeTitle') }}</strong>
              <span>{{ t('sightings.recordedLocations', { count: trajectorySightings.length }, trajectorySightings.length) }}</span>
            </div>
            <p class="trajectory-disclaimer">
              {{ t('sightings.routeDisclaimer') }}
            </p>
            <MapView
              class="trajectory-map"
              :pets="[pet]"
              :sightings="trajectorySightings"
              :center="trajectoryCenter"
              :radius-km="0"
              :focused-sighting-id="activeSightingId"
              @sighting-open="focusTimelineSighting"
            />
          </div>
        <ol class="timeline">
          <li
            v-for="(sighting, index) in trajectorySightings"
            :id="`sighting-${sighting.id}`"
            :key="sighting.id"
            class="timeline-item"
            :class="{ focused: activeSightingId === sighting.id }"
            tabindex="0"
            @click="focusMapSighting(sighting.id)"
            @keydown.enter.self.prevent="focusMapSighting(sighting.id)"
            @keydown.space.self.prevent="focusMapSighting(sighting.id)"
          >
            <span class="timeline-dot" :class="{ latest: index === trajectorySightings.length - 1 }" aria-hidden="true" />
            <div class="timeline-content">
              <div class="sighting-summary">
                <div class="sighting-area-row">
                  <span
                    class="sighting-order"
                    :class="{ latest: index === trajectorySightings.length - 1 }"
                  >
                    {{ index === trajectorySightings.length - 1 ? t('sightings.latestBadge') : `#${index + 1}` }}
                  </span>
                  <strong class="sighting-area">{{ sighting.locationName || t('sightings.locationNotProvided') }}</strong>
                  <span v-if="sighting.locationPrecision === 'approximate'" class="sighting-precision">{{ t('feedUsability.approximate') }}</span>
                </div>
                <time
                  v-if="sighting.sightedAt || sighting.createdAt"
                  class="sighting-time"
                  :datetime="String(sighting.sightedAt || sighting.createdAt)"
                >
                  {{ formatDateTime(sighting.sightedAt || sighting.createdAt, REPORT_TIME_ZONE) }}
                </time>
                <span v-else class="sighting-time">{{ t('common.unknown') }}</span>
              </div>
              <div v-if="structuredTagsFor(sighting).length > 0" class="sighting-tags">
                <span
                  v-for="tag in structuredTagsFor(sighting)"
                  :key="tag.key"
                  class="sighting-tag"
                  :class="`tone-${tag.tone}`"
                >
                  {{ tag.label }}
                </span>
              </div>
              <div v-if="sighting.note?.trim() || sightingPhotoUrl(sighting)" class="sighting-evidence">
                <p v-if="sighting.note?.trim()" class="sighting-note">{{ sighting.note }}</p>
                <div v-if="sightingPhotoUrl(sighting)" class="sighting-thumbnail" role="img" :aria-label="t('sightings.photoOf', { name: pet.name })">
                  <ManagedImage
                    :src="sightingPhotoUrl(sighting)"
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                    @error="markSightingPhotoFailed(sightingImageKey(sighting))"
                  />
                </div>
              </div>
              <div v-if="sighting.id" class="verification-row">
                <button
                  class="confirm-button"
                  :class="{ confirmed: sighting.confirmedByMe }"
                  type="button"
                  :disabled="sighting.confirmedByMe || confirmingSightings.has(sighting.id)"
                  :aria-pressed="Boolean(sighting.confirmedByMe)"
                  @click.stop="confirmSightingEntry(sighting)"
                >
                  <AppIcon name="check" :size="15" />
                  {{
                    sighting.confirmedByMe
                      ? t('sightings.confirmed')
                      : confirmingSightings.has(sighting.id)
                        ? t('sightings.confirming')
                        : t('sightings.sawToo')
                  }}
                </button>
                <span v-if="(sighting.confirmationCount || 0) > 0" class="confirmation-count">
                  {{ t('sightings.confirmations', { count: sighting.confirmationCount }, sighting.confirmationCount!) }}
                </span>
                <span v-if="user && sighting.canEdit === true" class="your-sighting">{{ t('sightingPrivacy.yourSighting') }}</span>
                <details
                  :key="`${user?.id || 'guest'}-${sighting.id}`"
                  class="sighting-menu"
                  @click.stop
                  @keydown.stop
                  @keydown.esc.prevent="closeSightingMenu"
                >
                  <summary :aria-label="t('sightingPrivacy.options')" :title="t('sightingPrivacy.options')">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
                  </summary>
                  <div class="sighting-menu-panel">
                    <ContentImageEditor v-if="user && sighting.canEdit === true" class="sighting-photo-editor" type="sighting" :id="sighting.id" @updated="images => updateSightingImage(sighting.id, images)" />
                    <p v-if="user && sighting.canEdit === true" class="sharing-warning">{{ t('sightingPrivacy.sharingWarning') }}</p>
                    <SafetyActions
                      compact
                      report-only
                      target-type="sighting"
                      :report-label="t('feedUsability.reportThisSighting')"
                      :target-id="sighting.id"
                      :user="user"
                      @auth-needed="emit('auth-needed')"
                    />
                  </div>
                </details>
              </div>
              <p
                v-if="sighting.id && confirmationErrors[sighting.id]"
                class="confirmation-error"
                role="alert"
              >
                {{ confirmationErrors[sighting.id] }}
              </p>
            </div>
          </li>
        </ol>
        </template>
      </section>

      <h3>{{ t('pets.about', { name: pet.name }) }}</h3>
      <p class="desc">{{ pet.description }}</p>

      <div class="owner">
        <div
          class="owner-info"
        >
          <span class="owner-name">{{ pet.owner }}</span>
          <span class="owner-role">{{ t('pets.ownerPosted', { time: pet.createdAt ? formatRelativeDate(pet.createdAt) : pet.postedAgo }) }}</span>
        </div>
        <div class="contact-actions">
          <button
            v-if="canMessageOwner"
            class="contact-action message"
            type="button"
            :aria-label="t('pets.messageOwner', { owner: pet.owner || t('pets.unknownPet') })"
            @click="emit('chat')"
          >
            {{ t('messages.message') }}
          </button>
          <a
            v-if="contactActions"
            class="contact-action call"
            :href="contactActions.callHref"
            :aria-label="t('pets.callOwner', { owner: pet.owner || t('pets.unknownPet') })"
          >
            <AppIcon name="phone" :size="19" />
          </a>
          <a
            v-if="contactActions"
            class="contact-action whatsapp"
            :href="contactActions.whatsappHref"
            target="_blank"
            rel="noopener noreferrer"
            :aria-label="t('pets.whatsappOwner', { owner: pet.owner || t('pets.unknownPet') })"
          >
            WhatsApp
          </a>
        </div>
        <span v-if="!canMessageOwner" class="contact-unavailable">{{ t('pets.yourReport') }}</span>
        <span
          v-else-if="!contactActions"
          class="contact-unavailable"
          :aria-label="t('pets.messagesOnlyA11y')"
        >
          {{ t('pets.messagesOnly') }}
        </span>
      </div>

      <SafetyActions
        v-if="!isOwner && pet.reportedBy"
        target-type="pet"
        :target-id="pet.id"
        :subject-user-id="pet.reportedBy"
        :subject-label="pet.owner"
        :user="user"
        :blocked="blockedOwner"
        @auth-needed="emit('auth-needed')"
        @blocked="blockedOwner = true"
      />

      <button
        v-if="isOwner && ['lost', 'sighted'].includes(currentStatus)"
        class="reunited-cta"
        type="button"
        @click="showReunionConfirm = true"
      >
        <span aria-hidden="true">🎉</span>
        {{ t('pets.markReunited') }}
      </button>
      <p v-if="reunionError" class="reunion-error" role="alert">{{ reunionError }}</p>

      <button
        v-if="currentStatus !== 'reunited'"
        class="found-cta"
        type="button"
        @click="emit('found')"
      >
        <AppIcon name="eye" :size="20" />
        {{ t('sightings.report') }}
      </button>
      <button v-else class="found-cta sightings-closed" type="button" disabled>
        <AppIcon name="check" :size="20" />
        {{ t('pets.sightingsClosed') }}
      </button>
    </div>

    <Transition name="fade">
      <div
        v-if="showReunionConfirm"
        class="reunion-scrim"
        @click.self="closeReunionConfirmation"
      >
        <section
          class="reunion-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reunion-dialog-title"
        >
          <span class="reunion-dialog-icon" aria-hidden="true">🎉</span>
          <h2 id="reunion-dialog-title">{{ t('pets.reunionQuestion') }}</h2>
          <p>{{ t('pets.reunionHelp', { name: pet.name }) }}</p>
          <div class="reunion-dialog-actions">
            <button
              class="cancel-reunion"
              type="button"
              :disabled="reunionSaving"
              @click="closeReunionConfirmation"
            >
              {{ t('pets.notYet') }}
            </button>
            <button
              class="confirm-reunion"
              type="button"
              :disabled="reunionSaving"
              @click="confirmReunion"
            >
              {{ reunionSaving ? t('pets.updating') : t('pets.yesHome') }}
            </button>
          </div>
        </section>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { isValidDistance } from '../utils/distance'
import { REPORT_TIME_ZONE } from '../utils/hongKongDateTime'
import ManagedImage from "./ManagedImage.vue"
import { displayImageUrl, storedPostPhotos } from '../utils/imagePresentation'
import PostPhotoEditor from './PostPhotoEditor.vue'
import PostPhotoGallery from './PostPhotoGallery.vue'
import ContentImageEditor from './ContentImageEditor.vue'
import type { ManagedImage as ManagedImageData } from '../services/api'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type { Pet, Sighting } from '../types/pet'
import type { User } from '../types/user'
import { confirmSighting, getPetSightings, updatePetStatus } from '../services/api'
import { captureAuthContext, isAuthContextCurrent } from '../services/authSession'
import { useSavedPets } from '../composables/useSavedPets'
import { createContactActions } from '../utils/contact'
import { normalizeSightingHistory } from '../utils/sightings'
import AppIcon from './AppIcon.vue'
import MapView from './MapView.vue'
import SafetyActions from './SafetyActions.vue'
import { translateApiError, useAppI18n } from '../i18n'
import {
  districtLabel,
  formatDateTime,
  formatRelativeDate,
  petStatusLabel,
  sightingConditionLabel,
  sightingConfidenceLabel,
  sightingMovementLabel,
  speciesLabel,
} from '../i18n/formatters'

const props = defineProps<{
  pet: Pet
  user?: User | null
  focusSightingId?: string
  focusSightings?: boolean
}>()
const emit = defineEmits<{
  close: []
  found: []
  poster: []
  chat: []
  'auth-needed': []
  'status-updated': [pet: Pet]
}>()

const { isSaved, toggleSave } = useSavedPets()
const { t } = useAppI18n()

const sightings = ref<Sighting[]>([])
const sightingHistoryHeading = ref<HTMLElement | null>(null)
const sightingsLoading = ref(true)
const sightingsError = ref('')
const failedSightingPhotos = ref<Set<string>>(new Set())
const confirmingSightings = ref<Set<string>>(new Set())
const confirmationErrors = ref<Record<string, string>>({})
const currentStatus = ref<Pet['status']>(props.pet.status)
const showReunionConfirm = ref(false)
const reunionSaving = ref(false)
const reunionError = ref('')
const showCelebration = ref(false)
const blockedOwner = ref(Boolean(props.pet.interactionBlocked))
const activeSightingId = ref<string | undefined>(props.focusSightingId)
function updatePetImages(images: {url:string}[]) {
  emit('status-updated', { ...props.pet, photo: images[0]?.url || '', photos: images.map((image) => image.url) })
}
function updateSightingImage(id: string, images: ManagedImageData[]) {
  if (!props.user || !sightings.value.some(sighting => sighting.id === id && sighting.canEdit === true)) return
  sightings.value = sightings.value.map((sighting) => sighting.id === id ? { ...sighting, photo: images[0]?.url || '' } : sighting)
  failedSightingPhotos.value = new Set()
}
const isOwner = computed(() => {
  const legacyUserId = (props.user as (User & { _id?: string }) | null | undefined)?._id
  const userId = props.user?.id || legacyUserId
  return Boolean(userId && props.pet.reportedBy && String(props.pet.reportedBy) === String(userId))
})
const statusLabel = computed(() => petStatusLabel(currentStatus.value))
const trajectorySightings = computed(() => normalizeSightingHistory(sightings.value))
const trajectoryCenter = computed(() => {
  const first = trajectorySightings.value.find((sighting) => sighting.coordinates?.length === 2)
  if (first) return { lat: first.coordinates[1], lng: first.coordinates[0] }
  if (props.pet.coordinates?.length === 2) {
    return { lat: props.pet.coordinates[1], lng: props.pet.coordinates[0] }
  }
  return null
})
const contactActions = computed(() => {
  if (blockedOwner.value) return null
  if (!props.pet.canViewContact) return null
  const location = props.pet.location ? `, ${t('pets.lastSeenAt', { location: props.pet.location })}` : ''
  const message = t('pets.contactMessage', { name: props.pet.name, location })
  return createContactActions(props.pet.ownerPhone, message)
})
const canMessageOwner = computed(() => !isOwner.value && !blockedOwner.value)


watch(
  () => props.pet.status,
  (status) => {
    currentStatus.value = status
  },
)

let disposed = false
let reunionRequestSequence = 0

watch(
  () => props.pet.id,
  () => {
    reunionRequestSequence += 1
    blockedOwner.value = Boolean(props.pet.interactionBlocked)
    showReunionConfirm.value = false
    reunionSaving.value = false
    reunionError.value = ''
    showCelebration.value = false
  },
)

function closeReunionConfirmation() {
  if (reunionSaving.value) return
  showReunionConfirm.value = false
}

async function confirmReunion() {
  if (!isOwner.value || !['lost', 'sighted'].includes(currentStatus.value) || reunionSaving.value) return

  const petId = props.pet.id
  const userId = props.user?.id
  const context = captureAuthContext()
  const sequence = ++reunionRequestSequence
  const active = () =>
    !disposed
    && sequence === reunionRequestSequence
    && props.pet.id === petId
    && props.user?.id === userId
    && isAuthContextCurrent(context)

  reunionSaving.value = true
  reunionError.value = ''
  try {
    const updatedPet = await updatePetStatus(petId, 'reunited')
    if (!active()) return
    currentStatus.value = updatedPet.status
    showReunionConfirm.value = false
    showCelebration.value = true
    emit('status-updated', updatedPet)
  } catch (error) {
    if (!active()) return
    reunionError.value = translateApiError(error, 'errors.markReunited')
    showReunionConfirm.value = false
  } finally {
    if (active()) reunionSaving.value = false
  }
}

type StructuredSightingTag = {
  key: string
  label: string
  tone: 'teal' | 'warning' | 'urgent' | 'info' | 'neutral' | 'strong'
}

function structuredTagsFor(entry: Sighting): StructuredSightingTag[] {
  const tags: StructuredSightingTag[] = []
  const conditionText = sightingConditionLabel(entry.condition)
  if (conditionText && entry.condition) {
    const tone = entry.condition === 'healthy'
      ? 'teal'
      : entry.condition === 'injured'
        ? 'urgent'
        : entry.condition === 'scared'
          ? 'warning'
          : 'neutral'
    tags.push({ key: `condition-${entry.condition}`, label: conditionText, tone })
  }
  const movementText = sightingMovementLabel(entry.movement)
  if (movementText && entry.movement) {
    const tone = entry.movement === 'secured'
      ? 'teal'
      : entry.movement === 'unknown'
        ? 'neutral'
        : 'info'
    tags.push({ key: `movement-${entry.movement}`, label: movementText, tone })
  }
  const confidenceText = sightingConfidenceLabel(entry.confidence)
  if (confidenceText && entry.confidence) {
    const tone = entry.confidence === 'certain' ? 'strong' : 'neutral'
    tags.push({ key: `confidence-${entry.confidence}`, label: confidenceText, tone })
  }
  return tags
}

function sightingPhotoUrl(sighting: Sighting): string {
  return failedSightingPhotos.value.has(sightingImageKey(sighting)) ? '' : displayImageUrl(sighting.photo)
}

function markSightingPhotoFailed(id: string) {
  failedSightingPhotos.value = new Set([...failedSightingPhotos.value, id])
}

function sightingImageKey(sighting: Sighting): string {
  return sighting.id
}

function closeSightingMenu(event: KeyboardEvent) {
  const menu = event.currentTarget as HTMLDetailsElement
  menu.open = false
  menu.querySelector('summary')?.focus()
}

async function confirmSightingEntry(sighting: Sighting) {
  const sightingId = sighting.id
  if (!sightingId || sighting.confirmedByMe || confirmingSightings.value.has(sightingId)) {
    return
  }
  if (!props.user) {
    emit('auth-needed')
    return
  }

  const request = sightingsRequestSequence, userId = props.user.id
  const active = () => request === sightingsRequestSequence && userId === props.user?.id

  confirmingSightings.value = new Set([...confirmingSightings.value, sightingId])
  const nextErrors = { ...confirmationErrors.value }
  delete nextErrors[sightingId]
  confirmationErrors.value = nextErrors

  try {
    const result = await confirmSighting(props.pet.id, sightingId)
    if (!active()) return
    sighting.confirmationCount = result.confirmationCount
    sighting.confirmedByMe = result.confirmedByMe
  } catch (error) {
    if (!active()) return
    confirmationErrors.value = {
      ...confirmationErrors.value,
      [sightingId]: translateApiError(error, 'errors.confirmSighting'),
    }
  } finally {
    if (active()) {
      const next = new Set(confirmingSightings.value)
      next.delete(sightingId)
      confirmingSightings.value = next
    }
  }
}

async function loadSightings() {
  const request = ++sightingsRequestSequence
  sightingsLoading.value = true
  sightingsError.value = ''
  sightings.value = []
  failedSightingPhotos.value = new Set()
  confirmingSightings.value = new Set()
  confirmationErrors.value = {}
  try {
    const result = await getPetSightings(props.pet.id)
    if (request !== sightingsRequestSequence) return
    sightings.value = normalizeSightingHistory(result)
    await focusRequestedSighting()
  } catch (error) {
    if (request !== sightingsRequestSequence) return
    sightings.value = []
    sightingsError.value = translateApiError(error, 'errors.loadSightings')
  } finally {
    if (request === sightingsRequestSequence) sightingsLoading.value = false
  }
}

let sightingsRequestSequence = 0

async function focusRequestedSighting() {
  if (!props.focusSightingId) return
  activeSightingId.value = props.focusSightingId
  await nextTick()
  document.getElementById(`sighting-${props.focusSightingId}`)?.scrollIntoView({
    behavior: 'smooth',
    block: 'center',
  })
}

async function focusMapSighting(sightingId: string) {
  activeSightingId.value = undefined
  await nextTick()
  activeSightingId.value = sightingId
}

async function focusTimelineSighting(sightingId: string) {
  activeSightingId.value = sightingId
  await nextTick()
  document.getElementById(`sighting-${sightingId}`)?.scrollIntoView({
    behavior: 'smooth',
    block: 'center',
  })
}

async function focusSightingHistory() {
  if (!props.focusSightings) return
  await nextTick()
  sightingHistoryHeading.value?.scrollIntoView({ block: 'start' })
  sightingHistoryHeading.value?.focus({ preventScroll: true })
}

watch(() => props.focusSightings, () => void focusSightingHistory(), { immediate: true })

watch(
  [() => props.pet.id, () => props.user?.id],
  () => {
    reunionRequestSequence += 1
    showReunionConfirm.value = false
    reunionSaving.value = false
    reunionError.value = ''
    sightingsRequestSequence += 1
    sightings.value = []
    void loadSightings()
  },
  { immediate: true },
)
watch(() => props.focusSightingId, () => void focusRequestedSighting())

onBeforeUnmount(() => {
  disposed = true
  reunionRequestSequence += 1
  sightingsRequestSequence += 1
})
</script>

<style scoped>
.hero-placeholder small { color: var(--color-text-secondary); font-size: 13px; text-align: center; }
.detail {
  font-family: var(--font-feed);
  max-width: 480px;
  margin: 0 auto;
  position: fixed;
  inset: 0;
  z-index: 45;
  background: var(--bg);
  overflow-y: auto;
}

.hero {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 220px;
  padding-top: calc(var(--safe-top) + 70px);
  width: 100%;
  overflow: hidden;
  background: var(--color-surface-subtle);
}

.pet-gallery {
  box-sizing: border-box;
  padding: 4px 12px 8px;
}

.pet-gallery :deep(img) {
  width: 100%;
  height: auto;
  max-height: 65svh;
  object-fit: contain;
}

.pet-gallery :deep(nav) {
  margin-top: 8px;
  border-top: 1px solid var(--color-border);
}

.photo-placeholder {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background:
    radial-gradient(circle at 50% 42%, rgba(29, 99, 96, 0.12), transparent 34%),
    var(--color-surface-subtle);
  color: rgba(29, 99, 96, 0.55);
}
.hero-placeholder { position: relative; inset: auto; min-height: 220px; }

.back,
.save,
.share {
  position: absolute;
  top: calc(var(--safe-top) + 14px);
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border: 1px solid var(--control-outline);
  border-radius: 50%;
  background: var(--color-surface);
  color: var(--color-icon-primary);
  box-shadow: var(--shadow-card);
}

.back {
  left: 16px;
}

.save {
  right: 66px;
  color: var(--color-icon-primary);
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.save.saved {
  background: #1d6360;
  color: #fff;
}

.save:active {
  transform: scale(0.94);
}

.share {
  right: 16px;
}

.badge {
  position: static;
  align-self: flex-start;
  margin: 12px 16px;
  padding: 5px 14px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-accent);
  background: var(--status-teal-bg);
}

.badge.lost {
  background: var(--status-coral-bg);
  color: var(--color-text-urgent);
}

.badge.sighted {
  border: 1px solid var(--sighted-outline);
  background: var(--sighted-fill);
  color: var(--sighted-ink);
}

.badge.reunited {
  background: var(--status-teal-bg);
}

.sheet {
  position: relative;
  margin-top: 0;
  background: var(--bg);
  border-radius: 0;
  padding: 10px 16px calc(var(--safe-bottom) + 28px);
  max-width: 480px;
  margin-left: auto;
  margin-right: auto;
}

.grab {
  width: 42px;
  height: 5px;
  border-radius: 999px;
  background: var(--line);
  margin: 0 auto 16px;
}

.celebration-banner {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  margin-bottom: 16px;
  padding: 14px 16px;
  border: 1px solid rgba(29, 99, 96, 0.18);
  border-radius: 14px;
  background: rgba(29, 99, 96, 0.1);
  color: var(--color-text-accent);
}

.celebration-banner > span {
  font-size: 22px;
  line-height: 1;
}

.celebration-banner strong {
  display: block;
  font-size: 14px;
  font-weight: 800;
}

.celebration-banner p {
  margin-top: 3px;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.4;
}

.title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px 12px;
  margin-bottom: 18px;
}

.title-row > div { min-width: 0; overflow-wrap: anywhere; }

h2 {
  font-size: 26px;
  font-weight: 800;
}

.sub {
  color: var(--ink-muted);
  font-size: 14.5px;
  font-weight: 600;
}

.distance {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  padding: 5px 9px;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-surface-subtle);
  color: var(--color-text-primary);
  font-size: 13px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.facts {
  display: flex;
  flex-direction: column;
  gap: 1px;
  background: var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
  margin-bottom: 20px;
}

.fact {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  padding: 13px 16px;
  background: var(--surface);
}

.label {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--ink-muted);
}

.value {
  font-size: 14px;
  font-weight: 700;
  text-align: right;
}

.value.reward {
  color: var(--color-text-urgent);
}

.sighting-history {
  margin-bottom: 20px;
}

.timeline-state {
  padding: 16px;
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--ink-muted);
  font-size: 13.5px;
  font-weight: 700;
  text-align: center;
}

.timeline-state.error {
  color: var(--color-text-urgent);
}

.trajectory-card {
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-card);
}

.trajectory-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin: 0 2px 10px;
}

.trajectory-heading strong {
  font-size: 14px;
}

.trajectory-heading span {
  color: var(--ink-muted);
  font-size: 11.5px;
  font-weight: 700;
}

.trajectory-disclaimer {
  margin: -4px 2px 10px;
  color: var(--ink-muted);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.45;
}

.trajectory-map :deep(.leaflet-map) {
  height: 280px;
}

.timeline {
  list-style: none;
  display: flex;
  flex-direction: column;
  margin-top: 14px;
}

.timeline-item {
  position: relative;
  display: grid;
  grid-template-columns: 18px 1fr;
  gap: 10px;
  padding-bottom: 14px;
}

.timeline-item:focus-visible {
  outline: 3px solid var(--color-focus);
  outline-offset: 3px;
  border-radius: 14px;
}

.timeline-item.focused .timeline-content {
  background: var(--color-surface-selected);
  box-shadow: inset 3px 0 var(--color-border-accent);
}

.timeline-item:not(:last-child)::before {
  content: '';
  position: absolute;
  top: 16px;
  bottom: 0;
  left: 7px;
  width: 2px;
  background: var(--line);
}

.timeline-dot {
  width: 16px;
  height: 16px;
  margin-top: 14px;
  border: 4px solid var(--teal-soft);
  border-radius: 50%;
  background: var(--teal);
  z-index: 1;
}

.timeline-content {
  min-width: 0;
  padding: 12px 13px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-elevated);
  box-shadow: none;
}

.timeline-dot.latest {
  border-color: var(--status-teal-bg);
  background: var(--color-border-accent);
}

.sighting-history-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin-bottom: 16px;
}
.sighting-history-heading h3 { scroll-margin-top: 20px; }
.history-report {
  min-height: 44px;
  max-width: 100%;
  padding: 8px 14px;
  border: 1px solid var(--action-fill);
  border-radius: var(--radius-sm);
  background: var(--action-fill);
  color: var(--action-text);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.history-report:focus-visible, .sighting-history-heading h3:focus-visible { outline: 3px solid var(--color-focus); outline-offset: 3px; }
.sighting-summary { display: grid; gap: 4px; }
.sighting-area-row { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 7px; min-width: 0; }
.sighting-order {
  flex-shrink: 0;
  padding: 2px 7px;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-surface-subtle);
  color: var(--color-text-secondary);
  font-size: 10.5px;
  font-weight: 800;
  line-height: 1.3;
}
.sighting-order.latest {
  border-color: var(--sighted-outline);
  background: var(--sighted-fill);
  color: var(--sighted-ink);
}
.sighting-area { color: var(--color-text-primary); font-size: 14px; line-height: 1.4; overflow-wrap: anywhere; }
.sighting-precision { flex-shrink: 0; padding: 2px 7px; border-radius: 999px; background: var(--color-surface-selected); color: var(--color-text-muted); font-size: 10.5px; font-weight: 600; }
.sighting-time { color: var(--color-text-muted); font-size: 11.5px; line-height: 1.4; }
.sighting-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.sighting-tag {
  max-width: 100%;
  padding: 3px 9px;
  border: 1px solid transparent;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.sighting-tag.tone-teal {
  background: var(--status-teal-bg);
  color: var(--color-text-accent);
}
.sighting-tag.tone-info {
  border-color: var(--sighted-outline);
  background: var(--sighted-fill);
  color: var(--sighted-ink);
}
.sighting-tag.tone-warning {
  border-color: color-mix(in srgb, var(--warning) 42%, var(--color-border));
  background: color-mix(in srgb, var(--warning) 14%, var(--color-surface));
  color: var(--color-text-primary);
}
.sighting-tag.tone-urgent {
  background: var(--status-coral-bg);
  color: var(--color-text-urgent);
}
.sighting-tag.tone-strong {
  border-color: var(--color-border);
  background: var(--color-surface-subtle);
  color: var(--color-text-primary);
}
.sighting-tag.tone-neutral {
  border-color: var(--color-border);
  background: var(--color-surface-subtle);
  color: var(--color-text-secondary);
}
.sighting-evidence {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 10px;
  padding: 9px 10px;
  border-radius: var(--radius-sm);
  background: var(--color-surface-subtle);
}
.sighting-evidence .sighting-note { flex: 1; min-width: 0; margin: 0; color: var(--color-text-primary); white-space: pre-wrap; overflow-wrap: anywhere; }
.your-sighting {
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--status-teal-bg);
  color: var(--color-text-accent);
  font-size: 11.5px;
  font-weight: 700;
}
.sighting-menu { position: relative; margin-left: auto; }
.sighting-menu[open] { z-index: 10; }
.sighting-menu > summary { display: grid; place-items: center; width: 44px; height: 44px; border: 1px solid var(--control-outline); border-radius: var(--radius-sm); background-color: var(--color-surface-elevated); color: var(--color-text-primary); cursor: pointer; list-style: none; }
.sighting-menu > summary::-webkit-details-marker { display: none; }
.sighting-menu > summary:hover, .sighting-menu[open] > summary { background: var(--color-surface-selected); color: var(--color-text-accent); }
.sighting-menu > summary:focus-visible, .confirm-button:focus-visible { outline: 3px solid var(--color-focus); outline-offset: 2px; }
.sighting-menu-panel { position: absolute; right: 0; top: calc(100% + 4px); width: min(280px, calc(100vw - 72px)); max-height: 60dvh; overflow-y: auto; padding: 8px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface-elevated); box-shadow: var(--shadow-card); }
.sighting-photo-editor { padding: 0 8px; }
.sighting-photo-editor :deep(summary) { min-height: 44px; font-size: 12px; }
.sighting-menu-panel :deep(.safety-actions) { justify-content: flex-start; }
.sighting-menu-panel :deep(.safety-link) { min-height: 44px; text-align: left; white-space: normal; }
.sighting-menu-panel .sharing-warning { padding: 0 8px 6px; font-size: 12px; }

.timeline-content p {
  margin-top: 5px;
  color: var(--ink-muted);
  font-size: 13px;
  line-height: 1.45;
}

.sighting-thumbnail {
  position: relative;
  flex-shrink: 0;
  width: 64px;
  height: 64px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  background: var(--color-surface-subtle);
}

.sighting-thumbnail img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.verification-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--divider);
}

.confirmation-count {
  color: var(--ink-muted);
  font-size: 11.5px;
  font-weight: 700;
}

.confirm-button {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 13px;
  border: 1px solid var(--control-outline);
  border-radius: 999px;
  background: var(--color-surface-elevated);
  color: var(--color-text-primary);
  font-size: 12px;
  font-weight: 800;
  transition:
    transform 0.2s cubic-bezier(0.4, 0, 0.2, 1),
    background-color 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.confirm-button:not(:disabled):active {
  transform: scale(0.98);
}

.confirm-button.confirmed {
  background: #1d6360;
  color: #fff;
}

.confirm-button:disabled {
  cursor: default;
  border-color: var(--color-disabled-border);
  background: var(--color-disabled-surface);
  color: var(--color-disabled-text);
}

.confirmation-error {
  margin-top: 8px;
  color: var(--color-text-urgent);
  font-size: 11.5px;
  font-weight: 700;
}

h3 {
  font-size: 16px;
  font-weight: 800;
  margin-bottom: 6px;
}

.desc {
  font-size: 14.5px;
  color: var(--ink-muted);
  line-height: 1.6;
  margin-bottom: 20px;
}

.owner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 12px;
  background: var(--surface);
  border-radius: var(--radius-md);
  padding: 14px 16px;
  box-shadow: var(--shadow-card);
  margin-bottom: 20px;
}

.owner-info {
  display: flex;
  flex-direction: column;
  flex: 1 1 140px;
  min-width: 0;
  padding: 0;
  background: transparent;
  color: inherit;
  text-align: left;
}

.contact-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  flex-shrink: 1;
}

.contact-action.message {
  min-width: 92px;
  padding: 0 14px;
  border: 1px solid var(--control-outline);
  border-radius: 999px;
  background: #1d6360;
  color: #fff;
  font-size: 12.5px;
  font-weight: 800;
}

.owner-name {
  font-weight: 800;
  font-size: 15px;
}

.owner-role {
  font-size: 13px;
  color: var(--ink-muted);
  font-weight: 600;
}

.contact-action {
  min-height: 46px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 800;
  text-decoration: none;
  transition:
    transform 0.18s ease,
    box-shadow 0.18s ease,
    background-color 0.18s ease;
}

.contact-action:active {
  transform: scale(0.96);
}

.call {
  width: 46px;
  border: 1px solid var(--control-outline);
  background: var(--teal);
  color: #fff;
  box-shadow: 0 5px 14px rgba(29, 99, 96, 0.2);
}

.whatsapp {
  padding: 0 13px;
  border: 1px solid var(--control-outline);
  background: var(--color-surface-elevated);
  color: var(--color-text-primary);
}

.contact-unavailable {
  flex: 1 0 100%;
  min-width: 0;
  color: var(--ink-muted);
  font-size: 11.5px;
  font-weight: 700;
  line-height: 1.5;
  text-align: left;
  overflow-wrap: anywhere;
}

/* Dark-only card grouping; the existing light layout and distance badge stay unchanged. */
html[data-theme='dark'] .facts,
html[data-theme='dark'] .owner {
  padding: 16px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface-elevated) !important;
  box-shadow: none;
}

html[data-theme='dark'] .facts { gap: 0; }
html[data-theme='dark'] .fact {
  display: grid;
  grid-template-columns: minmax(0, .7fr) minmax(0, 1.3fr);
  align-items: start;
  gap: 12px;
  padding: 10px 0;
  background-color: transparent !important;
}
html[data-theme='dark'] .fact:first-child { padding-top: 0; }
html[data-theme='dark'] .fact:last-child { padding-bottom: 0; }
html[data-theme='dark'] .fact + .fact { border-top: 1px solid var(--divider); }
html[data-theme='dark'] .fact .label,
html[data-theme='dark'] .fact .value {
  min-width: 0;
  white-space: normal;
  overflow-wrap: anywhere;
}
html[data-theme='dark'] .owner-info { gap: 4px; overflow-wrap: anywhere; }
html[data-theme='dark'] .contact-action.message { max-width: 100%; padding: 10px 14px; white-space: normal; line-height: 1.4; }

.reunited-cta {
  width: 100%;
  min-height: 52px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-bottom: 10px;
  border: 1px solid var(--control-outline);
  border-radius: var(--radius-md);
  background: rgba(29, 99, 96, 0.1);
  color: var(--color-icon-primary);
  font-size: 15px;
  font-weight: 800;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.reunited-cta:active {
  transform: scale(0.98);
  background: rgba(29, 99, 96, 0.16);
}

.reunion-error {
  margin: 0 4px 10px;
  color: var(--color-text-urgent);
  font-size: 12.5px;
  font-weight: 700;
  text-align: center;
}

.found-cta {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  padding: 17px 0;
  border-radius: var(--radius-md);
  background: var(--teal);
  color: #fff;
  font-size: 16px;
  font-weight: 800;
  box-shadow: var(--shadow-float);
  transition: transform 0.15s ease;
}

.found-cta:active {
  transform: scale(0.98);
}

.found-cta.sightings-closed {
  background: rgba(29, 99, 96, 0.12);
  color: var(--color-text-accent);
  box-shadow: none;
  cursor: not-allowed;
  opacity: 1;
}

.reunion-scrim {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 22px;
  background: rgba(20, 35, 34, 0.52);
  backdrop-filter: blur(3px);
}

.reunion-dialog {
  width: min(100%, 400px);
  padding: 24px 20px 20px;
  border-radius: 18px;
  background: var(--color-surface-elevated);
  color: var(--color-text-primary);
  box-shadow: 0 22px 60px rgba(20, 35, 34, 0.3);
  text-align: center;
}

.reunion-dialog-icon {
  width: 54px;
  height: 54px;
  display: grid;
  place-items: center;
  margin: 0 auto 12px;
  border-radius: 50%;
  background: rgba(29, 99, 96, 0.1);
  font-size: 26px;
}

.reunion-dialog h2 {
  color: var(--ink);
  font-size: 20px;
  line-height: 1.25;
}

.reunion-dialog > p {
  margin: 9px auto 20px;
  max-width: 330px;
  color: var(--ink-muted);
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.5;
}

.reunion-dialog-actions {
  display: grid;
  grid-template-columns: 1fr 1.35fr;
  gap: 10px;
}

.reunion-dialog-actions button {
  min-height: 46px;
  border-radius: 12px;
  font-size: 13.5px;
  font-weight: 800;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.reunion-dialog-actions button:not(:disabled):active {
  transform: scale(0.98);
}

.reunion-dialog-actions button:disabled {
  cursor: wait;
  border-color: var(--color-disabled-border);
  background: var(--color-disabled-surface);
  color: var(--color-disabled-text);
  box-shadow: none;
}

.cancel-reunion {
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink-muted);
}

.confirm-reunion {
  background: #1d6360;
  color: #fff;
  box-shadow: 0 8px 20px rgba(29, 99, 96, 0.24);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
