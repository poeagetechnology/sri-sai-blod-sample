import { initializeApp, getApps, FirebaseApp } from 'firebase/app'
import { getAuth, connectAuthEmulator, Auth } from 'firebase/auth'
import { getFirestore, connectFirestoreEmulator, Firestore } from 'firebase/firestore'
import { getStorage, connectStorageEmulator, FirebaseStorage } from 'firebase/storage'
import { getAnalytics, isSupported as isAnalyticsSupported, Analytics } from 'firebase/analytics'

export interface FirebaseRuntimeConfig {
  apiKey: string
  authDomain: string
  projectId: string
  storageBucket: string
  messagingSenderId: string
  appId: string
  measurementId: string
  functionsBaseUrl: string
  useEmulators: boolean
}

function readEnv(key: string): string {
  const nodeEnv =
    typeof process !== 'undefined' && process.env ? process.env : undefined
  if (nodeEnv && Object.prototype.hasOwnProperty.call(nodeEnv, key)) {
    return String(nodeEnv[key] ?? '').trim()
  }
  const viteEnv =
    typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, string | undefined> }).env
      ? (import.meta as { env?: Record<string, string | undefined> }).env
      : undefined
  return String(viteEnv?.[key] ?? '').trim()
}

export function getFirebaseRuntimeConfig(): FirebaseRuntimeConfig {
  const projectId = readEnv('VITE_FIREBASE_PROJECT_ID')
  const explicitFunctionsUrl = readEnv('VITE_FIREBASE_FUNCTIONS_BASE_URL')
  const useEmulators = readEnv('VITE_FIREBASE_USE_EMULATORS') === 'true'
  const isVitest =
    typeof process !== 'undefined' && Boolean((process as { env?: Record<string, string | undefined> }).env?.VITEST)
  const isViteDev =
    !isVitest &&
    typeof import.meta !== 'undefined' &&
    Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV)
  const isFirebaseHosted =
    !isVitest &&
    typeof window !== 'undefined' &&
    (window.location.hostname.endsWith('.web.app') ||
      window.location.hostname.endsWith('.firebaseapp.com'))

  const defaultFunctionsUrl = projectId
    ? useEmulators
      ? `http://127.0.0.1:5001/${projectId}/us-central1/api`
      : isViteDev || isFirebaseHosted
      ? '/api'
      : `https://us-central1-${projectId}.cloudfunctions.net/api`
    : ''

  return {
    apiKey: readEnv('VITE_FIREBASE_API_KEY'),
    authDomain: readEnv('VITE_FIREBASE_AUTH_DOMAIN'),
    projectId,
    storageBucket: readEnv('VITE_FIREBASE_STORAGE_BUCKET'),
    messagingSenderId: readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID'),
    appId: readEnv('VITE_FIREBASE_APP_ID'),
    measurementId: readEnv('VITE_FIREBASE_MEASUREMENT_ID'),
    functionsBaseUrl: explicitFunctionsUrl || defaultFunctionsUrl,
    useEmulators,
  }
}

export function isFirebaseConfigured(): boolean {
  const cfg = getFirebaseRuntimeConfig()
  return Boolean(cfg.apiKey && cfg.projectId && cfg.appId)
}

export function getFirebaseFunctionsBaseUrl(): string {
  return getFirebaseRuntimeConfig().functionsBaseUrl
}

export const FIREBASE_COLLECTIONS = {
  STAFF_USERS: 'staff_users',
  LABORATORY_PROFILE: 'laboratory_profile',
  PATIENTS: 'patients',
  OPD_VISITS: 'opd_visits',
  TEST_DEFINITIONS: 'test_definitions',
  TEST_PACKAGES: 'test_packages',
  LAB_ORDERS: 'lab_orders',
  BLOOD_SAMPLES: 'blood_samples',
  TEST_RESULTS: 'test_results',
  LAB_REPORTS: 'lab_reports',
  INVOICES: 'invoices',
  OUTSIDE_LABS: 'outside_labs',
  OUTSIDE_DISPATCHES: 'outside_dispatches',
  WHATSAPP_LOGS: 'whatsapp_logs',
  NOTIFICATIONS: 'notifications',
  AUDIT_LOGS: 'audit_logs',
  SECURITY_POLICY: 'security_policy',
  AUTHORIZED_DEVICES: 'authorized_devices',
  SECURITY_DISPATCH_LOGS: 'security_dispatch_logs',
} as const

