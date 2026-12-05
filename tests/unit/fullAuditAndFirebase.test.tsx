import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { AuthProvider } from '@/context/AuthContext'
import { LaboratoryProvider } from '@/context/LaboratoryContext'
import { LoginPage } from '@/features/auth/LoginPage'
import { NewPatientModal } from '@/features/patients/NewPatientModal'
import { PosBillingPage } from '@/features/billing/PosBillingPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { PermissionRoute } from '@/components/auth/RouteGuards'
import { authService } from '@/services/authService'
import { deviceFingerprintService } from '@/services/deviceFingerprintService'
import { kycService } from '@/services/kycService'
import { patientService } from '@/services/patientService'
import { securityService } from '@/services/securityService'
import { summaryReportService } from '@/services/summaryReportService'
import { firebaseBackendService } from '@/services/firebaseBackendService'
import { checkRolePermission, getAccessCategoryLabel } from '@/lib/rbac'
import { FIREBASE_ENDPOINTS, getFirebaseFunctionsBaseUrl, isFirebaseConfigured } from '@/lib/firebase'
import { buildPrintableInvoiceHtml, buildPrintableReportHtml, sanitizeCustomHtml } from '@/lib/documentExport'
import { DEFAULT_LAB_PROFILE } from '@/config/laboratory'
import { storage } from '@/lib/storage'

function renderWithApp(ui: React.ReactNode, initialRoute = '/') {
  return render(
    <AuthProvider>
      <LaboratoryProvider>
        <MemoryRouter initialEntries={[initialRoute]}>{ui}</MemoryRouter>
      </LaboratoryProvider>
    </AuthProvider>
  )
}

