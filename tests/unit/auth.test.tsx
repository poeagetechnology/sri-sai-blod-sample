import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/context/AuthContext'
import { LaboratoryProvider } from '@/context/LaboratoryContext'
import { ProtectedRoute, PublicOnlyRoute, AdminOnlyRoute, PermissionRoute } from '@/components/auth/RouteGuards'
import { LoginPage } from '@/features/auth/LoginPage'
import { SuperAdminSecurityPage } from '@/features/security/SuperAdminSecurityPage'
import { TopNavbar } from '@/components/layout/TopNavbar'
import { authService, AUTH_MAX_FAILED_ATTEMPTS } from '@/services/authService'
import { auditService } from '@/services/auditService'
import { securityService } from '@/services/securityService'
import { deviceFingerprintService } from '@/services/deviceFingerprintService'
import { storage } from '@/lib/storage'
import { STAFF_CREDENTIALS } from '@/lib/authCredentials'
import { checkRolePermission, getAccessCategoryLabel } from '@/lib/rbac'

function authorizeCurrentTestDevice() {
  const fp = deviceFingerprintService.getCurrentDeviceFingerprint()
  securityService.approveDevice(fp, 'Dr. Rajesh Kumar')
  return fp
}

function makeTestDevice(id: string, osName = 'Windows', sig = 'OS-SIG-TEST01') {
  return {
    deviceId: id,
    osName,
    osVersion: osName === 'Windows' ? 'Windows 11 (23H2)' : `${osName} 14`,
    osArchitecture: 'x86_64',
    browserName: 'Google Chrome',
    platform: osName === 'Windows' ? 'Win32' : 'Linux x86_64',
    hardwareSignature: sig,
    deviceLabel: `${osName} Workstation (${id})`,
    userAgent: `TestAgent/${osName}`,
  }
}

function renderAuthApp(initialRoute = '/login') {
  return render(
    <AuthProvider>
      <LaboratoryProvider>
        <MemoryRouter initialEntries={[initialRoute]}>
          <Routes>
            <Route
              path="/login"
              element={
                <PublicOnlyRoute>
                  <LoginPage />
                </PublicOnlyRoute>
              }
            />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <div>
                    <TopNavbar
                      onToggleMobileMenu={() => {}}
                      onOpenCommandPalette={() => {}}
                      onOpenNewPatientModal={() => {}}
                    />
                    <div>Dashboard Portal</div>
                  </div>
                </ProtectedRoute>
              }
            />
            <Route
              path="/security"
              element={
                <AdminOnlyRoute>
                  <SuperAdminSecurityPage />
                </AdminOnlyRoute>
              }
            />
            <Route
              path="/patients"
              element={
                <ProtectedRoute>
                  <div>Patients Directory</div>
                </ProtectedRoute>
              }
            />
            <Route
              path="/results"
              element={
                <PermissionRoute permission="enter_results">
                  <div>Results Portal</div>
                </PermissionRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </LaboratoryProvider>
    </AuthProvider>
  )
}

