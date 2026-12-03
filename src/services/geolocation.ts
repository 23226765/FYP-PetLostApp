import { Capacitor } from '@capacitor/core'
import { Geolocation } from '@capacitor/geolocation'

export interface Coordinates {
  lat: number
  lng: number
}

let locationPermissionDenied = false

function isPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const code = (error as { code?: unknown }).code
  if (code === 1) return true
  const message = (error as { message?: unknown }).message
  return typeof message === 'string' && /denied/i.test(message)
}

export function isLocationPermissionDenied(): boolean {
  return locationPermissionDenied
}

export function resetLocationPermissionState(): void {
  locationPermissionDenied = false
}

export async function getCurrentLocation(): Promise<Coordinates> {
  if (Capacitor.isNativePlatform()) {
    try {
      const position = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 5000,
      })
      locationPermissionDenied = false
      return {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
      }
    } catch (error) {
      if (isPermissionDeniedError(error)) locationPermissionDenied = true
      throw error
    }
  }

  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported on this device.'))
      return
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        locationPermissionDenied = false
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        })
      },
      (error) => {
        if (isPermissionDeniedError(error)) locationPermissionDenied = true
        reject(error)
      },
      { enableHighAccuracy: true, timeout: 5000 },
    )
  })
}
