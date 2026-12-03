<template>
  <section class="location-picker" aria-labelledby="sighting-location-title">
    <header class="location-heading">
      <div>
        <span class="required-label">{{ t('sightings.required') }}</span>
        <h3 id="sighting-location-title">{{ title }}</h3>
      </div>
      <button
        v-if="modelValue"
        class="change-location"
        type="button"
        :disabled="disabled"
        @click="changeLocation"
      >
        {{ t('sightings.changeLocation') }}
      </button>
    </header>

    <p class="location-guidance">
      {{ guidance || t('sightings.pickerGuidance') }}
    </p>

    <div
      ref="mapElement"
      class="picker-map"
      role="application"
      :aria-label="mapLabel || t('sightings.mapPickerLabel')"
    />

    <button
      class="current-location"
      type="button"
      :disabled="locating || disabled"
      @click="useCurrentLocation"
    >
      <AppIcon name="pin" :size="18" />
      {{ locating ? t('sightings.findingLocation') : t('sightings.useCurrentLocation') }}
    </button>

    <div class="coordinate-fields" :aria-label="fineTuneLabel || t('sightings.fineTune')">
      <label>
        <span>{{ t('sightings.latitude') }}</span>
        <input
          v-model="latitudeInput"
          inputmode="decimal"
          autocomplete="off"
          placeholder="22.3193"
          :disabled="disabled"
          @input="applyCoordinateInputs"
        />
      </label>
      <label>
        <span>{{ t('sightings.longitude') }}</span>
        <input
          v-model="longitudeInput"
          inputmode="decimal"
          autocomplete="off"
          placeholder="114.1694"
          :disabled="disabled"
          @input="applyCoordinateInputs"
        />
      </label>
    </div>

    <p v-if="locationError" class="location-message error" role="alert">
      {{ locationError }}
    </p>
    <p v-else-if="draftLocation" class="location-summary" role="status">
      <strong>{{ modelValue ? t('sightings.confirmedPoint') : t('sightings.selectedPoint') }}</strong>
      <span>{{ formattedCoordinates }}</span>
    </p>
    <p v-else class="location-message" role="status">
      {{ t('sightings.pickerHelp') }}
    </p>

    <button
      class="confirm-location"
      type="button"
      :disabled="disabled || !draftLocation || Boolean(modelValue)"
      @click="confirmLocation"
    >
      <AppIcon name="check" :size="18" />
      {{ modelValue ? t('sightings.locationConfirmed') : (confirmLabel || t('sightings.confirmLocation')) }}
    </button>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { getCurrentLocation } from '../services/geolocation'
import AppIcon from './AppIcon.vue'
import { useAppI18n } from '../i18n'
import { captureAuthContext, isAuthContextCurrent } from '../services/authSession'

type CoordinatePair = [number, number]

const props = defineProps<{
  modelValue: CoordinatePair | null
  initialCenter?: CoordinatePair | null
  title?: string
  guidance?: string
  confirmLabel?: string
  mapLabel?: string
  fineTuneLabel?: string
  selectRequiredMessage?: string
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [coordinates: CoordinatePair | null]
}>()
const { t } = useAppI18n()

const HONG_KONG_CENTER: CoordinatePair = [114.1694, 22.3193]
const title = computed(() => props.title || t('sightings.whereSeen'))
const mapElement = ref<HTMLElement | null>(null)
const draftLocation = ref<CoordinatePair | null>(props.modelValue)
const longitudeInput = ref(props.modelValue ? String(props.modelValue[0]) : '')
const latitudeInput = ref(props.modelValue ? String(props.modelValue[1]) : '')
const locating = ref(false)
const locationError = ref('')

let map: L.Map | null = null
let marker: L.Marker | null = null
let selectionVersion = 0
let disposed = false

const formattedCoordinates = computed(() => {
  if (!draftLocation.value) return ''
  return `${draftLocation.value[1].toFixed(5)}, ${draftLocation.value[0].toFixed(5)}`
})

