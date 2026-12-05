import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  writeBatch,
} from 'firebase/firestore'
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth'
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage'
import {
  FIREBASE_COLLECTIONS,
  FIREBASE_ENDPOINTS,
  getFirebaseFunctionsBaseUrl,
  getFirebaseInstances,
  getFirebaseRuntimeConfig,
  isFirebaseConfigured,
} from '@/lib/firebase'
import {
  ApprovedDevice,
  AuditLogItem,
  BloodSample,
  DeviceFingerprint,
  Invoice,
  KycLookupResult,
  LabOrder,
  LabReport,
  LaboratoryProfile,
  NotificationItem,
  OpdVisit,
  OutsideLab,
  OutsideLabDispatch,
  Patient,
  SecurityDispatchLog,
  StaffUser,
  SuperAdminSecurityPolicy,
  TestDefinition,
  TestResultRecord,
  UserRole,
  WhatsAppMessage,
} from '@/types'

export interface EndpointResponse<T = unknown> {
  ok: boolean
  offline?: boolean
  status?: number
  data?: T
  error?: string
}

const STORAGE_KEY_TO_FIRESTORE_COLLECTION: Record<string, string> = {
  sss_lab_users: FIREBASE_COLLECTIONS.STAFF_USERS,
  sss_lab_patients: FIREBASE_COLLECTIONS.PATIENTS,
  sss_lab_opd_visits: FIREBASE_COLLECTIONS.OPD_VISITS,
  sss_lab_tests: FIREBASE_COLLECTIONS.TEST_DEFINITIONS,
  sss_lab_packages: FIREBASE_COLLECTIONS.TEST_PACKAGES,
  sss_lab_orders: FIREBASE_COLLECTIONS.LAB_ORDERS,
  sss_lab_samples: FIREBASE_COLLECTIONS.BLOOD_SAMPLES,
  sss_lab_results: FIREBASE_COLLECTIONS.TEST_RESULTS,
  sss_lab_reports: FIREBASE_COLLECTIONS.LAB_REPORTS,
  sss_lab_invoices: FIREBASE_COLLECTIONS.INVOICES,
  sss_lab_outside_labs: FIREBASE_COLLECTIONS.OUTSIDE_LABS,
  sss_lab_outside_dispatches: FIREBASE_COLLECTIONS.OUTSIDE_DISPATCHES,
  sss_lab_whatsapp_logs: FIREBASE_COLLECTIONS.WHATSAPP_LOGS,
  sss_lab_notifications: FIREBASE_COLLECTIONS.NOTIFICATIONS,
  sss_lab_audit_logs: FIREBASE_COLLECTIONS.AUDIT_LOGS,
  sss_lab_approved_devices: FIREBASE_COLLECTIONS.AUTHORIZED_DEVICES,
  sss_lab_security_dispatch_logs: FIREBASE_COLLECTIONS.SECURITY_DISPATCH_LOGS,
}

const STORAGE_KEY_TO_SINGLETON_DOC: Record<string, { collectionName: string; docId: string }> = {
  sss_lab_profile: {
    collectionName: FIREBASE_COLLECTIONS.LABORATORY_PROFILE,
    docId: 'primary',
  },
  sss_lab_security_policy: {
    collectionName: FIREBASE_COLLECTIONS.SECURITY_POLICY,
    docId: 'default',
  },
}

const pendingSyncQueue = new Map<string, ReturnType<typeof setTimeout>>()

function sanitizeDocData<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T
}

