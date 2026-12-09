import {
  AccountRegistrationInput,
  AccountRegistrationResult,
  AuthSession,
  LoginResult,
  StaffUser,
  TwoFactorChallenge,
} from '@/types'
import { SEED_USERS } from '@/lib/seedData'
import { STAFF_CREDENTIALS } from '@/lib/authCredentials'
import { getAccessCategoryLabel, getDefaultTitleForRole } from '@/lib/rbac'
import { firebaseBackendService } from '@/services/firebaseBackendService'
import { storage } from '@/lib/storage'
import { auditService } from './auditService'
import { deviceFingerprintService } from './deviceFingerprintService'
import { securityService } from './securityService'

const SESSION_STORAGE_KEY = 'sss_lab_auth_session'
const RATE_LIMIT_STORAGE_KEY = 'sss_lab_auth_rate_limit'
const REGISTERED_CREDS_KEY = 'sss_lab_registered_credentials'

// Ephemeral in-memory credential hold strictly during pending Admin 2FA verification (never persisted)
const pendingAdminFirebaseSecrets = new Map<
  string,
  { email: string; password: string; expiresAt: number }
>()

/**
 * TEMPORARY SWITCH: Super Admin Email 2-Step Verification.
 * false = Super Admin signs in with email/ID + password only (no OTP, no device-binding block).
 * Set back to true to restore compulsory 2-step verification.
 */
export const TWO_FACTOR_ENABLED = false

export const AUTH_MAX_FAILED_ATTEMPTS = 5
export const AUTH_LOCKOUT_DURATION_MS = 30_000
const SESSION_TTL_REMEMBER_MS = 7 * 24 * 60 * 60 * 1000 // 7 days
const SESSION_TTL_STANDARD_MS = 12 * 60 * 60 * 1000 // 12 hours

interface RateLimitState {
  failedAttempts: number
  lockedUntil: number | null
}

