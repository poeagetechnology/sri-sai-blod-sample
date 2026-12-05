import {
  Patient,
  OpdVisit,
  TestDefinition,
  TestPackage,
  LabOrder,
  BloodSample,
  OutsideLab,
  OutsideLabDispatch,
  TestResultRecord,
  LabReport,
  Invoice,
  WhatsAppMessage,
  NotificationItem,
  AuditLogItem,
  LaboratoryProfile,
  StaffUser,
  ApprovedDevice,
  SuperAdminSecurityPolicy,
  TwoFactorChallenge,
  SecurityDispatchLog,
} from '@/types'
import {
  SEED_USERS,
  SEED_TESTS,
  SEED_PACKAGES,
  SEED_PATIENTS,
  SEED_OPD_VISITS,
  SEED_ORDERS,
  SEED_SAMPLES,
  SEED_RESULTS,
  SEED_REPORTS,
  SEED_INVOICES,
  SEED_OUTSIDE_LABS,
  SEED_OUTSIDE_DISPATCHES,
  SEED_WHATSAPP_LOGS,
  SEED_NOTIFICATIONS,
  SEED_AUDIT_LOGS,
} from './seedData'
import { DEFAULT_LAB_PROFILE } from '@/config/laboratory'
import { firebaseBackendService } from '@/services/firebaseBackendService'

const STORAGE_KEYS = {
  USERS: 'sss_lab_users',
  CURRENT_USER: 'sss_lab_current_user',
  PATIENTS: 'sss_lab_patients',
  OPD_VISITS: 'sss_lab_opd_visits',
  TESTS: 'sss_lab_tests',
  PACKAGES: 'sss_lab_packages',
  ORDERS: 'sss_lab_orders',
  SAMPLES: 'sss_lab_samples',
  RESULTS: 'sss_lab_results',
  REPORTS: 'sss_lab_reports',
  INVOICES: 'sss_lab_invoices',
  OUTSIDE_LABS: 'sss_lab_outside_labs',
  OUTSIDE_DISPATCHES: 'sss_lab_outside_dispatches',
  WHATSAPP_LOGS: 'sss_lab_whatsapp_logs',
  NOTIFICATIONS: 'sss_lab_notifications',
  AUDIT_LOGS: 'sss_lab_audit_logs',
  PROFILE: 'sss_lab_profile',
  SECURITY_POLICY: 'sss_lab_security_policy',
  APPROVED_DEVICES: 'sss_lab_approved_devices',
  SECURITY_DISPATCH_LOGS: 'sss_lab_security_dispatch_logs',
  TWO_FACTOR_CHALLENGE: 'sss_lab_2fa_challenge',
  INITIALIZED: 'sss_lab_initialized_clean_v1',
}

export const DEFAULT_SECURITY_POLICY: SuperAdminSecurityPolicy = {
  superAdminEmail: 'joydepth001@gmail.com',
  superAdminMobile: '9894829088',
  enforceTwoFactorForSuperAdmin: true,
  enforceDeviceBinding: true,
  maxApprovedDevices: 5,
  updatedAt: new Date(0).toISOString(),
}

class StorageService {
  constructor() {
    this.init()
  }

