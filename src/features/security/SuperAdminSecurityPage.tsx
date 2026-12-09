import React, { useState, useMemo } from 'react'
import {
  ShieldAlert,
  ShieldCheck,
  Laptop,
  Mail,
  MessageSquare,
  CheckCircle2,
  AlertTriangle,
  Lock,
  KeyRound,
  Trash2,
  RefreshCw,
  Save,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { securityService } from '@/services/securityService'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { formatDateTime } from '@/lib/utils'
import { StaffAccountsPanel } from './StaffAccountsPanel'
import { ApprovedDevice, SuperAdminSecurityPolicy, TwoFactorChallenge } from '@/types'

export const SuperAdminSecurityPage: React.FC = () => {
  const { currentUser } = useAuth()

  const [policy, setPolicy] = useState<SuperAdminSecurityPolicy>(() => securityService.getPolicy())
  const [devices, setDevices] = useState<ApprovedDevice[]>(() => securityService.getDevices())
  const [dispatchLogs, setDispatchLogs] = useState(() => securityService.getDispatchLogs())
  const [policySaved, setPolicySaved] = useState(false)
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  )

  // 2FA Gate Modal for Device Limit Enforcement
  const [limitModalOpen, setLimitModalOpen] = useState(false)
  const [pendingApprovalTarget, setPendingApprovalTarget] = useState<
    { kind: 'existing'; device: ApprovedDevice } | { kind: 'current' } | null
  >(null)
  const [limitChallenge, setLimitChallenge] = useState<TwoFactorChallenge | null>(null)
  const [limitOtpInput, setLimitOtpInput] = useState('')
  const [limitOtpError, setLimitOtpError] = useState<string | null>(null)

  const currentFingerprint = useMemo(() => securityService.getCurrentDeviceFingerprint(), [])
  const currentDeviceRecord = devices.find((d) => d.deviceId === currentFingerprint.deviceId)
  const isCurrentDeviceAuthorized = securityService.isDevicePermitted(currentFingerprint)
  const approvedCount = devices.filter((d) => d.status === 'Approved').length
  const limitReached = approvedCount >= policy.maxApprovedDevices

  const reloadSecurityState = () => {
    setPolicy(securityService.getPolicy())
    setDevices(securityService.getDevices())
    setDispatchLogs(securityService.getDispatchLogs())
  }

  const handleSavePolicy = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanLimit = Math.max(1, Number(policy.maxApprovedDevices) || 5)
    const updated = securityService.updatePolicy(
      {
        superAdminEmail: policy.superAdminEmail.trim(),
        superAdminMobile: policy.superAdminMobile.trim(),
        enforceDeviceBinding: policy.enforceDeviceBinding,
        maxApprovedDevices: cleanLimit,
      },
      currentUser.name
    )
    setPolicy(updated)
    setDispatchLogs(securityService.getDispatchLogs())
    setPolicySaved(true)
    setStatusBanner({
      type: 'success',
      text: `Security policy updated. Max approved devices: ${updated.maxApprovedDevices}.`,
    })
    window.setTimeout(() => setPolicySaved(false), 3000)
  }

  const handleApproveTarget = (
    target: { kind: 'existing'; device: ApprovedDevice } | { kind: 'current' }
  ) => {
    setStatusBanner(null)
    const arg = target.kind === 'current' ? currentFingerprint : target.device.deviceId
    const res = securityService.approveDevice(arg, currentUser.name)

    if (res.success) {
      reloadSecurityState()
      setStatusBanner({
        type: 'success',
        text: `Authorized device ${res.device?.deviceLabel || ''} (${res.device?.deviceId || ''}).`,
      })
      return
    }

    if (res.requiresTwoFactor && res.challenge) {
      setPendingApprovalTarget(target)
      setLimitChallenge(res.challenge)
      setLimitOtpInput('')
      setLimitOtpError(null)
      setLimitModalOpen(true)
      reloadSecurityState()
      return
    }

    setStatusBanner({
      type: 'error',
      text: res.error || 'Failed to approve device.',
    })
  }

  const handleVerifyLimitOverride = (e: React.FormEvent) => {
    e.preventDefault()
    if (!pendingApprovalTarget || !limitChallenge) return

    const arg =
      pendingApprovalTarget.kind === 'current'
        ? currentFingerprint
        : pendingApprovalTarget.device.deviceId

    const res = securityService.approveDevice(arg, currentUser.name, {
      twoFactorChallengeId: limitChallenge.challengeId,
      twoFactorCode: limitOtpInput,
      notes: `Approved via Super Admin 2FA limit override (limit: ${policy.maxApprovedDevices})`,
    })

    if (!res.success) {
      setLimitOtpError(res.error || 'Verification failed.')
      reloadSecurityState()
      return
    }

    setLimitModalOpen(false)
    setPendingApprovalTarget(null)
    setLimitChallenge(null)
    setLimitOtpInput('')
    setLimitOtpError(null)
    reloadSecurityState()
    setStatusBanner({
      type: 'success',
      text: `2FA verified — approved device ${res.device?.deviceLabel || ''} (${res.device?.deviceId || ''}).`,
    })
  }

  const handleResendLimitOtp = () => {
    if (!pendingApprovalTarget) return
    const targetId =
      pendingApprovalTarget.kind === 'current'
        ? currentFingerprint.deviceId
        : pendingApprovalTarget.device.deviceId
    const nextChallenge = securityService.createTwoFactorChallenge(
      'device_limit_override',
      currentUser.id,
      policy.superAdminEmail,
      targetId
    )
    setLimitChallenge(nextChallenge)
    setLimitOtpInput('')
    setLimitOtpError(null)
    reloadSecurityState()
  }

  const handleRevokeDevice = (device: ApprovedDevice) => {
    securityService.revokeDevice(device.id, currentUser.name)
    reloadSecurityState()
    setStatusBanner({
      type: 'success',
      text: `Revoked access for ${device.deviceLabel} (${device.deviceId}).`,
    })
  }

  const isLiveEmail = securityService.isLiveDeliveryConfigured('Email')
  const isLiveSms = securityService.isLiveDeliveryConfigured('SMS')

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-teal-700" />
            <span>Super Admin Security & Device Control</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Compulsory Email 2FA, unauthorized device SMS alerts, OS/laptop binding, and device approval limits.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant={limitReached ? 'amber' : 'emerald'} size="md">
            Devices: {approvedCount} / {policy.maxApprovedDevices} Approved
          </Badge>
          <Button
            type="button"
            variant="outline"
            size="sm"
            icon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={reloadSecurityState}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Status Alert */}
      {statusBanner && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2.5 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span className="font-medium">{statusBanner.text}</span>
        </div>
      )}

      {/* Delivery Mode Notice */}
      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-slate-700">
          <Lock className="w-4 h-4 text-teal-700 shrink-0" />
          <span>
            <strong>Dispatch Transport:</strong>{' '}
            {isLiveEmail && isLiveSms
              ? 'Live Webhook / Supabase Edge Function active for Email 2FA and SMS Alerts.'
              : 'Offline Simulator active (configure VITE_SECURITY_EMAIL_WEBHOOK_URL / VITE_SECURITY_SMS_WEBHOOK_URL or Supabase Edge Function for carrier delivery).'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Badge variant={isLiveEmail ? 'emerald' : 'teal'} size="sm">
            Email: {isLiveEmail ? 'Live' : 'Simulated'}
          </Badge>
          <Badge variant={isLiveSms ? 'emerald' : 'amber'} size="sm">
            SMS: {isLiveSms ? 'Live' : 'Simulated'}
          </Badge>
        </div>
      </div>

      {/* Top Grid: Policy Settings + Current Workstation Binding */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Super Admin Policy Form */}
        <Card className="lg:col-span-7">
          <CardHeader className="py-3.5 bg-slate-50 border-b border-slate-100">
            <CardTitle className="text-sm flex items-center justify-between">
              <span className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-teal-700" />
                <span>2FA, SMS Alerting & Device Limit Policy</span>
              </span>
              <Badge variant="emerald" size="sm">
                2FA Always Required
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5">
            <form onSubmit={handleSavePolicy} className="space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200 text-teal-950 flex items-center justify-between gap-3">
                <div>
                  <span className="font-bold block">Compulsory Super Admin Email 2FA</span>
                  <span className="text-[11px] text-teal-800">
                    Every Super Admin sign-in and over-limit device approval requires a 6-digit Email OTP.
                  </span>
                </div>
                <Badge variant="teal" size="sm">
                  MANDATORY
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Super Admin Email ID (2FA & OS Alerts)"
                  type="email"
                  value={policy.superAdminEmail}
                  onChange={(e) =>
                    setPolicy((prev) => ({ ...prev, superAdminEmail: e.target.value }))
                  }
                  required
                />
                <Input
                  label="Super Admin Mobile (Unauthorized SMS Alerts)"
                  type="text"
                  value={policy.superAdminMobile}
                  onChange={(e) =>
                    setPolicy((prev) => ({ ...prev, superAdminMobile: e.target.value }))
                  }
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <Input
                  label="Max Manually Approved Devices Limit"
                  type="number"
                  min={1}
                  max={100}
                  value={policy.maxApprovedDevices}
                  onChange={(e) =>
                    setPolicy((prev) => ({
                      ...prev,
                      maxApprovedDevices: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  required
                />

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-slate-900 block">Strict OS & Device Lock</span>
                    <span className="text-[11px] text-slate-500">
                      Block unapproved laptops / OS installs
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={policy.enforceDeviceBinding}
                      onChange={(e) =>
                        setPolicy((prev) => ({ ...prev, enforceDeviceBinding: e.target.checked }))
                      }
                      aria-label="Enforce Strict OS and Device Lock"
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-teal-600" />
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <span className="text-[11px] text-slate-500">
                  {policySaved ? 'Saved successfully.' : `Current usage: ${approvedCount} of ${policy.maxApprovedDevices} device slots used.`}
                </span>
                <Button type="submit" variant="primary" size="sm" icon={<Save className="w-3.5 h-3.5" />}>
                  Save Security Policy
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Current Device & OS Binding Inspector */}
        <Card className="lg:col-span-5 border-teal-200">
          <CardHeader className="py-3.5 bg-slate-900 text-white">
            <CardTitle className="text-sm text-white flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Laptop className="w-4 h-4 text-teal-400" />
                <span>Current Device & OS Binding</span>
              </span>
              <Badge variant={isCurrentDeviceAuthorized ? 'emerald' : 'amber'} size="sm">
                {isCurrentDeviceAuthorized ? 'Authorized' : currentDeviceRecord?.status || 'Unbound'}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-3 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 font-mono text-[11px]">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Device ID:</span>
                <span className="font-bold text-slate-900">{currentFingerprint.deviceId}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Operating System:</span>
                <span className="font-semibold text-teal-800">{currentFingerprint.osVersion}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Architecture / Platform:</span>
                <span className="text-slate-800">
                  {currentFingerprint.osArchitecture} ({currentFingerprint.platform})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Browser:</span>
                <span className="text-slate-800">{currentFingerprint.browserName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">OS Hardware Sig:</span>
                <span className="font-bold text-slate-900">{currentFingerprint.hardwareSignature}</span>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Opening the portal on a different laptop or a different Windows installation changes the device token and OS signature, triggering an immediate SMS/Email intimation and blocking unapproved access.
            </p>

            {!isCurrentDeviceAuthorized && (
              <Button
                type="button"
                variant="teal"
                size="sm"
                className="w-full"
                onClick={() => handleApproveTarget({ kind: 'current' })}
              >
                {limitReached
                  ? `Authorize Current Device (2FA Required — Limit ${approvedCount}/${policy.maxApprovedDevices})`
                  : 'Authorize & Bind Current Device'}
              </Button>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Staff Accounts: add staff + list */}
      <StaffAccountsPanel />

      {/* Approved & Pending Devices Table */}
      <Card>
        <CardHeader className="py-3.5 border-b border-slate-100">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Laptop className="w-4 h-4 text-teal-700" />
              <span>
                Registered & Attempted Devices ({approvedCount} / {policy.maxApprovedDevices} Approved)
              </span>
            </CardTitle>
            {limitReached && (
              <Badge variant="amber" size="sm">
                Limit Reached — Additional approvals require Email 2FA
              </Badge>
            )}
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Device ID & Label</th>
                <th className="px-4 py-3">OS & Hardware Signature</th>
                <th className="px-4 py-3">Last Seen / Attempted User</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {devices.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    No devices recorded yet.
                  </td>
                </tr>
              ) : (
                devices.map((dev) => (
                  <tr key={dev.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <p className="font-mono font-bold text-slate-900">
                        {dev.deviceId}
                        {dev.deviceId === currentFingerprint.deviceId && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 font-sans">
                            This Device
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-600">{dev.deviceLabel}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      <p className="text-slate-800 font-semibold">
                        {dev.osVersion} • {dev.osArchitecture}
                      </p>
                      <p className="text-slate-500">{dev.hardwareSignature}</p>
                    </td>
                    <td className="px-4 py-3 text-[11px]">
                      <p className="text-slate-700">{formatDateTime(dev.lastSeenAt)}</p>
                      {dev.lastAttemptedUserEmail && (
                        <p className="text-slate-500 font-mono">
                          Account: {dev.lastAttemptedUserEmail}
                        </p>
                      )}
                      {dev.notes && <p className="text-slate-400 italic">{dev.notes}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          dev.status === 'Approved'
                            ? 'emerald'
                            : dev.status === 'Pending'
                            ? 'amber'
                            : 'rose'
                        }
                        size="sm"
                      >
                        {dev.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {dev.status !== 'Approved' && (
                          <Button
                            type="button"
                            size="xs"
                            variant="primary"
                            onClick={() => handleApproveTarget({ kind: 'existing', device: dev })}
                          >
                            {limitReached ? 'Approve (2FA)' : 'Approve'}
                          </Button>
                        )}
                        {dev.status === 'Approved' && (
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            className="text-rose-600 border-rose-200 hover:bg-rose-50"
                            icon={<Trash2 className="w-3 h-3" />}
                            onClick={() => handleRevokeDevice(dev)}
                          >
                            Revoke
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Email 2FA & SMS Security Dispatch Log */}
      <Card>
        <CardHeader className="py-3.5 border-b border-slate-100">
          <CardTitle className="text-sm flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-teal-700" />
            <span>Email 2FA & Unauthorized SMS Security Outbox ({dispatchLogs.length})</span>
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Event & Subject</th>
                <th className="px-4 py-3">Message Details</th>
                <th className="px-4 py-3">Mode & Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dispatchLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    No security dispatches recorded yet.
                  </td>
                </tr>
              ) : (
                dispatchLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <Badge variant={log.channel === 'SMS' ? 'rose' : 'teal'} size="sm">
                        {log.channel === 'SMS' ? (
                          <MessageSquare className="w-3 h-3 mr-1" />
                        ) : (
                          <Mail className="w-3 h-3 mr-1" />
                        )}
                        {log.channel}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-800">
                      {log.recipient}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{log.subject}</p>
                      <span className="text-[10px] font-mono text-slate-400">{log.eventType}</span>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-600 max-w-md">{log.body}</td>
                    <td className="px-4 py-3 text-[11px]">
                      <Badge
                        variant={log.status === 'Dispatched' ? 'emerald' : 'slate'}
                        size="sm"
                      >
                        {log.deliveryMode}
                      </Badge>
                      <span className="block text-slate-400 mt-0.5 font-mono">
                        {formatDateTime(log.createdAt)}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* 2FA Modal for Device Limit Override */}
      <Modal
        isOpen={limitModalOpen}
        onClose={() => {
          setLimitModalOpen(false)
          setPendingApprovalTarget(null)
          setLimitChallenge(null)
        }}
        title={
          <div className="flex items-center gap-2 text-slate-900">
            <KeyRound className="w-5 h-5 text-amber-600" />
            <span>Device Limit Reached — 2-Step Verification Required</span>
          </div>
        }
        subtitle={`Approved limit (${approvedCount}/${policy.maxApprovedDevices}) reached. Verify Email OTP to approve without increasing the limit.`}
        maxWidth="md"
      >
        <form onSubmit={handleVerifyLimitOverride} className="space-y-4 text-xs">
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-950">
            A 6-digit verification code has been sent to{' '}
            <strong className="font-mono">{policy.superAdminEmail}</strong>.
          </div>

          {!isLiveEmail && limitChallenge && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
              <span className="text-slate-600">Offline Email Simulator OTP:</span>
              <span className="font-mono font-bold text-teal-800 text-sm">
                {limitChallenge.code}
              </span>
            </div>
          )}

          <Input
            label="Enter 6-Digit Email Verification Code"
            type="text"
            inputMode="numeric"
            maxLength={6}
            placeholder="000000"
            value={limitOtpInput}
            onChange={(e) => {
              setLimitOtpInput(e.target.value)
              setLimitOtpError(null)
            }}
            required
          />

          {limitOtpError && (
            <p role="alert" className="text-rose-600 font-medium">
              {limitOtpError}
            </p>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-200">
            <Button type="button" variant="outline" size="sm" onClick={handleResendLimitOtp}>
              Resend Code
            </Button>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setLimitModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Verify & Approve Device
              </Button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  )
}
