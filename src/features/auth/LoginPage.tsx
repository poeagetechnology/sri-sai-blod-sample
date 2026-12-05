import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Check,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FileCheck2,
  FlaskConical,
  HelpCircle,
  KeyRound,
  Laptop,
  Lock,
  LogIn,
  Mail,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Timer,
  UserPlus,
  User,
  Phone,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useLaboratory } from '@/context/LaboratoryContext'
import { ACCESS_CATEGORY_OPTIONS } from '@/lib/rbac'
import { authService } from '@/services/authService'
import { securityService } from '@/services/securityService'
import { firebaseBackendService } from '@/services/firebaseBackendService'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { AccountRegistrationInput, UserRole } from '@/types'

interface FieldErrors {
  identifier?: string
  password?: string
}

interface PendingTwoFactorState {
  challengeId: string
  email: string
  deviceBlocked?: boolean
  limitReached?: boolean
  pendingRegistration?: Omit<AccountRegistrationInput, 'twoFactorChallengeId' | 'twoFactorCode'>
}

const CURRENT_YEAR = new Date().getFullYear()

export const LoginPage: React.FC = () => {
  const { login, registerAccount, verifyTwoFactor, resendTwoFactor } = useAuth()
  const { profile } = useLaboratory()
  const navigate = useNavigate()
  const location = useLocation()

  const identifierRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const otpRef = useRef<HTMLInputElement>(null)

  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin')
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
  const [capsLockOn, setCapsLockOn] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [authError, setAuthError] = useState<string | null>(null)
  const [signupSuccess, setSignupSuccess] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Self-Service Account Creation State
  const [regName, setRegName] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [regPhone, setRegPhone] = useState('')
  const [regRole, setRegRole] = useState<UserRole>('employee')
  const [regTitle, setRegTitle] = useState('')
  const [regPassword, setRegPassword] = useState('')
  const [regConfirmPassword, setRegConfirmPassword] = useState('')
  const [lockedUntil, setLockedUntil] = useState<number | null>(() => {
    const rateState = authService.getRateLimitState()
    return rateState.lockedUntil
  })
  const [nowMs, setNowMs] = useState<number>(() => Date.now())
  const [recoveryModalOpen, setRecoveryModalOpen] = useState(false)
  const [copiedSupportEmail, setCopiedSupportEmail] = useState(false)

  // Super Admin Compulsory 2FA & Device Lock State
  const [twoFactorState, setTwoFactorState] = useState<PendingTwoFactorState | null>(null)
  const [otpCode, setOtpCode] = useState('')
  const [otpNotice, setOtpNotice] = useState<string | null>(null)
  const [otpDeliveryError, setOtpDeliveryError] = useState<string | null>(null)
  const [deviceBlockedAlert, setDeviceBlockedAlert] = useState(false)
  const [simulatorDrawerOpen, setSimulatorDrawerOpen] = useState(false)

  const currentDevice = useMemo(() => securityService.getCurrentDeviceFingerprint(), [])
  const firebaseStatus = useMemo(() => firebaseBackendService.getStatus(), [])
  const isOfflineSimulator =
    !securityService.isLiveDeliveryConfigured('Email') ||
    !securityService.isLiveDeliveryConfigured('SMS')
  const dispatchLogs = simulatorDrawerOpen ? securityService.getDispatchLogs().slice(0, 10) : []

  const isLockedOut = Boolean(lockedUntil && lockedUntil > nowMs)
  const lockoutSecondsRemaining = isLockedOut
    ? Math.max(1, Math.ceil((lockedUntil! - nowMs) / 1000))
    : 0

  useEffect(() => {
    if (!lockedUntil) return
    const timer = window.setInterval(() => {
      const current = Date.now()
      setNowMs(current)
      if (current >= lockedUntil) {
        setLockedUntil(null)
        setAuthError(null)
        authService.resetRateLimit()
      }
    }, 500)
    return () => window.clearInterval(timer)
  }, [lockedUntil])

  useEffect(() => {
    const handleDispatchStatus = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          channel?: 'Email' | 'SMS'
          dispatched?: boolean
          provider?: string
          error?: string
        }>
      ).detail
      if (!detail || detail.channel !== 'Email' || !twoFactorState) return
      const masked = securityService.maskEmail(twoFactorState.email || 'joydepth001@gmail.com')
      if (detail.dispatched) {
        setOtpDeliveryError(null)
        setOtpNotice(`A 6-digit verification code was delivered to ${masked}.`)
      } else {
        setOtpDeliveryError(
          detail.error ||
            `Live email delivery to ${masked} failed or is not configured in .env yet (GMAIL_USER + GMAIL_APP_PASSWORD or RESEND_API_KEY).`
        )
      }
    }
    window.addEventListener('sss_lab_security_dispatch_status', handleDispatchStatus)
    return () =>
      window.removeEventListener('sss_lab_security_dispatch_status', handleDispatchStatus)
  }, [twoFactorState])

  const copy = {
    portalTag: 'Clinical Diagnostic Portal',
    hoursBadge: '24/7 Diagnostic Centre',
    authorizedBadge: 'Authorized Staff Access',
    signInTitle: 'Sign in to Portal',
    signInSubtitle: 'Enter your assigned laboratory email or staff ID and password.',
    identifierLabel: 'Staff Email or Staff ID',
    passwordLabel: 'Password',
    forgotPassword: 'Forgot password?',
    keepSignedIn: 'Keep me signed in on this workstation',
    sharedTerminalHint: 'Uncheck on shared front-desk terminals',
    signInButton: 'Sign In',
    signingIn: 'Verifying credentials...',
    heroHeading: 'Precision Diagnostics, Unified Laboratory Operations',
    heroBody:
      'Secure clinical workspace for patient registration, barcoded specimen chain-of-custody, result verification, QR-authenticated reporting, and POS billing.',
  }

  const validateForm = (): FieldErrors => {
    const errors: FieldErrors = {}
    const trimmedId = identifier.trim()

    if (!trimmedId) {
      errors.identifier = 'Staff email or ID is required.'
    } else if (trimmedId.includes('@') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedId)) {
      errors.identifier = 'Enter a valid staff email address.'
    } else if (trimmedId.length < 3) {
      errors.identifier = 'Enter a valid staff email or staff ID.'
    }

    if (!password || password.trim() === '') {
      errors.password = 'Password is required.'
    }

    return errors
  }

  const handlePasswordKeyState = (e: React.KeyboardEvent<HTMLInputElement>) => {
    setCapsLockOn(e.getModifierState('CapsLock'))
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return

    const currentMs = Date.now()
    setNowMs(currentMs)
    if (lockedUntil && lockedUntil > currentMs) {
      return
    }

    setAuthError(null)
    setDeviceBlockedAlert(false)
    const validationErrors = validateForm()
    setFieldErrors(validationErrors)

    if (validationErrors.identifier) {
      identifierRef.current?.focus()
      return
    }
    if (validationErrors.password) {
      passwordRef.current?.focus()
      return
    }

    setIsSubmitting(true)

    window.setTimeout(() => {
      const result = login(identifier.trim(), password, rememberMe)

      if (result.success) {
        const fromState = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from
        const target =
          fromState?.pathname && fromState.pathname !== '/login'
            ? `${fromState.pathname}${fromState.search ?? ''}`
            : '/'
        navigate(target, { replace: true })
        return
      }

      setIsSubmitting(false)
      setNowMs(Date.now())

      if (result.requiresTwoFactor && result.twoFactorChallengeId) {
        const targetEmail = result.twoFactorEmail || 'joydepth001@gmail.com'
        setTwoFactorState({
          challengeId: result.twoFactorChallengeId,
          email: targetEmail,
          deviceBlocked: result.deviceBlocked,
          limitReached: result.limitReached,
        })
        setOtpCode('')
        setOtpDeliveryError(null)
        setOtpNotice(
          result.deviceBlocked
            ? 'Unrecognized device/OS detected — an SMS alert was sent to Super Admin mobile.'
            : securityService.isLiveDeliveryConfigured('Email')
            ? `Sending a 6-digit verification code to ${securityService.maskEmail(targetEmail)}...`
            : `A 6-digit verification code was queued in the offline security log for ${securityService.maskEmail(targetEmail)}.`
        )
        setAuthError(null)
        setPassword('')
        window.setTimeout(() => otpRef.current?.focus(), 50)
        return
      }

      if (result.deviceBlocked) {
        setDeviceBlockedAlert(true)
      }
      if (result.lockedUntil) {
        setLockedUntil(result.lockedUntil)
      }
      setAuthError(result.error || 'Authentication failed. Please verify your credentials.')
      setPassword('')
      passwordRef.current?.focus()
    }, 180)
  }

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return

    setAuthError(null)
    setSignupSuccess(null)
    setDeviceBlockedAlert(false)

    if (regPassword !== regConfirmPassword) {
      setAuthError('Password and Confirm Password do not match.')
      return
    }

    const payload: Omit<AccountRegistrationInput, 'twoFactorChallengeId' | 'twoFactorCode'> = {
      fullName: regName.trim(),
      email: regEmail.trim(),
      phone: regPhone.trim(),
      role: regRole,
      title: regTitle.trim() || undefined,
      password: regPassword,
    }

    const result = registerAccount(payload)
    if (result.success) {
      navigate('/', { replace: true })
      return
    }

    if (result.requiresTwoFactor && result.twoFactorChallengeId) {
      const targetEmail = result.twoFactorEmail || 'joydepth001@gmail.com'
      setTwoFactorState({
        challengeId: result.twoFactorChallengeId,
        email: targetEmail,
        pendingRegistration: payload,
      })
      setOtpCode('')
      setOtpDeliveryError(null)
      setOtpNotice(
        `Dispatching a 6-digit Super Admin verification code to ${securityService.maskEmail(targetEmail)} to authorize this account...`
      )
      window.setTimeout(() => otpRef.current?.focus(), 50)
      return
    }

    if (result.user) {
      setDeviceBlockedAlert(true)
      setSignupSuccess(`Account created for ${result.user.email}.`)
    }
    setAuthError(result.error || 'Unable to create account.')
  }

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault()
    if (!twoFactorState || isSubmitting) return

    setAuthError(null)
    setIsSubmitting(true)

    window.setTimeout(() => {
      const result = twoFactorState.pendingRegistration
        ? registerAccount({
            ...twoFactorState.pendingRegistration,
            twoFactorChallengeId: twoFactorState.challengeId,
            twoFactorCode: otpCode,
          })
        : verifyTwoFactor(twoFactorState.challengeId, otpCode)

      if (result.success) {
        const fromState = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from
        const target =
          fromState?.pathname && fromState.pathname !== '/login'
            ? `${fromState.pathname}${fromState.search ?? ''}`
            : '/'
        navigate(target, { replace: true })
        return
      }

      setIsSubmitting(false)
      setAuthError(result.error || 'Invalid verification code.')
      otpRef.current?.focus()
    }, 150)
  }

  const handleResendOtp = () => {
    if (!twoFactorState) return
    const nextChallenge = resendTwoFactor(twoFactorState.challengeId)
    if (nextChallenge) {
      setTwoFactorState((prev) =>
        prev ? { ...prev, challengeId: nextChallenge.challengeId } : null
      )
      setOtpCode('')
      setAuthError(null)
      setOtpDeliveryError(null)
      setOtpNotice(
        securityService.isLiveDeliveryConfigured('Email')
          ? `Sending a fresh 6-digit verification code to ${securityService.maskEmail(nextChallenge.email)}...`
          : `A fresh 6-digit verification code was queued for ${securityService.maskEmail(nextChallenge.email)}.`
      )
    } else {
      setAuthError('Verification session expired. Please sign in again.')
    }
  }

  const handleCopySupportEmail = () => {
    if (!navigator.clipboard) return
    navigator.clipboard.writeText(profile.email)
    setCopiedSupportEmail(true)
    window.setTimeout(() => setCopiedSupportEmail(false), 2000)
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between relative overflow-hidden font-sans selection:bg-teal-500 selection:text-white">
      {/* Subtle clinical grid & radial ambiance */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(20,184,166,0.12),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(15,118,110,0.10),_transparent_50%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      {/* Top Header Bar */}
      <header className="relative z-10 w-full border-b border-slate-800/80 bg-slate-900/70 backdrop-blur-md px-4 sm:px-8 py-3.5">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center text-white shadow-md shadow-teal-950/50 shrink-0">
              <FlaskConical className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold tracking-tight text-white truncate">
                  {profile.name}
                </span>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full bg-teal-500/10 text-teal-300 border border-teal-500/20 text-[10px] font-semibold">
                  {copy.portalTag}
                </span>
              </div>
              <p className="text-xs text-teal-400/90 font-medium truncate">
                {profile.tagline}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-800/80 border border-slate-700/80 text-[11px] text-slate-300 font-mono">
              <Laptop className="w-3.5 h-3.5 text-teal-400" />
              <span>{currentDevice.osName} • {currentDevice.deviceId}</span>
            </div>
            <div className="hidden md:flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-800/80 border border-slate-700/80 text-[11px] text-slate-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>{copy.hoursBadge}</span>
            </div>
            {firebaseStatus.configured && (
              <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-950/70 border border-emerald-500/30 text-[11px] text-emerald-300 font-medium">
                <span>Firebase Sync Active</span>
              </div>
            )}
            {isOfflineSimulator && (
              <button
                type="button"
                onClick={() => {
                  setSimulatorDrawerOpen(true)
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 hover:bg-slate-800 text-[11px] font-medium text-teal-300 transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5 text-teal-400" />
                <span>Offline Security Outbox</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-8 sm:py-12 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Clinical Portal Overview Panel */}
          <section className="lg:col-span-6 order-2 lg:order-1 space-y-6">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/10 border border-teal-500/25 text-teal-300 text-xs font-medium">
                <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
                <span>{profile.licenseNumber} • NABL Clinical Standards</span>
              </div>

              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
                {copy.heroHeading}
              </h2>

              <p className="text-sm text-slate-400 leading-relaxed max-w-xl">
                {copy.heroBody}
              </p>
            </div>

            {/* Operational Trust Pillars */}
            <div className="grid grid-cols-1 gap-3">
              <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
                <div className="w-8 h-8 rounded-lg bg-teal-500/10 border border-teal-500/20 flex items-center justify-center text-teal-400 shrink-0 mt-0.5">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-white">Role-Enforced Clinical Access</h3>
                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                    Segregated role permissions across Super Admin, Management, Employee, Billing, and Invoice accounts.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
                  <FileCheck2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-white">Specimen Chain-of-Custody & Audit Trail</h3>
                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                    Barcoded accession tracking, reference-range flagging, QR-verified PDF reports, and immutable staff action logs.
                  </p>
                </div>
              </div>
            </div>

            {/* Centres & Lab Support Card */}
            <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-slate-200 font-semibold">
                  <Building2 className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                  <span>Appakudal Head Office & V. Muniyappanpalayam Branch</span>
                </div>
                <p className="text-slate-400 text-[11px]">
                  {profile.addressLine1}, {profile.addressLine2} - {profile.pincode}
                </p>
              </div>
              <div className="flex flex-col sm:items-end gap-1 shrink-0 text-[11px]">
                <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>+91 {profile.phoneNumbers.join(' / +91 ')}</span>
                </span>
                <span className="flex items-center gap-1.5 text-slate-400">
                  <Clock className="w-3 h-3" />
                  <span>{profile.operatingHours}</span>
                </span>
              </div>
            </div>
          </section>

          {/* Sign-In Card */}
          <section className="lg:col-span-6 order-1 lg:order-2 flex justify-center lg:justify-end">
            <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 shadow-2xl shadow-black/50 backdrop-blur-md p-6 sm:p-8">
              <div className="space-y-2 mb-6">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-500/10 border border-teal-500/25 text-teal-300 text-[11px] font-semibold">
                  {twoFactorState ? (
                    <KeyRound className="w-3.5 h-3.5 text-teal-400" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
                  )}
                  <span>
                    {twoFactorState ? 'Compulsory 2-Step Verification' : copy.authorizedBadge}
                  </span>
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-white">
                  {twoFactorState
                    ? 'Verify Your Email Code'
                    : authMode === 'signup'
                    ? 'Create Staff Account'
                    : copy.signInTitle}
                </h1>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {twoFactorState
                    ? `Enter the 6-digit verification code sent to ${twoFactorState.email} to complete Super Admin verification.`
                    : authMode === 'signup'
                    ? 'Register your account and select your authorized access category (Super Admin, Management, Employee, Billing, or Invoice).'
                    : copy.signInSubtitle}
                </p>
              </div>

              {!twoFactorState && (
                <div
                  role="tablist"
                  aria-label="Authentication mode"
                  className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 mb-5 text-xs"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMode === 'signin'}
                    onClick={() => {
                      setAuthMode('signin')
                      setAuthError(null)
                      setSignupSuccess(null)
                    }}
                    className={`py-2 px-3 rounded-lg font-semibold transition-all inline-flex items-center justify-center gap-1.5 ${
                      authMode === 'signin'
                        ? 'bg-teal-700 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Sign In</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMode === 'signup'}
                    onClick={() => {
                      setAuthMode('signup')
                      setAuthError(null)
                      setSignupSuccess(null)
                      setFieldErrors({})
                    }}
                    className={`py-2 px-3 rounded-lg font-semibold transition-all inline-flex items-center justify-center gap-1.5 ${
                      authMode === 'signup'
                        ? 'bg-teal-700 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Create Account</span>
                  </button>
                </div>
              )}

              {signupSuccess && (
                <div className="mb-4 p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs">
                  {signupSuccess}
                </div>
              )}

              {/* Lockout, Device Block, or Auth Failure Alert */}
              {(isLockedOut || authError) && (
                <div
                  role="alert"
                  aria-live="polite"
                  className={`mb-5 p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                    isLockedOut
                      ? 'bg-amber-950/60 border-amber-500/40 text-amber-200'
                      : 'bg-rose-950/70 border-rose-500/45 text-rose-200'
                  }`}
                >
                  {isLockedOut ? (
                    <Timer className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  ) : deviceBlockedAlert ? (
                    <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className={`font-semibold ${isLockedOut ? 'text-amber-300' : 'text-rose-300'}`}>
                      {isLockedOut
                        ? 'Sign-In Temporarily Paused'
                        : deviceBlockedAlert
                        ? 'Unauthorized Device / OS Blocked'
                        : 'Unable to Sign In'}
                    </p>
                    <p className="text-[11px] mt-0.5 leading-snug opacity-90">
                      {isLockedOut
                        ? `Too many unsuccessful attempts. Please wait ${lockoutSecondsRemaining}s before trying again.`
                        : authError}
                    </p>
                  </div>
                </div>
              )}

              {twoFactorState ? (
                <form onSubmit={handleVerifyOtp} noValidate className="space-y-4">
                  {(otpNotice || otpDeliveryError) && (
                    <div
                      className={`p-3 rounded-xl border text-[11px] leading-relaxed ${
                        twoFactorState.deviceBlocked || otpDeliveryError
                          ? 'bg-amber-950/50 border-amber-500/40 text-amber-200'
                          : 'bg-teal-950/50 border-teal-500/35 text-teal-200'
                      }`}
                    >
                      <p className="font-semibold">
                        {twoFactorState.deviceBlocked
                          ? 'Unrecognized Device / OS Alert Dispatched'
                          : otpDeliveryError
                          ? 'Email Delivery Requires Gateway Configuration'
                          : 'Email Verification Code Status'}
                      </p>
                      <p className="mt-0.5 opacity-90">{otpDeliveryError || otpNotice}</p>
                      {otpDeliveryError && (
                        <p className="mt-1 text-[10px] text-amber-300/90">
                          Set GMAIL_USER=joydepth001@gmail.com and GMAIL_APP_PASSWORD (or RESEND_API_KEY) in .env to deliver live emails; on localhost dev, inspect the Vite terminal log.
                        </p>
                      )}
                      {twoFactorState.limitReached && (
                        <p className="mt-1 font-semibold text-amber-300">
                          Approved device limit reached — verifying this 2FA code will authorize this workstation.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label
                      htmlFor="two-factor-code"
                      className="text-xs font-semibold text-slate-200 block"
                    >
                      Email Verification Code (6 Digits) <span className="text-rose-400">*</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <input
                        ref={otpRef}
                        id="two-factor-code"
                        name="otp"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        autoFocus
                        value={otpCode}
                        disabled={isSubmitting}
                        onChange={(e) => {
                          setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                          if (authError) setAuthError(null)
                        }}
                        placeholder="000000"
                        className="w-full rounded-xl border border-slate-700/90 bg-slate-950/90 pl-10 pr-3.5 py-2.5 text-sm font-mono tracking-[0.25em] text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    variant="teal"
                    size="lg"
                    disabled={isSubmitting || otpCode.length !== 6}
                    className="w-full py-2.5 text-sm font-semibold rounded-xl bg-teal-600 hover:bg-teal-500 text-white shadow-lg shadow-teal-950/50"
                  >
                    {isSubmitting ? 'Verifying Code...' : 'Verify & Sign In'}
                  </Button>

                  <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                    <button
                      type="button"
                      onClick={handleResendOtp}
                      className="inline-flex items-center gap-1 text-teal-400 hover:text-teal-300 font-medium"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Resend Code</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setTwoFactorState(null)
                        setOtpCode('')
                        setOtpNotice(null)
                        setAuthError(null)
                      }}
                      className="text-slate-400 hover:text-slate-200 font-medium"
                    >
                      Back to Sign In
                    </button>
                  </div>
                </form>
              ) : authMode === 'signup' ? (
              <form onSubmit={handleRegisterSubmit} noValidate className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="signup-name" className="text-xs font-semibold text-slate-200 block">
                      Full Name <span className="text-rose-400">*</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                        <User className="w-3.5 h-3.5" />
                      </div>
                      <input
                        id="signup-name"
                        type="text"
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="e.g. Karthik R."
                        required
                        className="w-full rounded-xl border border-slate-700/90 bg-slate-950/90 pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="signup-phone" className="text-xs font-semibold text-slate-200 block">
                      Mobile Number <span className="text-rose-400">*</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                        <Phone className="w-3.5 h-3.5" />
                      </div>
                      <input
                        id="signup-phone"
                        type="text"
                        inputMode="numeric"
                        maxLength={10}
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        placeholder="10-digit mobile"
                        required
                        className="w-full rounded-xl border border-slate-700/90 bg-slate-950/90 pl-9 pr-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="signup-email" className="text-xs font-semibold text-slate-200 block">
                    Work Email Address <span className="text-rose-400">*</span>
                  </label>
                  <input
                    id="signup-email"
                    type="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="name@srisaisakthilab.com"
                    required
                    className="w-full rounded-xl border border-slate-700/90 bg-slate-950/90 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="signup-role" className="text-xs font-semibold text-slate-200 block">
                      Access Category <span className="text-rose-400">*</span>
                    </label>
                    <select
                      id="signup-role"
                      value={regRole}
                      onChange={(e) => setRegRole(e.target.value as UserRole)}
                      className="w-full rounded-xl border border-slate-700/90 bg-slate-950/90 px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-teal-500/50"
                    >
                      {ACCESS_CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.role} value={opt.role}>
                          {opt.category}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="signup-title" className="text-xs font-semibold text-slate-200 block">
                      Designation (Optional)
                    </label>
                    <input
                      id="signup-title"
                      type="text"
                      value={regTitle}
                      onChange={(e) => setRegTitle(e.target.value)}
                      placeholder={
                        ACCESS_CATEGORY_OPTIONS.find((o) => o.role === regRole)?.defaultTitle || ''
                      }
                      className="w-full rounded-xl border border-slate-700/90 bg-slate-950/90 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-slate-400 bg-slate-950/70 border border-slate-800 rounded-lg px-2.5 py-2">
                  {ACCESS_CATEGORY_OPTIONS.find((o) => o.role === regRole)?.description}
                  {regRole === 'admin' && ' (Requires Super Admin Email 2FA)'}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="signup-password" className="text-xs font-semibold text-slate-200 block">
                      Create Password <span className="text-rose-400">*</span>
                    </label>
                    <input
                      id="signup-password"
                      type="password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      required
                      className="w-full rounded-xl border border-slate-700/90 bg-slate-950/90 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="signup-confirm-password" className="text-xs font-semibold text-slate-200 block">
                      Confirm Password <span className="text-rose-400">*</span>
                    </label>
                    <input
                      id="signup-confirm-password"
                      type="password"
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      required
                      className="w-full rounded-xl border border-slate-700/90 bg-slate-950/90 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="teal"
                  size="lg"
                  disabled={isSubmitting}
                  className="w-full py-2.5 text-sm font-semibold rounded-xl bg-teal-600 hover:bg-teal-500 text-white shadow-lg shadow-teal-950/50"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Create Account</span>
                </Button>
              </form>
              ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {/* Identifier Input */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="staff-identifier"
                    className="text-xs font-semibold text-slate-200 block"
                  >
                    {copy.identifierLabel} <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      ref={identifierRef}
                      id="staff-identifier"
                      name="username"
                      type="text"
                      inputMode="email"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      autoFocus
                      value={identifier}
                      disabled={isSubmitting}
                      aria-invalid={Boolean(fieldErrors.identifier)}
                      aria-describedby={fieldErrors.identifier ? 'staff-identifier-error' : undefined}
                      onChange={(e) => {
                        setIdentifier(e.target.value)
                        if (fieldErrors.identifier) {
                          setFieldErrors((prev) => ({ ...prev, identifier: undefined }))
                        }
                        if (authError) setAuthError(null)
                      }}
                      placeholder="name@srisaisakthilab.com"
                      className={`w-full rounded-xl border bg-slate-950/90 pl-10 pr-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 transition-all disabled:opacity-60 ${
                        fieldErrors.identifier
                          ? 'border-rose-500/70 focus:ring-rose-500/50 focus:border-rose-500'
                          : 'border-slate-700/90 focus:ring-teal-500/50 focus:border-teal-500'
                      }`}
                    />
                  </div>
                  {fieldErrors.identifier && (
                    <p id="staff-identifier-error" className="text-[11px] text-rose-400 font-medium">
                      {fieldErrors.identifier}
                    </p>
                  )}
                </div>

                {/* Password Input */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="staff-password"
                      className="text-xs font-semibold text-slate-200 block"
                    >
                      {copy.passwordLabel} <span className="text-rose-400">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setRecoveryModalOpen(true)}
                      className="text-[11px] font-medium text-teal-400 hover:text-teal-300 hover:underline underline-offset-2 transition-colors"
                    >
                      {copy.forgotPassword}
                    </button>
                  </div>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      ref={passwordRef}
                      id="staff-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      disabled={isSubmitting}
                      aria-invalid={Boolean(fieldErrors.password)}
                      aria-describedby={fieldErrors.password ? 'staff-password-error' : undefined}
                      onKeyDown={handlePasswordKeyState}
                      onKeyUp={handlePasswordKeyState}
                      onBlur={() => setCapsLockOn(false)}
                      onChange={(e) => {
                        setPassword(e.target.value)
                        if (fieldErrors.password) {
                          setFieldErrors((prev) => ({ ...prev, password: undefined }))
                        }
                        if (authError) setAuthError(null)
                      }}
                      placeholder="Enter your password"
                      className={`w-full rounded-xl border bg-slate-950/90 pl-10 pr-11 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 transition-all disabled:opacity-60 ${
                        fieldErrors.password
                          ? 'border-rose-500/70 focus:ring-rose-500/50 focus:border-rose-500'
                          : 'border-slate-700/90 focus:ring-teal-500/50 focus:border-teal-500'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-200 transition-colors"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {capsLockOn && (
                    <p className="text-[11px] text-amber-400 flex items-center gap-1.5 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Caps Lock is active</span>
                    </p>
                  )}

                  {fieldErrors.password && (
                    <p id="staff-password-error" className="text-[11px] text-rose-400 font-medium">
                      {fieldErrors.password}
                    </p>
                  )}
                </div>

                {/* Session Persistence Option */}
                <div className="pt-1">
                  <label className="flex items-start gap-2.5 cursor-pointer select-none group">
                    <input
                      id="remember-me"
                      type="checkbox"
                      checked={rememberMe}
                      disabled={isSubmitting}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-700 bg-slate-950 text-teal-600 focus:ring-teal-500 focus:ring-offset-slate-900"
                    />
                    <span className="flex flex-col">
                      <span className="text-xs text-slate-300 group-hover:text-white transition-colors">
                        {copy.keepSignedIn}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {copy.sharedTerminalHint}
                      </span>
                    </span>
                  </label>
                </div>

                {/* Submit CTA */}
                <Button
                  type="submit"
                  variant="teal"
                  size="lg"
                  disabled={isSubmitting || isLockedOut}
                  className="w-full py-2.5 text-sm font-semibold rounded-xl bg-teal-600 hover:bg-teal-500 text-white shadow-lg shadow-teal-950/50"
                >
                  {isSubmitting ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>{copy.signingIn}</span>
                    </>
                  ) : isLockedOut ? (
                    <>
                      <Timer className="w-4 h-4" />
                      <span>Try again in {lockoutSecondsRemaining}s</span>
                    </>
                  ) : (
                    <>
                      <LogIn className="w-4 h-4" />
                      <span>{copy.signInButton}</span>
                    </>
                  )}
                </Button>
              </form>
              )}

              <div className="mt-6 pt-4 border-t border-slate-800/80 text-[11px] text-slate-500 leading-relaxed flex items-start gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-teal-500/80 shrink-0 mt-0.5" />
                <span>
                  Access is restricted to authorized laboratory personnel. All sign-in activity is recorded in the clinical audit trail.
                </span>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 w-full border-t border-slate-800/80 bg-slate-950/90 px-4 sm:px-8 py-3.5 text-[11px] text-slate-500">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
          <span>
            © {CURRENT_YEAR} {profile.name} • {profile.addressLine1}, {profile.city} - {profile.pincode}
          </span>
          <span className="flex items-center gap-2 text-slate-400">
            <span>Reg: {profile.licenseNumber}</span>
            <span aria-hidden="true">•</span>
            <span>Clinical Audit Logging Active</span>
          </span>
        </div>
      </footer>

      {/* Password Recovery / Administrator Assistance Modal */}
      <Modal
        isOpen={recoveryModalOpen}
        onClose={() => setRecoveryModalOpen(false)}
        maxWidth="md"
        title={
          <div className="flex items-center gap-2 text-slate-900">
            <HelpCircle className="w-5 h-5 text-teal-700" />
            <span className="text-base font-bold">Staff Account Assistance</span>
          </div>
        }
        subtitle="Credential resets are verified through the Laboratory Administrator"
      >
        <div className="space-y-4 text-xs text-slate-600">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 leading-relaxed">
            For clinical data security and NABL audit traceability, self-service password resets are disabled. Please contact the Chief Laboratory Administrator or Front Desk Supervisor to verify your staff identity and issue a new credential.
          </div>

          <div className="space-y-2.5">
            <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Official Laboratory Email
                </p>
                <p className="font-mono text-slate-900 font-medium mt-0.5">{profile.email}</p>
              </div>
              <button
                type="button"
                onClick={handleCopySupportEmail}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium transition-colors"
              >
                {copiedSupportEmail ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-700">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            <div className="p-3 rounded-xl border border-slate-200">
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                24/7 Laboratory Desk Helpline
              </p>
              <p className="font-mono text-slate-900 font-medium mt-0.5">
                +91 {profile.phoneNumbers.join(' / +91 ')}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {profile.addressLine1}, {profile.addressLine2} - {profile.pincode}
              </p>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setRecoveryModalOpen(false)}
            >
              Back to Sign In
            </Button>
          </div>
        </div>
      </Modal>

      {/* Offline Security Simulator Drawer (only active when no live webhook/Edge Function is configured) */}
      <Modal
        isOpen={simulatorDrawerOpen}
        onClose={() => setSimulatorDrawerOpen(false)}
        maxWidth="lg"
        title={
          <div className="flex items-center gap-2 text-slate-900">
            <MessageSquare className="w-5 h-5 text-teal-700" />
            <span className="text-base font-bold">Offline Email & SMS Security Outbox</span>
          </div>
        }
        subtitle="Simulated local delivery log (no external SMTP or SMS gateway configured)"
      >
        <div className="space-y-3 text-xs">
          {dispatchLogs.length === 0 ? (
            <p className="p-4 text-center text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
              No Email 2FA codes or SMS alerts have been dispatched yet.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {dispatchLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                        log.channel === 'SMS'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-teal-100 text-teal-800'
                      }`}
                    >
                      {log.channel} → {log.recipient}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {new Date(log.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="font-semibold text-slate-900">{log.subject}</p>
                  <p className="text-slate-600 leading-snug">{log.body}</p>
                  {log.otpCodePreview && (
                    <p className="font-mono text-teal-800 font-bold pt-1">
                      Simulated 2FA Code: {log.otpCodePreview}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSimulatorDrawerOpen(false)}
            >
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