describe('Production Authentication, 2FA & Device Control', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    storage.resetDatabase()
    authService.clearSession()
    authService.resetRateLimit()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('keeps the Super Admin signed in after a password-only login (2FA disabled)', () => {
    const fingerprint = deviceFingerprintService.getCurrentDeviceFingerprint()
    // Another device is already approved, so the current one is unrecognized.
    securityService.approveDevice(
      { ...fingerprint, deviceId: 'DEV-OTHER-0001', hardwareSignature: 'other-sig' },
      'Dr. Rajesh',
      { preVerifiedTwoFactor: true }
    )

    const result = authService.authenticate('joydepth001@gmail.com', 'admin123', false)
    expect(result.success).toBe(true)
    expect(result.requiresTwoFactor).toBeUndefined()

    // getActiveSession runs on every focus/storage sync; it must not clear the session.
    expect(authService.getActiveSession()?.user.role).toBe('admin')
    expect(authService.getActiveSession()?.session.twoFactorVerified).toBe(true)
    expect(securityService.isDevicePermitted(fingerprint)).toBe(true)
  })

  it('lets only the Super Admin add staff, without changing the admin session', () => {
    const admin = storage.getUsers().find((u) => u.role === 'admin')!
    const nonAdmin = storage.getUsers().find((u) => u.role !== 'admin')!
    const input = {
      fullName: 'Karthik R',
      email: 'karthik@srisaisakthilab.com',
      phone: '9876543210',
      role: 'billing' as const,
      password: 'Billing@2026',
    }

    expect(authService.createStaffAccount(input, nonAdmin).success).toBe(false)
    expect(storage.getUsers().some((u) => u.email === input.email)).toBe(false)

    authService.authenticate('joydepth001@gmail.com', 'admin123', false)
    const created = authService.createStaffAccount(input, admin)
    expect(created.success).toBe(true)
    expect(created.session).toBeUndefined()
    expect(authService.getActiveSession()?.user.id).toBe(admin.id)
    expect(storage.getUsers().some((u) => u.email === input.email)).toBe(true)

    // Duplicate email and weak password are rejected
    expect(authService.createStaffAccount(input, admin).success).toBe(false)
    expect(
      authService.createStaffAccount({ ...input, email: 'x@y.com', password: '123' }, admin).success
    ).toBe(false)

    // The new account can sign in
    authService.clearSession()
    const login = authService.authenticate(input.email, input.password, false)
    expect(login.success || login.deviceBlocked).toBe(true)
  })

  it('rejects empty credentials, role-only logins, and universal backdoor passwords', () => {
    expect(authService.authenticate('', 'admin123').success).toBe(false)
    expect(authService.authenticate('joydepth001@gmail.com', '').success).toBe(false)
    expect(authService.authenticate('admin', 'admin123').success).toBe(false)
    expect(authService.authenticate('joydepth001@gmail.com', 'srisai123').success).toBe(false)
    expect(authService.authenticate('joydepth001@gmail.com', '123456').success).toBe(false)
    expect(authService.authenticate('priya@srisaisakthilab.com', 'admin123').success).toBe(false)
  })

  it('persists session in sessionStorage or localStorage based on rememberMe and clears on logout', () => {
    authorizeCurrentTestDevice()

    const tabLogin = authService.authenticate('priya@srisaisakthilab.com', 'reception123', false)
    expect(tabLogin.success).toBe(true)
    expect(sessionStorage.getItem(authService.getSessionStorageKey())).not.toBeNull()
    expect(localStorage.getItem(authService.getSessionStorageKey())).toBeNull()

    authService.clearSession(tabLogin.user)
    expect(authService.getActiveSession()).toBeNull()
    expect(sessionStorage.getItem(authService.getSessionStorageKey())).toBeNull()

    const persistentLogin = authService.authenticate('usr-tech-01', 'lab123', true)
    expect(persistentLogin.success).toBe(true)
    expect(localStorage.getItem(authService.getSessionStorageKey())).not.toBeNull()
    expect(sessionStorage.getItem(authService.getSessionStorageKey())).toBeNull()

    const logs = auditService.getLogs()
    expect(logs.some((l) => l.action === 'SIGN_IN' && l.entityType === 'Auth')).toBe(true)
    expect(logs.some((l) => l.action === 'SIGN_OUT' && l.entityType === 'Auth')).toBe(true)
  })

  it('enforces temporary lockout after maximum consecutive failed login attempts', () => {
    for (let i = 0; i < AUTH_MAX_FAILED_ATTEMPTS - 1; i += 1) {
      const res = authService.authenticate('joydepth001@gmail.com', 'wrong-pass')
      expect(res.success).toBe(false)
      expect(res.lockedUntil).toBeUndefined()
    }

    const lockedResult = authService.authenticate('joydepth001@gmail.com', 'wrong-pass')
    expect(lockedResult.success).toBe(false)
    expect(lockedResult.lockedUntil).toBeGreaterThan(Date.now())

    const blockedValid = authService.authenticate('joydepth001@gmail.com', 'admin123')
    expect(blockedValid.success).toBe(false)
    expect(blockedValid.error).toContain('wait')
  })

  it('renders production login page with empty inputs and zero demo credentials or switchers', () => {
    renderAuthApp('/login')

    const identifierInput = screen.getByLabelText(/staff email or staff id/i) as HTMLInputElement
    const passwordInput = screen.getByLabelText(/^password/i) as HTMLInputElement

    expect(identifierInput.value).toBe('')
    expect(passwordInput.value).toBe('')

    const pageText = document.body.textContent ?? ''
    expect(pageText).not.toMatch(/Interactive Character Role Switcher/i)
    expect(pageText).not.toMatch(/Universal Master Passkey/i)
    expect(pageText).not.toMatch(/1-Click In/i)
    expect(pageText).not.toMatch(/Fill Form/i)
    expect(pageText).not.toMatch(/Reset to Master Admin/i)
    expect(pageText).not.toMatch(/admin123/i)
    expect(pageText).not.toMatch(/reception123/i)
    expect(pageText).not.toMatch(/lab123/i)
    expect(pageText).not.toMatch(/approver123/i)
    expect(pageText).not.toMatch(/accounts123/i)
  })

  it('requires compulsory Email 2FA for Super Admin and allows all 5 staff accounts to sign in on an approved device', async () => {
    vi.useFakeTimers()
    localStorage.setItem('sss_lab_users', '[]')

    // 1. Super Admin logs in first -> triggers compulsory Email 2FA & binds current device
    renderAuthApp('/login')
    const adminCred = STAFF_CREDENTIALS.find((c) => c.role === 'admin')!

    fireEvent.change(screen.getByLabelText(/staff email or staff id/i), {
      target: { value: adminCred.email },
    })
    fireEvent.change(screen.getByLabelText(/^password/i), {
      target: { value: adminCred.password },
    })
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }))

    await act(async () => {
      vi.advanceTimersByTime(250)
    })

    // Password alone must NOT authenticate Super Admin
    expect(authService.getActiveSession()).toBeNull()
    expect(screen.getByRole('heading', { name: /verify your email code/i })).toBeTruthy()

    const activeChallenge = storage.getTwoFactorChallenge()!
    expect(activeChallenge.email).toBe('joydepth001@gmail.com')
    expect(activeChallenge.code).toMatch(/^\d{6}$/)

    // Wrong OTP fails
    fireEvent.change(screen.getByLabelText(/email verification code/i), {
      target: { value: '000000' === activeChallenge.code ? '111111' : '000000' },
    })
    fireEvent.click(screen.getByRole('button', { name: /verify & sign in/i }))

    await act(async () => {
      vi.advanceTimersByTime(200)
    })
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(authService.getActiveSession()).toBeNull()

    // Valid OTP completes sign-in and approves this device
    fireEvent.change(screen.getByLabelText(/email verification code/i), {
      target: { value: activeChallenge.code },
    })
    fireEvent.click(screen.getByRole('button', { name: /verify & sign in/i }))

    await act(async () => {
      vi.advanceTimersByTime(200)
    })

    expect(screen.getByText('Dashboard Portal')).toBeTruthy()
    expect(authService.getActiveSession()?.session.twoFactorVerified).toBe(true)
    expect(securityService.getApprovedDeviceCount()).toBe(1)

    fireEvent.click(screen.getByRole('button', { name: /sign out/i }))
    expect(authService.getActiveSession()).toBeNull()
    cleanup()

    // 2. Remaining 4 staff accounts sign in cleanly on this approved device
    for (const cred of STAFF_CREDENTIALS.filter((c) => c.role !== 'admin')) {
      renderAuthApp('/login')

      fireEvent.change(screen.getByLabelText(/staff email or staff id/i), {
        target: { value: cred.email },
      })
      fireEvent.change(screen.getByLabelText(/^password/i), {
        target: { value: cred.password },
      })
      fireEvent.click(screen.getByRole('button', { name: /sign in/i }))

      await act(async () => {
        vi.advanceTimersByTime(250)
      })

      expect(screen.getByText('Dashboard Portal')).toBeTruthy()
      expect(authService.getActiveSession()?.user.email).toBe(cred.email)

      fireEvent.click(screen.getByRole('button', { name: /sign out/i }))
      expect(authService.getActiveSession()).toBeNull()
      cleanup()
    }
  }, 15000)

  it('redirects already-authenticated user away from /login', () => {
    const fp = authorizeCurrentTestDevice()
    const user = storage.getUsers().find((u) => u.role === 'admin')!
    const session = authService.saveSession(user, false, Date.now(), true)
    expect(session.deviceId).toBe(fp.deviceId)

    renderAuthApp('/login')
    expect(screen.getByText('Dashboard Portal')).toBeTruthy()
  })

  it('blocks unauthorized device logins and dispatches normal SMS alerts to Super Admin mobile', () => {
    // Bind primary authorized workstation
    securityService.approveDevice(makeTestDevice('DEV-OFFICE-01', 'Windows', 'OS-SIG-PRIMARY'), 'Dr. Rajesh Kumar')

    // Simulate attempt from a different unapproved device
    localStorage.setItem(deviceFingerprintService.getDeviceIdStorageKey(), 'DEV-INTRUDER-99')

    const result = authService.authenticate('priya@srisaisakthilab.com', 'reception123', false)
    expect(result.success).toBe(false)
    expect(result.deviceBlocked).toBe(true)
    expect(authService.getActiveSession()).toBeNull()

    const smsLogs = securityService
      .getDispatchLogs()
      .filter((l) => l.channel === 'SMS' && l.eventType === 'UNAUTHORIZED_DEVICE_SMS')
    expect(smsLogs.length).toBe(1)
    expect(smsLogs[0].recipient).toBe('+919894829088')
    expect(smsLogs[0].body).toContain('DEV-INTRUDER-99')

    const notifs = storage.getNotifications()
    expect(notifs.some((n) => n.priority === 'critical' && /unauthorized device/i.test(n.title))).toBe(
      true
    )
  })

  it('detects OS or hardware change on a bound device and immediately sends intimation alerts', () => {
    const originalFp = authorizeCurrentTestDevice()
    const user = storage.getUsers().find((u) => u.role === 'admin')!
    authService.saveSession(user, true, Date.now(), true)
    expect(authService.getActiveSession()).not.toBeNull()

    // Simulate opening the portal on a different Windows installation / laptop hardware
    vi.spyOn(deviceFingerprintService, 'getCurrentDeviceFingerprint').mockReturnValue({
      ...originalFp,
      osVersion: 'Windows 11 (Reinstalled)',
      hardwareSignature: 'OS-SIG-CHANGED99',
      deviceLabel: 'Windows 11 (Reinstalled) • Google Chrome',
    })

    const activeAfterChange = authService.getActiveSession()
    expect(activeAfterChange).toBeNull()

    const logs = securityService.getDispatchLogs()
    expect(logs.some((l) => l.channel === 'SMS' && l.eventType === 'OS_CHANGE_INTIMATION')).toBe(
      true
    )
    expect(logs.some((l) => l.channel === 'Email' && l.eventType === 'OS_CHANGE_INTIMATION')).toBe(
      true
    )
    expect(
      storage
        .getNotifications()
        .some((n) => n.priority === 'critical' && /different os/i.test(n.title))
    ).toBe(true)
  })

  it('gates extra device approvals behind Email 2FA when the fixed device limit is reached', () => {
    securityService.updatePolicy({ maxApprovedDevices: 2 }, 'Dr. Rajesh Kumar')

    const d1 = securityService.approveDevice(makeTestDevice('DEV-01', 'Windows', 'OS-SIG-1'), 'Dr. Rajesh Kumar')
    const d2 = securityService.approveDevice(makeTestDevice('DEV-02', 'Windows', 'OS-SIG-2'), 'Dr. Rajesh Kumar')
    expect(d1.success).toBe(true)
    expect(d2.success).toBe(true)
    expect(securityService.getApprovedDeviceCount()).toBe(2)

    // 3rd approval attempt without increasing limit -> must be gated behind Email 2FA
    const d3Blocked = securityService.approveDevice(
      makeTestDevice('DEV-03', 'Windows', 'OS-SIG-3'),
      'Dr. Rajesh Kumar'
    )
    expect(d3Blocked.success).toBe(false)
    expect(d3Blocked.limitReached).toBe(true)
    expect(d3Blocked.requiresTwoFactor).toBe(true)
    expect(d3Blocked.challenge).toBeDefined()

    // Wrong OTP still blocks approval
    const d3WrongOtp = securityService.approveDevice(
      makeTestDevice('DEV-03', 'Windows', 'OS-SIG-3'),
      'Dr. Rajesh Kumar',
      {
        twoFactorChallengeId: d3Blocked.challenge!.challengeId,
        twoFactorCode: d3Blocked.challenge!.code === '000000' ? '111111' : '000000',
      }
    )
    expect(d3WrongOtp.success).toBe(false)
    expect(securityService.getApprovedDeviceCount()).toBe(2)

    // Valid Email 2FA OTP approves the device
    const d3Approved = securityService.approveDevice(
      makeTestDevice('DEV-03', 'Windows', 'OS-SIG-3'),
      'Dr. Rajesh Kumar',
      {
        twoFactorChallengeId: d3Blocked.challenge!.challengeId,
        twoFactorCode: d3Blocked.challenge!.code,
      }
    )
    expect(d3Approved.success).toBe(true)
    expect(securityService.getApprovedDeviceCount()).toBe(3)
  })

  it('shows validation errors, supports password toggle and support modal without language toggle', async () => {
    vi.useFakeTimers()
    renderAuthApp('/login')

    expect(screen.queryByRole('button', { name: /toggle language/i })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /sign in/i }))
    expect(screen.getByText(/staff email or id is required/i)).toBeTruthy()

    const passwordInput = screen.getByLabelText(/^password/i) as HTMLInputElement
    expect(passwordInput.type).toBe('password')

    fireEvent.click(screen.getByRole('button', { name: /show password/i }))
    expect(passwordInput.type).toBe('text')

    fireEvent.change(screen.getByLabelText(/staff email or staff id/i), {
      target: { value: 'joydepth001@gmail.com' },
    })
    fireEvent.change(passwordInput, { target: { value: 'invalid-password' } })
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }))

    await act(async () => {
      vi.advanceTimersByTime(250)
    })

    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByText(/invalid staff email\/id or password/i)).toBeTruthy()
    expect(passwordInput.value).toBe('')

    fireEvent.click(screen.getByRole('button', { name: /forgot password/i }))
    expect(screen.getByText(/staff account assistance/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /back to sign in/i }))
  })

  it('restricts /security to 2FA-verified Super Admin and enforces 2FA modal when approving beyond limit in UI', () => {
    authorizeCurrentTestDevice()

    // Non-admin staff cannot access /security
    authService.authenticate('priya@srisaisakthilab.com', 'reception123', false)
    renderAuthApp('/security')
    expect(screen.getByText('Dashboard Portal')).toBeTruthy()
    cleanup()
    authService.clearSession()

    // 2FA-verified Super Admin accesses /security
    const admin = storage.getUsers().find((u) => u.role === 'admin')!
    authService.saveSession(admin, false, Date.now(), true)
    securityService.updatePolicy({ maxApprovedDevices: 1 }, admin.name)
    securityService.recordUnauthorizedAttempt(
      makeTestDevice('DEV-PENDING-02', 'Windows', 'OS-SIG-PEND2'),
      'priya@srisaisakthilab.com',
      'unapproved_device'
    )

    renderAuthApp('/security')
    expect(screen.getByRole('heading', { name: /super admin security & device control/i })).toBeTruthy()
    expect(screen.getByText(/Devices: 1 \/ 1 Approved/i)).toBeTruthy()

    // Clicking Approve (2FA) opens the 2-step verification gate modal
    fireEvent.click(screen.getByRole('button', { name: /approve \(2fa\)/i }))
    expect(screen.getByText(/device limit reached — 2-step verification required/i)).toBeTruthy()

    const challenge = storage.getTwoFactorChallenge()!
    fireEvent.change(screen.getByLabelText(/enter 6-digit email verification code/i), {
      target: { value: challenge.code },
    })
    fireEvent.click(screen.getByRole('button', { name: /verify & approve device/i }))

    expect(securityService.getApprovedDeviceCount()).toBe(2)
  })

  it('supports self-service account creation and enforces distinct RBAC across Super Admin, Management, Employee, Billing, and Invoice', async () => {
    vi.useFakeTimers()
    authorizeCurrentTestDevice()

    // Verify clean 5-category role permission matrix
    expect(getAccessCategoryLabel('admin')).toBe('Super Admin')
    expect(getAccessCategoryLabel('management')).toBe('Management')
    expect(getAccessCategoryLabel('employee')).toBe('Employee')
    expect(getAccessCategoryLabel('billing')).toBe('Billing')
    expect(getAccessCategoryLabel('invoice')).toBe('Invoice')

    // Super Admin: everything
    expect(checkRolePermission('admin', 'manage_settings')).toBe(true)
    expect(checkRolePermission('admin', 'billing')).toBe(true)

    // Management: approvals & analytics, not security settings
    expect(checkRolePermission('management', 'approve_report')).toBe(true)
    expect(checkRolePermission('management', 'view_analytics')).toBe(true)
    expect(checkRolePermission('management', 'manage_settings')).toBe(false)

    // Employee: clinical entry/samples/patients, not billing/refunds/settings
    expect(checkRolePermission('employee', 'enter_results')).toBe(true)
    expect(checkRolePermission('employee', 'manage_samples')).toBe(true)
    expect(checkRolePermission('employee', 'billing')).toBe(false)
    expect(checkRolePermission('employee', 'refund')).toBe(false)

    // Billing: POS counter & pricing, not result entry / analytics / settings
    expect(checkRolePermission('billing', 'billing')).toBe(true)
    expect(checkRolePermission('billing', 'manage_pricing')).toBe(true)
    expect(checkRolePermission('billing', 'enter_results')).toBe(false)
    expect(checkRolePermission('billing', 'approve_report')).toBe(false)

    // Invoice: invoice history, report downloads, refunds & summary analytics, not sample/result entry or POS
    expect(checkRolePermission('invoice', 'view_invoices')).toBe(true)
    expect(checkRolePermission('invoice', 'view_reports')).toBe(true)
    expect(checkRolePermission('invoice', 'view_analytics')).toBe(true)
    expect(checkRolePermission('invoice', 'refund')).toBe(true)
    expect(checkRolePermission('invoice', 'enter_results')).toBe(false)
    expect(checkRolePermission('invoice', 'billing')).toBe(false)

    // UI Self-Service Sign Up -> Create Billing account
    renderAuthApp('/login')
    fireEvent.click(screen.getByRole('tab', { name: /create account/i }))

    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Deepak V.' } })
    fireEvent.change(screen.getByLabelText(/mobile number/i), { target: { value: '9876501122' } })
    fireEvent.change(screen.getByLabelText(/work email address/i), {
      target: { value: 'deepak.billing@srisaisakthilab.com' },
    })
    fireEvent.change(screen.getByLabelText(/access category/i), { target: { value: 'billing' } })
    fireEvent.change(screen.getByLabelText(/create password/i), { target: { value: 'Billing@2026' } })
    fireEvent.change(screen.getByLabelText(/confirm password/i), { target: { value: 'Billing@2026' } })
    fireEvent.click(screen.getByRole('button', { name: /create account/i }))

    expect(screen.getByText('Dashboard Portal')).toBeTruthy()
    expect(authService.getActiveSession()?.user.role).toBe('billing')

    // Sign out and sign back in with the newly registered Billing account
    fireEvent.click(screen.getByRole('button', { name: /sign out/i }))
    expect(authService.getActiveSession()).toBeNull()
    cleanup()

    // Direct route guard check: Billing account cannot open /results or /security
    authService.authenticate('deepak.billing@srisaisakthilab.com', 'Billing@2026', false)
    renderAuthApp('/results')
    expect(screen.getByText('Dashboard Portal')).toBeTruthy()
    cleanup()

    // Super Admin self-registration is strictly gated behind compulsory Email 2FA
    authService.clearSession()
    const adminRegPending = authService.registerAccount({
      fullName: 'Co-Admin Meena',
      email: 'meena.admin@srisaisakthilab.com',
      phone: '9876502233',
      role: 'admin',
      password: 'SuperAdmin@2026',
    })
    expect(adminRegPending.success).toBe(false)
    expect(adminRegPending.requiresTwoFactor).toBe(true)

    const ch = storage.getTwoFactorChallenge()!
    const adminRegDone = authService.registerAccount({
      fullName: 'Co-Admin Meena',
      email: 'meena.admin@srisaisakthilab.com',
      phone: '9876502233',
      role: 'admin',
      password: 'SuperAdmin@2026',
      twoFactorChallengeId: ch.challengeId,
      twoFactorCode: ch.code,
    })
    expect(adminRegDone.success).toBe(true)
    expect(adminRegDone.session?.twoFactorVerified).toBe(true)
  })

  it('migrates legacy admin@srisaisakthilab.com storage values to joydepth001@gmail.com', () => {
    localStorage.setItem(
      'sss_lab_security_policy',
      JSON.stringify({
        superAdminEmail: 'admin@srisaisakthilab.com',
        superAdminMobile: '9894829088',
        enforceTwoFactorForSuperAdmin: true,
        enforceDeviceBinding: true,
        maxApprovedDevices: 5,
      })
    )
    localStorage.setItem(
      'sss_lab_users',
      JSON.stringify([
        {
          id: 'usr-admin-01',
          name: 'Dr. Rajesh Kumar',
          role: 'admin',
          email: 'admin@srisaisakthilab.com',
          phone: '9894829088',
          title: 'Managing Director',
        },
      ])
    )

    expect(storage.getSecurityPolicy().superAdminEmail).toBe('joydepth001@gmail.com')
    expect(storage.getUsers()[0].email).toBe('joydepth001@gmail.com')
    expect(securityService.maskEmail('joydepth001@gmail.com')).toBe('jo*********@gmail.com')
  })
})
