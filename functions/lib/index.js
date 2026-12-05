"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.api = exports.COLLECTIONS = void 0;
exports.createApiApp = createApiApp;
const node_crypto_1 = require("node:crypto");
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const nodemailer_1 = __importDefault(require("nodemailer"));
const app_1 = require("firebase-admin/app");
const auth_1 = require("firebase-admin/auth");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
function getDefaultFirebaseServices() {
    if ((0, app_1.getApps)().length === 0) {
        (0, app_1.initializeApp)();
    }
    return {
        adminAuth: (0, auth_1.getAuth)(),
        db: (0, firestore_1.getFirestore)(),
    };
}
const ALLOWED_SIGNUP_ROLES = new Set([
    'admin',
    'management',
    'employee',
    'billing',
    'invoice',
    'receptionist',
    'technician',
    'approver',
    'accounts',
]);
exports.COLLECTIONS = {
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
    TWO_FACTOR_CHALLENGES: 'two_factor_challenges',
    SECURITY_DISPATCH_LOGS: 'security_dispatch_logs',
    KYC_AUDIT_LOGS: 'kyc_audit_logs',
};
function sha256(value) {
    return (0, node_crypto_1.createHash)('sha256').update(value).digest('hex');
}
function generateSixDigitOtp() {
    return String((0, node_crypto_1.randomInt)(100000, 1000000));
}
function normalizePhone(phone) {
    const digits = phone.replace(/\D/g, '');
    return digits.length === 10 ? `+91${digits}` : phone.startsWith('+') ? phone : `+${digits}`;
}
function matchBillNumber(invoiceNumber, query) {
    const cleanQuery = query.trim().toLowerCase();
    if (!cleanQuery)
        return false;
    const normalizedInvoice = invoiceNumber.toLowerCase();
    const digitsOnly = cleanQuery.replace(/[^0-9]/g, '');
    const isNumericQuery = /^\d+$/.test(cleanQuery) || (/^\d+$/.test(digitsOnly) && cleanQuery.startsWith('#'));
    if (isNumericQuery) {
        const queryNum = Number.parseInt(digitsOnly, 10);
        const lastSeg = normalizedInvoice.split('-').pop() || '';
        const invNum = Number.parseInt(lastSeg, 10);
        return !Number.isNaN(queryNum) && !Number.isNaN(invNum) && invNum === queryNum;
    }
    return normalizedInvoice.includes(cleanQuery);
}
function createApiApp(deps = {}) {
    const defaults = !deps.adminAuth || !deps.db ? getDefaultFirebaseServices() : null;
    const adminAuth = deps.adminAuth ?? defaults.adminAuth;
    const db = deps.db ?? defaults.db;
    const fetchFn = deps.fetchFn ?? globalThis.fetch;
    async function optionalAuthMiddleware(req, _res, next) {
        const header = req.headers.authorization || '';
        if (header.startsWith('Bearer ')) {
            const token = header.slice(7).trim();
            if (token) {
                try {
                    const decoded = await adminAuth.verifyIdToken(token);
                    req.authUser = decoded;
                }
                catch {
                    // Leave authUser undefined when token verification fails
                }
            }
        }
        next();
    }
    function requireAuth(req, res, next) {
        if (!req.authUser) {
            res.status(401).json({
                error: 'Authentication required. Include a valid Firebase ID token in Authorization header.',
            });
            return;
        }
        next();
    }
    function requireRole(allowedRoles) {
        return async (req, res, next) => {
            if (!req.authUser) {
                res.status(401).json({ error: 'Authentication required.' });
                return;
            }
            let userRole = String(req.authUser.role || '');
            if (!userRole) {
                const userSnap = await db.collection(exports.COLLECTIONS.STAFF_USERS).doc(req.authUser.uid).get();
                userRole = String(userSnap.data()?.role || '');
            }
            if (!allowedRoles.includes(userRole)) {
                res.status(403).json({
                    error: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
                });
                return;
            }
            next();
        };
    }
    async function dispatchOutboundNotification(params) {
        const resendKey = process.env.RESEND_API_KEY?.trim();
        const smtpUser = (process.env.GMAIL_USER || process.env.SMTP_USER || '').trim();
        const smtpPass = (process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS || '')
            .replace(/\s+/g, '')
            .trim();
        const smtpHost = (process.env.SMTP_HOST ||
            (process.env.GMAIL_USER || process.env.GMAIL_APP_PASSWORD || smtpUser.endsWith('@gmail.com')
                ? 'smtp.gmail.com'
                : '')).trim();
        const smtpPort = Number(process.env.SMTP_PORT || 465);
        const fromEmail = process.env.SECURITY_FROM_EMAIL?.trim() || smtpUser || 'security@srisaisakthilab.com';
        const twilioSid = process.env.TWILIO_ACCOUNT_SID;
        const twilioToken = process.env.TWILIO_AUTH_TOKEN;
        const twilioFrom = process.env.TWILIO_FROM_NUMBER;
        if (params.channel === 'Email' && resendKey) {
            const r = await fetchFn('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${resendKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    from: fromEmail,
                    to: [params.to],
                    subject: params.subject,
                    text: params.body,
                }),
            });
            return {
                dispatched: r.ok,
                provider: 'resend',
                ...(r.ok ? {} : { error: `Resend HTTP ${r.status}` }),
            };
        }
        if (params.channel === 'Email' && smtpUser && smtpPass && smtpHost) {
            try {
                const transporter = nodemailer_1.default.createTransport({
                    host: smtpHost,
                    port: smtpPort,
                    secure: smtpPort === 465,
                    auth: { user: smtpUser, pass: smtpPass },
                });
                await transporter.sendMail({
                    from: `"Sri Sai Sakthi Laboratory" <${smtpUser}>`,
                    to: params.to,
                    subject: params.subject,
                    text: params.body,
                });
                return { dispatched: true, provider: 'smtp' };
            }
            catch (err) {
                return {
                    dispatched: false,
                    provider: 'smtp',
                    error: err instanceof Error ? err.message : 'SMTP delivery failed.',
                };
            }
        }
        if (params.channel === 'SMS' && twilioSid && twilioToken && twilioFrom) {
            const form = new URLSearchParams({
                From: twilioFrom,
                To: normalizePhone(params.to),
                Body: params.body,
            });
            const basicAuth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
            const r = await fetchFn(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, {
                method: 'POST',
                headers: {
                    Authorization: `Basic ${basicAuth}`,
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: form.toString(),
            });
            return {
                dispatched: r.ok,
                provider: 'twilio',
                ...(r.ok ? {} : { error: `Twilio HTTP ${r.status}` }),
            };
        }
        if (deps.localDevConsoleSink) {
            console.info(`\n[LOCAL DEV ${params.channel.toUpperCase()} SINK -> ${params.to}]\nSubject: ${params.subject}\n${params.body}\n`);
        }
        return {
            dispatched: false,
            provider: 'audit-only',
            error: params.channel === 'Email'
                ? 'Configure RESEND_API_KEY or GMAIL_USER + GMAIL_APP_PASSWORD in .env to send live emails.'
                : 'Configure TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER to send live SMS.',
        };
    }
    const app = (0, express_1.default)();
    const rawRouter = express_1.default.Router();
    const wrapHandler = (fn) => (req, res, next) => {
        Promise.resolve(fn(req, res, next)).catch(next);
    };
    const router = {
        get: (path, ...handlers) => rawRouter.get(path, ...handlers.map(wrapHandler)),
        post: (path, ...handlers) => rawRouter.post(path, ...handlers.map(wrapHandler)),
        put: (path, ...handlers) => rawRouter.put(path, ...handlers.map(wrapHandler)),
        patch: (path, ...handlers) => rawRouter.patch(path, ...handlers.map(wrapHandler)),
    };
    const corsMiddleware = (0, cors_1.default)({
        origin: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
    });
    app.use(corsMiddleware);
    app.options('*', corsMiddleware);
    app.use(express_1.default.json({ limit: '5mb' }));
    app.use(optionalAuthMiddleware);
    // 1. Health & Service Capabilities
    router.get('/health', (_req, res) => {
        res.json({
            status: 'ok',
            service: 'sri-sai-sakthi-lab-firebase-api',
            timestamp: new Date().toISOString(),
            channels: {
                email: Boolean(process.env.RESEND_API_KEY ||
                    ((process.env.GMAIL_USER || process.env.SMTP_USER) &&
                        (process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS))),
                sms: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN),
                whatsapp: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
                kyc: Boolean(process.env.KYC_PROVIDER_URL && process.env.KYC_PROVIDER_API_KEY),
            },
        });
    });
    // 2. Self-Service Account Creation + RBAC
    router.post('/auth/register', async (req, res) => {
        const { fullName, email, phone, role, password, title, twoFactorChallengeId, twoFactorCode } = req.body || {};
        const cleanEmail = String(email || '').trim().toLowerCase();
        const cleanRole = String(role || '').trim().toLowerCase();
        const cleanName = String(fullName || '').trim();
        if (!cleanName || !cleanEmail || !password || String(password).length < 6) {
            res.status(400).json({ error: 'Name, valid email, and password (min 6 chars) are required.' });
            return;
        }
        if (!ALLOWED_SIGNUP_ROLES.has(cleanRole)) {
            res.status(400).json({ error: 'Invalid access role category.' });
            return;
        }
        // Gate Super Admin creation behind 2FA verification
        if (cleanRole === 'admin') {
            if (!twoFactorChallengeId || !twoFactorCode) {
                const challengeId = `2fa-${Date.now()}`;
                const otp = generateSixDigitOtp();
                const policySnap = await db.collection(exports.COLLECTIONS.SECURITY_POLICY).doc('default').get();
                const superAdminEmail = policySnap.data()?.superAdminEmail || 'joydepth001@gmail.com';
                await db.collection(exports.COLLECTIONS.TWO_FACTOR_CHALLENGES).doc(challengeId).set({
                    challengeId,
                    purpose: 'super_admin_login',
                    email: superAdminEmail,
                    codeHash: sha256(otp),
                    attemptsRemaining: 5,
                    verified: false,
                    expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
                });
                await dispatchOutboundNotification({
                    channel: 'Email',
                    to: superAdminEmail,
                    subject: 'Sri Sai Sakthi Lab — Super Admin Account Authorization OTP',
                    body: `Your 6-digit OTP to authorize Super Admin registration for ${cleanEmail} is: ${otp}`,
                    eventType: '2fa_otp',
                });
                res.status(202).json({
                    requiresTwoFactor: true,
                    twoFactorChallengeId: challengeId,
                    twoFactorEmail: superAdminEmail,
                });
                return;
            }
            const challengeRef = db
                .collection(exports.COLLECTIONS.TWO_FACTOR_CHALLENGES)
                .doc(String(twoFactorChallengeId));
            const challengeSnap = await challengeRef.get();
            if (!challengeSnap.exists) {
                res.status(403).json({ error: 'Invalid or expired 2FA challenge.' });
                return;
            }
            const chData = challengeSnap.data();
            if (chData.verified || Date.parse(String(chData.expiresAt || '')) < Date.now()) {
                res.status(403).json({ error: '2FA challenge has expired or was already used.' });
                return;
            }
            if (chData.codeHash !== sha256(String(twoFactorCode).trim())) {
                res.status(403).json({ error: 'Invalid 2FA verification code.' });
                return;
            }
            await challengeRef.update({ verified: true });
        }
        try {
            const authUser = await adminAuth.createUser({
                email: cleanEmail,
                password: String(password),
                displayName: cleanName,
            });
            await adminAuth.setCustomUserClaims(authUser.uid, { role: cleanRole });
            const userDoc = {
                id: `usr-${Date.now()}`,
                firebaseUid: authUser.uid,
                name: cleanName,
                email: cleanEmail,
                phone: String(phone || ''),
                role: cleanRole,
                title: String(title || cleanRole),
                selfRegistered: true,
                createdAt: new Date().toISOString(),
            };
            await db.collection(exports.COLLECTIONS.STAFF_USERS).doc(authUser.uid).set(userDoc);
            res.status(201).json({ user: userDoc });
        }
        catch (err) {
            res.status(400).json({
                error: err instanceof Error ? err.message : 'Unable to register Firebase Auth account.',
            });
        }
    });
    // 3. Login + Device / OS Tracking + Compulsory Super Admin 2FA
    router.post('/auth/login', async (req, res) => {
        const { identifier, fingerprint } = req.body || {};
        if (!fingerprint || !fingerprint.deviceId) {
            res.status(400).json({ error: 'Device fingerprint is required.' });
            return;
        }
        const policySnap = await db.collection(exports.COLLECTIONS.SECURITY_POLICY).doc('default').get();
        const policy = policySnap.data() || {
            superAdminEmail: 'joydepth001@gmail.com',
            superAdminMobile: '9894829088',
            enforceDeviceBinding: true,
            maxApprovedDevices: 5,
        };
        const devicesSnap = await db.collection(exports.COLLECTIONS.AUTHORIZED_DEVICES).get();
        const devices = devicesSnap.docs.map((d) => d.data());
        const approvedDevices = devices.filter((d) => d.status === 'Approved');
        const matched = approvedDevices.find((d) => d.deviceId === fingerprint.deviceId &&
            d.hardwareSignature === fingerprint.hardwareSignature &&
            d.osName === fingerprint.osName &&
            d.platform === fingerprint.platform);
        const permitted = !policy.enforceDeviceBinding || approvedDevices.length === 0 || Boolean(matched);
        if (!permitted) {
            const osMismatch = devices.some((d) => d.deviceId === fingerprint.deviceId &&
                (d.hardwareSignature !== fingerprint.hardwareSignature ||
                    d.osName !== fingerprint.osName ||
                    d.platform !== fingerprint.platform));
            const alertText = osMismatch
                ? `SECURITY ALERT (Sri Sai Sakthi Lab): OS/hardware change detected (${fingerprint.osVersion}, ${fingerprint.deviceId}) for ${String(identifier || 'staff')}. Access blocked.`
                : `SECURITY ALERT (Sri Sai Sakthi Lab): Unauthorized login attempt from ${fingerprint.deviceLabel} (${fingerprint.deviceId}) using ${String(identifier || 'staff')}. Access blocked.`;
            await db.collection(exports.COLLECTIONS.AUTHORIZED_DEVICES).doc(String(fingerprint.deviceId)).set({
                ...fingerprint,
                id: String(fingerprint.deviceId),
                status: 'Pending',
                lastSeenAt: new Date().toISOString(),
                lastAttemptedUserEmail: String(identifier || ''),
            }, { merge: true });
            const smsOutcome = await dispatchOutboundNotification({
                channel: 'SMS',
                to: String(policy.superAdminMobile || '9894829088'),
                subject: osMismatch ? 'OS / Hardware Mismatch Alert' : 'Unauthorized Device Alert',
                body: alertText,
                eventType: osMismatch ? 'os_mismatch_alert' : 'unauthorized_device_alert',
            });
            await db.collection(exports.COLLECTIONS.SECURITY_DISPATCH_LOGS).add({
                channel: 'SMS',
                recipient: String(policy.superAdminMobile || '9894829088'),
                subject: osMismatch ? 'OS / Hardware Mismatch Alert' : 'Unauthorized Device Alert',
                body: alertText,
                eventType: osMismatch ? 'os_mismatch_alert' : 'unauthorized_device_alert',
                status: smsOutcome.dispatched ? 'Dispatched' : 'Logged',
                createdAt: new Date().toISOString(),
            });
            res.json({
                permitted: false,
                deviceBlocked: true,
            });
            return;
        }
        if (matched) {
            await db
                .collection(exports.COLLECTIONS.AUTHORIZED_DEVICES)
                .doc(String(matched.id || fingerprint.deviceId))
                .set({ lastSeenAt: new Date().toISOString() }, { merge: true });
        }
        const cleanIdentifier = String(identifier || '').trim().toLowerCase();
        let requiresTwoFactor = false;
        let challengeId;
        let twoFactorEmail;
        if (cleanIdentifier && policy.enforceTwoFactorForSuperAdmin !== false) {
            const staffSnap = await db.collection(exports.COLLECTIONS.STAFF_USERS).get();
            const matchedStaff = staffSnap.docs
                .map((d) => d.data())
                .find((u) => String(u.email || '').trim().toLowerCase() === cleanIdentifier);
            if (matchedStaff && matchedStaff.role === 'admin') {
                requiresTwoFactor = true;
                challengeId = `2fa-${Date.now()}-${(0, node_crypto_1.randomInt)(100, 999)}`;
                twoFactorEmail = String(policy.superAdminEmail || matchedStaff.email || 'joydepth001@gmail.com');
                const otp = generateSixDigitOtp();
                await db.collection(exports.COLLECTIONS.TWO_FACTOR_CHALLENGES).doc(challengeId).set({
                    challengeId,
                    purpose: 'super_admin_login',
                    email: twoFactorEmail,
                    deviceId: String(fingerprint.deviceId),
                    codeHash: sha256(otp),
                    attemptsRemaining: 5,
                    verified: false,
                    expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
                });
                await dispatchOutboundNotification({
                    channel: 'Email',
                    to: twoFactorEmail,
                    subject: 'Sri Sai Sakthi Lab — Super Admin 2-Step Verification Code',
                    body: `Your 6-digit Super Admin login verification code is ${otp}. Valid for 5 minutes.`,
                    eventType: '2fa_otp',
                });
            }
        }
        res.json({
            permitted: true,
            deviceBlocked: false,
            requiresTwoFactor,
            ...(challengeId ? { challengeId, twoFactorEmail } : {}),
        });
    });
    router.post('/auth/2fa/verify', async (req, res) => {
        const { challengeId, code, deviceId } = req.body || {};
        if (!challengeId || !code) {
            res.status(400).json({ valid: false, error: 'Challenge ID and OTP code are required.' });
            return;
        }
        const ref = db.collection(exports.COLLECTIONS.TWO_FACTOR_CHALLENGES).doc(String(challengeId));
        const snap = await ref.get();
        if (!snap.exists) {
            res.status(404).json({ valid: false, error: '2FA challenge not found or expired.' });
            return;
        }
        const ch = snap.data();
        if (Date.parse(String(ch.expiresAt)) < Date.now()) {
            res.status(410).json({ valid: false, error: 'Verification code expired.' });
            return;
        }
        if (ch.deviceId && deviceId && ch.deviceId !== deviceId) {
            res.status(403).json({ valid: false, error: 'Device mismatch during 2FA verification.' });
            return;
        }
        if (ch.verified) {
            res.status(409).json({ valid: false, error: 'Verification code has already been used.' });
            return;
        }
        if (Number(ch.attemptsRemaining ?? 1) <= 0) {
            res.status(429).json({
                valid: false,
                error: 'Maximum verification attempts exceeded. Resend OTP.',
            });
            return;
        }
        if (ch.codeHash !== sha256(String(code).trim())) {
            const remaining = Math.max(0, Number(ch.attemptsRemaining || 1) - 1);
            await ref.update({ attemptsRemaining: remaining });
            res.status(401).json({ valid: false, error: `Invalid code. ${remaining} attempt(s) left.` });
            return;
        }
        await ref.update({ verified: true });
        res.json({ valid: true });
    });
    router.post('/auth/2fa/resend', async (req, res) => {
        const { challengeId } = req.body || {};
        if (!challengeId) {
            res.status(400).json({ error: 'Challenge ID is required.' });
            return;
        }
        const ref = db.collection(exports.COLLECTIONS.TWO_FACTOR_CHALLENGES).doc(String(challengeId));
        const snap = await ref.get();
        if (!snap.exists) {
            res.status(404).json({ error: 'Challenge not found.' });
            return;
        }
        const otp = generateSixDigitOtp();
        const email = String(snap.data().email || 'joydepth001@gmail.com');
        await ref.update({
            codeHash: sha256(otp),
            attemptsRemaining: 5,
            expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        });
        const sent = await dispatchOutboundNotification({
            channel: 'Email',
            to: email,
            subject: 'Sri Sai Sakthi Lab — Super Admin 2-Step Verification Code',
            body: `Your 6-digit verification code is ${otp}. Valid for 5 minutes.`,
            eventType: '2fa_otp',
        });
        res.json({ challengeId, sent: sent.dispatched });
    });
    // 4. Security Policy, Device Control & Alerts
    router.get('/security/policy', requireAuth, async (_req, res) => {
        const snap = await db.collection(exports.COLLECTIONS.SECURITY_POLICY).doc('default').get();
        res.json(snap.exists
            ? snap.data()
            : {
                superAdminEmail: 'joydepth001@gmail.com',
                superAdminMobile: '9894829088',
                enforceTwoFactorForSuperAdmin: true,
                enforceDeviceBinding: true,
                maxApprovedDevices: 5,
            });
    });
    router.put('/security/policy', requireRole(['admin']), async (req, res) => {
        const next = {
            ...(req.body || {}),
            enforceTwoFactorForSuperAdmin: true,
            maxApprovedDevices: Math.max(1, Number(req.body?.maxApprovedDevices) || 5),
            updatedAt: new Date().toISOString(),
        };
        await db.collection(exports.COLLECTIONS.SECURITY_POLICY).doc('default').set(next, { merge: true });
        res.json(next);
    });
    router.get('/security/devices', requireAuth, async (_req, res) => {
        const snap = await db.collection(exports.COLLECTIONS.AUTHORIZED_DEVICES).get();
        res.json({ devices: snap.docs.map((d) => d.data()) });
    });
    router.post('/security/devices/approve', requireRole(['admin']), async (req, res) => {
        const { fingerprint, approvedBy, twoFactorChallengeId, twoFactorCode } = req.body || {};
        if (!fingerprint?.deviceId) {
            res.status(400).json({ error: 'Valid device fingerprint is required.' });
            return;
        }
        const policySnap = await db.collection(exports.COLLECTIONS.SECURITY_POLICY).doc('default').get();
        const maxDevices = Math.max(1, Number(policySnap.data()?.maxApprovedDevices) || 5);
        const devicesSnap = await db.collection(exports.COLLECTIONS.AUTHORIZED_DEVICES).get();
        const activeApproved = devicesSnap.docs.filter((d) => d.data().status === 'Approved' && d.id !== fingerprint.deviceId).length;
        if (activeApproved >= maxDevices) {
            if (!twoFactorChallengeId || !twoFactorCode) {
                res.status(403).json({
                    success: false,
                    requiresTwoFactor: true,
                    error: `Device limit (${activeApproved}/${maxDevices}) reached. Complete Email 2FA to authorize additional devices.`,
                });
                return;
            }
            const chSnap = await db
                .collection(exports.COLLECTIONS.TWO_FACTOR_CHALLENGES)
                .doc(String(twoFactorChallengeId))
                .get();
            if (!chSnap.exists ||
                chSnap.data()?.verified ||
                Date.parse(String(chSnap.data()?.expiresAt || '')) < Date.now() ||
                chSnap.data()?.codeHash !== sha256(String(twoFactorCode).trim())) {
                res.status(403).json({ success: false, error: 'Invalid or expired 2FA verification code.' });
                return;
            }
            await chSnap.ref.update({ verified: true });
        }
        const approvedDevice = {
            ...fingerprint,
            id: String(fingerprint.deviceId),
            status: 'Approved',
            approvedBy: String(approvedBy || 'Super Admin'),
            approvedAt: new Date().toISOString(),
            lastSeenAt: new Date().toISOString(),
        };
        await db
            .collection(exports.COLLECTIONS.AUTHORIZED_DEVICES)
            .doc(String(fingerprint.deviceId))
            .set(approvedDevice, { merge: true });
        res.json({ success: true, device: approvedDevice });
    });
    router.post('/security/devices/revoke', requireRole(['admin']), async (req, res) => {
        const { deviceId, revokedBy } = req.body || {};
        if (!deviceId) {
            res.status(400).json({ error: 'deviceId is required.' });
            return;
        }
        await db.collection(exports.COLLECTIONS.AUTHORIZED_DEVICES).doc(String(deviceId)).set({
            status: 'Revoked',
            notes: `Revoked by ${String(revokedBy || 'Super Admin')}`,
            lastSeenAt: new Date().toISOString(),
        }, { merge: true });
        res.json({ success: true });
    });
    router.post('/security/device-alert', async (req, res) => {
        const { channel, to, subject, body, eventType } = req.body || {};
        if (!channel || !to || !body) {
            res.status(400).json({ error: 'channel, to, and body are required.' });
            return;
        }
        const dispatch = await dispatchOutboundNotification({
            channel: channel === 'SMS' ? 'SMS' : 'Email',
            to: String(to),
            subject: String(subject || 'Security Alert'),
            body: String(body),
            eventType: String(eventType || 'security_alert'),
        });
        const docRef = await db.collection(exports.COLLECTIONS.SECURITY_DISPATCH_LOGS).add({
            channel,
            recipient: to,
            subject: subject || 'Security Alert',
            body,
            eventType: eventType || 'security_alert',
            deliveryMode: dispatch.dispatched ? 'Webhook / Edge Function' : 'Offline Simulator',
            status: dispatch.dispatched ? 'Dispatched' : 'Simulated (Offline)',
            provider: dispatch.provider,
            createdAt: new Date().toISOString(),
        });
        res.status(201).json({
            dispatched: dispatch.dispatched,
            provider: dispatch.provider,
            ...(dispatch.error ? { error: dispatch.error } : {}),
            logId: docRef.id,
        });
    });
    router.get('/security/logs', requireRole(['admin']), async (_req, res) => {
        const snap = await db.collection(exports.COLLECTIONS.SECURITY_DISPATCH_LOGS).get();
        res.json({ logs: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    });
    // 5. Patients, Duplicate Check & Aadhaar KYC Endpoint
    router.get('/patients', requireAuth, async (_req, res) => {
        const snap = await db.collection(exports.COLLECTIONS.PATIENTS).get();
        res.json({ patients: snap.docs.map((d) => d.data()) });
    });
    router.post('/patients', requireAuth, async (req, res) => {
        const patient = req.body || {};
        if (!patient.id || !patient.fullName || !patient.mobileNumber) {
            res.status(400).json({ error: 'Patient id, fullName, and mobileNumber are required.' });
            return;
        }
        await db.collection(exports.COLLECTIONS.PATIENTS).doc(String(patient.id)).set(patient, { merge: true });
        res.status(201).json({ patient });
    });
    router.put('/patients/:id', requireAuth, async (req, res) => {
        const id = String(req.params.id);
        await db.collection(exports.COLLECTIONS.PATIENTS).doc(id).set(req.body || {}, { merge: true });
        res.json({ id, ...(req.body || {}) });
    });
    router.post('/kyc/aadhaar-lookup', requireAuth, async (req, res) => {
        const { mobileNumber, aadhaarOrVid, otp } = req.body || {};
        const cleanPhone = String(mobileNumber || '').replace(/\D/g, '');
        if (cleanPhone.length !== 10) {
            res.status(400).json({ error: 'Valid 10-digit mobile number is required.' });
            return;
        }
        const kycUrl = process.env.KYC_PROVIDER_URL;
        const kycKey = process.env.KYC_PROVIDER_API_KEY;
        await db.collection(exports.COLLECTIONS.KYC_AUDIT_LOGS).add({
            mobileNumber: cleanPhone,
            hasAadhaarOrVid: Boolean(aadhaarOrVid),
            hasOtp: Boolean(otp),
            providerConfigured: Boolean(kycUrl && kycKey),
            timestamp: new Date().toISOString(),
        });
        if (kycUrl && kycKey && aadhaarOrVid && otp) {
            try {
                const upstream = await fetchFn(kycUrl, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${kycKey}`,
                    },
                    body: JSON.stringify({ mobileNumber: cleanPhone, aadhaarOrVid, otp }),
                });
                const payload = (await upstream.json());
                if (upstream.ok) {
                    res.json({
                        success: true,
                        source: 'kyc_api',
                        phoneNumber: cleanPhone,
                        requiresOtpConsent: false,
                        providerConfigured: true,
                        ...payload,
                    });
                    return;
                }
            }
            catch {
                // Fall through to verified lab lookup + honest consent notice
            }
        }
        // Verified local Firestore patient check by phone
        const existingSnap = await db
            .collection(exports.COLLECTIONS.PATIENTS)
            .where('mobileNumber', '==', cleanPhone)
            .limit(1)
            .get();
        if (!existingSnap.empty) {
            const p = existingSnap.docs[0].data();
            res.json({
                success: true,
                source: 'verified_lab_record',
                phoneNumber: cleanPhone,
                fullName: p.fullName,
                address: p.address,
                city: p.city,
                pincode: p.pincode,
                gender: p.gender,
                requiresOtpConsent: !(kycUrl && kycKey),
                providerConfigured: Boolean(kycUrl && kycKey),
                message: `Auto-filled from existing verified lab profile (${String(p.patientId || '')}).`,
            });
            return;
        }
        res.status(200).json({
            success: false,
            source: 'consent_required',
            phoneNumber: cleanPhone,
            requiresOtpConsent: true,
            providerConfigured: Boolean(kycUrl && kycKey),
            message: 'UIDAI Aadhaar does not expose Name/Address from mobile number alone without Aadhaar/VID + OTP consent through a licensed KUA/GSP KYC API.',
        });
    });
    // 6. OPD, Tests, Pricing, Orders & Samples
    router.get('/opd', requireAuth, async (_req, res) => {
        const snap = await db.collection(exports.COLLECTIONS.OPD_VISITS).get();
        res.json({ visits: snap.docs.map((d) => d.data()) });
    });
    router.post('/opd', requireAuth, async (req, res) => {
        const visit = req.body || {};
        if (!visit.id) {
            res.status(400).json({ error: 'OPD visit id is required.' });
            return;
        }
        await db.collection(exports.COLLECTIONS.OPD_VISITS).doc(String(visit.id)).set(visit, { merge: true });
        res.status(201).json({ visit });
    });
    router.get('/tests', requireAuth, async (_req, res) => {
        const [testsSnap, pkgsSnap] = await Promise.all([
            db.collection(exports.COLLECTIONS.TEST_DEFINITIONS).get(),
            db.collection(exports.COLLECTIONS.TEST_PACKAGES).get(),
        ]);
        res.json({
            tests: testsSnap.docs.map((d) => d.data()),
            packages: pkgsSnap.docs.map((d) => d.data()),
        });
    });
    router.post('/tests', requireAuth, async (req, res) => {
        const test = req.body || {};
        if (!test.id || !test.name) {
            res.status(400).json({ error: 'Test id and name are required.' });
            return;
        }
        await db
            .collection(exports.COLLECTIONS.TEST_DEFINITIONS)
            .doc(String(test.id))
            .set(test, { merge: true });
        res.status(201).json({ test });
    });
    router.put('/tests/:id', requireAuth, async (req, res) => {
        const id = String(req.params.id);
        await db.collection(exports.COLLECTIONS.TEST_DEFINITIONS).doc(id).set(req.body || {}, { merge: true });
        res.json({ id, ...(req.body || {}) });
    });
    router.post('/tests/clear-presets', requireRole(['admin', 'management', 'billing']), async (_req, res) => {
        const [testsSnap, pkgsSnap] = await Promise.all([
            db.collection(exports.COLLECTIONS.TEST_DEFINITIONS).get(),
            db.collection(exports.COLLECTIONS.TEST_PACKAGES).get(),
        ]);
        const batch = db.batch();
        testsSnap.docs.forEach((d) => batch.update(d.ref, { standardPrice: 0 }));
        pkgsSnap.docs.forEach((d) => batch.update(d.ref, { price: 0 }));
        await batch.commit();
        res.json({ cleared: true });
    });
    router.get('/orders', requireAuth, async (_req, res) => {
        const snap = await db.collection(exports.COLLECTIONS.LAB_ORDERS).get();
        res.json({ orders: snap.docs.map((d) => d.data()) });
    });
    router.post('/orders', requireAuth, async (req, res) => {
        const { order, samples } = req.body || {};
        if (!order?.id) {
            res.status(400).json({ error: 'Order payload with id is required.' });
            return;
        }
        const batch = db.batch();
        batch.set(db.collection(exports.COLLECTIONS.LAB_ORDERS).doc(String(order.id)), order, { merge: true });
        if (Array.isArray(samples)) {
            for (const s of samples) {
                if (s?.id) {
                    batch.set(db.collection(exports.COLLECTIONS.BLOOD_SAMPLES).doc(String(s.id)), s, { merge: true });
                }
            }
        }
        await batch.commit();
        res.status(201).json({ order });
    });
    router.patch('/orders/:id/status', requireAuth, async (req, res) => {
        const id = String(req.params.id);
        await db.collection(exports.COLLECTIONS.LAB_ORDERS).doc(id).set(req.body || {}, { merge: true });
        res.json({ id, ...(req.body || {}) });
    });
    router.get('/samples', requireAuth, async (_req, res) => {
        const snap = await db.collection(exports.COLLECTIONS.BLOOD_SAMPLES).get();
        res.json({ samples: snap.docs.map((d) => d.data()) });
    });
    router.patch('/samples/:id/status', requireAuth, async (req, res) => {
        const id = String(req.params.id);
        await db.collection(exports.COLLECTIONS.BLOOD_SAMPLES).doc(id).set(req.body || {}, { merge: true });
        res.json({ sample: { id, ...(req.body || {}) } });
    });
    router.get('/outside-labs', requireAuth, async (_req, res) => {
        const snap = await db.collection(exports.COLLECTIONS.OUTSIDE_LABS).get();
        res.json({ labs: snap.docs.map((d) => d.data()) });
    });
    router.post('/dispatches', requireAuth, async (req, res) => {
        const dispatch = req.body || {};
        if (!dispatch.id) {
            res.status(400).json({ error: 'Dispatch id is required.' });
            return;
        }
        await db
            .collection(exports.COLLECTIONS.OUTSIDE_DISPATCHES)
            .doc(String(dispatch.id))
            .set(dispatch, { merge: true });
        res.status(201).json({ dispatch });
    });
    // 7. Results, Diagnostic Reports & Bill # Instant Lookup
    router.get('/results', requireAuth, async (_req, res) => {
        const snap = await db.collection(exports.COLLECTIONS.TEST_RESULTS).get();
        res.json({ results: snap.docs.map((d) => d.data()) });
    });
    router.post('/results', requireAuth, async (req, res) => {
        const result = req.body || {};
        if (!result.id) {
            res.status(400).json({ error: 'Result id is required.' });
            return;
        }
        await db
            .collection(exports.COLLECTIONS.TEST_RESULTS)
            .doc(String(result.id))
            .set(result, { merge: true });
        res.status(201).json({ result });
    });
    router.get('/reports', requireAuth, async (_req, res) => {
        const snap = await db.collection(exports.COLLECTIONS.LAB_REPORTS).get();
        res.json({ reports: snap.docs.map((d) => d.data()) });
    });
    router.post('/reports/release', requireRole(['admin', 'management', 'approver']), async (req, res) => {
        const report = req.body || {};
        if (!report.id || !report.reportNumber) {
            res.status(400).json({ error: 'Report id and reportNumber are required.' });
            return;
        }
        await db
            .collection(exports.COLLECTIONS.LAB_REPORTS)
            .doc(String(report.id))
            .set(report, { merge: true });
        res.status(201).json({ report });
    });
    router.get('/reports/by-bill/:billQuery', requireAuth, async (req, res) => {
        const billQuery = String(req.params.billQuery || '');
        const [invSnap, repSnap, ordSnap] = await Promise.all([
            db.collection(exports.COLLECTIONS.INVOICES).get(),
            db.collection(exports.COLLECTIONS.LAB_REPORTS).get(),
            db.collection(exports.COLLECTIONS.LAB_ORDERS).get(),
        ]);
        const invoices = invSnap.docs.map((d) => d.data());
        const reports = repSnap.docs.map((d) => d.data());
        const orders = ordSnap.docs.map((d) => d.data());
        const matchedInvoices = invoices.filter((inv) => matchBillNumber(String(inv.invoiceNumber || ''), billQuery));
        const matches = matchedInvoices.map((invoice) => ({
            invoice,
            order: orders.find((o) => o.id === invoice.orderId || o.orderNumber === invoice.orderNumber),
            report: reports.find((r) => r.orderId === invoice.orderId || r.orderNumber === invoice.orderNumber),
        }));
        res.json({ matches });
    });
    // 8. Billing, Invoices, Summary Analytics, WhatsApp & Settings
    router.get('/invoices', requireAuth, async (_req, res) => {
        const snap = await db.collection(exports.COLLECTIONS.INVOICES).get();
        res.json({ invoices: snap.docs.map((d) => d.data()) });
    });
    router.post('/invoices', requireAuth, async (req, res) => {
        const invoice = req.body || {};
        if (!invoice.id || !invoice.invoiceNumber) {
            res.status(400).json({ error: 'Invoice id and invoiceNumber are required.' });
            return;
        }
        await db
            .collection(exports.COLLECTIONS.INVOICES)
            .doc(String(invoice.id))
            .set(invoice, { merge: true });
        res.status(201).json({ invoice });
    });
    router.post('/invoices/:id/payments', requireAuth, async (req, res) => {
        const id = String(req.params.id);
        await db.collection(exports.COLLECTIONS.INVOICES).doc(id).set(req.body || {}, { merge: true });
        res.json({ invoice: { id, ...(req.body || {}) } });
    });
    router.post('/invoices/:id/refund', requireRole(['admin', 'management', 'invoice', 'accounts']), async (req, res) => {
        const id = String(req.params.id);
        await db.collection(exports.COLLECTIONS.INVOICES).doc(id).set(req.body || {}, { merge: true });
        res.json({ invoice: { id, ...(req.body || {}) } });
    });
    router.get('/analytics/summary', requireAuth, async (req, res) => {
        const period = String(req.query.period || 'daily');
        const dateParam = String(req.query.date || new Date().toISOString().slice(0, 10));
        const startDateParam = req.query.startDate ? String(req.query.startDate).slice(0, 10) : '';
        const endDateParam = req.query.endDate ? String(req.query.endDate).slice(0, 10) : '';
        const invSnap = await db.collection(exports.COLLECTIONS.INVOICES).get();
        const invoices = invSnap.docs.map((d) => d.data());
        const targetDay = dateParam.slice(0, 10);
        const targetMs = Date.parse(`${targetDay}T00:00:00Z`);
        const filtered = invoices.filter((inv) => {
            const createdDay = String(inv.createdAt || '').slice(0, 10);
            if (!createdDay)
                return false;
            if (startDateParam && endDateParam) {
                return createdDay >= startDateParam && createdDay <= endDateParam;
            }
            if (period === 'monthly')
                return createdDay.slice(0, 7) === targetDay.slice(0, 7);
            if (period === 'daily')
                return createdDay === targetDay;
            const dayMs = Date.parse(`${createdDay}T00:00:00Z`);
            if (Number.isNaN(targetMs) || Number.isNaN(dayMs))
                return false;
            const diffDays = Math.floor((targetMs - dayMs) / 86400000);
            return diffDays >= 0 && diffDays < 7;
        });
        const netBilled = filtered
            .filter((i) => i.status !== 'Cancelled')
            .reduce((sum, i) => sum + Number(i.totalAmount || 0), 0);
        const totalCollected = filtered.reduce((sum, i) => sum + Number(i.paidAmount || 0), 0);
        res.json({
            period,
            date: dateParam,
            invoiceCount: filtered.length,
            netBilled,
            totalCollected,
            invoices: filtered,
        });
    });
    router.post('/whatsapp/send', requireAuth, async (req, res) => {
        const message = req.body || {};
        const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
        const token = process.env.WHATSAPP_ACCESS_TOKEN;
        if (phoneId && token && message.recipientPhone) {
            const to = normalizePhone(String(message.recipientPhone)).replace(/^\+/, '');
            await fetchFn(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    messaging_product: 'whatsapp',
                    to,
                    type: 'text',
                    text: { body: String(message.messageBody || '') },
                }),
            });
        }
        if (message.id) {
            await db
                .collection(exports.COLLECTIONS.WHATSAPP_LOGS)
                .doc(String(message.id))
                .set(message, { merge: true });
        }
        res.json({ sent: true });
    });
    router.get('/settings/profile', requireAuth, async (_req, res) => {
        const snap = await db.collection(exports.COLLECTIONS.LABORATORY_PROFILE).doc('primary').get();
        res.json({ profile: snap.exists ? snap.data() : null });
    });
    router.put('/settings/profile', requireRole(['admin']), async (req, res) => {
        const profile = req.body || {};
        await db
            .collection(exports.COLLECTIONS.LABORATORY_PROFILE)
            .doc('primary')
            .set(profile, { merge: true });
        res.json({ profile });
    });
    app.use('/api', rawRouter);
    app.use('/', rawRouter);
    app.use((err, _req, res, _next) => {
        const message = err instanceof Error ? err.message : 'Internal server error.';
        res.status(500).json({ error: message });
    });
    return app;
}
let defaultApiApp = null;
exports.api = (0, https_1.onRequest)({ cors: true, maxInstances: 10 }, (req, res) => {
    defaultApiApp ??= createApiApp();
    defaultApiApp(req, res);
});
//# sourceMappingURL=index.js.map