  public init(forceReset = false) {
    if (typeof window === 'undefined') return
    const isCleanInit = localStorage.getItem(STORAGE_KEYS.INITIALIZED)
    if (!isCleanInit || forceReset) {
      // Clear out any previous legacy mock storage
      localStorage.removeItem('sss_lab_initialized')
      localStorage.removeItem('sss_lab_initialized_v2')

      // Preserve or set user/admin data & clinical catalog
      const existingUser = this.get<StaffUser | null>(STORAGE_KEYS.CURRENT_USER, null)
      this.set(STORAGE_KEYS.USERS, SEED_USERS)
      this.set(STORAGE_KEYS.CURRENT_USER, existingUser || SEED_USERS[0]) // Administrator active
      this.set(STORAGE_KEYS.TESTS, SEED_TESTS)
      this.set(STORAGE_KEYS.PACKAGES, SEED_PACKAGES)
      this.set(STORAGE_KEYS.OUTSIDE_LABS, SEED_OUTSIDE_LABS)
      this.set(STORAGE_KEYS.PROFILE, DEFAULT_LAB_PROFILE)

      // Completely empty demo transactional database
      this.set(STORAGE_KEYS.PATIENTS, [])
      this.set(STORAGE_KEYS.OPD_VISITS, [])
      this.set(STORAGE_KEYS.ORDERS, [])
      this.set(STORAGE_KEYS.SAMPLES, [])
      this.set(STORAGE_KEYS.RESULTS, [])
      this.set(STORAGE_KEYS.REPORTS, [])
      this.set(STORAGE_KEYS.INVOICES, [])
      this.set(STORAGE_KEYS.OUTSIDE_DISPATCHES, [])
      this.set(STORAGE_KEYS.WHATSAPP_LOGS, [])
      this.set(STORAGE_KEYS.NOTIFICATIONS, [])
      this.set(STORAGE_KEYS.AUDIT_LOGS, [])
      this.set(STORAGE_KEYS.SECURITY_POLICY, {
        ...DEFAULT_SECURITY_POLICY,
        updatedAt: new Date().toISOString(),
      })
      this.set(STORAGE_KEYS.APPROVED_DEVICES, [])
      this.set(STORAGE_KEYS.SECURITY_DISPATCH_LOGS, [])
      localStorage.removeItem(STORAGE_KEYS.TWO_FACTOR_CHALLENGE)

      localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true')
    }
  }

  private get<T>(key: string, fallback: T): T {
    try {
      const data = localStorage.getItem(key)
      return data ? JSON.parse(data) : fallback
    } catch {
      return fallback
    }
  }

  private set<T>(key: string, value: T): void {
    try {
      localStorage.setItem(key, JSON.stringify(value))
      window.dispatchEvent(new CustomEvent('sss_lab_storage_update', { detail: { key } }))
      firebaseBackendService.scheduleStorageSync(key, value)
    } catch (e) {
      console.error(`Failed to write to localStorage for key: ${key}`, e)
    }
  }

  // Current User & Auth
  getCurrentUser(): StaffUser {
    const user = this.get<StaffUser>(STORAGE_KEYS.CURRENT_USER, SEED_USERS[0])
    if (user.id === 'usr-admin-01' && user.email === 'admin@srisaisakthilab.com') {
      return { ...user, email: 'joydepth001@gmail.com' }
    }
    return user
  }
  setCurrentUser(user: StaffUser): void {
    this.set(STORAGE_KEYS.CURRENT_USER, user)
  }
  getUsers(): StaffUser[] {
    const users = this.get<StaffUser[]>(STORAGE_KEYS.USERS, SEED_USERS)
    let migrated = false
    const next = users.map((u) => {
      if (u.id === 'usr-admin-01' && u.email === 'admin@srisaisakthilab.com') {
        migrated = true
        return { ...u, email: 'joydepth001@gmail.com' }
      }
      return u
    })
    if (migrated) {
      this.set(STORAGE_KEYS.USERS, next)
    }
    return next
  }
  saveUsers(users: StaffUser[]): void {
    this.set(STORAGE_KEYS.USERS, users)
  }

  // Patients
  getPatients(): Patient[] {
    return this.get<Patient[]>(STORAGE_KEYS.PATIENTS, SEED_PATIENTS)
  }
  savePatients(patients: Patient[]): void {
    this.set(STORAGE_KEYS.PATIENTS, patients)
  }

  // OPD Visits
  getOpdVisits(): OpdVisit[] {
    return this.get<OpdVisit[]>(STORAGE_KEYS.OPD_VISITS, SEED_OPD_VISITS)
  }
  saveOpdVisits(visits: OpdVisit[]): void {
    this.set(STORAGE_KEYS.OPD_VISITS, visits)
  }

