import {
  ApprovedDevice,
  DeviceFingerprint,
  NotificationItem,
  SecurityDispatchLog,
  SuperAdminSecurityPolicy,
  TwoFactorChallenge,
  TwoFactorPurpose,
} from '@/types'
import { storage } from '@/lib/storage'
import { getFirebaseFunctionsBaseUrl, isFirebaseConfigured } from '@/lib/firebase'
import { auditService } from './auditService'
import { deviceFingerprintService } from './deviceFingerprintService'

const TWO_FACTOR_TTL_MS = 5 * 60 * 1000 // 5 minutes
const TWO_FACTOR_MAX_ATTEMPTS = 5
const ALERT_THROTTLE_MS = 15_000

let lastMismatchAlertKey = ''
let lastMismatchAlertTs = 0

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

function generateSixDigitOtp(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1)
    crypto.getRandomValues(buf)
    return String(100_000 + (buf[0] % 900_000))
  }
  return String(Math.floor(100_000 + Math.random() * 900_000))
}

function formatIndianMobile(mobile: string): string {
  const digits = mobile.replace(/\D/g, '')
  if (digits.length === 10) return `+91${digits}`
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`
  return mobile.trim()
}

function getWebhookConfig(channel: 'Email' | 'SMS'): {
  url: string | null
  headers: Record<string, string>
} {
  const viteEnv =
    (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env || {}
  const nodeEnv = typeof process !== 'undefined' && process.env ? process.env : undefined
  const readVar = (k: string) =>
    nodeEnv && Object.prototype.hasOwnProperty.call(nodeEnv, k) ? nodeEnv[k] : viteEnv[k]

  const explicitUrl =
    channel === 'Email'
      ? readVar('VITE_SECURITY_EMAIL_WEBHOOK_URL')
      : readVar('VITE_SECURITY_SMS_WEBHOOK_URL')

  if (explicitUrl && explicitUrl.trim()) {
    return {
      url: explicitUrl.trim(),
      headers: { 'Content-Type': 'application/json' },
    }
  }

  const firebaseFunctionsUrl = getFirebaseFunctionsBaseUrl()
  if (isFirebaseConfigured() && firebaseFunctionsUrl) {
    return {
      url: `${firebaseFunctionsUrl.replace(/\/$/, '')}/security/device-alert`,
      headers: { 'Content-Type': 'application/json' },
    }
  }

  const supabaseUrl = readVar('VITE_SUPABASE_URL')?.trim()
  const supabaseAnonKey = readVar('VITE_SUPABASE_ANON_KEY')?.trim()
  if (
    supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-supabase-project.supabase.co') &&
    !supabaseAnonKey.includes('your-supabase-anon-key')
  ) {
    return {
      url: `${supabaseUrl.replace(/\/$/, '')}/functions/v1/security-notify`,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${supabaseAnonKey}`,
        apikey: supabaseAnonKey,
      },
    }
  }

  return { url: null, headers: {} }
}

function createInAppNotification(
  title: string,
  message: string,
  priority: NotificationItem['priority'],
  link = '/security'
): void {
  const existing = storage.getNotifications()
  const now = Date.now()
  const recentDuplicate = existing.find(
    (n) =>
      n.title === title &&
      n.message === message &&
      now - Date.parse(n.createdAt) < ALERT_THROTTLE_MS
  )
  if (recentDuplicate) return

  const newNotif: NotificationItem = {
    id: `sec-notif-${now}-${Math.floor(Math.random() * 1000)}`,
    title,
    message,
    priority,
    category: 'system',
    link,
    read: false,
    createdAt: new Date(now).toISOString(),
  }
  storage.saveNotifications([newNotif, ...existing.slice(0, 99)])
}

export interface DeviceApprovalResult {
  success: boolean
  device?: ApprovedDevice
  requiresTwoFactor?: boolean
  limitReached?: boolean
  challenge?: TwoFactorChallenge
  error?: string
}