describe('Comprehensive Section A/B/C Audit & Firebase Backend Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    storage.resetDatabase()
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('supports self-service account creation & enforces RBAC separation for Super Admin, Management, Employee, Billing, and Invoice', async () => {
    // 1. Unapproved device cannot bypass device lock even via self-service registration
    const blockedSignup = authService.registerAccount({
      fullName: 'Unapproved User',
      email: 'unapproved@srisaisakthilab.com',
      phone: '9876540000',
      role: 'employee',
      password: 'Password@123',
    })
    expect(blockedSignup.success).toBe(false)
    expect(blockedSignup.deviceBlocked).toBe(true)

    // Authorize current workstation as Super Admin
    const fp = deviceFingerprintService.getCurrentDeviceFingerprint()
    securityService.approveDevice(fp, 'Dr. Rajesh Kumar')

    renderWithApp(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/analytics"
          element={
            <PermissionRoute permission="view_analytics">
              <div>Analytics Allowed</div>
            </PermissionRoute>
          }
        />
        <Route
          path="/billing"
          element={
            <PermissionRoute permission="billing">
              <div>Billing Allowed</div>
            </PermissionRoute>
          }
        />
        <Route path="/" element={<div>Dashboard Fallback</div>} />
      </Routes>,
      '/login'
    )

    // Switch to self-service Create Account tab
    fireEvent.click(screen.getByRole('tab', { name: /create account/i }))
    const roleSelect = screen.getByLabelText(/access category/i) as HTMLSelectElement
    const optionLabels = Array.from(roleSelect.options).map((o) => o.text)
    expect(optionLabels).toEqual(['Super Admin', 'Management', 'Employee', 'Billing', 'Invoice'])

    // Create a Billing user through the UI
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Surya Billing' } })
    fireEvent.change(screen.getByLabelText(/mobile number/i), { target: { value: '9876541230' } })
    fireEvent.change(screen.getByLabelText(/work email address/i), {
      target: { value: 'surya.billing@srisaisakthilab.com' },
    })
    fireEvent.change(roleSelect, { target: { value: 'billing' } })
    fireEvent.change(screen.getByLabelText(/^create password/i), { target: { value: 'billpass99' } })
    fireEvent.change(screen.getByLabelText(/confirm password/i), { target: { value: 'billpass99' } })

    fireEvent.click(screen.getByRole('button', { name: /create account/i }))

    expect(screen.getByText('Dashboard Fallback')).toBeTruthy()
    const active = authService.getActiveSession()
    expect(active?.user.role).toBe('billing')
    expect(getAccessCategoryLabel(active!.user.role)).toBe('Billing')

    cleanup()

    // Direct navigation by Billing user to /billing is permitted, whereas /analytics redirects to /
    renderWithApp(
      <Routes>
        <Route
          path="/billing"
          element={
            <PermissionRoute permission="billing">
              <div>Billing Allowed</div>
            </PermissionRoute>
          }
        />
        <Route
          path="/analytics"
          element={
            <PermissionRoute permission="view_analytics">
              <div>Analytics Allowed</div>
            </PermissionRoute>
          }
        />
        <Route path="/" element={<div>Dashboard Fallback</div>} />
      </Routes>,
      '/billing'
    )
    expect(screen.getByText('Billing Allowed')).toBeTruthy()
    cleanup()

    renderWithApp(
      <Routes>
        <Route
          path="/analytics"
          element={
            <PermissionRoute permission="view_analytics">
              <div>Analytics Allowed</div>
            </PermissionRoute>
          }
        />
        <Route path="/" element={<div>Dashboard Fallback</div>} />
      </Routes>,
      '/analytics'
    )
    expect(screen.getByText('Dashboard Fallback')).toBeTruthy()
    cleanup()

    // Sign out and verify the newly self-created user logs back in cleanly with password
    authService.clearSession()
    const relogin = authService.authenticate('surya.billing@srisaisakthilab.com', 'billpass99', true)
    expect(relogin.success).toBe(true)
    expect(relogin.user?.role).toBe('billing')

    // Register Invoice, Employee, and Management users and verify strict permission separation
    const invoiceReg = authService.registerAccount({
      fullName: 'Meena Invoice',
      email: 'meena.invoice@srisaisakthilab.com',
      phone: '9876541231',
      role: 'invoice',
      password: 'invpass99',
    })
    expect(invoiceReg.success).toBe(true)
    expect(getAccessCategoryLabel('invoice')).toBe('Invoice')
    expect(checkRolePermission('invoice', 'view_invoices')).toBe(true)
    expect(checkRolePermission('invoice', 'view_analytics')).toBe(true)
    expect(checkRolePermission('invoice', 'view_reports')).toBe(true)
    expect(checkRolePermission('invoice', 'billing')).toBe(false)
    expect(checkRolePermission('invoice', 'enter_results')).toBe(false)

    const employeeReg = authService.registerAccount({
      fullName: 'Arjun Employee',
      email: 'arjun.emp@srisaisakthilab.com',
      phone: '9876541232',
      role: 'employee',
      password: 'emppass99',
    })
    expect(employeeReg.success).toBe(true)
    expect(getAccessCategoryLabel('employee')).toBe('Employee')
    expect(checkRolePermission('employee', 'enter_results')).toBe(true)
    expect(checkRolePermission('employee', 'manage_samples')).toBe(true)
    expect(checkRolePermission('employee', 'approve_report')).toBe(false)
    expect(checkRolePermission('employee', 'view_analytics')).toBe(false)

    const mgmtReg = authService.registerAccount({
      fullName: 'Deepa Management',
      email: 'deepa.mgmt@srisaisakthilab.com',
      phone: '9876541233',
      role: 'management',
      password: 'mgmtpass99',
    })
    expect(mgmtReg.success).toBe(true)
    expect(getAccessCategoryLabel('management')).toBe('Management')
    expect(checkRolePermission('management', 'approve_report')).toBe(true)
    expect(checkRolePermission('management', 'view_analytics')).toBe(true)
    expect(checkRolePermission('management', 'manage_settings')).toBe(false)

    // Self-registering a Super Admin MUST be gated behind Email 2FA
    const superBlocked = authService.registerAccount({
      fullName: 'Second Super Admin',
      email: 'owner2@srisaisakthilab.com',
      phone: '9876541234',
      role: 'admin',
      password: 'superpass99',
    })
    expect(superBlocked.success).toBe(false)
    expect(superBlocked.requiresTwoFactor).toBe(true)

    const otpChallenge = storage.getTwoFactorChallenge()!
    const superVerified = authService.registerAccount({
      fullName: 'Second Super Admin',
      email: 'owner2@srisaisakthilab.com',
      phone: '9876541234',
      role: 'admin',
      password: 'superpass99',
      twoFactorChallengeId: otpChallenge.challengeId,
      twoFactorCode: otpChallenge.code,
    })
    expect(superVerified.success).toBe(true)
    expect(getAccessCategoryLabel('admin')).toBe('Super Admin')
    expect(superVerified.session?.twoFactorVerified).toBe(true)
  })

  it('supports Aadhaar auto-fetch via verified records, KYC API endpoint hook, and honest UIDAI consent notice', async () => {
    // Seed an existing verified patient
    patientService.createPatient(
      {
        fullName: 'Gowri Natarajan',
        mobileNumber: '9894011223',
        whatsappNumber: '9894011223',
        age: 31,
        ageUnit: 'years',
        gender: 'Female',
        address: '42 East Car Street',
        city: 'Bhavani',
        pincode: '638301',
        referredByDoctor: 'Self',
        communicationConsent: true,
      },
      'Receptionist'
    )

    // UI button inside NewPatientModal auto-fills verified patient phone match cleanly
    renderWithApp(<NewPatientModal isOpen={true} onClose={() => {}} />)

    fireEvent.change(screen.getByPlaceholderText('10-digit mobile number'), {
      target: { value: '9894011223' },
    })
    fireEvent.click(screen.getByRole('button', { name: /fetch aadhaar \/ kyc/i }))

    await waitFor(() => {
      expect((screen.getByPlaceholderText('e.g. Murugesan V.') as HTMLInputElement).value).toBe(
        'Gowri Natarajan'
      )
      expect((screen.getByPlaceholderText('Door No, Street / Landmark') as HTMLInputElement).value).toBe(
        '42 East Car Street'
      )
    })

    // Unknown phone without licensed KYC API returns honest UIDAI OTP consent notice
    fireEvent.change(screen.getByPlaceholderText('10-digit mobile number'), {
      target: { value: '9123456789' },
    })
    fireEvent.click(screen.getByRole('button', { name: /fetch aadhaar \/ kyc/i }))

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toMatch(/Vignesh anna/i)
      expect(screen.getByRole('status').textContent).toMatch(/OTP consent/i)
    })

    // External KYC API endpoint mode via VITE_KYC_API_ENDPOINT
    vi.stubEnv('VITE_KYC_API_ENDPOINT', 'https://api.example.com/kyc/aadhaar')
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          source: 'kyc_api',
          phoneNumber: '9000011111',
          fullName: 'Vigneshwaran S.',
          address: '18 Mettur Main Rd',
          city: 'Erode',
          pincode: '638001',
          requiresOtpConsent: false,
          providerConfigured: true,
          message: 'Verified via external KUA e-KYC gateway.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    )

    const kycResult = await kycService.lookupAadhaarByPhone('9000011111', {
      aadhaarOrVid: 'XXXX-XXXX-1234',
      otp: '123456',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(kycResult.success).toBe(true)
    expect(kycResult.source).toBe('kyc_api')
    expect(kycResult.fullName).toBe('Vigneshwaran S.')
  })

  it('sanitizes custom HTML print templates across reports, invoices, and summary exports & handles cart price drafts smoothly', () => {
    const dirtyHtml =
      '<div class="hdr" onclick="alert(1)">Lab Header</div><script>window.hacked=true</script><iframe src="https://evil.test"></iframe>'
    const clean = sanitizeCustomHtml(dirtyHtml)
    expect(clean).toContain('Lab Header')
    expect(clean).not.toContain('<script')
    expect(clean).not.toContain('<iframe')
    expect(clean).not.toContain('onclick=')

    const customProfile = {
      ...DEFAULT_LAB_PROFILE,
      printTemplate: {
        mode: 'custom_html' as const,
        customHeaderHtml: dirtyHtml,
        customFooterHtml: '<p onerror="x">Footer</p><script>bad()</script>',
        useCustomTemplateOnReports: true,
        useCustomTemplateOnInvoices: true,
        showStandardHeaderWithBanner: false,
        topMarginMm: 10,
        bottomMarginMm: 10,
      },
    }

    const reportHtml = buildPrintableReportHtml(
      {
        id: 'r1',
        reportNumber: 'REP-2026-000001',
        orderId: 'o1',
        orderNumber: 'ORD-2026-000001',
        patientId: 'PID-2026-0001',
        patientName: 'Test Patient',
        patientAge: 25,
        patientGender: 'Male',
        patientPhone: '9876543210',
        opdNumber: 'OPD-2026-000001',
        referredDoctor: 'Self',
        sampleAccessions: ['SMP-2026-000001'],
        collectionDate: new Date().toISOString(),
        reportDate: new Date().toISOString(),
        testResults: [],
        status: 'Released',
        verifiedBy: 'Dr. K. Senthilkumar M.D.',
        verifiedByTitle: 'Pathologist',
        signatureText: 'Dr. K. Senthilkumar',
        version: 1,
        isAmended: false,
        qrVerificationCode: 'https://srisaisakthilab.com/verify/REP-2026-000001',
      },
      customProfile
    )
    expect(reportHtml).not.toContain('<script>')
    expect(reportHtml).toContain('Lab Header')

    const invoiceHtml = buildPrintableInvoiceHtml(
      {
        id: 'i1',
        invoiceNumber: 'INV-2026-000001',
        orderId: 'o1',
        orderNumber: 'ORD-2026-000001',
        opdNumber: 'OPD-2026-000001',
        patientId: 'PID-2026-0001',
        patientName: 'Test Patient',
        patientPhone: '9876543210',
        patientAddress: 'Appakudal',
        items: [],
        subtotal: 100,
        discountAmount: 0,
        discountPercent: 0,
        taxAmount: 0,
        taxPercent: 0,
        totalAmount: 100,
        paidAmount: 100,
        balanceDue: 0,
        status: 'Paid',
        createdAt: new Date().toISOString(),
        createdBy: 'Admin',
        paymentTransactions: [],
      },
      customProfile
    )
    expect(invoiceHtml).not.toContain('<script>')

    const summary = summaryReportService.generateSummary('daily', '2026-12-03', { invoices: [] })
    const summaryHtml = summaryReportService.buildSummaryHtml(summary, customProfile)
    expect(summaryHtml).toContain('Lab Header')
    expect(summaryHtml).not.toContain('<script>')

    // Verify POS cart price draft input allows clearing without sticking to 0
    renderWithApp(<PosBillingPage />)
    fireEvent.change(screen.getByPlaceholderText(/crp quantitative/i), {
      target: { value: 'Serum Iron' },
    })
    fireEvent.change(screen.getByLabelText(/custom price/i), { target: { value: '350' } })
    fireEvent.click(screen.getByRole('button', { name: /^add$/i }))

    const itemPrice = screen.getByLabelText(/price for serum iron/i) as HTMLInputElement
    fireEvent.change(itemPrice, { target: { value: '' } })
    expect(itemPrice.value).toBe('')
    fireEvent.change(itemPrice, { target: { value: '750' } })
    expect(itemPrice.value).toBe('750')
  })

  it('wires Firebase config, security webhooks, and all Cloud Functions backend REST endpoints cleanly', async () => {
    expect(isFirebaseConfigured()).toBe(false)

    vi.stubEnv('VITE_FIREBASE_API_KEY', 'AIzaSyTestKey123')
    vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', 'srisaisakthi-lab.firebaseapp.com')
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'srisaisakthi-lab')
    vi.stubEnv('VITE_FIREBASE_STORAGE_BUCKET', 'srisaisakthi-lab.firebasestorage.app')
    vi.stubEnv('VITE_FIREBASE_MESSAGING_SENDER_ID', '1234567890')
    vi.stubEnv('VITE_FIREBASE_APP_ID', '1:1234567890:web:abcdef')

    expect(isFirebaseConfigured()).toBe(true)
    expect(getFirebaseFunctionsBaseUrl()).toBe(
      'https://us-central1-srisaisakthi-lab.cloudfunctions.net/api'
    )
    expect(securityService.isLiveDeliveryConfigured('Email')).toBe(true)
    expect(securityService.isLiveDeliveryConfigured('SMS')).toBe(true)

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      return new Response(JSON.stringify({ ok: true, status: 'ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    })

    // Exercise every backend endpoint method wired in firebaseBackendService.endpoints
    const healthRes = await firebaseBackendService.endpoints.health()
    expect(healthRes.ok).toBe(true)

    await firebaseBackendService.endpoints.getSecurityPolicy()
    await firebaseBackendService.endpoints.updateSecurityPolicy({ maxApprovedDevices: 5 })
    await firebaseBackendService.endpoints.getSecurityDevices()
    await firebaseBackendService.endpoints.findReportByBillNumber('0001')
    await firebaseBackendService.endpoints.getSummaryAnalytics('monthly', '2026-12')
    await firebaseBackendService.endpoints.getOutsideLabs()

    const calledUrls = fetchSpy.mock.calls.map((call) => String(call[0]))
    expect(calledUrls).toContain(
      `https://us-central1-srisaisakthi-lab.cloudfunctions.net/api${FIREBASE_ENDPOINTS.HEALTH}`
    )
    expect(calledUrls).toContain(
      `https://us-central1-srisaisakthi-lab.cloudfunctions.net/api${FIREBASE_ENDPOINTS.SECURITY_POLICY}`
    )
    expect(calledUrls).toContain(
      `https://us-central1-srisaisakthi-lab.cloudfunctions.net/api${FIREBASE_ENDPOINTS.REPORTS_BY_BILL}/0001`
    )
    expect(
      calledUrls.some((u) => u.includes(`${FIREBASE_ENDPOINTS.ANALYTICS_SUMMARY}?period=monthly&date=2026-12`))
    ).toBe(true)

    // Settings page displays active Firebase & KYC integration status cards
    renderWithApp(<SettingsPage />)
    expect(screen.getByText(/connected to firebase/i)).toBeTruthy()
    expect(screen.getByText(/aadhaar auto-fetch \(kyc api feasibility/i)).toBeTruthy()
  })
})