export const FIREBASE_ENDPOINTS = {
  HEALTH: '/health',
  AUTH_REGISTER: '/auth/register',
  AUTH_LOGIN: '/auth/login',
  AUTH_2FA_VERIFY: '/auth/2fa/verify',
  AUTH_2FA_RESEND: '/auth/2fa/resend',
  SECURITY_POLICY: '/security/policy',
  SECURITY_DEVICES: '/security/devices',
  SECURITY_DEVICE_APPROVE: '/security/devices/approve',
  SECURITY_DEVICE_REVOKE: '/security/devices/revoke',
  SECURITY_DEVICE_ALERT: '/security/device-alert',
  SECURITY_LOGS: '/security/logs',
  PATIENTS: '/patients',
  KYC_AADHAAR_LOOKUP: '/kyc/aadhaar-lookup',
  OPD: '/opd',
  TESTS: '/tests',
  TESTS_CLEAR_PRESETS: '/tests/clear-presets',
  ORDERS: '/orders',
  SAMPLES: '/samples',
  OUTSIDE_LABS: '/outside-labs',
  DISPATCHES: '/dispatches',
  RESULTS: '/results',
  REPORTS: '/reports',
  REPORTS_RELEASE: '/reports/release',
  REPORTS_BY_BILL: '/reports/by-bill',
  INVOICES: '/invoices',
  ANALYTICS_SUMMARY: '/analytics/summary',
  WHATSAPP_SEND: '/whatsapp/send',
  SETTINGS_PROFILE: '/settings/profile',
} as const

let cachedApp: FirebaseApp | null = null
let cachedAuth: Auth | null = null
let cachedDb: Firestore | null = null
let cachedStorage: FirebaseStorage | null = null
let cachedAnalytics: Analytics | null = null
let analyticsInitStarted = false
let emulatorsBound = false

export async function initFirebaseAnalytics(): Promise<Analytics | null> {
  if (cachedAnalytics) return cachedAnalytics
  if (typeof window === 'undefined' || !isFirebaseConfigured()) return null

  const cfg = getFirebaseRuntimeConfig()
  if (!cfg.measurementId) return null

  const { app } = getFirebaseInstances()
  if (!app) return null

  try {
    const supported = await isAnalyticsSupported()
    if (supported && !cachedAnalytics) {
      cachedAnalytics = getAnalytics(app)
    }
    return cachedAnalytics
  } catch {
    return null
  }
}

export function getFirebaseInstances(): {
  configured: boolean
  app: FirebaseApp | null
  auth: Auth | null
  db: Firestore | null
  storage: FirebaseStorage | null
  analytics: Analytics | null
} {
  if (!isFirebaseConfigured()) {
    return {
      configured: false,
      app: null,
      auth: null,
      db: null,
      storage: null,
      analytics: null,
    }
  }

  const cfg = getFirebaseRuntimeConfig()
  if (!cachedApp) {
    cachedApp =
      getApps().length > 0
        ? getApps()[0]
        : initializeApp({
            apiKey: cfg.apiKey,
            authDomain: cfg.authDomain || `${cfg.projectId}.firebaseapp.com`,
            projectId: cfg.projectId,
            storageBucket: cfg.storageBucket || `${cfg.projectId}.firebasestorage.app`,
            messagingSenderId: cfg.messagingSenderId,
            appId: cfg.appId,
            ...(cfg.measurementId ? { measurementId: cfg.measurementId } : {}),
          })
  }

  if (!cachedAuth) cachedAuth = getAuth(cachedApp)
  if (!cachedDb) cachedDb = getFirestore(cachedApp)
  if (!cachedStorage) cachedStorage = getStorage(cachedApp)

  if (cfg.measurementId && !analyticsInitStarted && typeof window !== 'undefined') {
    analyticsInitStarted = true
    void isAnalyticsSupported()
      .then((supported) => {
        if (supported && cachedApp && !cachedAnalytics) {
          cachedAnalytics = getAnalytics(cachedApp)
        }
      })
      .catch(() => {
        // Ignore Analytics initialization failure in unsupported/blocked browsers
      })
  }

  if (cfg.useEmulators && !emulatorsBound && typeof window !== 'undefined') {
    emulatorsBound = true
    try {
      connectAuthEmulator(cachedAuth, 'http://127.0.0.1:9099', { disableWarnings: true })
      connectFirestoreEmulator(cachedDb, '127.0.0.1', 8080)
      connectStorageEmulator(cachedStorage, '127.0.0.1', 9199)
    } catch {
      // Ignore if already connected during HMR
    }
  }

  return {
    configured: true,
    app: cachedApp,
    auth: cachedAuth,
    db: cachedDb,
    storage: cachedStorage,
    analytics: cachedAnalytics,
  }
}
