import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Settings,
  Building2,
  Save,
  CheckCircle2,
  Share2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Printer,
  Upload,
  Trash2,
  Database,
  Fingerprint,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { storage } from '@/lib/storage'
import { DEFAULT_LAB_PROFILE } from '@/config/laboratory'
import { firebaseBackendService } from '@/services/firebaseBackendService'
import { kycService } from '@/services/kycService'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { LaboratoryProfile, PrintTemplateConfig } from '@/types'

export const SettingsPage: React.FC = () => {
  const { profile, refreshData, resetAllData } = useLaboratory()
  const navigate = useNavigate()

  const [formData, setFormData] = useState<LaboratoryProfile>({
    ...profile,
    printTemplate: profile.printTemplate || DEFAULT_LAB_PROFILE.printTemplate,
  })
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false)
  const firebaseStatus = firebaseBackendService.getStatus()
  const kycInfo = kycService.getKycFeasibilityInfo()

  const printTemplate: PrintTemplateConfig = formData.printTemplate || {
    mode: 'standard',
    useCustomTemplateOnReports: true,
    useCustomTemplateOnInvoices: true,
    showStandardHeaderWithBanner: false,
    topMarginMm: 10,
    bottomMarginMm: 10,
  }

  const handlePrintTemplateChange = (updates: Partial<PrintTemplateConfig>) => {
    setFormData((prev) => ({
      ...prev,
      printTemplate: {
        ...printTemplate,
        ...updates,
      },
    }))
    setSaveSuccess(false)
  }

  const handleBannerUpload = (
    field: 'customHeaderImageDataUrl' | 'customFooterImageDataUrl',
    file: File | undefined
  ) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        handlePrintTemplateChange({
          mode: 'custom_letterhead',
          [field]: reader.result,
        })
      }
    }
    reader.readAsDataURL(file)

    if (firebaseStatus.configured) {
      const kind = field === 'customHeaderImageDataUrl' ? 'header' : 'footer'
      void firebaseBackendService.uploadPrintLetterhead(file, kind).then((downloadUrl) => {
        if (downloadUrl) {
          handlePrintTemplateChange({
            mode: 'custom_letterhead',
            [field]: downloadUrl,
          })
        }
      })
    }
  }

  const handleChange = (field: keyof LaboratoryProfile, val: any) => {
    setFormData((prev) => ({ ...prev, [field]: val }))
    setSaveSuccess(false)
  }

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault()
    storage.saveProfile(formData)
    if (firebaseStatus.configured) {
      void firebaseBackendService.endpoints.saveLabProfile(formData)
    }
    refreshData()
    setSaveSuccess(true)
    setTimeout(() => setSaveSuccess(false), 3000)
  }

  const handleConfirmReset = () => {
    resetAllData()
    setFormData(storage.getProfile())
    setResetConfirmOpen(false)
  }

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Settings className="w-5 h-5 text-teal-700" />
            <span>Diagnostic Centre Settings & Customization</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure laboratory branding, headers, report signatures, and WhatsApp API.
          </p>
        </div>

        {saveSuccess && (
          <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-semibold bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Settings saved successfully!</span>
          </div>
        )}
      </div>

      <div className="p-4 rounded-2xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center text-teal-300 shrink-0">
            <ShieldAlert className="w-4 h-4" />
          </div>
          <div>
            <p className="font-bold text-sm">Super Admin Security & Device Control</p>
            <p className="text-slate-300 mt-0.5">
              Manage compulsory Email 2FA, unauthorized device SMS alerts, Windows/OS binding, and approved device limits.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="teal"
          size="sm"
          onClick={() => navigate('/security')}
        >
          Open Security Console
        </Button>
      </div>

      {/* Firebase Backend & Aadhaar KYC Integration Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        <Card className="border-slate-200">
          <CardHeader className="py-3 bg-slate-50 border-b border-slate-100">
            <CardTitle className="text-sm flex items-center gap-2">
              <Database className="w-4 h-4 text-teal-600" />
              <span>Firebase Backend & Cloud Functions Status</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700">Connection State:</span>
              <span
                className={`px-2 py-0.5 rounded font-bold ${
                  firebaseStatus.configured
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {firebaseStatus.configured ? 'Connected to Firebase' : 'Offline Engine (Env Unconfigured)'}
              </span>
            </div>
            <p className="text-slate-600 leading-relaxed">
              Firestore, Firebase Auth, Storage (letterheads), and Cloud Functions REST endpoints (
              <span className="font-mono">/api/auth/*</span>,{' '}
              <span className="font-mono">/api/security/*</span>,{' '}
              <span className="font-mono">/api/patients</span>,{' '}
              <span className="font-mono">/api/kyc/aadhaar-lookup</span>,{' '}
              <span className="font-mono">/api/reports/by-bill</span>,{' '}
              <span className="font-mono">/api/invoices</span>,{' '}
              <span className="font-mono">/api/analytics/summary</span>) are wired. Configure{' '}
              <span className="font-mono">VITE_FIREBASE_*</span> variables in{' '}
              <span className="font-mono">.env</span> to enable live cloud sync.
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200">
          <CardHeader className="py-3 bg-slate-50 border-b border-slate-100">
            <CardTitle className="text-sm flex items-center gap-2">
              <Fingerprint className="w-4 h-4 text-teal-600" />
              <span>Aadhaar Auto-Fetch (KYC API Feasibility & Compliance)</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-1.5 text-slate-600">
            <p className="font-semibold text-slate-800">{kycInfo.summary}</p>
            <p>{kycInfo.complianceNote}</p>
            <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
              {kycInfo.estimatedCostNote}
            </p>
          </CardContent>
        </Card>
      </div>

      <form onSubmit={handleSaveProfile} className="space-y-6">
        {/* Laboratory Profile Card */}
        <Card>
          <CardHeader className="py-3.5 bg-slate-50 border-b border-slate-100">
            <CardTitle className="text-sm flex items-center gap-2">
              <Building2 className="w-4 h-4 text-teal-600" />
              <span>Laboratory Brand & Header Configuration (Sri Sai Sakthi)</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Laboratory Name"
                value={formData.name}
                onChange={(e) => handleChange('name', e.target.value)}
                required
              />
              <Input
                label="Tagline"
                value={formData.tagline}
                onChange={(e) => handleChange('tagline', e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Address Line 1"
                value={formData.addressLine1}
                onChange={(e) => handleChange('addressLine1', e.target.value)}
                required
              />
              <Input
                label="Branch Name"
                value={formData.branchName}
                onChange={(e) => handleChange('branchName', e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <Input
                label="City / Town"
                value={formData.city}
                onChange={(e) => handleChange('city', e.target.value)}
                required
              />
              <Input
                label="State"
                value={formData.state}
                onChange={(e) => handleChange('state', e.target.value)}
                required
              />
              <Input
                label="PIN Code"
                value={formData.pincode}
                onChange={(e) => handleChange('pincode', e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                  Contact Phone Numbers (Comma Separated)
                </label>
                <input
                  type="text"
                  value={formData.phoneNumbers.join(', ')}
                  onChange={(e) =>
                    handleChange(
                      'phoneNumbers',
                      e.target.value.split(',').map((p) => p.trim())
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <Input
                label="Official Email"
                type="email"
                value={formData.email}
                onChange={(e) => handleChange('email', e.target.value)}
              />
            </div>

            {/* 24/7 Hours & Home Collection */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold text-slate-900 block">Home Collection Service</span>
                <span className="text-slate-500 text-[11px]">
                  Display "Home Collection Available" notice on receipts
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.homeCollectionAvailable}
                  onChange={(e) => handleChange('homeCollectionAvailable', e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-teal-600"></div>
              </label>
            </div>
          </CardContent>
        </Card>

        {/* Pathologist & Signatory Card */}
        <Card>
          <CardHeader className="py-3.5 bg-slate-50 border-b border-slate-100">
            <CardTitle className="text-sm flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-teal-600" />
              <span>Default Pathologist & Authorized Signatory</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Consultant Pathologist Name"
                value={formData.defaultPathologistName}
                onChange={(e) => handleChange('defaultPathologistName', e.target.value)}
                required
              />
              <Input
                label="Qualifications & Title"
                value={formData.defaultPathologistDegree}
                onChange={(e) => handleChange('defaultPathologistDegree', e.target.value)}
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Clinical Report Footer Disclaimers
              </label>
              <textarea
                rows={3}
                value={formData.reportFooterNotes}
                onChange={(e) => handleChange('reportFooterNotes', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white p-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </CardContent>
        </Card>

        {/* WhatsApp Business API Card */}
        <Card>
          <CardHeader className="py-3.5 bg-slate-50 border-b border-slate-100">
            <CardTitle className="text-sm flex items-center gap-2">
              <Share2 className="w-4 h-4 text-emerald-600" />
              <span>Official WhatsApp Business Cloud API Settings</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-4 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
              <div>
                <span className="font-semibold text-slate-900 block">Automated Cloud API Mode</span>
                <span className="text-slate-500 text-[11px]">
                  When disabled, uses 1-click official WhatsApp Web direct dispatch.
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.whatsappCloudApiConfigured}
                  onChange={(e) => handleChange('whatsappCloudApiConfigured', e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="WhatsApp Phone Number ID"
                placeholder="e.g. 104882194881"
                value={formData.whatsappApiPhoneNumberId || ''}
                onChange={(e) => handleChange('whatsappApiPhoneNumberId', e.target.value)}
              />
              <Input
                label="Approved Meta Message Template Name"
                placeholder="e.g. lab_invoice_report_v1"
                value={formData.whatsappTemplateName || ''}
                onChange={(e) => handleChange('whatsappTemplateName', e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Custom Print & Soft-Copy Template Card */}
        <Card>
          <CardHeader className="py-3.5 bg-slate-50 border-b border-slate-100">
            <CardTitle className="text-sm flex items-center gap-2">
              <Printer className="w-4 h-4 text-teal-600" />
              <span>Custom Print & Soft-Copy Letterhead Template</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-4 text-xs">
            <div className="p-3 bg-teal-50/50 border border-teal-100 rounded-xl text-teal-900">
              Upload your soft-copy letterhead image (PNG/JPG) or custom HTML template to replace the default header/footer on printed Reports and Bills.
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { id: 'standard', label: 'Standard Portal Header' },
                  { id: 'custom_letterhead', label: 'Soft-Copy Letterhead Image' },
                  { id: 'custom_html', label: 'Custom HTML Template' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handlePrintTemplateChange({ mode: opt.id })}
                  className={`p-2.5 rounded-xl border font-semibold text-center transition-all ${
                    printTemplate.mode === opt.id
                      ? 'bg-teal-700 text-white border-teal-800 shadow-2xs'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {printTemplate.mode === 'custom_letterhead' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3 border border-slate-200 rounded-xl space-y-2">
                  <label className="font-semibold text-slate-800 block">
                    Custom Header Letterhead Image
                  </label>
                  <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer font-medium text-slate-700">
                    <Upload className="w-3.5 h-3.5 text-teal-600" />
                    <span>Upload Header Image</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleBannerUpload('customHeaderImageDataUrl', e.target.files?.[0])}
                    />
                  </label>
                  {printTemplate.customHeaderImageDataUrl && (
                    <div className="space-y-1.5">
                      <img
                        src={printTemplate.customHeaderImageDataUrl}
                        alt="Uploaded Header Preview"
                        className="max-h-24 w-full object-contain border border-slate-200 rounded bg-white p-1"
                      />
                      <button
                        type="button"
                        onClick={() => handlePrintTemplateChange({ customHeaderImageDataUrl: undefined })}
                        className="inline-flex items-center gap-1 text-rose-600 hover:underline"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove Header Image</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="p-3 border border-slate-200 rounded-xl space-y-2">
                  <label className="font-semibold text-slate-800 block">
                    Custom Footer Banner Image (Optional)
                  </label>
                  <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer font-medium text-slate-700">
                    <Upload className="w-3.5 h-3.5 text-teal-600" />
                    <span>Upload Footer Image</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleBannerUpload('customFooterImageDataUrl', e.target.files?.[0])}
                    />
                  </label>
                  {printTemplate.customFooterImageDataUrl && (
                    <div className="space-y-1.5">
                      <img
                        src={printTemplate.customFooterImageDataUrl}
                        alt="Uploaded Footer Preview"
                        className="max-h-20 w-full object-contain border border-slate-200 rounded bg-white p-1"
                      />
                      <button
                        type="button"
                        onClick={() => handlePrintTemplateChange({ customFooterImageDataUrl: undefined })}
                        className="inline-flex items-center gap-1 text-rose-600 hover:underline"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove Footer Image</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {printTemplate.mode === 'custom_html' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Custom Header HTML
                  </label>
                  <textarea
                    rows={4}
                    placeholder="<div>Your custom letterhead markup...</div>"
                    value={printTemplate.customHeaderHtml || ''}
                    onChange={(e) => handlePrintTemplateChange({ customHeaderHtml: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Custom Footer HTML
                  </label>
                  <textarea
                    rows={4}
                    placeholder="<div>Your custom footer markup...</div>"
                    value={printTemplate.customFooterHtml || ''}
                    onChange={(e) => handlePrintTemplateChange({ customFooterHtml: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs font-mono text-slate-900"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={printTemplate.useCustomTemplateOnReports}
                  onChange={(e) => handlePrintTemplateChange({ useCustomTemplateOnReports: e.target.checked })}
                  className="rounded text-teal-600"
                />
                <span>Use on Reports</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={printTemplate.useCustomTemplateOnInvoices}
                  onChange={(e) => handlePrintTemplateChange({ useCustomTemplateOnInvoices: e.target.checked })}
                  className="rounded text-teal-600"
                />
                <span>Use on Bills / Invoices</span>
              </label>
              <Input
                label="Top Print Margin (mm)"
                type="number"
                min={0}
                max={80}
                value={printTemplate.topMarginMm}
                onChange={(e) => handlePrintTemplateChange({ topMarginMm: Number(e.target.value) || 0 })}
              />
              <Input
                label="Bottom Print Margin (mm)"
                type="number"
                min={0}
                max={80}
                value={printTemplate.bottomMarginMm}
                onChange={(e) => handlePrintTemplateChange({ bottomMarginMm: Number(e.target.value) || 0 })}
              />
            </div>
          </CardContent>
        </Card>

        {/* Save button & Reset */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-200">
          <Button
            type="button"
            variant="outline"
            className="text-rose-600 hover:bg-rose-50 border-rose-200"
            icon={<RotateCcw className="w-4 h-4" />}
            onClick={() => setResetConfirmOpen(true)}
          >
            Reset Demo Database
          </Button>

          <Button
            type="submit"
            variant="primary"
            size="md"
            icon={<Save className="w-4 h-4" />}
          >
            Save All Laboratory Settings
          </Button>
        </div>
      </form>

      {/* Confirm Reset Dialog */}
      {resetConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full space-y-4 shadow-2xl text-xs">
            <h3 className="text-base font-bold text-slate-900">Reset Demonstration Database?</h3>
            <p className="text-slate-600">
              This will restore all Sri Sai Sakthi Lab sample tests, patients, sample timelines, and invoices to clean factory demo state.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => setResetConfirmOpen(false)}>
                Cancel
              </Button>
              <Button variant="danger" size="sm" onClick={handleConfirmReset}>
                Yes, Reset All Data
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
