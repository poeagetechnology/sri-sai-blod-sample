import React, { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  FileCheck2,
  Search,
  CheckCircle2,
  Printer,
  Download,
  Eye,
  Clock,
  ReceiptIndianRupee as Receipt,
  MapPin,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { useAuth } from '@/context/AuthContext'
import { matchBillNumber, reportService } from '@/services/reportService'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import {
  formatDateTime,
  formatPatientLocation,
  getDuplicateNameSet,
  isDuplicatePatientName,
} from '@/lib/utils'
import {
  buildPrintableReportHtml,
  downloadReportFile,
  printHtmlDocument,
} from '@/lib/documentExport'
import { LabReport } from '@/types'
import { ReportViewerModal } from './ReportViewerModal'

export const ReportsManagementPage: React.FC = () => {
  const { profile, patients, reports, orders, results, samples, invoices, refreshData } = useLaboratory()
  const { currentUser, hasPermission } = useAuth()
  const navigate = useNavigate()

  const [search, setSearch] = useState('')
  const [selectedReport, setSelectedReport] = useState<LabReport | null>(null)

  const duplicateNames = useMemo(() => getDuplicateNameSet(patients), [patients])

  const getPatientLocationText = (patientId: string, fallback?: string) => {
    const p = patients.find((pt) => pt.id === patientId || pt.patientId === patientId)
    return p ? formatPatientLocation(p) : fallback || '-'
  }

  // Orders that have results entered but are waiting for doctor approval
  const ordersPendingApproval = orders.filter((o) => {
    const orderResults = results.filter((r) => r.orderId === o.id)
    const isAlreadyReleased = reports.some((rep) => rep.orderId === o.id)
    return orderResults.length > 0 && !isAlreadyReleased
  })

  const matchedInvoices = useMemo(() => {
    if (!search.trim()) return []
    return invoices.filter((inv) => matchBillNumber(inv.invoiceNumber, search))
  }, [invoices, search])

  const filteredReports = reports.filter((r) => {
    const q = search.trim().toLowerCase()
    if (!q) return true

    const linkedInvoice = invoices.find(
      (inv) => inv.orderId === r.orderId || inv.orderNumber === r.orderNumber
    )
    const addressText = getPatientLocationText(r.patientId, r.patientAddress).toLowerCase()

    return (
      r.reportNumber.toLowerCase().includes(q) ||
      r.patientName.toLowerCase().includes(q) ||
      r.orderNumber.toLowerCase().includes(q) ||
      r.patientPhone.includes(search.trim()) ||
      addressText.includes(q) ||
      r.sampleAccessions.some((acc) => acc.toLowerCase().includes(q)) ||
      (linkedInvoice ? matchBillNumber(linkedInvoice.invoiceNumber, search) : false)
    )
  })

  // Invoices that match a bill search query whose report is not released yet
  const pendingBillMatches = useMemo(() => {
    if (!search.trim()) return []
    return matchedInvoices.filter(
      (inv) => !reports.some((r) => r.orderId === inv.orderId || r.orderNumber === inv.orderNumber)
    )
  }, [matchedInvoices, reports, search])

  const handleApproveAndRelease = (orderId: string) => {
    if (!hasPermission('approve_report')) {
      alert('Only Authorized Signatories / Pathologists can approve diagnostic reports.')
      return
    }

    const targetOrder = orders.find((o) => o.id === orderId)
    if (!targetOrder) return

    const orderResults = results.filter((r) => r.orderId === orderId)
    const orderSamples = samples.filter((s) => s.orderId === orderId).map((s) => s.accessionNumber)

    const newReport = reportService.generateAndReleaseReport(
      targetOrder,
      orderResults,
      currentUser,
      orderSamples
    )

    refreshData()
    setSelectedReport(newReport)
  }

  const handleDirectDownload = (rep: LabReport, invoiceNumber?: string) => {
    const addr = getPatientLocationText(rep.patientId, rep.patientAddress)
    downloadReportFile(rep, profile, { invoiceNumber, patientAddress: addr })
  }

  const handleDirectPrint = (rep: LabReport, invoiceNumber?: string) => {
    const addr = getPatientLocationText(rep.patientId, rep.patientAddress)
    const html = buildPrintableReportHtml(rep, profile, {
      invoiceNumber,
      patientAddress: addr,
    })
    printHtmlDocument(html)
  }

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-teal-700" />
            <span>Diagnostic Reports & Verification</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Search by Bill Number (e.g. 0001), Report #, or Patient details for instant download and A4 printing.
          </p>
        </div>

        <Badge variant={currentUser.role === 'approver' || currentUser.role === 'admin' ? 'emerald' : 'amber'} size="md">
          {currentUser.role === 'approver' || currentUser.role === 'admin'
            ? 'Authorized Signatory Active'
            : 'Viewing in Read-Only Mode'}
        </Badge>
      </div>

      {/* Pending Doctor Approval Section */}
      {ordersPendingApproval.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/20">
          <CardHeader className="py-3 bg-amber-50/60 border-b border-amber-200">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm text-amber-950 flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600" />
                <span>Orders Awaiting Pathologist Review & Sign-Off ({ordersPendingApproval.length})</span>
              </CardTitle>
              <span className="text-xs text-amber-800 font-medium">Pending Release</span>
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-amber-100/50 text-amber-900 font-semibold uppercase">
                <tr>
                  <th className="px-4 py-2.5">Order Number</th>
                  <th className="px-4 py-2.5">Patient Details</th>
                  <th className="px-4 py-2.5">Doctor</th>
                  <th className="px-4 py-2.5">Completed Tests</th>
                  <th className="px-4 py-2.5 text-right">Approval Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100">
                {ordersPendingApproval.map((ord) => {
                  const ordResults = results.filter((r) => r.orderId === ord.id)
                  const addr = getPatientLocationText(ord.patientId, ord.patientAddress)

                  return (
                    <tr key={ord.id} className="hover:bg-amber-100/30">
                      <td className="px-4 py-3 font-mono font-bold text-slate-800">
                        {ord.orderNumber}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <p className="font-semibold text-slate-900">{ord.patientName}</p>
                          {isDuplicatePatientName(ord.patientName, duplicateNames) && (
                            <Badge variant="amber" size="sm">Same Name</Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {ord.patientAge} Y / {ord.patientGender} • {ord.patientPhone} • {addr}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{ord.referredDoctor}</td>
                      <td className="px-4 py-3">
                        <span className="text-teal-800 font-medium">{ordResults.map((r) => r.testName).join(', ')}</span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {hasPermission('approve_report') ? (
                          <Button
                            size="xs"
                            variant="primary"
                            icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                            onClick={() => handleApproveAndRelease(ord.id)}
                          >
                            Sign & Release Report
                          </Button>
                        ) : (
                          <span className="text-slate-400 text-xs italic">
                            Approver role required
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Search Input */}
      <Card>
        <CardContent className="p-4">
          <Input
            placeholder="Enter Bill # (e.g. 0001 or INV-2026-000001), Report #, Sample #, Patient Name, Phone, or Location..."
            icon={<Search className="w-4 h-4" />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </CardContent>
      </Card>

      {/* Pending Bill Status Banner (when Bill # matched but report is not released yet) */}
      {pendingBillMatches.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/40">
          <CardContent className="p-4 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-amber-900">
              <Receipt className="w-4 h-4 text-amber-600" />
              <span>Matched Bill Number(s) Awaiting Report Release</span>
            </div>
            {pendingBillMatches.map((inv) => {
              const ord = orders.find((o) => o.id === inv.orderId || o.orderNumber === inv.orderNumber)
              const addr = getPatientLocationText(inv.patientId, inv.patientAddress)
              return (
                <div
                  key={inv.id}
                  className="p-3 bg-white rounded-xl border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      <span className="font-mono text-teal-800 mr-2">{inv.invoiceNumber}</span>
                      {inv.patientName} • {inv.patientPhone}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Location: {addr} • Order: {inv.orderNumber} ({ord?.orderStatus || 'Processing'})
                    </p>
                  </div>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => navigate(`/results?orderId=${inv.orderId}`)}
                  >
                    Open Result Entry
                  </Button>
                </div>
              )
            })}
          </CardContent>
        </Card>
      )}

      {/* Released Reports Table */}
      <Card>
        <CardHeader className="py-3.5">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">
              Released Diagnostic Reports ({filteredReports.length})
            </CardTitle>
            <span className="text-xs text-slate-400">Direct Preview, Download & Print</span>
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Report & Bill #</th>
                <th className="px-4 py-3">Patient, Phone & Location</th>
                <th className="px-4 py-3">Order & Sample</th>
                <th className="px-4 py-3">Referred Doctor</th>
                <th className="px-4 py-3">Report Date</th>
                <th className="px-4 py-3">Verified By</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredReports.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                    No approved reports found.
                  </td>
                </tr>
              ) : (
                filteredReports.map((rep) => {
                  const linkedInvoice = invoices.find(
                    (inv) => inv.orderId === rep.orderId || inv.orderNumber === rep.orderNumber
                  )
                  const addr = getPatientLocationText(rep.patientId, rep.patientAddress)

                  return (
                    <tr key={rep.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3 font-mono font-bold text-teal-800">
                        <div>
                          {rep.reportNumber}
                          {rep.isAmended && (
                            <span className="ml-1 text-[10px] text-amber-700 bg-amber-50 px-1 py-0.2 rounded border border-amber-200">
                              v{rep.version}
                            </span>
                          )}
                        </div>
                        {linkedInvoice && (
                          <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 text-[10px] text-teal-800">
                            Bill: {linkedInvoice.invoiceNumber}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <p className="font-semibold text-slate-900">{rep.patientName}</p>
                          {isDuplicatePatientName(rep.patientName, duplicateNames) && (
                            <Badge variant="amber" size="sm">Same Name</Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {rep.patientAge} Y/{rep.patientGender} • {rep.patientPhone}
                        </p>
                        <p className="text-[11px] text-slate-500 flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[200px]">{addr}</span>
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        <span className="block">{rep.orderNumber}</span>
                        {rep.sampleAccessions.length > 0 && (
                          <span className="text-[10px] text-slate-400 block">
                            {rep.sampleAccessions.join(', ')}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700 max-w-xs truncate">{rep.referredDoctor}</td>
                      <td className="px-4 py-3 text-slate-600">{formatDateTime(rep.reportDate)}</td>
                      <td className="px-4 py-3 font-medium text-slate-800">{rep.verifiedBy}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="xs"
                            variant="outline"
                            icon={<Eye className="w-3.5 h-3.5 text-teal-600" />}
                            onClick={() => setSelectedReport(rep)}
                          >
                            Preview
                          </Button>
                          <Button
                            size="xs"
                            variant="outline"
                            icon={<Download className="w-3.5 h-3.5 text-teal-700" />}
                            onClick={() => handleDirectDownload(rep, linkedInvoice?.invoiceNumber)}
                            title="Download Sample Report"
                          >
                            Download
                          </Button>
                          <Button
                            size="xs"
                            variant="primary"
                            icon={<Printer className="w-3.5 h-3.5" />}
                            onClick={() => handleDirectPrint(rep, linkedInvoice?.invoiceNumber)}
                            title="Print Sample Report"
                          >
                            Print
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Official Diagnostic Report Viewer Modal */}
      <ReportViewerModal
        report={selectedReport}
        isOpen={!!selectedReport}
        onClose={() => setSelectedReport(null)}
      />
    </div>
  )
}
