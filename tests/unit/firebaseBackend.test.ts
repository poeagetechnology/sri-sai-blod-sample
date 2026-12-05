import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  FIREBASE_COLLECTIONS,
  FIREBASE_ENDPOINTS,
  getFirebaseFunctionsBaseUrl,
  getFirebaseInstances,
  getFirebaseRuntimeConfig,
  isFirebaseConfigured,
} from '@/lib/firebase'
import { BOOT_ENV_SNAPSHOT } from '../setup'
import { firebaseBackendService } from '@/services/firebaseBackendService'
import { kycService } from '@/services/kycService'
import { storage } from '@/lib/storage'
import { patientService } from '@/services/patientService'
import { securityService } from '@/services/securityService'

describe('Firebase Backend Wiring, All Endpoints & KYC Service', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    storage.resetDatabase()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('loads the configured blood-crm Firebase Web App & initializes Firebase SDK cleanly', () => {
    expect(BOOT_ENV_SNAPSHOT.VITE_FIREBASE_PROJECT_ID).toBe('blood-crm')
    expect(BOOT_ENV_SNAPSHOT.VITE_FIREBASE_AUTH_DOMAIN).toBe('blood-crm.firebaseapp.com')
    expect(BOOT_ENV_SNAPSHOT.VITE_FIREBASE_STORAGE_BUCKET).toBe('blood-crm.firebasestorage.app')
    expect(BOOT_ENV_SNAPSHOT.VITE_FIREBASE_MESSAGING_SENDER_ID).toBe('528826670122')
    expect(BOOT_ENV_SNAPSHOT.VITE_FIREBASE_APP_ID).toBe('1:528826670122:web:c5faf2d630ea8b234d3753')
    expect(BOOT_ENV_SNAPSHOT.VITE_FIREBASE_MEASUREMENT_ID).toBe('G-HEGT75NZLL')

    vi.stubEnv('VITE_FIREBASE_API_KEY', BOOT_ENV_SNAPSHOT.VITE_FIREBASE_API_KEY)
    vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', BOOT_ENV_SNAPSHOT.VITE_FIREBASE_AUTH_DOMAIN)
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', BOOT_ENV_SNAPSHOT.VITE_FIREBASE_PROJECT_ID)
    vi.stubEnv('VITE_FIREBASE_STORAGE_BUCKET', BOOT_ENV_SNAPSHOT.VITE_FIREBASE_STORAGE_BUCKET)
    vi.stubEnv('VITE_FIREBASE_MESSAGING_SENDER_ID', BOOT_ENV_SNAPSHOT.VITE_FIREBASE_MESSAGING_SENDER_ID)
    vi.stubEnv('VITE_FIREBASE_APP_ID', BOOT_ENV_SNAPSHOT.VITE_FIREBASE_APP_ID)
    vi.stubEnv('VITE_FIREBASE_MEASUREMENT_ID', BOOT_ENV_SNAPSHOT.VITE_FIREBASE_MEASUREMENT_ID)

    expect(isFirebaseConfigured()).toBe(true)
    const runtime = getFirebaseRuntimeConfig()
    expect(runtime.projectId).toBe('blood-crm')
    expect(runtime.measurementId).toBe('G-HEGT75NZLL')
    expect(runtime.functionsBaseUrl).toBe('https://us-central1-blood-crm.cloudfunctions.net/api')

    const instances = getFirebaseInstances()
    expect(instances.configured).toBe(true)
    expect(instances.app?.options.projectId).toBe('blood-crm')
    expect(instances.auth).not.toBeNull()
    expect(instances.db).not.toBeNull()
    expect(instances.storage).not.toBeNull()
  })

  it('detects Firebase configuration cleanly from environment variables', () => {
    expect(isFirebaseConfigured()).toBe(false)

    vi.stubEnv('VITE_FIREBASE_API_KEY', 'test-api-key')
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'sri-sai-sakthi-lab')
    vi.stubEnv('VITE_FIREBASE_APP_ID', '1:12345:web:abcdef')

    expect(isFirebaseConfigured()).toBe(true)
    expect(getFirebaseFunctionsBaseUrl()).toBe(
      'https://us-central1-sri-sai-sakthi-lab.cloudfunctions.net/api'
    )

    vi.stubEnv('VITE_FIREBASE_USE_EMULATORS', 'true')
    expect(getFirebaseFunctionsBaseUrl()).toBe(
      'http://127.0.0.1:5001/sri-sai-sakthi-lab/us-central1/api'
    )
  })

  it('defines complete Firestore collections and REST endpoint paths', () => {
    expect(Object.keys(FIREBASE_COLLECTIONS)).toEqual(
      expect.arrayContaining([
        'STAFF_USERS',
        'LABORATORY_PROFILE',
        'PATIENTS',
        'OPD_VISITS',
        'TEST_DEFINITIONS',
        'TEST_PACKAGES',
        'LAB_ORDERS',
        'BLOOD_SAMPLES',
        'TEST_RESULTS',
        'LAB_REPORTS',
        'INVOICES',
        'OUTSIDE_LABS',
        'OUTSIDE_DISPATCHES',
        'WHATSAPP_LOGS',
        'NOTIFICATIONS',
        'AUDIT_LOGS',
        'SECURITY_POLICY',
        'AUTHORIZED_DEVICES',
        'SECURITY_DISPATCH_LOGS',
      ])
    )

    expect(Object.values(FIREBASE_ENDPOINTS)).toEqual(
      expect.arrayContaining([
        '/health',
        '/auth/register',
        '/auth/login',
        '/auth/2fa/verify',
        '/auth/2fa/resend',
        '/security/policy',
        '/security/devices',
        '/security/devices/approve',
        '/security/devices/revoke',
        '/security/device-alert',
        '/security/logs',
        '/patients',
        '/kyc/aadhaar-lookup',
        '/opd',
        '/tests',
        '/tests/clear-presets',
        '/orders',
        '/samples',
        '/outside-labs',
        '/dispatches',
        '/results',
        '/reports',
        '/reports/release',
        '/reports/by-bill',
        '/invoices',
        '/analytics/summary',
        '/whatsapp/send',
        '/settings/profile',
      ])
    )
  })

  it('wires all Firebase Cloud Functions REST endpoints cleanly via fetch', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'test-key')
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'lab-proj-1')
    vi.stubEnv('VITE_FIREBASE_APP_ID', '1:999:web:xyz')
    vi.stubEnv('VITE_FIREBASE_FUNCTIONS_BASE_URL', 'https://api.srisaisakthi.test/api')

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ status: 'ok', success: true }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await firebaseBackendService.endpoints.health()
    await firebaseBackendService.endpoints.registerAccount({
      fullName: 'Karthik R',
      email: 'karthik@srisaisakthilab.com',
      phone: '9876500001',
      role: 'billing',
      password: 'Password@123',
    })
    await firebaseBackendService.endpoints.getSecurityPolicy()
    await firebaseBackendService.endpoints.updateSecurityPolicy({ maxApprovedDevices: 5 })
    await firebaseBackendService.endpoints.getSecurityDevices()
    await firebaseBackendService.endpoints.findReportByBillNumber('0001')
    await firebaseBackendService.endpoints.getSummaryAnalytics('monthly', '2026-12')
    await firebaseBackendService.endpoints.lookupKycByPhoneOrAadhaar({ mobileNumber: '9876543210' })

    const calledUrls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(calledUrls).toContain('https://api.srisaisakthi.test/api/health')
    expect(calledUrls).toContain('https://api.srisaisakthi.test/api/auth/register')
    expect(calledUrls).toContain('https://api.srisaisakthi.test/api/security/policy')
    expect(calledUrls).toContain('https://api.srisaisakthi.test/api/security/devices')
    expect(calledUrls).toContain('https://api.srisaisakthi.test/api/reports/by-bill/0001')
    expect(calledUrls).toContain(
      'https://api.srisaisakthi.test/api/analytics/summary?period=monthly&date=2026-12'
    )
    expect(calledUrls).toContain('https://api.srisaisakthi.test/api/kyc/aadhaar-lookup')
  })

  it('handles Aadhaar auto-fetch via verified lab phone fallback and reports UIDAI consent requirement', async () => {
    vi.stubEnv('VITE_KYC_API_ENDPOINT', '')
    vi.stubEnv('VITE_FIREBASE_API_KEY', '')
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', '')
    vi.stubEnv('VITE_FIREBASE_APP_ID', '')

    // 1. Unknown number without licensed KYC API returns honest UIDAI OTP consent notice
    const unknown = await kycService.lookupAadhaarByPhone('9900112233')
    expect(unknown.success).toBe(false)
    expect(unknown.requiresOtpConsent).toBe(true)
    expect(unknown.source).toBe('consent_required')
    expect(unknown.message).toMatch(/UIDAI|KYC API|OTP/i)

    // 2. Existing verified phone record auto-fills Name & Address cleanly
    patientService.createPatient(
      {
        fullName: 'Gowri Nathan',
        mobileNumber: '9876511111',
        whatsappNumber: '9876511111',
        age: 30,
        ageUnit: 'years',
        gender: 'Female',
        address: '44 Periyar Nagar',
        city: 'Erode',
        pincode: '638001',
        referredByDoctor: 'Self',
        communicationConsent: true,
      },
      'Receptionist'
    )

    const known = await kycService.lookupAadhaarByPhone('9876511111')
    expect(known.success).toBe(true)
    expect(known.source).toBe('verified_lab_record')
    expect(known.fullName).toBe('Gowri Nathan')
    expect(known.address).toBe('44 Periyar Nagar')
  })

  it('tracks honest async email delivery status when notification endpoint responds or fails', async () => {
    vi.stubEnv('VITE_SECURITY_EMAIL_WEBHOOK_URL', 'https://api.test/security/device-alert')
    const events: Array<{ dispatched?: boolean; provider?: string }> = []
    const listener = (e: Event) => events.push((e as CustomEvent).detail)
    window.addEventListener('sss_lab_security_dispatch_status', listener)

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({
          dispatched: false,
          provider: 'audit-only',
          error: 'Configure GMAIL_APP_PASSWORD or RESEND_API_KEY in .env',
        }),
      })
    )

    try {
      const entry = securityService.dispatchSecurityMessage({
        channel: 'Email',
        recipient: 'joydepth001@gmail.com',
        subject: '2FA Code',
        body: 'Test OTP body',
        eventType: '2FA_OTP',
      })

      await vi.waitFor(() => expect(events.length).toBe(1))
      expect(events[0].dispatched).toBe(false)
      expect(events[0].provider).toBe('audit-only')
      const updated = securityService.getDispatchLogs().find((l) => l.id === entry.id)
      expect(updated?.status).toBe('Simulated (Offline)')
    } finally {
      window.removeEventListener('sss_lab_security_dispatch_status', listener)
    }
  })
})