export const securityService = {
  getPolicy(): SuperAdminSecurityPolicy {
    return storage.getSecurityPolicy()
  },

  updatePolicy(
    updates: Partial<SuperAdminSecurityPolicy>,
    actorName = 'Dr. Rajesh Kumar'
  ): SuperAdminSecurityPolicy {
    const current = storage.getSecurityPolicy()
    const next: SuperAdminSecurityPolicy = {
      ...current,
      ...updates,
      enforceTwoFactorForSuperAdmin: true,
      maxApprovedDevices: Math.max(1, Number(updates.maxApprovedDevices ?? current.maxApprovedDevices) || 5),
      updatedAt: new Date().toISOString(),
    }
    storage.saveSecurityPolicy(next)
    auditService.log(
      actorName,
      'admin',
      'UPDATE_SECURITY_POLICY',
      'Security',
      'policy',
      `Updated Super Admin security policy (Max Devices: ${next.maxApprovedDevices}, Device Binding: ${next.enforceDeviceBinding ? 'ON' : 'OFF'}, Email: ${next.superAdminEmail}, SMS: ${next.superAdminMobile})`
    )
    return next
  },

  getDevices(): ApprovedDevice[] {
    return storage.getApprovedDevices()
  },

  getApprovedDeviceCount(): number {
    return storage.getApprovedDevices().filter((d) => d.status === 'Approved').length
  },

  getDispatchLogs(): SecurityDispatchLog[] {
    return storage.getSecurityDispatchLogs()
  },

  isLiveDeliveryConfigured(channel: 'Email' | 'SMS'): boolean {
    return Boolean(getWebhookConfig(channel).url)
  },

  maskEmail(email: string): string {
    const [local, domain] = email.split('@')
    if (!local || !domain) return email
    const head = local.slice(0, 2)
    return `${head}${'*'.repeat(Math.max(2, local.length - 2))}@${domain}`
  },

  maskPhone(phone: string): string {
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 4) return phone
    return `******${digits.slice(-4)}`
  },

  dispatchSecurityMessage(params: {
    channel: 'Email' | 'SMS'
    recipient: string
    subject: string
    body: string
    eventType: SecurityDispatchLog['eventType']
    otpCodePreview?: string
  }): SecurityDispatchLog {
    const webhook = getWebhookConfig(params.channel)
    const isLive = Boolean(webhook.url)

    const logEntry: SecurityDispatchLog = {
      id: `sec-msg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      channel: params.channel,
      recipient: params.recipient,
      subject: params.subject,
      body: params.body,
      eventType: params.eventType,
      deliveryMode: isLive ? 'Webhook / Edge Function' : 'Offline Simulator',
      status: isLive ? 'Dispatched' : 'Simulated (Offline)',
      createdAt: new Date().toISOString(),
      otpCodePreview: isLive ? undefined : params.otpCodePreview,
    }

    const existing = storage.getSecurityDispatchLogs()
    storage.saveSecurityDispatchLogs([logEntry, ...existing.slice(0, 199)])

    if (isLive && webhook.url && typeof fetch === 'function') {
      void fetch(webhook.url, {
        method: 'POST',
        headers: webhook.headers,
        body: JSON.stringify({
          channel: params.channel,
          to: params.recipient,
          subject: params.subject,
          body: params.body,
          eventType: params.eventType,
        }),
      })
        .then(async (response) => {
          let payload: { dispatched?: boolean; provider?: string; error?: string } | null = null
          try {
            payload = (await response.json()) as {
              dispatched?: boolean
              provider?: string
              error?: string
            }
          } catch {
            payload = null
          }
          const delivered = response.ok && Boolean(payload?.dispatched)
          const logs = storage.getSecurityDispatchLogs()
          const updatedLogs = logs.map((entry) =>
            entry.id === logEntry.id
              ? {
                  ...entry,
                  deliveryMode: delivered
                    ? ('Webhook / Edge Function' as const)
                    : ('Offline Simulator' as const),
                  status: delivered
                    ? ('Dispatched' as const)
                    : response.ok
                    ? ('Simulated (Offline)' as const)
                    : ('Failed' as const),
                }
              : entry
          )
          storage.saveSecurityDispatchLogs(updatedLogs)
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('sss_lab_security_dispatch_status', {
                detail: {
                  logId: logEntry.id,
                  channel: params.channel,
                  dispatched: delivered,
                  provider: payload?.provider || 'audit-only',
                  error:
                    payload?.error ||
                    (!response.ok ? `HTTP ${response.status} from notification endpoint` : undefined),
                },
              })
            )
          }
        })
        .catch((err) => {
          const logs = storage.getSecurityDispatchLogs()
          storage.saveSecurityDispatchLogs(
            logs.map((entry) =>
              entry.id === logEntry.id
                ? {
                    ...entry,
                    deliveryMode: 'Offline Simulator' as const,
                    status: 'Failed' as const,
                  }
                : entry
            )
          )
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('sss_lab_security_dispatch_status', {
                detail: {
                  logId: logEntry.id,
                  channel: params.channel,
                  dispatched: false,
                  provider: 'network-error',
                  error:
                    err instanceof Error
                      ? err.message
                      : 'Unable to reach notification endpoint.',
                },
              })
            )
          }
        })
    }

    return logEntry
  },

  isDevicePermitted(fingerprint: DeviceFingerprint): boolean {
    const policy = this.getPolicy()
    if (!policy.enforceDeviceBinding) return true

    const devices = storage.getApprovedDevices()
    return devices.some(
      (d) =>
        d.deviceId === fingerprint.deviceId &&
        d.status === 'Approved' &&
        d.hardwareSignature === fingerprint.hardwareSignature &&
        d.osName === fingerprint.osName &&
        d.platform === fingerprint.platform
    )
  },

  touchDeviceLastSeen(fingerprint: DeviceFingerprint): void {
    const devices = storage.getApprovedDevices()
    let changed = false
    const nowIso = new Date().toISOString()

    const updated = devices.map((d) => {
      if (
        d.deviceId === fingerprint.deviceId &&
        d.status === 'Approved' &&
        d.hardwareSignature === fingerprint.hardwareSignature &&
        d.osName === fingerprint.osName &&
        d.platform === fingerprint.platform
      ) {
        changed = true
        return { ...d, lastSeenAt: nowIso, osVersion: fingerprint.osVersion }
      }
      return d
    })

    if (changed) {
      storage.saveApprovedDevices(updated)
    }
  },

  detectOsOrDeviceMismatch(fingerprint: DeviceFingerprint): {
    mismatch: boolean
    reason: 'os_mismatch' | 'unapproved_device' | null
  } {
    const policy = this.getPolicy()
    if (!policy.enforceDeviceBinding) {
      return { mismatch: false, reason: null }
    }

    const devices = storage.getApprovedDevices()
    const matchingIdDevice = devices.find((d) => d.deviceId === fingerprint.deviceId)

    if (matchingIdDevice && matchingIdDevice.status === 'Approved') {
      const osChanged =
        matchingIdDevice.hardwareSignature !== fingerprint.hardwareSignature ||
        matchingIdDevice.osName !== fingerprint.osName ||
        matchingIdDevice.platform !== fingerprint.platform

      if (osChanged) {
        return { mismatch: true, reason: 'os_mismatch' }
      }
      return { mismatch: false, reason: null }
    }

    if (policy.boundPrimaryDeviceId && policy.boundPrimaryDeviceId !== fingerprint.deviceId) {
      return { mismatch: true, reason: 'unapproved_device' }
    }

    if (
      policy.boundPrimaryHardwareSignature &&
      policy.boundPrimaryHardwareSignature !== fingerprint.hardwareSignature
    ) {
      return { mismatch: true, reason: 'os_mismatch' }
    }

    return { mismatch: true, reason: 'unapproved_device' }
  },

  recordUnauthorizedAttempt(
    fingerprint: DeviceFingerprint,
    attemptedIdentifier: string,
    reason: 'unapproved_device' | 'os_mismatch' = 'unapproved_device',
    throttleDuplicate = false
  ): void {
    const now = Date.now()
    const dedupeKey = `${fingerprint.deviceId}::${reason}::${attemptedIdentifier}`
    if (
      throttleDuplicate &&
      lastMismatchAlertKey === dedupeKey &&
      now - lastMismatchAlertTs < ALERT_THROTTLE_MS
    ) {
      return
    }
    lastMismatchAlertKey = dedupeKey
    lastMismatchAlertTs = now

    const policy = this.getPolicy()
    const devices = storage.getApprovedDevices()
    const existingIndex = devices.findIndex((d) => d.deviceId === fingerprint.deviceId)
    const nowIso = new Date(now).toISOString()

    if (existingIndex >= 0) {
      const existing = devices[existingIndex]
      devices[existingIndex] = {
        ...existing,
        deviceLabel: fingerprint.deviceLabel,
        osName: fingerprint.osName,
        osVersion: fingerprint.osVersion,
        osArchitecture: fingerprint.osArchitecture,
        browserName: fingerprint.browserName,
        platform: fingerprint.platform,
        hardwareSignature: fingerprint.hardwareSignature,
        status: existing.status === 'Revoked' ? 'Revoked' : 'Pending',
        lastSeenAt: nowIso,
        lastAttemptedUserEmail: attemptedIdentifier,
        notes:
          reason === 'os_mismatch'
            ? 'OS or hardware environment changed — re-authorization required'
            : 'Unauthorized device login attempt',
      }
    } else {
      devices.unshift({
        id: `dev-${now}-${Math.floor(Math.random() * 1000)}`,
        deviceId: fingerprint.deviceId,
        deviceLabel: fingerprint.deviceLabel,
        osName: fingerprint.osName,
        osVersion: fingerprint.osVersion,
        osArchitecture: fingerprint.osArchitecture,
        browserName: fingerprint.browserName,
        platform: fingerprint.platform,
        hardwareSignature: fingerprint.hardwareSignature,
        status: 'Pending',
        lastSeenAt: nowIso,
        lastAttemptedUserEmail: attemptedIdentifier,
        notes:
          reason === 'os_mismatch'
            ? 'Different OS installation or laptop detected'
            : 'Unapproved device attempted access',
      })
    }
    storage.saveApprovedDevices(devices)

    const smsRecipient = formatIndianMobile(policy.superAdminMobile)
    const eventType =
      reason === 'os_mismatch' ? 'OS_CHANGE_INTIMATION' : 'UNAUTHORIZED_DEVICE_SMS'
    const smsSubject =
      reason === 'os_mismatch'
        ? 'OS / Hardware Mismatch Security Alert'
        : 'Unauthorized Device Login Alert'
    const smsBody =
      reason === 'os_mismatch'
        ? `SECURITY ALERT (Sri Sai Sakthi Lab): Portal opened on a different OS/laptop (${fingerprint.osVersion}, ${fingerprint.browserName}, ID: ${fingerprint.deviceId}, Sig: ${fingerprint.hardwareSignature}) for account "${attemptedIdentifier}". Access blocked pending Super Admin approval.`
        : `UNAUTHORIZED ACCESS ALERT (Sri Sai Sakthi Lab): Login attempt from unapproved device "${fingerprint.deviceLabel}" (${fingerprint.osVersion}, ID: ${fingerprint.deviceId}) using "${attemptedIdentifier}" at ${new Date(now).toLocaleString()}. Access was blocked.`

    this.dispatchSecurityMessage({
      channel: 'SMS',
      recipient: smsRecipient,
      subject: smsSubject,
      body: smsBody,
      eventType,
    })

    if (reason === 'os_mismatch') {
      this.dispatchSecurityMessage({
        channel: 'Email',
        recipient: policy.superAdminEmail,
        subject: `[Sri Sai Sakthi Lab] OS / Device Change Intimation (${fingerprint.osVersion})`,
        body: smsBody,
        eventType: 'OS_CHANGE_INTIMATION',
      })
    }

    createInAppNotification(
      reason === 'os_mismatch'
        ? 'Different OS / Device Intimation'
        : 'Unauthorized Device Access Blocked',
      `${attemptedIdentifier || 'Unknown user'} attempted access from ${fingerprint.deviceLabel} (${fingerprint.deviceId}). SMS alert dispatched to ${smsRecipient}.`,
      'critical',
      '/security'
    )

    auditService.log(
      attemptedIdentifier || 'Unknown',
      'admin',
      reason === 'os_mismatch' ? 'OS_MISMATCH_BLOCKED' : 'UNAUTHORIZED_DEVICE_BLOCKED',
      'Device',
      fingerprint.deviceId,
      `Blocked access from ${fingerprint.deviceLabel} (Sig: ${fingerprint.hardwareSignature}). SMS alert sent to ${smsRecipient}.`
    )
  },

  createTwoFactorChallenge(
    purpose: TwoFactorPurpose,
    userId: string,
    email: string,
    deviceId: string,
    rememberMe = false
  ): TwoFactorChallenge {
    const policy = this.getPolicy()
    const targetEmail =
      purpose === 'super_admin_login' ||
      purpose === 'device_limit_override' ||
      purpose === 'device_approval'
        ? policy.superAdminEmail || email
        : email

    const code = generateSixDigitOtp()
    const now = Date.now()
    const challenge: TwoFactorChallenge = {
      challengeId: `2fa-${now}-${Math.floor(Math.random() * 10_000)}`,
      purpose,
      userId,
      email: targetEmail,
      code,
      deviceId,
      rememberMe,
      issuedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + TWO_FACTOR_TTL_MS).toISOString(),
      attemptsRemaining: TWO_FACTOR_MAX_ATTEMPTS,
      verified: false,
    }

    storage.saveTwoFactorChallenge(challenge)

    const purposeLabel =
      purpose === 'device_limit_override'
        ? 'Device Limit Override Verification'
        : purpose === 'device_approval'
        ? 'New Device Authorization Verification'
        : 'Super Admin Sign-In 2-Step Verification'

    this.dispatchSecurityMessage({
      channel: 'Email',
      recipient: targetEmail,
      subject: `[Sri Sai Sakthi Lab] ${purposeLabel} Code: ${code}`,
      body: `Your 6-digit verification code for ${purposeLabel} is ${code}. It expires in 5 minutes. Device ID: ${deviceId}.`,
      eventType: purpose === 'device_limit_override' ? 'DEVICE_LIMIT_OVERRIDE_OTP' : '2FA_OTP',
      otpCodePreview: code,
    })

    auditService.log(
      targetEmail,
      'admin',
      'TWO_FACTOR_SENT',
      'Security',
      challenge.challengeId,
      `Sent ${purposeLabel} code to ${targetEmail} for device ${deviceId}`
    )

    return challenge
  },

  verifyTwoFactorChallenge(
    challengeId: string,
    codeInput: string
  ): {
    valid: boolean
    challenge?: TwoFactorChallenge
    error?: string
    attemptsRemaining?: number
  } {
    const stored = storage.getTwoFactorChallenge()
    if (!stored || stored.challengeId !== challengeId) {
      return {
        valid: false,
        error: 'Verification session expired or not found. Please request a new code.',
      }
    }

    const now = Date.now()
    if (Date.parse(stored.expiresAt) <= now) {
      storage.clearTwoFactorChallenge()
      return {
        valid: false,
        error: 'Verification code has expired. Please request a new code.',
      }
    }

    const cleanCode = codeInput.trim()
    if (!/^\d{6}$/.test(cleanCode)) {
      return {
        valid: false,
        attemptsRemaining: stored.attemptsRemaining,
        error: 'Enter the 6-digit numeric verification code sent to your Email ID.',
      }
    }

    if (!constantTimeEquals(cleanCode, stored.code)) {
      const nextRemaining = Math.max(0, stored.attemptsRemaining - 1)
      auditService.log(
        stored.email,
        'admin',
        'TWO_FACTOR_FAILED',
        'Security',
        stored.challengeId,
        `Invalid 2FA verification attempt (${nextRemaining} attempt(s) remaining)`
      )

      if (nextRemaining === 0) {
        storage.clearTwoFactorChallenge()
        return {
          valid: false,
          attemptsRemaining: 0,
          error: 'Maximum verification attempts exceeded. Please request a new verification code.',
        }
      }

      storage.saveTwoFactorChallenge({ ...stored, attemptsRemaining: nextRemaining })
      return {
        valid: false,
        attemptsRemaining: nextRemaining,
        error: `Incorrect verification code. ${nextRemaining} attempt(s) remaining.`,
      }
    }

    const verifiedChallenge: TwoFactorChallenge = { ...stored, verified: true }
    storage.clearTwoFactorChallenge()

    auditService.log(
      stored.email,
      'admin',
      'TWO_FACTOR_VERIFIED',
      'Security',
      stored.challengeId,
      `Verified 2-step authentication (${stored.purpose}) for device ${stored.deviceId}`
    )

    return { valid: true, challenge: verifiedChallenge }
  },

  approveDevice(
    fingerprintOrId: DeviceFingerprint | string,
    actorName = 'Dr. Rajesh Kumar',
    options?: {
      twoFactorChallengeId?: string
      twoFactorCode?: string
      preVerifiedTwoFactor?: boolean
      notes?: string
    }
  ): DeviceApprovalResult {
    const policy = this.getPolicy()
    const devices = storage.getApprovedDevices()
    const nowIso = new Date().toISOString()

    const targetFingerprint: DeviceFingerprint | undefined =
      typeof fingerprintOrId === 'string' ? undefined : fingerprintOrId
    const targetDeviceId =
      typeof fingerprintOrId === 'string' ? fingerprintOrId : fingerprintOrId.deviceId

    const existing = devices.find(
      (d) => d.id === targetDeviceId || d.deviceId === targetDeviceId
    )

    if (!existing && !targetFingerprint) {
      return { success: false, error: 'Device record not found.' }
    }

    const resolvedDeviceId = existing?.deviceId ?? targetFingerprint?.deviceId ?? ''
    const resolvedSignature =
      targetFingerprint?.hardwareSignature ?? existing?.hardwareSignature ?? ''
    const resolvedOsName =
      targetFingerprint?.osName ?? existing?.osName ?? 'Unknown OS'
    const resolvedPlatform =
      targetFingerprint?.platform ?? existing?.platform ?? 'unknown'

    // If this exact device & OS signature is already approved, refresh timestamp
    if (
      existing &&
      existing.status === 'Approved' &&
      existing.hardwareSignature === resolvedSignature &&
      existing.osName === resolvedOsName &&
      existing.platform === resolvedPlatform
    ) {
      const updated = devices.map((d) =>
        d.id === existing.id ? { ...d, lastSeenAt: nowIso } : d
      )
      storage.saveApprovedDevices(updated)
      return { success: true, device: { ...existing, lastSeenAt: nowIso } }
    }

    // Count active approved devices (excluding this record if re-authorizing)
    const activeApprovedCount = devices.filter(
      (d) => d.status === 'Approved' && d.deviceId !== resolvedDeviceId
    ).length

    if (activeApprovedCount >= policy.maxApprovedDevices) {
      if (!options?.preVerifiedTwoFactor) {
        if (!options?.twoFactorChallengeId || !options?.twoFactorCode) {
          const challenge = this.createTwoFactorChallenge(
            'device_limit_override',
            'usr-admin-01',
            policy.superAdminEmail,
            resolvedDeviceId
          )
          auditService.log(
            actorName,
            'admin',
            'DEVICE_LIMIT_REACHED',
            'Device',
            resolvedDeviceId,
            `Device limit (${activeApprovedCount}/${policy.maxApprovedDevices}) reached while attempting to approve ${resolvedDeviceId}; gated behind 2-step verification.`
          )
          return {
            success: false,
            limitReached: true,
            requiresTwoFactor: true,
            challenge,
            error: `Device limit (${activeApprovedCount}/${policy.maxApprovedDevices}) reached. Enter the 2-step verification code sent to ${policy.superAdminEmail} to approve without increasing the limit.`,
          }
        }

        const verification = this.verifyTwoFactorChallenge(
          options.twoFactorChallengeId,
          options.twoFactorCode
        )
        if (!verification.valid) {
          return {
            success: false,
            limitReached: true,
            requiresTwoFactor: true,
            error: verification.error,
          }
        }
      }

      auditService.log(
        actorName,
        'admin',
        'DEVICE_LIMIT_OVERRIDE_APPROVED',
        'Device',
        resolvedDeviceId,
        `Approved device ${resolvedDeviceId} beyond limit (${policy.maxApprovedDevices}) after Email 2FA verification.`
      )
    }

    let savedDevice: ApprovedDevice
    if (existing) {
      savedDevice = {
        ...existing,
        deviceLabel: targetFingerprint?.deviceLabel || existing.deviceLabel,
        osName: resolvedOsName,
        osVersion: targetFingerprint?.osVersion || existing.osVersion,
        osArchitecture: targetFingerprint?.osArchitecture || existing.osArchitecture,
        browserName: targetFingerprint?.browserName || existing.browserName,
        platform: resolvedPlatform,
        hardwareSignature: resolvedSignature,
        status: 'Approved',
        approvedBy: actorName,
        approvedAt: nowIso,
        lastSeenAt: nowIso,
        notes: options?.notes || existing.notes,
      }
      storage.saveApprovedDevices(
        devices.map((d) => (d.id === existing.id ? savedDevice : d))
      )
    } else {
      savedDevice = {
        id: `dev-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        deviceId: targetFingerprint!.deviceId,
        deviceLabel: targetFingerprint!.deviceLabel,
        osName: targetFingerprint!.osName,
        osVersion: targetFingerprint!.osVersion,
        osArchitecture: targetFingerprint!.osArchitecture,
        browserName: targetFingerprint!.browserName,
        platform: targetFingerprint!.platform,
        hardwareSignature: targetFingerprint!.hardwareSignature,
        status: 'Approved',
        approvedBy: actorName,
        approvedAt: nowIso,
        lastSeenAt: nowIso,
        notes: options?.notes || 'Authorized workstation',
      }
      storage.saveApprovedDevices([savedDevice, ...devices])
    }

    if (!policy.boundPrimaryDeviceId) {
      storage.saveSecurityPolicy({
        ...policy,
        boundPrimaryDeviceId: savedDevice.deviceId,
        boundPrimaryHardwareSignature: savedDevice.hardwareSignature,
      })
    }

    this.dispatchSecurityMessage({
      channel: 'Email',
      recipient: policy.superAdminEmail,
      subject: `[Sri Sai Sakthi Lab] Device Approved: ${savedDevice.deviceLabel}`,
      body: `Device ${savedDevice.deviceLabel} (ID: ${savedDevice.deviceId}, Sig: ${savedDevice.hardwareSignature}) was approved by ${actorName} at ${new Date(nowIso).toLocaleString()}.`,
      eventType: 'DEVICE_APPROVED',
    })

    auditService.log(
      actorName,
      'admin',
      'APPROVE_DEVICE',
      'Device',
      savedDevice.deviceId,
      `Approved device ${savedDevice.deviceLabel} (OS: ${savedDevice.osVersion}, Sig: ${savedDevice.hardwareSignature})`
    )

    return { success: true, device: savedDevice }
  },

  revokeDevice(deviceIdOrRecordId: string, actorName = 'Dr. Rajesh Kumar'): boolean {
    const devices = storage.getApprovedDevices()
    const target = devices.find(
      (d) => d.id === deviceIdOrRecordId || d.deviceId === deviceIdOrRecordId
    )
    if (!target) return false

    const updated = devices.map((d) =>
      d.id === target.id
        ? { ...d, status: 'Revoked' as const, notes: `Revoked by ${actorName}` }
        : d
    )
    storage.saveApprovedDevices(updated)

    auditService.log(
      actorName,
      'admin',
      'REVOKE_DEVICE',
      'Device',
      target.deviceId,
      `Revoked device access for ${target.deviceLabel}`
    )
    return true
  },

  getCurrentDeviceFingerprint(): DeviceFingerprint {
    return deviceFingerprintService.getCurrentDeviceFingerprint()
  },
}