function validCoordinates(value: unknown): value is CoordinatePair {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number' &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1]) &&
    value[0] >= -180 &&
    value[0] <= 180 &&
    value[1] >= -90 &&
    value[1] <= 90
  )
}

function markerIcon() {
  return L.divIcon({
    className: '',
    html: '<span class="pawradar-sighting-picker-pin" aria-hidden="true"></span>',
    iconSize: [34, 42],
    iconAnchor: [17, 42],
  })
}

function renderMarker(centerMap = false) {
  if (!map || !draftLocation.value) return
  const latLng: L.LatLngExpression = [draftLocation.value[1], draftLocation.value[0]]
  if (!marker) {
    marker = L.marker(latLng, { draggable: !props.disabled, icon: markerIcon() }).addTo(map)
    marker.on('dragend', () => {
      const position = marker?.getLatLng()
      if (position) selectDraft([position.lng, position.lat], false)
    })
  } else {
    marker.setLatLng(latLng)
  }
  if (centerMap) map.setView(latLng, Math.max(map.getZoom(), 16))
}

function selectDraft(coordinates: CoordinatePair, centerMap = true, syncInputs = true) {
  if (disposed || props.disabled || !validCoordinates(coordinates)) return
  selectionVersion++
  locating.value = false
  draftLocation.value = coordinates
  if (syncInputs) {
    longitudeInput.value = coordinates[0].toFixed(6)
    latitudeInput.value = coordinates[1].toFixed(6)
  }
  locationError.value = ''
  if (props.modelValue) emit('update:modelValue', null)
  renderMarker(centerMap)
}

function applyCoordinateInputs() {
  if (props.disabled) return
  selectionVersion++
  locating.value = false
  if (props.modelValue) emit('update:modelValue', null)
  const longitude = Number(longitudeInput.value)
  const latitude = Number(latitudeInput.value)
  const coordinates: CoordinatePair = [longitude, latitude]
  if (
    !longitudeInput.value.trim() ||
    !latitudeInput.value.trim() ||
    !validCoordinates(coordinates)
  ) {
    draftLocation.value = null
    marker?.off()
    marker?.remove()
    marker = null
    locationError.value = t('sightings.invalidCoordinates')
    return
  }
  selectDraft(coordinates, true, false)
}

async function useCurrentLocation() {
  if (locating.value || props.disabled) return
  const version = ++selectionVersion
  const context = captureAuthContext()
  const active = () => !disposed && version === selectionVersion && !props.disabled && isAuthContextCurrent(context)
  locating.value = true
  locationError.value = ''
  try {
    const { lng, lat } = await getCurrentLocation()
    if (!active()) return
    const coordinates: CoordinatePair = [lng, lat]
    if (!validCoordinates(coordinates)) throw new Error('Invalid location coordinates')
    selectDraft(coordinates)
  } catch {
    if (active()) locationError.value = t('sightings.geolocationUnavailable')
  } finally {
    if (!disposed && version === selectionVersion) locating.value = false
  }
}

function confirmLocation() {
  if (props.disabled || disposed) return
  if (!draftLocation.value) {
    locationError.value = props.selectRequiredMessage || t('sightings.selectBeforeContinue')
    return
  }
  emit('update:modelValue', [...draftLocation.value] as CoordinatePair)
}

function changeLocation() {
  if (props.disabled) return
  selectionVersion++
  locating.value = false
  emit('update:modelValue', null)
  locationError.value = ''
  marker?.dragging?.enable()
}

function initializeMap() {
  if (!mapElement.value) return
  const displayCenter = validCoordinates(props.modelValue)
    ? props.modelValue
    : validCoordinates(props.initialCenter)
      ? props.initialCenter
      : HONG_KONG_CENTER
  map = L.map(mapElement.value, {
    center: [displayCenter[1], displayCenter[0]],
    zoom: props.modelValue ? 16 : 13,
  })
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors',
  }).addTo(map)
  map.on('click', (event: L.LeafletMouseEvent) => {
    selectDraft([event.latlng.lng, event.latlng.lat], false)
  })
  renderMarker()
  window.requestAnimationFrame(() => map?.invalidateSize())
}

watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) marker?.dragging?.disable()
    else marker?.dragging?.enable()
  },
)

watch(
  () => props.modelValue,
  (coordinates) => {
    if (!validCoordinates(coordinates)) return
    draftLocation.value = [...coordinates]
    longitudeInput.value = coordinates[0].toFixed(6)
    latitudeInput.value = coordinates[1].toFixed(6)
    renderMarker()
  },
)

onMounted(() => {
  try { initializeMap() }
  catch {
    map?.remove()
    map = null
    locationError.value = t('reportLocation.mapUnavailable')
  }
})

onBeforeUnmount(() => {
  disposed = true
  selectionVersion++
  marker?.off()
  marker = null
  map?.remove()
  map = null
})
</script>

<style scoped>
.location-picker {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 14px;
  padding: 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-subtle);
}

.location-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.location-heading h3 {
  margin-top: 3px;
  color: var(--color-text-primary);
  font-size: 15px;
  line-height: 1.3;
}

.required-label {
  color: var(--color-text-urgent);
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.change-location {
  min-height: 38px;
  padding: 0 10px;
  border-radius: 999px;
  background: rgba(29, 99, 96, 0.1);
  color: var(--color-text-accent);
  font-size: 11.5px;
  font-weight: 800;
}

.location-guidance,
.location-message,
.location-summary {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.5;
}

.picker-map {
  width: 100%;
  height: 230px;
  overflow: hidden;
  border-radius: 14px;
  background: var(--color-surface-selected);
}

.current-location,
.confirm-location {
  min-height: 46px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  border-radius: 12px;
  font-size: 13px;
  font-weight: 800;
  transition: transform 0.2s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s ease;
}

.current-location {
  border: 1px solid rgba(29, 99, 96, 0.18);
  background: var(--color-surface-elevated);
  color: var(--color-icon-primary);
}

.confirm-location {
  background: #1d6360;
  color: #fff;
  box-shadow: 0 7px 18px rgba(29, 99, 96, 0.2);
}

.current-location:not(:disabled):active,
.confirm-location:not(:disabled):active,
.change-location:active {
  transform: scale(0.98);
}

.current-location:disabled,
.confirm-location:disabled {
  cursor: not-allowed;
  border-color: var(--color-disabled-border);
  background: var(--color-disabled-surface);
  color: var(--color-disabled-text);
  box-shadow: none;
}

.coordinate-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 9px;
}

.coordinate-fields label {
  display: flex;
  flex-direction: column;
  gap: 5px;
  color: var(--color-text-muted);
  font-size: 10.5px;
  font-weight: 800;
}

.coordinate-fields input {
  width: 100%;
  min-height: 42px;
  padding: 0 10px;
  border: 1.5px solid rgba(29, 99, 96, 0.16);
  border-radius: 11px;
  background: var(--color-surface);
  color: var(--color-text-primary);
  font: inherit;
}

.coordinate-fields input:focus {
  border-color: var(--color-border-accent);
  outline: 3px solid rgba(29, 99, 96, 0.14);
}

.location-summary {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(29, 99, 96, 0.08);
  color: var(--color-text-accent);
}

.location-summary strong {
  font-size: 12px;
}

.location-message.error {
  color: var(--color-text-urgent);
}
</style>

<style>
.pawradar-sighting-picker-pin {
  position: relative;
  display: block;
  width: 34px;
  height: 34px;
  border: 4px solid #fcf9f2;
  border-radius: 50% 50% 50% 0;
  background: #ef6351;
  box-shadow: 0 6px 16px rgba(61, 56, 53, 0.3);
  transform: rotate(-45deg);
}

.pawradar-sighting-picker-pin::after {
  content: '';
  position: absolute;
  inset: 8px;
  border-radius: 50%;
  background: var(--color-surface);
}
</style>
