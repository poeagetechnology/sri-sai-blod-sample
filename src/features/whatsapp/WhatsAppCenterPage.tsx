import React, { useState } from 'react'
import {
  Share2,
  CheckCircle2,
  Clock,
  AlertCircle,
  MessageSquare,
  Send,
  ExternalLink,
  Phone,
  FileText,
  ReceiptIndianRupee as Receipt,
  Settings,
  RefreshCw,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { useAuth } from '@/context/AuthContext'
import { whatsappService } from '@/services/whatsappService'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import { formatDateTime } from '@/lib/utils'

export const WhatsAppCenterPage: React.FC = () => {
  const { profile, patients, invoices, reports, refreshData } = useLaboratory()
  const { currentUser } = useAuth()

  const messages = whatsappService.getMessages()

  const [activeTab, setActiveTab] = useState<'history' | 'templates' | 'api-settings'>('history')
  const [testPatientId, setTestPatientId] = useState<string>(patients[0]?.id || '')
  const [testDocType, setTestDocType] = useState<'Invoice' | 'Report'>('Invoice')
  const [sendSuccess, setSendSuccess] = useState<string | null>(null)

  const selectedPatient = patients.find((p) => p.id === testPatientId)

  const handleTestSend = () => {
    if (!selectedPatient) return

    if (testDocType === 'Invoice') {
      const patientInvoices = invoices.filter((i) => i.patientId === selectedPatient.id)
      const targetInvoice = patientInvoices[0] || invoices[0]

      if (targetInvoice) {
        const url = whatsappService.generateInvoiceWhatsAppUrl(selectedPatient, targetInvoice)
        whatsappService.logManualMessage(
          selectedPatient,
          'Invoice',
          targetInvoice.id,
          targetInvoice.invoiceNumber,
          `Shared bill ${targetInvoice.invoiceNumber}`
        )
        refreshData()
        window.open(url, '_blank')
        setSendSuccess(`Dispatched invoice ${targetInvoice.invoiceNumber} to WhatsApp!`)
      }
    } else {
      const patientReports = reports.filter((r) => r.patientId === selectedPatient.id)
      const targetReport = patientReports[0] || reports[0]

      if (targetReport) {
        const url = whatsappService.generateReportWhatsAppUrl(selectedPatient, targetReport)
        whatsappService.logManualMessage(
          selectedPatient,
          'Report',
          targetReport.id,
          targetReport.reportNumber,
          `Shared report ${targetReport.reportNumber}`
        )
        refreshData()
        window.open(url, '_blank')
        setSendSuccess(`Dispatched report ${targetReport.reportNumber} to WhatsApp!`)
      }
    }
  }

  const handleAutomatedCloudTest = () => {
    if (!selectedPatient) return

    whatsappService.sendAutomatedCloudMessage(
      selectedPatient,
      testDocType,
      'auto-doc-1',
      testDocType === 'Invoice' ? 'INV-2026-000001' : 'REP-2026-000001',
      currentUser.name
    )

    refreshData()
    setSendSuccess(`Automated Cloud API document dispatched to ${selectedPatient.fullName}!`)
  }

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Share2 className="w-5 h-5 text-emerald-600" />
            <span>WhatsApp Patient Communication Hub</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Instant bill receipts, approved diagnostic PDF reports, and official Meta Cloud API integration.
          </p>
        </div>

        <Badge
          variant={profile.whatsappCloudApiConfigured ? 'emerald' : 'slate'}
          size="md"
        >
          {profile.whatsappCloudApiConfigured
            ? 'Official Cloud API Active'
            : 'Manual WhatsApp Web Active'}
        </Badge>
      </div>

      {/* Integration Status Notice */}
      <div className="p-4 bg-emerald-50/80 border border-emerald-200 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold shrink-0">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div>
            <h4 className="font-bold text-emerald-950">Official WhatsApp Business Ready</h4>
            <p className="text-emerald-800 mt-0.5">
              Supports 1-click manual sharing via WhatsApp Web and automated background template delivery using the Meta Graph API.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="emerald" size="sm">
            Indian +91 Normalized
          </Badge>
        </div>
      </div>

      {/* Quick Test Sender Card */}
      <Card>
        <CardHeader className="py-3 bg-slate-50 border-b border-slate-100">
          <CardTitle className="text-sm">Direct Document Dispatch Test</CardTitle>
        </CardHeader>
        <CardContent className="p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Recipient Patient
              </label>
              <select
                value={testPatientId}
                onChange={(e) => setTestPatientId(e.target.value)}
                disabled={patients.length === 0}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:bg-slate-100 disabled:text-slate-400"
              >
                {patients.length === 0 ? (
                  <option value="">No registered patients</option>
                ) : (
                  patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.mobileNumber})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Document to Forward
              </label>
              <select
                value={testDocType}
                onChange={(e) => setTestDocType(e.target.value as any)}
                disabled={patients.length === 0}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:bg-slate-100 disabled:text-slate-400"
              >
                <option value="Invoice">Patient Bill Receipt (INV)</option>
                <option value="Report">Approved Diagnostic Report (REP)</option>
              </select>
            </div>

            <div className="flex items-end gap-2">
              <Button
                variant="primary"
                size="md"
                disabled={!selectedPatient}
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-xs"
                icon={<Share2 className="w-3.5 h-3.5" />}
                onClick={handleTestSend}
              >
                Send via WhatsApp Web
              </Button>
              <Button
                variant="outline"
                size="md"
                disabled={!selectedPatient}
                className="text-xs"
                onClick={handleAutomatedCloudTest}
                title="Simulate automated WhatsApp Cloud API delivery"
              >
                Automate
              </Button>
            </div>
          </div>

          {patients.length === 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500">
              No registered patients available for direct testing. Register patients or create bills to forward via WhatsApp.
            </div>
          )}

          {sendSuccess && (
            <div className="p-3 bg-emerald-100/70 border border-emerald-300 rounded-xl text-emerald-900 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>{sendSuccess}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Message Delivery History Table */}
      <Card>
        <CardHeader className="py-3.5">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">
              WhatsApp Message Dispatch & Delivery Register ({messages.length})
            </CardTitle>
            <span className="text-xs text-slate-400">Audit-tracked communication</span>
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Document</th>
                <th className="px-4 py-3">Delivery Method</th>
                <th className="px-4 py-3">Sent Time</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {messages.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No WhatsApp messages logged yet.
                  </td>
                </tr>
              ) : (
                messages.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 font-semibold text-slate-900">{m.recipientName}</td>
                    <td className="px-4 py-3 font-mono text-slate-700">+91 {m.recipientPhone}</td>
                    <td className="px-4 py-3">
                      <span className="font-mono font-bold text-teal-800">{m.documentNumber}</span>
                      <span className="text-slate-400 text-[10px] block">({m.documentType})</span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 text-[11px] font-medium">
                        {m.deliveryMethod}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDateTime(m.sentAt)}</td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          m.status === 'Read' || m.status === 'Delivered'
                            ? 'emerald'
                            : m.status === 'Sent'
                            ? 'teal'
                            : 'rose'
                        }
                        size="sm"
                      >
                        {m.status}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
