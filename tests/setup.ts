import { beforeEach, vi } from 'vitest'

// Capture real .env values loaded by Vite before isolating unit tests
export const BOOT_ENV_SNAPSHOT = {
  VITE_FIREBASE_API_KEY: String(import.meta.env.VITE_FIREBASE_API_KEY || ''),
  VITE_FIREBASE_AUTH_DOMAIN: String(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || ''),
  VITE_FIREBASE_PROJECT_ID: String(import.meta.env.VITE_FIREBASE_PROJECT_ID || ''),
  VITE_FIREBASE_STORAGE_BUCKET: String(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || ''),
  VITE_FIREBASE_MESSAGING_SENDER_ID: String(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || ''),
  VITE_FIREBASE_APP_ID: String(import.meta.env.VITE_FIREBASE_APP_ID || ''),
  VITE_FIREBASE_MEASUREMENT_ID: String(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || ''),
}

function isolateFirebaseEnvForUnitTests() {
  vi.stubEnv('VITE_FIREBASE_API_KEY', '')
  vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', '')
  vi.stubEnv('VITE_FIREBASE_PROJECT_ID', '')
  vi.stubEnv('VITE_FIREBASE_STORAGE_BUCKET', '')
  vi.stubEnv('VITE_FIREBASE_MESSAGING_SENDER_ID', '')
  vi.stubEnv('VITE_FIREBASE_APP_ID', '')
  vi.stubEnv('VITE_FIREBASE_MEASUREMENT_ID', '')
  vi.stubEnv('VITE_FIREBASE_FUNCTIONS_BASE_URL', '')
  vi.stubEnv('VITE_FIREBASE_USE_EMULATORS', 'false')
}

// Run immediately at setup module load so StorageService constructors don't hit live Firestore in tests
isolateFirebaseEnvForUnitTests()

beforeEach(() => {
  isolateFirebaseEnvForUnitTests()
})