  // Tests & Packages
  getTests(): TestDefinition[] {
    return this.get<TestDefinition[]>(STORAGE_KEYS.TESTS, SEED_TESTS)
  }
  saveTests(tests: TestDefinition[]): void {
    this.set(STORAGE_KEYS.TESTS, tests)
  }
  getPackages(): TestPackage[] {
    return this.get<TestPackage[]>(STORAGE_KEYS.PACKAGES, SEED_PACKAGES)
  }
  savePackages(pkgs: TestPackage[]): void {
    this.set(STORAGE_KEYS.PACKAGES, pkgs)
  }

  // Orders
  getOrders(): LabOrder[] {
    return this.get<LabOrder[]>(STORAGE_KEYS.ORDERS, SEED_ORDERS)
  }
  saveOrders(orders: LabOrder[]): void {
    this.set(STORAGE_KEYS.ORDERS, orders)
  }

  // Samples
  getSamples(): BloodSample[] {
    return this.get<BloodSample[]>(STORAGE_KEYS.SAMPLES, SEED_SAMPLES)
  }
  saveSamples(samples: BloodSample[]): void {
    this.set(STORAGE_KEYS.SAMPLES, samples)
  }

  // Results & Reports
  getResults(): TestResultRecord[] {
    return this.get<TestResultRecord[]>(STORAGE_KEYS.RESULTS, SEED_RESULTS)
  }
  saveResults(results: TestResultRecord[]): void {
    this.set(STORAGE_KEYS.RESULTS, results)
  }
  getReports(): LabReport[] {
    return this.get<LabReport[]>(STORAGE_KEYS.REPORTS, SEED_REPORTS)
  }
  saveReports(reports: LabReport[]): void {
    this.set(STORAGE_KEYS.REPORTS, reports)
  }

  // Invoices & Billing
  getInvoices(): Invoice[] {
    return this.get<Invoice[]>(STORAGE_KEYS.INVOICES, SEED_INVOICES)
  }
  saveInvoices(invoices: Invoice[]): void {
    this.set(STORAGE_KEYS.INVOICES, invoices)
  }

  // Outside Labs
  getOutsideLabs(): OutsideLab[] {
    return this.get<OutsideLab[]>(STORAGE_KEYS.OUTSIDE_LABS, SEED_OUTSIDE_LABS)
  }
  saveOutsideLabs(labs: OutsideLab[]): void {
    this.set(STORAGE_KEYS.OUTSIDE_LABS, labs)
  }
  getOutsideDispatches(): OutsideLabDispatch[] {
    return this.get<OutsideLabDispatch[]>(STORAGE_KEYS.OUTSIDE_DISPATCHES, SEED_OUTSIDE_DISPATCHES)
  }
  saveOutsideDispatches(dispatches: OutsideLabDispatch[]): void {
    this.set(STORAGE_KEYS.OUTSIDE_DISPATCHES, dispatches)
  }

  // WhatsApp Logs
  getWhatsAppLogs(): WhatsAppMessage[] {
    return this.get<WhatsAppMessage[]>(STORAGE_KEYS.WHATSAPP_LOGS, SEED_WHATSAPP_LOGS)
  }
  saveWhatsAppLogs(logs: WhatsAppMessage[]): void {
    this.set(STORAGE_KEYS.WHATSAPP_LOGS, logs)
  }

  // Notifications
  getNotifications(): NotificationItem[] {
    return this.get<NotificationItem[]>(STORAGE_KEYS.NOTIFICATIONS, SEED_NOTIFICATIONS)
  }
  saveNotifications(notifs: NotificationItem[]): void {
    this.set(STORAGE_KEYS.NOTIFICATIONS, notifs)
  }

  // Audit Logs
  getAuditLogs(): AuditLogItem[] {
    return this.get<AuditLogItem[]>(STORAGE_KEYS.AUDIT_LOGS, SEED_AUDIT_LOGS)
  }
  saveAuditLogs(logs: AuditLogItem[]): void {
    this.set(STORAGE_KEYS.AUDIT_LOGS, logs)
  }

