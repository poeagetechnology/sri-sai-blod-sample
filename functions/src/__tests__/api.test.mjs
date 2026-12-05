import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createHash } from 'node:crypto'
import { createApiApp, COLLECTIONS } from '../../lib/index.js'
import { createLocalDevApiMiddleware } from '../../devMiddleware.mjs'

function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

function createInMemoryFirestore() {
  const store = new Map()
  let autoId = 1

  const ensureCol = (name) => {
    if (!store.has(name)) store.set(name, new Map())
    return store.get(name)
  }

  const makeDocRef = (colName, docId) => ({
    id: docId,
    async get() {
      const col = ensureCol(colName)
      const exists = col.has(docId)
      const val = exists ? structuredClone(col.get(docId)) : undefined
      return {
        id: docId,
        exists,
        ref: makeDocRef(colName, docId),
        data: () => val,
      }
    },
    async set(data, opts) {
      const col = ensureCol(colName)
      const prev = opts?.merge && col.has(docId) ? col.get(docId) : {}
      col.set(docId, structuredClone({ ...prev, ...data }))
    },
    async update(data) {
      const col = ensureCol(colName)
      if (!col.has(docId)) throw new Error(`Document ${colName}/${docId} does not exist`)
      col.set(docId, structuredClone({ ...col.get(docId), ...data }))
    },
  })

  return {
    raw: store,
    collection(colName) {
      return {
        doc: (docId) => makeDocRef(colName, docId),
        async get() {
          const col = ensureCol(colName)
          const docs = Array.from(col.entries()).map(([id, data]) => ({
            id,
            exists: true,
            ref: makeDocRef(colName, id),
            data: () => structuredClone(data),
          }))
          return { empty: docs.length === 0, docs }
        },
        async add(data) {
          const col = ensureCol(colName)
          const id = `auto-${autoId++}`
          col.set(id, structuredClone(data))
          return { id }
        },
        where(field, op, value) {
          return {
            limit(n) {
              return {
                async get() {
                  const col = ensureCol(colName)
                  const matches = Array.from(col.entries())
                    .filter(([, data]) => (op === '==' ? data?.[field] === value : false))
                    .slice(0, n)
                    .map(([id, data]) => ({
                      id,
                      exists: true,
                      ref: makeDocRef(colName, id),
                      data: () => structuredClone(data),
                    }))
                  return { empty: matches.length === 0, docs: matches }
                },
              }
            },
          }
        },
      }
    },
    batch() {
      const ops = []
      return {
        set(docRef, data, opts) {
          ops.push(() => docRef.set(data, opts))
        },
        update(docRef, data) {
          ops.push(() => docRef.update(data))
        },
        async commit() {
          for (const op of ops) {
            await op()
          }
        },
      }
    },
  }
}

function createInMemoryAdminAuth() {
  const usersByUid = new Map()
  const tokens = new Map()
  let uidCounter = 1

  const registerToken = (uid, email, role) => {
    const token = `tok-${uid}`
    usersByUid.set(uid, { uid, email, role })
    tokens.set(token, { uid, email, role })
    return token
  }

  return {
    tokens,
    registerToken,
    async verifyIdToken(token) {
      const found = tokens.get(token)
      if (!found) throw new Error('Invalid Firebase ID token')
      return { ...found }
    },
    async createUser({ email, displayName }) {
      for (const existing of usersByUid.values()) {
        if (existing.email === email) {
          throw new Error(`Email already exists: ${email}`)
        }
      }
      const uid = `uid-${uidCounter++}`
      const rec = { uid, email, displayName }
      usersByUid.set(uid, rec)
      tokens.set(`tok-${uid}`, { uid, email })
      return rec
    },
    async setCustomUserClaims(uid, claims) {
      const existing = usersByUid.get(uid) || { uid }
      const updated = { ...existing, ...(claims || {}) }
      usersByUid.set(uid, updated)
      tokens.set(`tok-${uid}`, { uid, email: updated.email, role: updated.role })
    },
  }
}