function readJsonStorage<T>(store: Storage | undefined, key: string): T | null {
  if (!store) return null
  try {
    const raw = store.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function writeJsonStorage(store: Storage | undefined, key: string, value: unknown): void {
  if (!store) return
  try {
    store.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function removeStorageKey(store: Storage | undefined, key: string): void {
  if (!store) return
  try {
    store.removeItem(key)
  } catch {
    // Ignore storage removal errors
  }
}

function getLocalStore(): Storage | undefined {
  return typeof window !== 'undefined' ? window.localStorage : undefined
}

function getSessionStore(): Storage | undefined {
  return typeof window !== 'undefined' ? window.sessionStorage : undefined
}

function constantTimeEquals(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length)
  let diff = a.length ^ b.length
  for (let i = 0; i < maxLen; i += 1) {
    const charA = i < a.length ? a.charCodeAt(i) : 0
    const charB = i < b.length ? b.charCodeAt(i) : 0
    diff |= charA ^ charB
  }
  return diff === 0
}

function sanitizeIdentifierForAudit(identifier: string): string {
  const trimmed = identifier.trim()
  if (!trimmed) return 'unknown'
  return trimmed.slice(0, 80)
}

interface StoredRegisteredCredential {
  userId: string
  email: string
  salt: string
  passwordHash: string
}

function hashPasswordSync(salt: string, password: string): string {
  const input = `${salt}::${password}::sss_lab_v2`
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i)
    h1 ^= code
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= (code + i) & 0xff
    h2 = Math.imul(h2, 0x85ebca6b)
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`
}

function getRegisteredCredentials(): StoredRegisteredCredential[] {
  return readJsonStorage<StoredRegisteredCredential[]>(getLocalStore(), REGISTERED_CREDS_KEY) || []
}

function saveRegisteredCredential(cred: StoredRegisteredCredential): void {
  const current = getRegisteredCredentials().filter(
    (c) => c.email.toLowerCase() !== cred.email.toLowerCase() && c.userId !== cred.userId
  )
  writeJsonStorage(getLocalStore(), REGISTERED_CREDS_KEY, [cred, ...current])
}

interface CleanAccountInput {
  name: string
  email: string
  phone: string
  password: string
  role: AccountRegistrationInput['role']
  title?: string
}

function validateNewAccount(
  input: AccountRegistrationInput
): { error: string } | { clean: CleanAccountInput } {
  const name = input.fullName.trim()
  const email = input.email.trim().toLowerCase()
  const phone = input.phone.replace(/\D/g, '').slice(0, 10)
  const password = input.password

  if (name.length < 2) return { error: 'Full name must be at least 2 characters.' }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'Please enter a valid work email address.' }
  }
  if (phone.length !== 10) return { error: 'Please enter a valid 10-digit mobile number.' }
  if (!password || password.length < 6) return { error: 'Password must be at least 6 characters.' }

  const emailTaken =
    storage.getUsers().some((u) => u.email.toLowerCase() === email) ||
    STAFF_CREDENTIALS.some((c) => c.email.toLowerCase() === email) ||
    SEED_USERS.some((u) => u.email.toLowerCase() === email)
  if (emailTaken) return { error: 'An account with this email already exists.' }

  return { clean: { name, email, phone, password, role: input.role, title: input.title } }
}

function persistNewAccount(
  clean: CleanAccountInput,
  options: { selfRegistered: boolean }
): StaffUser {
  const userId = `usr-self-${Date.now()}-${Math.floor(Math.random() * 1000)}`
  const newUser: StaffUser = {
    id: userId,
    name: clean.name,
    role: clean.role,
    accessCategory: getAccessCategoryLabel(clean.role),
    email: clean.email,
    phone: clean.phone,
    title: clean.title?.trim() || getDefaultTitleForRole(clean.role),
    selfRegistered: options.selfRegistered,
    createdAt: new Date().toISOString(),
  }

  const salt = `salt-${Date.now()}-${Math.floor(Math.random() * 100000)}`
  saveRegisteredCredential({
    userId,
    email: clean.email,
    salt,
    passwordHash: hashPasswordSync(salt, clean.password),
  })

  storage.saveUsers([...storage.getUsers(), newUser])

  if (firebaseBackendService.isConfigured()) {
    void firebaseBackendService.registerFirebaseAuthUser(
      clean.email,
      clean.password,
      clean.name,
      newUser
    )
    void firebaseBackendService.endpoints.registerAccount({
      fullName: clean.name,
      email: clean.email,
      phone: clean.phone,
      role: clean.role,
      password: clean.password,
      title: newUser.title,
    })
  }

  return newUser
}

export const authService = {
  getSessionStorageKey(): string {
    return SESSION_STORAGE_KEY
  },

  getRateLimitState(now = Date.now()): RateLimitState {
    const state = readJsonStorage<RateLimitState>(getLocalStore(), RATE_LIMIT_STORAGE_KEY)
    if (!state) return { failedAttempts: 0, lockedUntil: null }

    if (state.lockedUntil && state.lockedUntil <= now) {
      this.resetRateLimit()
      return { failedAttempts: 0, lockedUntil: null }
    }

    return state
  },

  resetRateLimit(): void {
    removeStorageKey(getLocalStore(), RATE_LIMIT_STORAGE_KEY)
  },

  recordFailedAttempt(now = Date.now()): RateLimitState {
    const current = this.getRateLimitState(now)
    const failedAttempts = current.failedAttempts + 1
    const lockedUntil =
      failedAttempts >= AUTH_MAX_FAILED_ATTEMPTS ? now + AUTH_LOCKOUT_DURATION_MS : null
    const nextState: RateLimitState = { failedAttempts, lockedUntil }
    writeJsonStorage(getLocalStore(), RATE_LIMIT_STORAGE_KEY, nextState)
    return nextState
  },

  getActiveSession(now = Date.now()): { session: AuthSession; user: StaffUser } | null {
    const sessionFromTab = readJsonStorage<AuthSession>(getSessionStore(), SESSION_STORAGE_KEY)
    const sessionFromLocal = readJsonStorage<AuthSession>(getLocalStore(), SESSION_STORAGE_KEY)
    const session = sessionFromTab || sessionFromLocal
    if (!session) return null

    const expiresAtMs = Date.parse(session.expiresAt)
    if (Number.isNaN(expiresAtMs) || expiresAtMs <= now) {
      this.clearSession()
      return null
    }

    const users = storage.getUsers()
    const user =
      users.find((u) => u.id === session.userId) ||
      SEED_USERS.find((u) => u.id === session.userId)
    if (!user) {
      this.clearSession()
      return null
    }

    // Super Admin sessions strictly require completed 2-step verification
    if (user.role === 'admin' && !session.twoFactorVerified) {
      this.clearSession()
      return null
    }

    // Compulsory OS & device binding verification
    const policy = securityService.getPolicy()
    if (policy.enforceDeviceBinding) {
      const fingerprint = deviceFingerprintService.getCurrentDeviceFingerprint()
      const sessionSignatureMismatch =
        (session.deviceId && session.deviceId !== fingerprint.deviceId) ||
        (session.hardwareSignature && session.hardwareSignature !== fingerprint.hardwareSignature)

      if (sessionSignatureMismatch || !securityService.isDevicePermitted(fingerprint)) {
        const mismatch = securityService.detectOsOrDeviceMismatch(fingerprint)
        securityService.recordUnauthorizedAttempt(
          fingerprint,
          user.email,
          sessionSignatureMismatch || mismatch.reason === 'os_mismatch'
            ? 'os_mismatch'
            : 'unapproved_device',
          true
        )
        this.clearSession()
        return null
      }
    }

    return { session, user }
  },

  saveSession(
    user: StaffUser,
    rememberMe: boolean,
    now = Date.now(),
    twoFactorVerified = false
  ): AuthSession {
    const ttlMs = rememberMe ? SESSION_TTL_REMEMBER_MS : SESSION_TTL_STANDARD_MS
    const fingerprint = deviceFingerprintService.getCurrentDeviceFingerprint()
    const session: AuthSession = {
      userId: user.id,
      email: user.email,
      role: user.role,
      deviceId: fingerprint.deviceId,
      hardwareSignature: fingerprint.hardwareSignature,
      twoFactorVerified,
      issuedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlMs).toISOString(),
      rememberMe,
    }

    // Store strictly in the selected persistence tier
    if (rememberMe) {
      removeStorageKey(getSessionStore(), SESSION_STORAGE_KEY)
      writeJsonStorage(getLocalStore(), SESSION_STORAGE_KEY, session)
    } else {
      removeStorageKey(getLocalStore(), SESSION_STORAGE_KEY)
      writeJsonStorage(getSessionStore(), SESSION_STORAGE_KEY, session)
    }

    storage.setCurrentUser(user)
    return session
  },

  updateActiveSessionUser(user: StaffUser): AuthSession | null {
    const active = this.getActiveSession()
    if (!active) return null
    return this.saveSession(
      user,
      active.session.rememberMe,
      Date.now(),
      Boolean(active.session.twoFactorVerified)
    )
  },

  clearSession(user?: StaffUser): void {
    if (user) {
      auditService.log(
        user.name,
        user.role,
        'SIGN_OUT',
        'Auth',
        user.id,
        `Staff member ${user.name} signed out of the diagnostic portal`,
        user.id
      )
    }
    removeStorageKey(getLocalStore(), SESSION_STORAGE_KEY)
    removeStorageKey(getSessionStore(), SESSION_STORAGE_KEY)
  },

  authenticate(identifier: string, password: string, rememberMe = true): LoginResult {
    const now = Date.now()
    const rateState = this.getRateLimitState(now)
    if (rateState.lockedUntil && rateState.lockedUntil > now) {
      const waitSeconds = Math.ceil((rateState.lockedUntil - now) / 1000)
      return {
        success: false,
        lockedUntil: rateState.lockedUntil,
        remainingAttempts: 0,
        error: `Too many unsuccessful sign-in attempts. Please wait ${waitSeconds}s before trying again.`,
      }
    }

    const cleanId = identifier.trim().toLowerCase()
    const cleanPassword = password

    if (!cleanId) {
      return {
        success: false,
        error: 'Please enter your staff email or staff ID.',
      }
    }

    if (!cleanPassword || cleanPassword.trim() === '') {
      return {
        success: false,
        error: 'Please enter your password.',
      }
    }

    const users = storage.getUsers()
    const allUsers = [...users]
    for (const seed of SEED_USERS) {
      if (!allUsers.some((u) => u.email.toLowerCase() === seed.email.toLowerCase())) {
        allUsers.push(seed)
      }
    }

    const foundUser = allUsers.find(
      (u) => u.email.toLowerCase() === cleanId || u.id.toLowerCase() === cleanId
    )
    const credential = foundUser
      ? STAFF_CREDENTIALS.find(
          (c) =>
            c.userId === foundUser.id ||
            c.email.toLowerCase() === foundUser.email.toLowerCase()
        )
      : undefined
    const selfCred = foundUser
      ? getRegisteredCredentials().find(
          (c) =>
            c.userId === foundUser.id ||
            c.email.toLowerCase() === foundUser.email.toLowerCase()
        )
      : undefined

    const matchesSeedPassword =
      Boolean(credential) && constantTimeEquals(cleanPassword, credential!.password)
    const matchesRegisteredPassword =
      Boolean(selfCred) &&
      constantTimeEquals(hashPasswordSync(selfCred!.salt, cleanPassword), selfCred!.passwordHash)

    const isPasswordValid =
      Boolean(foundUser) && (matchesSeedPassword || matchesRegisteredPassword)

    if (!foundUser || !isPasswordValid) {
      const nextRateState = this.recordFailedAttempt(now)
      const remaining = Math.max(0, AUTH_MAX_FAILED_ATTEMPTS - nextRateState.failedAttempts)

      auditService.log(
        sanitizeIdentifierForAudit(identifier),
        foundUser?.role || 'receptionist',
        'SIGN_IN_FAILED',
        'Auth',
        foundUser?.id || sanitizeIdentifierForAudit(identifier),
        `Failed sign-in attempt for identifier "${sanitizeIdentifierForAudit(identifier)}"`,
        foundUser?.id || 'anonymous'
      )

      if (nextRateState.lockedUntil) {
        const waitSeconds = Math.ceil((nextRateState.lockedUntil - now) / 1000)
        return {
          success: false,
          lockedUntil: nextRateState.lockedUntil,
          remainingAttempts: 0,
          error: `Too many unsuccessful sign-in attempts. Sign-in is temporarily paused for ${waitSeconds}s.`,
        }
      }

      const attemptWarning =
        remaining <= 2
          ? ` (${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining before temporary lockout)`
          : ''

      return {
        success: false,
        remainingAttempts: remaining,
        error: `Invalid staff email/ID or password.${attemptWarning}`,
      }
    }

    this.resetRateLimit()
    const fingerprint = deviceFingerprintService.getCurrentDeviceFingerprint()
    const policy = securityService.getPolicy()
    const devices = securityService.getDevices()
    const hasApprovedDevice = devices.some((d) => d.status === 'Approved')
    const isDevicePermitted = securityService.isDevicePermitted(fingerprint)

    // Non-admin staff logins are strictly blocked on unapproved / changed OS devices
    if (foundUser.role !== 'admin') {
      if (policy.enforceDeviceBinding && !isDevicePermitted) {
        const mismatch = securityService.detectOsOrDeviceMismatch(fingerprint)
        securityService.recordUnauthorizedAttempt(
          fingerprint,
          foundUser.email,
          mismatch.reason === 'os_mismatch' ? 'os_mismatch' : 'unapproved_device'
        )
        return {
          success: false,
          deviceBlocked: true,
          devicePendingApproval: true,
          detectedDevice: fingerprint,
          error:
            mismatch.reason === 'os_mismatch'
              ? 'Different OS or laptop detected. Access is blocked and an alert has been sent to the Super Admin.'
              : 'This device is not authorized by the Super Admin. Access is blocked and an SMS security alert has been sent.',
        }
      }

      securityService.touchDeviceLastSeen(fingerprint)
      const session = this.saveSession(foundUser, rememberMe, now, false)

      if (firebaseBackendService.isConfigured()) {
        void firebaseBackendService.signInFirebaseEmailPassword(
          foundUser.email,
          cleanPassword,
          foundUser
        )
        void firebaseBackendService.endpoints.login({
          identifier: foundUser.email,
          fingerprint,
        })
      }

      auditService.log(
        foundUser.name,
        foundUser.role,
        'SIGN_IN',
        'Auth',
        foundUser.id,
        `Staff member ${foundUser.name} signed in (${rememberMe ? 'persistent session' : 'tab session'}) on ${fingerprint.deviceLabel}`,
        foundUser.id
      )

      return {
        success: true,
        user: foundUser,
        session,
      }
    }

    // 2-Step Verification temporarily disabled: sign the Super Admin in directly.
    // The session is flagged twoFactorVerified so admin-only routes keep working.
    if (!TWO_FACTOR_ENABLED) {
      if (isDevicePermitted) {
        securityService.touchDeviceLastSeen(fingerprint)
      } else if (policy.enforceDeviceBinding) {
        // Authorize this workstation now (normally done by the 2FA step). Without this,
        // getActiveSession() rejects the session on the next sync and logs the user out.
        const approval = securityService.approveDevice(fingerprint, foundUser.name, {
          preVerifiedTwoFactor: true,
          notes: 'Authorized at Super Admin sign-in while 2-step verification is disabled',
        })
        if (!approval.success) {
          return {
            success: false,
            deviceBlocked: true,
            error: approval.error || 'Unable to authorize this device.',
          }
        }
      }
      const session = this.saveSession(foundUser, rememberMe, now, true)

      if (firebaseBackendService.isConfigured()) {
        void firebaseBackendService.signInFirebaseEmailPassword(
          foundUser.email,
          cleanPassword,
          foundUser
        )
        void firebaseBackendService.endpoints.login({
          identifier: foundUser.email,
          fingerprint,
        })
      }

      auditService.log(
        foundUser.name,
        foundUser.role,
        'SIGN_IN',
        'Auth',
        foundUser.id,
        `Super Admin ${foundUser.name} signed in without 2-step verification (temporarily disabled) on ${fingerprint.deviceLabel}`,
        foundUser.id
      )

      return {
        success: true,
        user: foundUser,
        session,
      }
    }

    // Super Admin login: Compulsory 2-Step Verification via Email ID,
    // plus immediate SMS/Email alert if signing in from an unrecognized device/OS.
    let deviceBlocked = false
    if (policy.enforceDeviceBinding && hasApprovedDevice && !isDevicePermitted) {
      deviceBlocked = true
      const mismatch = securityService.detectOsOrDeviceMismatch(fingerprint)
      securityService.recordUnauthorizedAttempt(
        fingerprint,
        foundUser.email,
        mismatch.reason === 'os_mismatch' ? 'os_mismatch' : 'unapproved_device'
      )
    }

    const challenge = securityService.createTwoFactorChallenge(
      'super_admin_login',
      foundUser.id,
      policy.superAdminEmail || foundUser.email,
      fingerprint.deviceId,
      rememberMe
    )

    pendingAdminFirebaseSecrets.set(challenge.challengeId, {
      email: foundUser.email,
      password: cleanPassword,
      expiresAt: Date.now() + 5 * 60 * 1000,
    })

    const limitReached =
      deviceBlocked &&
      securityService.getApprovedDeviceCount() >= policy.maxApprovedDevices

    return {
      success: false,
      requiresTwoFactor: true,
      twoFactorChallengeId: challenge.challengeId,
      twoFactorEmail: challenge.email,
      deviceBlocked,
      devicePendingApproval: deviceBlocked,
      limitReached,
      detectedDevice: fingerprint,
      error: deviceBlocked
        ? 'Unrecognized device or OS detected. An SMS security alert was sent to the Super Admin mobile. Verify the 2FA code sent to your Email ID to authorize this device and sign in.'
        : undefined,
    }
  },

  verifyTwoFactorLogin(challengeId: string, codeInput: string): LoginResult {
    const fingerprint = deviceFingerprintService.getCurrentDeviceFingerprint()
    const verification = securityService.verifyTwoFactorChallenge(challengeId, codeInput)

    if (!verification.valid || !verification.challenge) {
      return {
        success: false,
        requiresTwoFactor: true,
        twoFactorChallengeId: challengeId,
        error: verification.error || 'Verification failed.',
      }
    }

    const { challenge } = verification
    if (challenge.deviceId !== fingerprint.deviceId) {
      return {
        success: false,
        error: 'Device mismatch during 2-step verification. Please sign in again.',
      }
    }

    const users = storage.getUsers()
    const foundUser =
      users.find((u) => u.id === challenge.userId) ||
      SEED_USERS.find((u) => u.id === challenge.userId)

    if (!foundUser) {
      return {
        success: false,
        error: 'Super Admin account not found.',
      }
    }

    const policy = securityService.getPolicy()
    if (policy.enforceDeviceBinding) {
      if (!securityService.isDevicePermitted(fingerprint)) {
        const approval = securityService.approveDevice(fingerprint, foundUser.name, {
          preVerifiedTwoFactor: true,
          notes: 'Authorized via Super Admin Email 2-Step Verification',
        })
        if (!approval.success) {
          return {
            success: false,
            deviceBlocked: true,
            error: approval.error || 'Unable to authorize device.',
          }
        }
      } else {
        securityService.touchDeviceLastSeen(fingerprint)
      }
    }

    const now = Date.now()
    const session = this.saveSession(foundUser, Boolean(challenge.rememberMe), now, true)

    const ephemeralSecret = pendingAdminFirebaseSecrets.get(challenge.challengeId)
    pendingAdminFirebaseSecrets.delete(challenge.challengeId)
    if (
      firebaseBackendService.isConfigured() &&
      ephemeralSecret &&
      ephemeralSecret.expiresAt > now
    ) {
      void firebaseBackendService.signInFirebaseEmailPassword(
        ephemeralSecret.email,
        ephemeralSecret.password,
        foundUser
      )
      void firebaseBackendService.endpoints.login({
        identifier: foundUser.email,
        fingerprint,
      })
    }

    auditService.log(
      foundUser.name,
      foundUser.role,
      'SIGN_IN',
      'Auth',
      foundUser.id,
      `Super Admin ${foundUser.name} signed in after Email 2FA verification on ${fingerprint.deviceLabel} (${fingerprint.deviceId})`,
      foundUser.id
    )

    return {
      success: true,
      user: foundUser,
      session,
    }
  },

  resendTwoFactorLogin(challengeId: string): TwoFactorChallenge | null {
    const existing = storage.getTwoFactorChallenge()
    if (!existing || existing.challengeId !== challengeId) return null

    const fingerprint = deviceFingerprintService.getCurrentDeviceFingerprint()
    return securityService.createTwoFactorChallenge(
      existing.purpose,
      existing.userId,
      existing.email,
      fingerprint.deviceId,
      Boolean(existing.rememberMe)
    )
  },

  registerAccount(input: AccountRegistrationInput): AccountRegistrationResult {
    const validated = validateNewAccount(input)
    if ('error' in validated) return { success: false, error: validated.error }
    const { clean } = validated
    const cleanEmail = clean.email
    const role = clean.role

    const policy = securityService.getPolicy()
    const fingerprint = deviceFingerprintService.getCurrentDeviceFingerprint()

    // Super Admin account creation requires Email 2-Step Verification first
    if (role === 'admin') {
      if (!input.twoFactorChallengeId || !input.twoFactorCode) {
        const challenge = securityService.createTwoFactorChallenge(
          'super_admin_login',
          `pending-${Date.now()}`,
          policy.superAdminEmail || cleanEmail,
          fingerprint.deviceId,
          false
        )
        return {
          success: false,
          requiresTwoFactor: true,
          twoFactorChallengeId: challenge.challengeId,
          twoFactorEmail: challenge.email,
        }
      }

      const verification = securityService.verifyTwoFactorChallenge(
        input.twoFactorChallengeId,
        input.twoFactorCode
      )
      if (!verification.valid) {
        return {
          success: false,
          requiresTwoFactor: true,
          twoFactorChallengeId: input.twoFactorChallengeId,
          twoFactorEmail: policy.superAdminEmail || cleanEmail,
          error: verification.error || 'Invalid 2FA verification code.',
        }
      }
    }

    const newUser = persistNewAccount(clean, { selfRegistered: true })
    const accessCategory = getAccessCategoryLabel(role)

    auditService.log(
      newUser.name,
      newUser.role,
      'REGISTER_ACCOUNT',
      'Account',
      newUser.id,
      `Self-registered new ${accessCategory} account for ${newUser.name} (${newUser.email})`,
      newUser.id
    )

    const isPermitted = securityService.isDevicePermitted(fingerprint)

    if (role !== 'admin' && policy.enforceDeviceBinding && !isPermitted) {
      securityService.recordUnauthorizedAttempt(fingerprint, newUser.email, 'unapproved_device')
      return {
        success: false,
        user: newUser,
        deviceBlocked: true,
        error:
          'Account created successfully! Because this workstation is unrecognized, ask the Super Admin to approve this device before signing in.',
      }
    }

    if (role === 'admin' && policy.enforceDeviceBinding && !isPermitted) {
      securityService.approveDevice(fingerprint, newUser.name, {
        preVerifiedTwoFactor: true,
        notes: 'Authorized via Super Admin self-registration Email 2FA',
      })
    }

    const session = this.saveSession(newUser, false, Date.now(), role === 'admin')
    return {
      success: true,
      user: newUser,
      session,
    }
  },

  /**
   * Super Admin creates a staff account from the admin panel.
   * Unlike registerAccount this never touches the current session or device approvals.
   */
  createStaffAccount(
    input: Omit<AccountRegistrationInput, 'twoFactorChallengeId' | 'twoFactorCode'>,
    actor: StaffUser
  ): AccountRegistrationResult {
    if (actor.role !== 'admin') {
      return { success: false, error: 'Only a Super Admin can add staff accounts.' }
    }

    const validated = validateNewAccount(input)
    if ('error' in validated) return { success: false, error: validated.error }

    const newUser = persistNewAccount(validated.clean, { selfRegistered: false })

    auditService.log(
      actor.name,
      actor.role,
      'CREATE_STAFF_ACCOUNT',
      'Account',
      newUser.id,
      `Super Admin ${actor.name} created ${newUser.accessCategory} account for ${newUser.name} (${newUser.email})`,
      actor.id
    )

    return { success: true, user: newUser }
  },
}