  // Profile Settings
  getProfile(): LaboratoryProfile {
    const raw = this.get<LaboratoryProfile & { tamilName?: string }>(
      STORAGE_KEYS.PROFILE,
      DEFAULT_LAB_PROFILE
    )
    const { tamilName: _removed, ...rest } = raw
    const sanitizedBranch =
      rest.branchName &&
      rest.branchName.startsWith('Branch: V. Muniyappanpalayam') &&
      [...rest.branchName].some((ch) => ch.charCodeAt(0) > 127)
        ? DEFAULT_LAB_PROFILE.branchName
        : rest.branchName || DEFAULT_LAB_PROFILE.branchName

    return {
      ...DEFAULT_LAB_PROFILE,
      ...rest,
      branchName: sanitizedBranch,
    }
  }
  saveProfile(profile: LaboratoryProfile): void {
    this.set(STORAGE_KEYS.PROFILE, profile)
  }

  // Super Admin Security & Device Control
  getSecurityPolicy(): SuperAdminSecurityPolicy {
    const raw = this.get<SuperAdminSecurityPolicy>(
      STORAGE_KEYS.SECURITY_POLICY,
      DEFAULT_SECURITY_POLICY
    )
    const shouldMigrateEmail =
      !raw.superAdminEmail ||
      raw.superAdminEmail.trim().toLowerCase() === 'admin@srisaisakthilab.com'
    const normalized: SuperAdminSecurityPolicy = {
      ...DEFAULT_SECURITY_POLICY,
      ...raw,
      superAdminEmail: shouldMigrateEmail
        ? DEFAULT_SECURITY_POLICY.superAdminEmail
        : raw.superAdminEmail,
      // Compulsory Super Admin 2FA cannot be disabled
      enforceTwoFactorForSuperAdmin: true,
      maxApprovedDevices: Math.max(1, Number(raw.maxApprovedDevices) || 5),
    }
    if (shouldMigrateEmail && typeof window !== 'undefined' && localStorage.getItem(STORAGE_KEYS.SECURITY_POLICY)) {
      this.set(STORAGE_KEYS.SECURITY_POLICY, normalized)
    }
    return normalized
  }
  saveSecurityPolicy(policy: SuperAdminSecurityPolicy): void {
    this.set(STORAGE_KEYS.SECURITY_POLICY, {
      ...policy,
      enforceTwoFactorForSuperAdmin: true,
      maxApprovedDevices: Math.max(1, Number(policy.maxApprovedDevices) || 5),
      updatedAt: new Date().toISOString(),
    })
  }
  getApprovedDevices(): ApprovedDevice[] {
    return this.get<ApprovedDevice[]>(STORAGE_KEYS.APPROVED_DEVICES, [])
  }
  saveApprovedDevices(devices: ApprovedDevice[]): void {
    this.set(STORAGE_KEYS.APPROVED_DEVICES, devices)
  }
  getSecurityDispatchLogs(): SecurityDispatchLog[] {
    return this.get<SecurityDispatchLog[]>(STORAGE_KEYS.SECURITY_DISPATCH_LOGS, [])
  }
  saveSecurityDispatchLogs(logs: SecurityDispatchLog[]): void {
    this.set(STORAGE_KEYS.SECURITY_DISPATCH_LOGS, logs)
  }
  getTwoFactorChallenge(): TwoFactorChallenge | null {
    return this.get<TwoFactorChallenge | null>(STORAGE_KEYS.TWO_FACTOR_CHALLENGE, null)
  }
  saveTwoFactorChallenge(challenge: TwoFactorChallenge): void {
    this.set(STORAGE_KEYS.TWO_FACTOR_CHALLENGE, challenge)
  }
  clearTwoFactorChallenge(): void {
    try {
      localStorage.removeItem(STORAGE_KEYS.TWO_FACTOR_CHALLENGE)
    } catch {
      // Ignore storage errors cleanly
    }
  }

  // Hard Reset
  resetDatabase(): void {
    this.init(true)
  }
}

export const storage = new StorageService()