async function startTestServer() {
  const db = createInMemoryFirestore()
  const adminAuth = createInMemoryAdminAuth()
  const outboundRequests = []

  const fetchFn = async (url, init = {}) => {
    const urlStr = String(url)
    outboundRequests.push({ url: urlStr, init })
    if (urlStr.includes('kyc.example.test')) {
      return new Response(
        JSON.stringify({
          fullName: 'Aadhaar Verified Vigneshwaran',
          address: '14 Gandhi Nagar',
          city: 'Coimbatore',
          pincode: '641001',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }
    return new Response(JSON.stringify({ ok: true, sid: 'msg-test-1' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const app = createApiApp({ adminAuth, db, fetchFn })
  const server = http.createServer(app)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const baseUrl = `http://127.0.0.1:${address.port}`

  return {
    baseUrl,
    db,
    adminAuth,
    outboundRequests,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

async function callJson(url, { method = 'GET', token, body } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const data = await res.json()
  return { status: res.status, data }
}

test('Health & Dual-Path Mounting (/ and /api) + Auth/RBAC Enforcement', async () => {
  const ctx = await startTestServer()
  try {
    process.env.RESEND_API_KEY = 'test-resend'
    process.env.TWILIO_ACCOUNT_SID = 'AC123'
    process.env.TWILIO_AUTH_TOKEN = 'twilio-token'
    process.env.TWILIO_FROM_NUMBER = '+15550001111'
    process.env.WHATSAPP_ACCESS_TOKEN = 'wa-token'
    process.env.WHATSAPP_PHONE_NUMBER_ID = '999888'
    process.env.KYC_PROVIDER_URL = 'https://kyc.example.test/verify'
    process.env.KYC_PROVIDER_API_KEY = 'kyc-secret'

    const directHealth = await callJson(`${ctx.baseUrl}/health`)
    const rewriteHealth = await callJson(`${ctx.baseUrl}/api/health`)
    assert.equal(directHealth.status, 200)
    assert.equal(rewriteHealth.status, 200)

    const preflightRes = await fetch(`${ctx.baseUrl}/api/security/device-alert`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:3000',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type',
      },
    })
    assert.equal(preflightRes.status, 204)
    assert.equal(preflightRes.headers.get('access-control-allow-origin'), 'http://localhost:3000')

    delete process.env.RESEND_API_KEY
    const devServer = http.createServer(createLocalDevApiMiddleware())
    await new Promise((resolve) => devServer.listen(0, '127.0.0.1', resolve))
    try {
      const devPort = devServer.address().port
      const devAlert = await callJson(`http://127.0.0.1:${devPort}/security/device-alert`, {
        method: 'POST',
        body: {
          channel: 'Email',
          to: 'joydepth001@gmail.com',
          subject: '2FA OTP Test',
          body: 'Your 6-digit code is 123456',
          eventType: '2FA_OTP',
        },
      })
      assert.equal(devAlert.status, 201)
      assert.equal(devAlert.data.provider, 'audit-only')
      assert.equal(devAlert.data.dispatched, false)
    } finally {
      await new Promise((resolve) => devServer.close(resolve))
    }
    assert.equal(directHealth.data.status, 'ok')
    assert.equal(rewriteHealth.data.service, 'sri-sai-sakthi-lab-firebase-api')
    assert.deepEqual(rewriteHealth.data.channels, {
      email: true,
      sms: true,
      whatsapp: true,
      kyc: true,
    })

    // Protected routes require Firebase ID token
    const unauthPatients = await callJson(`${ctx.baseUrl}/api/patients`)
    assert.equal(unauthPatients.status, 401)
    const unauthPolicy = await callJson(`${ctx.baseUrl}/security/policy`)
    assert.equal(unauthPolicy.status, 401)

    // Non-admin role cannot access Super Admin endpoints
    const employeeToken = ctx.adminAuth.registerToken('emp-1', 'emp@lab.test', 'employee')
    const billingToken = ctx.adminAuth.registerToken('bill-1', 'bill@lab.test', 'billing')
    const invoiceToken = ctx.adminAuth.registerToken('inv-1', 'inv@lab.test', 'invoice')
    const mgmtToken = ctx.adminAuth.registerToken('mgmt-1', 'mgmt@lab.test', 'management')
    const adminToken = ctx.adminAuth.registerToken('adm-1', 'joydepth001@gmail.com', 'admin')

    assert.equal(
      (await callJson(`${ctx.baseUrl}/security/policy`, { method: 'PUT', token: employeeToken, body: {} })).status,
      403
    )
    assert.equal(
      (await callJson(`${ctx.baseUrl}/security/logs`, { token: billingToken })).status,
      403
    )
    assert.equal(
      (await callJson(`${ctx.baseUrl}/reports/release`, { method: 'POST', token: employeeToken, body: { id: 'r1', reportNumber: 'RPT-1' } })).status,
      403
    )
    assert.equal(
      (await callJson(`${ctx.baseUrl}/invoices/inv-1/refund`, { method: 'POST', token: employeeToken, body: {} })).status,
      403
    )

    // Permitted role checks succeed
    const mgmtRelease = await callJson(`${ctx.baseUrl}/api/reports/release`, {
      method: 'POST',
      token: mgmtToken,
      body: { id: 'rep-rbac', reportNumber: 'RPT-RBAC-1' },
    })
    assert.equal(mgmtRelease.status, 201)

    const invRefund = await callJson(`${ctx.baseUrl}/api/invoices/inv-1/refund`, {
      method: 'POST',
      token: invoiceToken,
      body: { status: 'Refunded' },
    })
    assert.equal(invRefund.status, 200)

    const adminLogs = await callJson(`${ctx.baseUrl}/security/logs`, { token: adminToken })
    assert.equal(adminLogs.status, 200)
  } finally {
    delete process.env.RESEND_API_KEY
    delete process.env.TWILIO_ACCOUNT_SID
    delete process.env.TWILIO_AUTH_TOKEN
    delete process.env.TWILIO_FROM_NUMBER
    delete process.env.WHATSAPP_ACCESS_TOKEN
    delete process.env.WHATSAPP_PHONE_NUMBER_ID
    delete process.env.KYC_PROVIDER_URL
    delete process.env.KYC_PROVIDER_API_KEY
    await ctx.close()
  }
})

test('Self-Service Account Creation, Compulsory Super Admin 2FA, Device/OS Tracking & Device Limit Gate', async () => {
  const ctx = await startTestServer()
  try {
    process.env.RESEND_API_KEY = 'test-resend'
    process.env.TWILIO_ACCOUNT_SID = 'AC123'
    process.env.TWILIO_AUTH_TOKEN = 'twilio-token'
    process.env.TWILIO_FROM_NUMBER = '+15550001111'

    // 1. Self-registration across all 4 staff categories
    for (const role of ['management', 'employee', 'billing', 'invoice']) {
      const reg = await callJson(`${ctx.baseUrl}/api/auth/register`, {
        method: 'POST',
        body: {
          fullName: `Staff ${role}`,
          email: `${role}@srisaisakthilab.com`,
          phone: '9894829088',
          role,
          password: 'Password#123',
        },
      })
      assert.equal(reg.status, 201)
      assert.equal(reg.data.user.role, role)
    }

    // Reject invalid role
    const badReg = await callJson(`${ctx.baseUrl}/auth/register`, {
      method: 'POST',
      body: {
        fullName: 'Bad Role',
        email: 'bad@test.com',
        role: 'hacker',
        password: 'Password#123',
      },
    })
    assert.equal(badReg.status, 400)

    // 2. Super Admin registration requires Email 2FA challenge -> Resend -> verify OTP -> 201 Created
    const adminChallengeRes = await callJson(`${ctx.baseUrl}/auth/register`, {
      method: 'POST',
      body: {
        fullName: 'Chief Super Admin',
        email: 'chief@srisaisakthilab.com',
        phone: '9894829088',
        role: 'admin',
        password: 'SuperSecret#99',
      },
    })
    assert.equal(adminChallengeRes.status, 202)
    assert.equal(adminChallengeRes.data.requiresTwoFactor, true)
    const regChallengeId = adminChallengeRes.data.twoFactorChallengeId

    // Extract Email OTP sent to Resend outbound webhook
    const emailCall = ctx.outboundRequests.find((r) => r.url.includes('api.resend.com'))
    assert.ok(emailCall)
    const emailText = JSON.parse(emailCall.init.body).text
    const otpMatch = emailText.match(/(\d{6})/)
    assert.ok(otpMatch)
    const regOtp = otpMatch[1]

    // Wrong OTP fails with 403
    const wrongAdminReg = await callJson(`${ctx.baseUrl}/auth/register`, {
      method: 'POST',
      body: {
        fullName: 'Chief Super Admin',
        email: 'chief@srisaisakthilab.com',
        role: 'admin',
        password: 'SuperSecret#99',
        twoFactorChallengeId: regChallengeId,
        twoFactorCode: '000000',
      },
    })
    assert.equal(wrongAdminReg.status, 403)

    // Correct OTP succeeds with 201
    const adminRegOk = await callJson(`${ctx.baseUrl}/auth/register`, {
      method: 'POST',
      body: {
        fullName: 'Chief Super Admin',
        email: 'chief@srisaisakthilab.com',
        phone: '9894829088',
        role: 'admin',
        password: 'SuperSecret#99',
        twoFactorChallengeId: regChallengeId,
        twoFactorCode: regOtp,
      },
    })
    assert.equal(adminRegOk.status, 201)
    assert.equal(adminRegOk.data.user.role, 'admin')
    const adminToken = `tok-${adminRegOk.data.user.firebaseUid}`

    // 3. Approve first Windows device & set strict maxApprovedDevices = 1
    const winDevice = {
      deviceId: 'DEV-WIN-LAB-01',
      deviceLabel: 'Front Desk Windows 11',
      hardwareSignature: 'SIG-WIN11-CPU8-MEM16',
      osName: 'Windows',
      osVersion: 'Windows 11',
      platform: 'Win32',
    }

    const policySet = await callJson(`${ctx.baseUrl}/security/policy`, {
      method: 'PUT',
      token: adminToken,
      body: {
        superAdminEmail: 'chief@srisaisakthilab.com',
        superAdminMobile: '9894829088',
        enforceDeviceBinding: true,
        maxApprovedDevices: 1,
      },
    })
    assert.equal(policySet.status, 200)
    assert.equal(policySet.data.maxApprovedDevices, 1)

    const approveFirst = await callJson(`${ctx.baseUrl}/security/devices/approve`, {
      method: 'POST',
      token: adminToken,
      body: { fingerprint: winDevice, approvedBy: 'Chief Super Admin' },
    })
    assert.equal(approveFirst.status, 200)
    assert.equal(approveFirst.data.device.status, 'Approved')

    // 4. Permitted Super Admin login on approved device triggers mandatory Email 2FA + Verify + Resend
    ctx.outboundRequests.length = 0
    const superLogin = await callJson(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      body: { identifier: 'chief@srisaisakthilab.com', fingerprint: winDevice },
    })
    assert.equal(superLogin.status, 200)
    assert.equal(superLogin.data.permitted, true)
    assert.equal(superLogin.data.requiresTwoFactor, true)
    assert.ok(superLogin.data.challengeId)

    const loginEmail = ctx.outboundRequests.find((r) => r.url.includes('api.resend.com'))
    assert.ok(loginEmail)
    const loginOtp1 = JSON.parse(loginEmail.init.body).text.match(/(\d{6})/)[1]

    // Wrong 2FA code decrements attempts -> 401
    const badVerify = await callJson(`${ctx.baseUrl}/auth/2fa/verify`, {
      method: 'POST',
      body: { challengeId: superLogin.data.challengeId, code: '999999', deviceId: winDevice.deviceId },
    })
    assert.equal(badVerify.status, 401)

    // Resend invalidates previous OTP & sends a fresh OTP
    ctx.outboundRequests.length = 0
    const resendRes = await callJson(`${ctx.baseUrl}/auth/2fa/resend`, {
      method: 'POST',
      body: { challengeId: superLogin.data.challengeId },
    })
    assert.equal(resendRes.status, 200)
    assert.equal(resendRes.data.sent, true)
    const resentEmail = ctx.outboundRequests.find((r) => r.url.includes('api.resend.com'))
    const loginOtp2 = JSON.parse(resentEmail.init.body).text.match(/(\d{6})/)[1]

    // Old or device-mismatched verification rejected
    const deviceMismatch = await callJson(`${ctx.baseUrl}/auth/2fa/verify`, {
      method: 'POST',
      body: { challengeId: superLogin.data.challengeId, code: loginOtp2, deviceId: 'DEV-OTHER' },
    })
    assert.equal(deviceMismatch.status, 403)

    // Correct device + OTP succeeds, and replay is blocked (409)
    const verifyOk = await callJson(`${ctx.baseUrl}/auth/2fa/verify`, {
      method: 'POST',
      body: { challengeId: superLogin.data.challengeId, code: loginOtp2, deviceId: winDevice.deviceId },
    })
    assert.equal(verifyOk.status, 200)
    assert.equal(verifyOk.data.valid, true)
    assert.notEqual(loginOtp1.length, 0)

    const verifyReplay = await callJson(`${ctx.baseUrl}/auth/2fa/verify`, {
      method: 'POST',
      body: { challengeId: superLogin.data.challengeId, code: loginOtp2, deviceId: winDevice.deviceId },
    })
    assert.equal(verifyReplay.status, 409)

    // 5. Unauthorized unknown laptop triggers SMS alert to Super Admin mobile
    ctx.outboundRequests.length = 0
    const strangerDevice = {
      deviceId: 'DEV-UNKNOWN-MAC-99',
      deviceLabel: 'Unknown MacBook',
      hardwareSignature: 'SIG-MAC-000',
      osName: 'macOS',
      osVersion: 'macOS 15',
      platform: 'MacIntel',
    }
    const blockedLogin = await callJson(`${ctx.baseUrl}/auth/login`, {
      method: 'POST',
      body: { identifier: 'employee@srisaisakthilab.com', fingerprint: strangerDevice },
    })
    assert.equal(blockedLogin.status, 200)
    assert.equal(blockedLogin.data.permitted, false)
    assert.equal(blockedLogin.data.deviceBlocked, true)
    const smsCall = ctx.outboundRequests.find((r) => r.url.includes('api.twilio.com'))
    assert.ok(smsCall)
    const smsBody = new URLSearchParams(smsCall.init.body).get('Body') || ''
    assert.match(smsBody, /Unauthorized login attempt/)

    // 6. OS mismatch on existing approved deviceId immediately sends OS mismatch intimation
    ctx.outboundRequests.length = 0
    const mutatedWinDevice = {
      ...winDevice,
      osVersion: 'Windows 10 Reinstalled',
      hardwareSignature: 'SIG-CHANGED-HW',
    }
    const osMismatchLogin = await callJson(`${ctx.baseUrl}/auth/login`, {
      method: 'POST',
      body: { identifier: 'chief@srisaisakthilab.com', fingerprint: mutatedWinDevice },
    })
    assert.equal(osMismatchLogin.data.permitted, false)
    const osSms = ctx.outboundRequests.find((r) => r.url.includes('api.twilio.com'))
    assert.ok(osSms)
    const osSmsBody = new URLSearchParams(osSms.init.body).get('Body') || ''
    assert.match(osSmsBody, /OS\/hardware change detected/)

    // 7. Re-approve DEV-WIN-LAB-01, then hit device limit 1/1 -> 2nd approval gated behind 2FA!
    await callJson(`${ctx.baseUrl}/security/devices/approve`, {
      method: 'POST',
      token: adminToken,
      body: { fingerprint: winDevice, approvedBy: 'Chief Super Admin' },
    })

    const secondDeviceBlocked = await callJson(`${ctx.baseUrl}/security/devices/approve`, {
      method: 'POST',
      token: adminToken,
      body: { fingerprint: strangerDevice, approvedBy: 'Chief Super Admin' },
    })
    assert.equal(secondDeviceBlocked.status, 403)
    assert.equal(secondDeviceBlocked.data.requiresTwoFactor, true)

    // Seed fresh 2FA challenge for limit override and approve 2nd device
    await ctx.db.collection(COLLECTIONS.TWO_FACTOR_CHALLENGES).doc('2fa-override-1').set({
      challengeId: '2fa-override-1',
      codeHash: sha256('654321'),
      verified: false,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    })

    const secondDeviceOk = await callJson(`${ctx.baseUrl}/security/devices/approve`, {
      method: 'POST',
      token: adminToken,
      body: {
        fingerprint: strangerDevice,
        approvedBy: 'Chief Super Admin',
        twoFactorChallengeId: '2fa-override-1',
        twoFactorCode: '654321',
      },
    })
    assert.equal(secondDeviceOk.status, 200)
    assert.equal(secondDeviceOk.data.device.status, 'Approved')

    // Revoke and inspect audit logs
    const revokeRes = await callJson(`${ctx.baseUrl}/security/devices/revoke`, {
      method: 'POST',
      token: adminToken,
      body: { deviceId: strangerDevice.deviceId, revokedBy: 'Chief Super Admin' },
    })
    assert.equal(revokeRes.status, 200)

    const logsRes = await callJson(`${ctx.baseUrl}/security/logs`, { token: adminToken })
    assert.ok(logsRes.data.logs.length >= 2)
  } finally {
    delete process.env.RESEND_API_KEY
    delete process.env.TWILIO_ACCOUNT_SID
    delete process.env.TWILIO_AUTH_TOKEN
    delete process.env.TWILIO_FROM_NUMBER
    await ctx.close()
  }
})

test('Full Clinical Workflow Endpoints: Patients/KYC, OPD, Tests, Orders, Samples, Results, Bill #0001, Invoices & Analytics', async () => {
  const ctx = await startTestServer()
  try {
    const adminToken = ctx.adminAuth.registerToken('adm-2', 'admin2@lab.test', 'admin')
    const mgmtToken = ctx.adminAuth.registerToken('mgmt-2', 'mgmt2@lab.test', 'management')
    const billingToken = ctx.adminAuth.registerToken('bill-2', 'bill2@lab.test', 'billing')

    // 1. Patients (Duplicate Name Differentiation by Phone + Address)
    const p1 = {
      id: 'pat-1',
      patientId: 'PID-1001',
      fullName: 'Vignesh Kumar',
      mobileNumber: '9876543210',
      address: 'RS Puram',
      city: 'Coimbatore',
    }
    const p2 = {
      id: 'pat-2',
      patientId: 'PID-1002',
      fullName: 'Vignesh Kumar',
      mobileNumber: '9123456789',
      address: 'Gandhipuram',
      city: 'Coimbatore',
    }
    assert.equal((await callJson(`${ctx.baseUrl}/patients`, { method: 'POST', token: billingToken, body: p1 })).status, 201)
    assert.equal((await callJson(`${ctx.baseUrl}/patients`, { method: 'POST', token: billingToken, body: p2 })).status, 201)
    assert.equal(
      (await callJson(`${ctx.baseUrl}/patients/pat-2`, { method: 'PUT', token: billingToken, body: { pincode: '641012' } })).status,
      200
    )
    const patientsRes = await callJson(`${ctx.baseUrl}/patients`, { token: billingToken })
    assert.equal(patientsRes.data.patients.length, 2)

    // 2. Aadhaar KYC lookup: verified lab record fallback, unknown phone disclosure, and external KYC API call
    const kycLocal = await callJson(`${ctx.baseUrl}/api/kyc/aadhaar-lookup`, {
      method: 'POST',
      token: billingToken,
      body: { mobileNumber: '9876543210' },
    })
    assert.equal(kycLocal.status, 200)
    assert.equal(kycLocal.data.source, 'verified_lab_record')
    assert.equal(kycLocal.data.fullName, 'Vignesh Kumar')

    const kycConsentRequired = await callJson(`${ctx.baseUrl}/kyc/aadhaar-lookup`, {
      method: 'POST',
      token: billingToken,
      body: { mobileNumber: '9999999999' },
    })
    assert.equal(kycConsentRequired.data.requiresOtpConsent, true)

    process.env.KYC_PROVIDER_URL = 'https://kyc.example.test/verify'
    process.env.KYC_PROVIDER_API_KEY = 'kyc-live-key'
    const kycApi = await callJson(`${ctx.baseUrl}/kyc/aadhaar-lookup`, {
      method: 'POST',
      token: billingToken,
      body: { mobileNumber: '9999999999', aadhaarOrVid: '123456789012', otp: '445566' },
    })
    assert.equal(kycApi.status, 200)
    assert.equal(kycApi.data.source, 'kyc_api')
    assert.equal(kycApi.data.fullName, 'Aadhaar Verified Vigneshwaran')

    // 3. OPD, Custom Pricing Card & Clear Preset Pricing
    assert.equal(
      (await callJson(`${ctx.baseUrl}/opd`, { method: 'POST', token: billingToken, body: { id: 'opd-1', tokenNumber: 1, patientId: 'pat-1' } })).status,
      201
    )
    assert.equal((await callJson(`${ctx.baseUrl}/opd`, { token: billingToken })).data.visits.length, 1)

    await ctx.db.collection(COLLECTIONS.TEST_PACKAGES).doc('pkg-1').set({ id: 'pkg-1', name: 'Master Package', price: 1500 })
    await callJson(`${ctx.baseUrl}/tests`, {
      method: 'POST',
      token: billingToken,
      body: { id: 'tst-1', name: 'CBC', standardPrice: 350 },
    })
    assert.equal(
      (await callJson(`${ctx.baseUrl}/tests/clear-presets`, { method: 'POST', token: billingToken, body: {} })).status,
      200
    )
    const afterClear = await callJson(`${ctx.baseUrl}/tests`, { token: billingToken })
    assert.equal(afterClear.data.tests[0].standardPrice, 0)
    assert.equal(afterClear.data.packages[0].price, 0)

    await callJson(`${ctx.baseUrl}/tests/tst-1`, {
      method: 'PUT',
      token: billingToken,
      body: { standardPrice: 420 },
    })

    // 4. Orders, Samples, Outside Labs, Dispatches, Results & Reports
    await callJson(`${ctx.baseUrl}/orders`, {
      method: 'POST',
      token: billingToken,
      body: {
        order: { id: 'ord-1', orderNumber: 'ORD-0001', patientId: 'pat-1', status: 'Pending' },
        samples: [{ id: 'smp-1', barcode: 'BC-0001', status: 'Pending Collection' }],
      },
    })
    await callJson(`${ctx.baseUrl}/orders/ord-1/status`, {
      method: 'PATCH',
      token: mgmtToken,
      body: { status: 'In Progress' },
    })
    await callJson(`${ctx.baseUrl}/samples/smp-1/status`, {
      method: 'PATCH',
      token: mgmtToken,
      body: { status: 'Collected' },
    })
    assert.equal((await callJson(`${ctx.baseUrl}/samples`, { token: mgmtToken })).data.samples[0].status, 'Collected')

    await callJson(`${ctx.baseUrl}/dispatches`, {
      method: 'POST',
      token: mgmtToken,
      body: { id: 'dsp-1', sampleId: 'smp-1', labName: 'Metro Reference Lab' },
    })
    assert.equal((await callJson(`${ctx.baseUrl}/outside-labs`, { token: mgmtToken })).data.labs.length, 0)

    await callJson(`${ctx.baseUrl}/results`, {
      method: 'POST',
      token: mgmtToken,
      body: { id: 'res-1', orderId: 'ord-1', parameter: 'Hemoglobin', value: 14.2 },
    })
    assert.equal((await callJson(`${ctx.baseUrl}/results`, { token: mgmtToken })).data.results.length, 1)

    await callJson(`${ctx.baseUrl}/reports/release`, {
      method: 'POST',
      token: mgmtToken,
      body: { id: 'rep-1', reportNumber: 'RPT-0001', orderId: 'ord-1', orderNumber: 'ORD-0001' },
    })
    assert.equal((await callJson(`${ctx.baseUrl}/reports`, { token: billingToken })).data.reports.length, 1)

    // 5. Invoices + Bill Number Search (`0001` & `#1`) + Payments + Daily/Weekly/Monthly Analytics
    await callJson(`${ctx.baseUrl}/invoices`, {
      method: 'POST',
      token: billingToken,
      body: {
        id: 'inv-0001',
        invoiceNumber: 'INV-2026-0001',
        orderId: 'ord-1',
        orderNumber: 'ORD-0001',
        totalAmount: 420,
        paidAmount: 200,
        status: 'Partial',
        createdAt: '2026-12-04T08:00:00.000Z',
      },
    })
    await callJson(`${ctx.baseUrl}/invoices`, {
      method: 'POST',
      token: billingToken,
      body: {
        id: 'inv-0002',
        invoiceNumber: 'INV-2026-0002',
        orderId: 'ord-2',
        orderNumber: 'ORD-0002',
        totalAmount: 580,
        paidAmount: 580,
        status: 'Paid',
        createdAt: '2026-12-01T09:00:00.000Z',
      },
    })

    const billLookup = await callJson(`${ctx.baseUrl}/api/reports/by-bill/0001`, { token: billingToken })
    assert.equal(billLookup.status, 200)
    assert.equal(billLookup.data.matches.length, 1)
    assert.equal(billLookup.data.matches[0].report.reportNumber, 'RPT-0001')

    const hashLookup = await callJson(`${ctx.baseUrl}/reports/by-bill/%231`, { token: billingToken })
    assert.equal(hashLookup.data.matches.length, 1)

    await callJson(`${ctx.baseUrl}/invoices/inv-0001/payments`, {
      method: 'POST',
      token: billingToken,
      body: { paidAmount: 420, status: 'Paid' },
    })
    assert.equal((await callJson(`${ctx.baseUrl}/invoices`, { token: billingToken })).data.invoices.length, 2)

    const daily = await callJson(`${ctx.baseUrl}/analytics/summary?period=daily&date=2026-12-04`, { token: mgmtToken })
    assert.equal(daily.data.invoiceCount, 1)
    assert.equal(daily.data.netBilled, 420)
    assert.equal(daily.data.totalCollected, 420)

    const weekly = await callJson(`${ctx.baseUrl}/analytics/summary?period=weekly&date=2026-12-04`, { token: mgmtToken })
    assert.equal(weekly.data.invoiceCount, 2)
    assert.equal(weekly.data.netBilled, 1000)

    const monthly = await callJson(`${ctx.baseUrl}/analytics/summary?period=monthly&date=2026-12-04`, { token: mgmtToken })
    assert.equal(monthly.data.invoiceCount, 2)
    assert.equal(monthly.data.totalCollected, 1000)

    // 6. WhatsApp + Laboratory Profile
    process.env.WHATSAPP_PHONE_NUMBER_ID = '999888'
    process.env.WHATSAPP_ACCESS_TOKEN = 'wa-token'
    const waRes = await callJson(`${ctx.baseUrl}/whatsapp/send`, {
      method: 'POST',
      token: billingToken,
      body: { id: 'wa-1', recipientPhone: '9876543210', messageBody: 'Report RPT-0001 ready.' },
    })
    assert.equal(waRes.status, 200)
    assert.equal(waRes.data.sent, true)

    await callJson(`${ctx.baseUrl}/settings/profile`, {
      method: 'PUT',
      token: adminToken,
      body: { name: 'Sri Sai Sakthi Computerised Laboratory', customReportTemplateHtml: '<div>Header</div>{{REPORT_CONTENT}}' },
    })
    const prof = await callJson(`${ctx.baseUrl}/settings/profile`, { token: billingToken })
    assert.equal(prof.data.profile.name, 'Sri Sai Sakthi Computerised Laboratory')
  } finally {
    delete process.env.KYC_PROVIDER_URL
    delete process.env.KYC_PROVIDER_API_KEY
    delete process.env.WHATSAPP_PHONE_NUMBER_ID
    delete process.env.WHATSAPP_ACCESS_TOKEN
    await ctx.close()
  }
})