function getRecordDocId(item: Record<string, unknown>, fallbackIndex: number): string {
  const candidate = item.id ?? item.deviceId ?? item.code ?? item.email ?? `doc-${fallbackIndex}`
  return String(candidate).replace(/[/\\#?[\]]/g, '_')
}

export const firebaseBackendService = {
  isConfigured(): boolean {
    return isFirebaseConfigured()
  },

  getStatus(): {
    configured: boolean
    projectId: string
    functionsBaseUrl: string
    useEmulators: boolean
    endpoints: typeof FIREBASE_ENDPOINTS
  } {
    const runtime = getFirebaseRuntimeConfig()
    return {
      configured: isFirebaseConfigured(),
      projectId: runtime.projectId,
      functionsBaseUrl: runtime.functionsBaseUrl,
      useEmulators: runtime.useEmulators,
      endpoints: FIREBASE_ENDPOINTS,
    }
  },

  async getIdToken(): Promise<string | null> {
    const { configured, auth } = getFirebaseInstances()
    if (!configured || !auth?.currentUser) return null
    try {
      return await auth.currentUser.getIdToken()
    } catch {
      return null
    }
  },

  async callEndpoint<TRes = unknown>(
    endpointPath: string,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
    body?: unknown
  ): Promise<EndpointResponse<TRes>> {
    const baseUrl = getFirebaseFunctionsBaseUrl()
    if (!baseUrl || typeof fetch !== 'function') {
      return { ok: false, offline: true, error: 'Firebase Functions base URL not configured.' }
    }

    const token = await this.getIdToken()
    const normalizedPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`
    const cleanBase = baseUrl.replace(/\/$/, '')

    try {
      const response = await fetch(`${cleanBase}${normalizedPath}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(body !== undefined && method !== 'GET' ? { body: JSON.stringify(body) } : {}),
      })

      const text = await response.text()
      let parsed: TRes | undefined
      try {
        parsed = text ? (JSON.parse(text) as TRes) : undefined
      } catch {
        parsed = undefined
      }

      return {
        ok: response.ok,
        status: response.status,
        data: parsed,
        error: response.ok
          ? undefined
          : (parsed as { error?: string } | undefined)?.error || `HTTP ${response.status}`,
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Network error calling Firebase endpoint.',
      }
    }
  },

  async registerFirebaseAuthUser(
    email: string,
    password: string,
    displayName: string,
    userProfile: StaffUser
  ): Promise<{ uid?: string; synced: boolean; error?: string }> {
    const { configured, auth, db } = getFirebaseInstances()
    if (!configured || !auth || !db) {
      return { synced: false }
    }

    try {
      const credential = await createUserWithEmailAndPassword(auth, email, password)
      if (displayName) {
        await updateProfile(credential.user, { displayName })
      }
      await setDoc(
        doc(db, FIREBASE_COLLECTIONS.STAFF_USERS, credential.user.uid),
        sanitizeDocData({ ...userProfile, firebaseUid: credential.user.uid }),
        { merge: true }
      )
      return { uid: credential.user.uid, synced: true }
    } catch (err) {
      return {
        synced: false,
        error: err instanceof Error ? err.message : 'Firebase Auth registration failed',
      }
    }
  },

  async signInFirebaseEmailPassword(
    email: string,
    password: string,
    fallbackProfile?: StaffUser
  ): Promise<{ uid?: string; synced: boolean }> {
    const { configured, auth } = getFirebaseInstances()
    if (!configured || !auth) return { synced: false }

    try {
      const credential = await signInWithEmailAndPassword(auth, email, password)
      void this.hydrateLocalFromFirebase()
      return { uid: credential.user.uid, synced: true }
    } catch (err) {
      const code = (err as { code?: string })?.code || ''
      if (
        fallbackProfile &&
        (code === 'auth/user-not-found' || code === 'auth/invalid-credential')
      ) {
        const provisioned = await this.registerFirebaseAuthUser(
          email,
          password,
          fallbackProfile.name,
          fallbackProfile
        )
        if (provisioned.synced) {
          void this.hydrateLocalFromFirebase()
        }
        return { uid: provisioned.uid, synced: provisioned.synced }
      }
      return { synced: false }
    }
  },

  async signOutFirebase(): Promise<void> {
    const { configured, auth } = getFirebaseInstances()
    if (!configured || !auth) return
    try {
      await signOut(auth)
    } catch {
      // Ignore sign-out errors when offline
    }
  },

  async uploadPrintLetterhead(
    file: File,
    kind: 'header' | 'footer'
  ): Promise<string | null> {
    const { configured, storage } = getFirebaseInstances()
    if (!configured || !storage) return null
    try {
      const objectRef = ref(storage, `letterheads/${kind}-${Date.now()}-${file.name}`)
      await uploadBytes(objectRef, file)
      return await getDownloadURL(objectRef)
    } catch {
      return null
    }
  },

  async syncCollectionNow(collectionName: string, items: unknown[]): Promise<boolean> {
    const { configured, db } = getFirebaseInstances()
    if (!configured || !db) return false

    try {
      const batch = writeBatch(db)
      const colRef = collection(db, collectionName)
      items.slice(0, 400).forEach((item, index) => {
        if (!item || typeof item !== 'object') return
        const docId = getRecordDocId(item as Record<string, unknown>, index)
        batch.set(doc(colRef, docId), sanitizeDocData(item), { merge: true })
      })
      await batch.commit()
      return true
    } catch {
      return false
    }
  },

  async syncSingletonNow(
    collectionName: string,
    docId: string,
    data: unknown
  ): Promise<boolean> {
    const { configured, db } = getFirebaseInstances()
    if (!configured || !db || !data || typeof data !== 'object') return false

    try {
      await setDoc(doc(db, collectionName, docId), sanitizeDocData(data), { merge: true })
      return true
    } catch {
      return false
    }
  },

  scheduleStorageSync(storageKey: string, value: unknown): void {
    if (!isFirebaseConfigured()) return

    const singleton = STORAGE_KEY_TO_SINGLETON_DOC[storageKey]
    const collectionName = STORAGE_KEY_TO_FIRESTORE_COLLECTION[storageKey]
    if (!singleton && !collectionName) return

    const existingTimer = pendingSyncQueue.get(storageKey)
    if (existingTimer) clearTimeout(existingTimer)

    const timer = setTimeout(() => {
      pendingSyncQueue.delete(storageKey)
      if (singleton) {
        void this.syncSingletonNow(singleton.collectionName, singleton.docId, value)
      } else if (collectionName && Array.isArray(value)) {
        void this.syncCollectionNow(collectionName, value)
      }
    }, 120)

    pendingSyncQueue.set(storageKey, timer)
  },

  async pullCollection<T>(collectionName: string): Promise<T[] | null> {
    const { configured, db } = getFirebaseInstances()
    if (!configured || !db) return null
    try {
      const snap = await getDocs(collection(db, collectionName))
      if (snap.empty) return []
      return snap.docs.map((d) => d.data() as T)
    } catch {
      return null
    }
  },

  async pullSingleton<T>(collectionName: string, docId: string): Promise<T | null> {
    const { configured, db } = getFirebaseInstances()
    if (!configured || !db) return null
    try {
      const snap = await getDoc(doc(db, collectionName, docId))
      return snap.exists() ? (snap.data() as T) : null
    } catch {
      return null
    }
  },

  async hydrateLocalFromFirebase(): Promise<boolean> {
    if (!isFirebaseConfigured() || typeof window === 'undefined') return false

    let updatedAny = false
    for (const [storageKey, collectionName] of Object.entries(STORAGE_KEY_TO_FIRESTORE_COLLECTION)) {
      const rows = await this.pullCollection(collectionName)
      if (rows && rows.length > 0) {
        window.localStorage.setItem(storageKey, JSON.stringify(rows))
        updatedAny = true
      }
    }

    for (const [storageKey, target] of Object.entries(STORAGE_KEY_TO_SINGLETON_DOC)) {
      const docData = await this.pullSingleton(target.collectionName, target.docId)
      if (docData) {
        window.localStorage.setItem(storageKey, JSON.stringify(docData))
        updatedAny = true
      }
    }

    if (updatedAny) {
      window.dispatchEvent(
        new CustomEvent('sss_lab_storage_update', { detail: { key: 'firebase_sync' } })
      )
    }
    return updatedAny
  },

  // Typed endpoint helpers wired to Firebase Cloud Functions (/api/*)
  endpoints: {
    health: () =>
      firebaseBackendService.callEndpoint<{
        status: string
        service: string
        timestamp: string
        channels: { email: boolean; sms: boolean; whatsapp: boolean; kyc: boolean }
      }>(FIREBASE_ENDPOINTS.HEALTH, 'GET'),

    registerAccount: (payload: {
      fullName: string
      email: string
      phone: string
      role: UserRole
      password: string
      title?: string
    }) =>
      firebaseBackendService.callEndpoint<{ user: StaffUser; requiresTwoFactor?: boolean }>(
        FIREBASE_ENDPOINTS.AUTH_REGISTER,
        'POST',
        payload
      ),

    login: (payload: {
      identifier: string
      fingerprint: DeviceFingerprint
    }) =>
      firebaseBackendService.callEndpoint<{
        permitted: boolean
        requiresTwoFactor?: boolean
        challengeId?: string
        deviceBlocked?: boolean
      }>(FIREBASE_ENDPOINTS.AUTH_LOGIN, 'POST', payload),

    verifyTwoFactor: (payload: {
      challengeId: string
      code: string
      deviceId: string
    }) =>
      firebaseBackendService.callEndpoint<{ valid: boolean; error?: string }>(
        FIREBASE_ENDPOINTS.AUTH_2FA_VERIFY,
        'POST',
        payload
      ),

    resendTwoFactor: (payload: { challengeId: string }) =>
      firebaseBackendService.callEndpoint<{ challengeId: string; sent: boolean }>(
        FIREBASE_ENDPOINTS.AUTH_2FA_RESEND,
        'POST',
        payload
      ),

    dispatchSecurityAlert: (payload: {
      channel: 'Email' | 'SMS'
      to: string
      subject: string
      body: string
      eventType: SecurityDispatchLog['eventType']
    }) =>
      firebaseBackendService.callEndpoint<{ dispatched: boolean; logId: string }>(
        FIREBASE_ENDPOINTS.SECURITY_DEVICE_ALERT,
        'POST',
        payload
      ),

    getSecurityPolicy: () =>
      firebaseBackendService.callEndpoint<SuperAdminSecurityPolicy>(
        FIREBASE_ENDPOINTS.SECURITY_POLICY,
        'GET'
      ),

    updateSecurityPolicy: (policy: Partial<SuperAdminSecurityPolicy>) =>
      firebaseBackendService.callEndpoint<SuperAdminSecurityPolicy>(
        FIREBASE_ENDPOINTS.SECURITY_POLICY,
        'PUT',
        policy
      ),

    getSecurityDevices: () =>
      firebaseBackendService.callEndpoint<{ devices: ApprovedDevice[] }>(
        FIREBASE_ENDPOINTS.SECURITY_DEVICES,
        'GET'
      ),

    approveDevice: (payload: {
      fingerprint: DeviceFingerprint
      approvedBy: string
      twoFactorChallengeId?: string
      twoFactorCode?: string
    }) =>
      firebaseBackendService.callEndpoint<{ success: boolean; device?: ApprovedDevice }>(
        FIREBASE_ENDPOINTS.SECURITY_DEVICE_APPROVE,
        'POST',
        payload
      ),

    revokeDevice: (payload: { deviceId: string; revokedBy: string }) =>
      firebaseBackendService.callEndpoint<{ success: boolean }>(
        FIREBASE_ENDPOINTS.SECURITY_DEVICE_REVOKE,
        'POST',
        payload
      ),

    lookupKycByPhoneOrAadhaar: (payload: {
      mobileNumber: string
      aadhaarOrVid?: string
      otp?: string
    }) =>
      firebaseBackendService.callEndpoint<KycLookupResult>(
        FIREBASE_ENDPOINTS.KYC_AADHAAR_LOOKUP,
        'POST',
        payload
      ),

    savePatient: (patient: Patient) =>
      firebaseBackendService.callEndpoint<{ patient: Patient }>(
        FIREBASE_ENDPOINTS.PATIENTS,
        'POST',
        patient
      ),

    createOpdVisit: (visit: OpdVisit) =>
      firebaseBackendService.callEndpoint<{ visit: OpdVisit }>(
        FIREBASE_ENDPOINTS.OPD,
        'POST',
        visit
      ),

    saveTestDefinition: (test: TestDefinition) =>
      firebaseBackendService.callEndpoint<{ test: TestDefinition }>(
        FIREBASE_ENDPOINTS.TESTS,
        'POST',
        test
      ),

    clearPresetPricing: () =>
      firebaseBackendService.callEndpoint<{ cleared: boolean }>(
        FIREBASE_ENDPOINTS.TESTS_CLEAR_PRESETS,
        'POST',
        {}
      ),

    createOrder: (order: LabOrder, samples: BloodSample[]) =>
      firebaseBackendService.callEndpoint<{ order: LabOrder }>(
        FIREBASE_ENDPOINTS.ORDERS,
        'POST',
        { order, samples }
      ),

    updateSampleStatus: (sampleId: string, sample: BloodSample) =>
      firebaseBackendService.callEndpoint<{ sample: BloodSample }>(
        `${FIREBASE_ENDPOINTS.SAMPLES}/${encodeURIComponent(sampleId)}/status`,
        'PATCH',
        sample
      ),

    saveOutsideDispatch: (dispatch: OutsideLabDispatch) =>
      firebaseBackendService.callEndpoint<{ dispatch: OutsideLabDispatch }>(
        FIREBASE_ENDPOINTS.DISPATCHES,
        'POST',
        dispatch
      ),

    getOutsideLabs: () =>
      firebaseBackendService.callEndpoint<{ labs: OutsideLab[] }>(
        FIREBASE_ENDPOINTS.OUTSIDE_LABS,
        'GET'
      ),

    saveResult: (result: TestResultRecord) =>
      firebaseBackendService.callEndpoint<{ result: TestResultRecord }>(
        FIREBASE_ENDPOINTS.RESULTS,
        'POST',
        result
      ),

    releaseReport: (report: LabReport) =>
      firebaseBackendService.callEndpoint<{ report: LabReport }>(
        FIREBASE_ENDPOINTS.REPORTS_RELEASE,
        'POST',
        report
      ),

    findReportByBillNumber: (billQuery: string) =>
      firebaseBackendService.callEndpoint<{ matches: unknown[] }>(
        `${FIREBASE_ENDPOINTS.REPORTS_BY_BILL}/${encodeURIComponent(billQuery)}`,
        'GET'
      ),

    createInvoice: (invoice: Invoice) =>
      firebaseBackendService.callEndpoint<{ invoice: Invoice }>(
        FIREBASE_ENDPOINTS.INVOICES,
        'POST',
        invoice
      ),

    recordInvoicePayment: (invoiceId: string, invoice: Invoice) =>
      firebaseBackendService.callEndpoint<{ invoice: Invoice }>(
        `${FIREBASE_ENDPOINTS.INVOICES}/${encodeURIComponent(invoiceId)}/payments`,
        'POST',
        invoice
      ),

    refundInvoice: (invoiceId: string, invoice: Invoice) =>
      firebaseBackendService.callEndpoint<{ invoice: Invoice }>(
        `${FIREBASE_ENDPOINTS.INVOICES}/${encodeURIComponent(invoiceId)}/refund`,
        'POST',
        invoice
      ),

    getSummaryAnalytics: (period: 'daily' | 'weekly' | 'monthly', date: string) =>
      firebaseBackendService.callEndpoint(
        `${FIREBASE_ENDPOINTS.ANALYTICS_SUMMARY}?period=${encodeURIComponent(period)}&date=${encodeURIComponent(date)}`,
        'GET'
      ),

    sendWhatsAppMessage: (message: WhatsAppMessage) =>
      firebaseBackendService.callEndpoint<{ sent: boolean }>(
        FIREBASE_ENDPOINTS.WHATSAPP_SEND,
        'POST',
        message
      ),

    saveLabProfile: (profile: LaboratoryProfile) =>
      firebaseBackendService.callEndpoint<{ profile: LaboratoryProfile }>(
        FIREBASE_ENDPOINTS.SETTINGS_PROFILE,
        'PUT',
        profile
      ),

    appendAuditLog: (item: AuditLogItem) =>
      firebaseBackendService.syncSingletonNow(FIREBASE_COLLECTIONS.AUDIT_LOGS, item.id, item),

    appendNotification: (item: NotificationItem) =>
      firebaseBackendService.syncSingletonNow(FIREBASE_COLLECTIONS.NOTIFICATIONS, item.id, item),
  },
}
