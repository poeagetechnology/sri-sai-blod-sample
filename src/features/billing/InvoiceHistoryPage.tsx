import React, { useState, useMemo } from 'react'
import {
  ReceiptIndianRupee as Receipt,
  Search,
  Filter,
  Printer,
  Eye,
  XCircle,
  Download,
  FileCheck2,
  MapPin,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { useAuth } from '@/context/AuthContext'
import { billingService } from '@/services/billingService'
import { matchBillNumber } from '@/services/reportService'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import {
  formatINR,
  formatDateTime,
  formatDate,
  formatPatientLocation,
  getDuplicateNameSet,
  isDuplicatePatientName,
} from '@/lib/utils'
import {
  buildPrintableReportHtml,
  downloadReportFile,
  printHtmlDocument,
} from '@/lib/documentExport'
import { Invoice, LabReport, PaymentTransaction } from '@/types'
import { InvoiceViewerModal } from './InvoiceViewerModal'
import { ReportViewerModal } from '@/features/reports/ReportViewerModal'

export const InvoiceHistoryPage: React.FC = () => {
  const { profile, invoices, reports, patients, refreshData } = useLaboratory()
  const { currentUser, hasPermission } = useAuth()

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null)
  const [selectedReport, setSelectedReport] = useState<LabReport | null>(null)

  const duplicateNames = useMemo(() => getDuplicateNameSet(patients), [patients])

  const getPatientAddress = (patientId: string, fallback?: string) => {
    const p = patients.find((pt) => pt.id === patientId || pt.patientId === patientId)
    return p ? formatPatientLocation(p) : fallback || '-'
  }

  // Additional Payment Modal state
  const [paymentModalOpen, setPaymentModalOpen] = useState(false)
  const [targetInvoice, setTargetInvoice] = useState<Invoice | null>(null)
  const [payAmount, setPayAmount] = useState<string>('')
  const [payMethod, setPayMethod] = useState<PaymentTransaction['paymentMethod']>('Cash')
  const [payRef, setPayRef] = useState('')

  // Cancel / Refund Modal state
  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('')

  const filteredInvoices = invoices.filter((inv) => {
    const q = search.trim().toLowerCase()
    const addr = getPatientAddress(inv.patientId, inv.patientAddress).toLowerCase()
    const matchesSearch =
      !q ||
      matchBillNumber(inv.invoiceNumber, search) ||
      inv.patientName.toLowerCase().includes(q) ||
      inv.patientPhone.includes(search.trim()) ||
      addr.includes(q) ||
      inv.opdNumber.toLowerCase().includes(q)

    const matchesStatus = statusFilter === 'All' || inv.status === statusFilter
    return matchesSearch && matchesStatus
  })

  // Summary statistics
  const totalBilled = invoices.reduce((sum, i) => (i.status !== 'Cancelled' ? sum + i.totalAmount : sum), 0)
  const totalCollected = invoices.reduce((sum, i) => sum + i.paidAmount, 0)
  const totalDue = invoices.reduce((sum, i) => (i.status !== 'Cancelled' ? sum + i.balanceDue : sum), 0)

  const handleOpenPaymentModal = (inv: Invoice) => {
    setTargetInvoice(inv)
    setPayAmount(String(inv.balanceDue))
    setPayRef('')
    setPaymentModalOpen(true)
  }

  const handleRecordAdditionalPayment = (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetInvoice || !payAmount) return

    billingService.recordAdditionalPayment(
      targetInvoice.id,
      Number(payAmount),
      payMethod,
      payRef,
      currentUser.name
    )

    refreshData()
    setPaymentModalOpen(false)
    setTargetInvoice(null)
  }

  const handleCancelInvoice = (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetInvoice || !cancelReason.trim()) return

    billingService.cancelInvoice(targetInvoice.id, cancelReason.trim(), currentUser.name)
    refreshData()
    setCancelModalOpen(false)
    setTargetInvoice(null)
    setCancelReason('')
  }

  const handleExportCSV = () => {
    const headers = ['Invoice No,OPD No,Patient Name,Mobile,Date,Total Amount,Paid Amount,Balance Due,Status']
    const rows = filteredInvoices.map((i) =>
      `"${i.invoiceNumber}","${i.opdNumber}","${i.patientName}","${i.patientPhone}","${formatDate(i.createdAt)}",${i.totalAmount},${i.paidAmount},${i.balanceDue},"${i.status}"`
    )
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers, ...rows].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `SriSaiSakthi_Invoices_${formatDate(new Date())}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Receipt className="w-5 h-5 text-teal-700" />
            <span>Complete Billing Management & Collections</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Invoice history, partial payment reconciliation, cancellations, and daily collection reports.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            icon={<Download className="w-4 h-4 text-slate-600" />}
            onClick={handleExportCSV}
          >
            Export CSV
          </Button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-teal-100 bg-teal-50/20">
          <CardContent className="p-4">
            <span className="text-xs font-semibold text-slate-500 block">Total Revenue Billed</span>
            <span className="text-2xl font-bold text-slate-900 font-mono mt-1 block">
              {formatINR(totalBilled)}
            </span>
            <span className="text-[11px] text-teal-700 font-medium">All recorded orders</span>
          </CardContent>
        </Card>

        <Card className="border-emerald-100 bg-emerald-50/20">
          <CardContent className="p-4">
            <span className="text-xs font-semibold text-slate-500 block">Total Collections Settled</span>
            <span className="text-2xl font-bold text-emerald-800 font-mono mt-1 block">
              {formatINR(totalCollected)}
            </span>
            <span className="text-[11px] text-emerald-700 font-medium">Cash, UPI & Bank settled</span>
          </CardContent>
        </Card>

        <Card className="border-amber-100 bg-amber-50/20">
          <CardContent className="p-4">
            <span className="text-xs font-semibold text-slate-500 block">Total Outstanding Balances</span>
            <span className="text-2xl font-bold text-amber-800 font-mono mt-1 block">
              {formatINR(totalDue)}
            </span>
            <span className="text-[11px] text-amber-700 font-medium">Pending report delivery</span>
          </CardContent>
        </Card>
      </div>

      {/* Search and Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="flex-1 w-full">
              <Input
                placeholder="Search by Invoice # (INV-2026-...), Patient Name, Phone, or OPD #..."
                icon={<Search className="w-4 h-4" />}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Filter className="w-4 h-4 text-slate-400" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-teal-600"
              >
                <option value="All">All Payment Statuses</option>
                <option value="Paid">Paid</option>
                <option value="Partially Paid">Partially Paid</option>
                <option value="Unpaid">Unpaid</option>
                <option value="Cancelled">Cancelled</option>
                <option value="Refunded">Refunded</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Invoices Data Table */}
      <Card>
        <CardHeader className="py-3.5">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">
              Invoices Register ({filteredInvoices.length})
            </CardTitle>
            <span className="text-xs text-slate-400">Atomic invoice numbering</span>
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">OPD Reference</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Balance Due</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-slate-400">
                    No matching invoices found.
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => {
                  const linkedReport = reports.find(
                    (r) => r.orderId === inv.orderId || r.orderNumber === inv.orderNumber
                  )
                  const addr = getPatientAddress(inv.patientId, inv.patientAddress)

                  return (
                  <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold text-slate-800">
                      {inv.invoiceNumber}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <p className="font-semibold text-slate-900">{inv.patientName}</p>
                        {isDuplicatePatientName(inv.patientName, duplicateNames) && (
                          <Badge variant="amber" size="sm">Same Name</Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 font-mono">{inv.patientPhone}</p>
                      <p className="text-[11px] text-slate-400 flex items-center gap-1">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate max-w-[180px]">{addr}</span>
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">{inv.opdNumber}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDateTime(inv.createdAt)}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                      {formatINR(inv.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700">
                      {formatINR(inv.paidAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-amber-700">
                      {formatINR(inv.balanceDue)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          inv.status === 'Paid'
                            ? 'emerald'
                            : inv.status === 'Partially Paid'
                            ? 'amber'
                            : inv.status === 'Cancelled'
                            ? 'slate'
                            : 'rose'
                        }
                        size="sm"
                      >
                        {inv.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        <Button
                          size="xs"
                          variant="outline"
                          icon={<Eye className="w-3.5 h-3.5 text-teal-600" />}
                          onClick={() => setSelectedInvoice(inv)}
                        >
                          Receipt
                        </Button>

                        {linkedReport && (
                          <>
                            <Button
                              size="xs"
                              variant="outline"
                              icon={<FileCheck2 className="w-3.5 h-3.5 text-emerald-600" />}
                              onClick={() => setSelectedReport(linkedReport)}
                              title="View Linked Sample Report"
                            >
                              Report
                            </Button>
                            <button
                              type="button"
                              onClick={() =>
                                downloadReportFile(linkedReport, profile, {
                                  invoiceNumber: inv.invoiceNumber,
                                  patientAddress: addr,
                                })
                              }
                              className="p-1.5 rounded-lg border border-slate-200 text-teal-700 hover:bg-teal-50"
                              title="Download Sample Report"
                              aria-label="Download Sample Report"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                printHtmlDocument(
                                  buildPrintableReportHtml(linkedReport, profile, {
                                    invoiceNumber: inv.invoiceNumber,
                                    patientAddress: addr,
                                  })
                                )
                              }
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
                              title="Print Sample Report"
                              aria-label="Print Sample Report"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}

                        {inv.balanceDue > 0 && inv.status !== 'Cancelled' && (
                          <Button
                            size="xs"
                            variant="teal"
                            onClick={() => handleOpenPaymentModal(inv)}
                          >
                            Pay Due
                          </Button>
                        )}

                        {inv.status !== 'Cancelled' && hasPermission('refund') && (
                          <button
                            onClick={() => {
                              setTargetInvoice(inv)
                              setCancelModalOpen(true)
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600"
                            title="Cancel / Void Invoice"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        )}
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

      {/* Record Additional Payment Modal */}
      {paymentModalOpen && targetInvoice && (
        <Modal
          isOpen={paymentModalOpen}
          onClose={() => setPaymentModalOpen(false)}
          title="Collect Balance Dues"
          subtitle={`Settling remaining balance for ${targetInvoice.invoiceNumber} (${targetInvoice.patientName})`}
          maxWidth="md"
        >
          <form onSubmit={handleRecordAdditionalPayment} className="space-y-4 text-xs">
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 flex justify-between items-center">
              <span>Outstanding Balance Due:</span>
              <span className="font-mono font-bold text-base">{formatINR(targetInvoice.balanceDue)}</span>
            </div>

            <div>
              <Input
                label="Amount Collecting Now (₹)"
                type="number"
                min={1}
                max={targetInvoice.balanceDue}
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Payment Method
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['Cash', 'UPI', 'Card', 'Bank Transfer'] as const).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPayMethod(method)}
                    className={`p-2 rounded-lg text-xs font-semibold border text-center ${
                      payMethod === method
                        ? 'bg-teal-700 text-white border-teal-800'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    {method}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <Input
                label="Transaction Reference / Note (Optional)"
                placeholder="e.g. Cash Receipt # / GPay Ref"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
              <Button type="button" variant="outline" onClick={() => setPaymentModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Record Payment
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Cancel Invoice Modal */}
      {cancelModalOpen && targetInvoice && (
        <Modal
          isOpen={cancelModalOpen}
          onClose={() => setCancelModalOpen(false)}
          title="Cancel / Void Invoice"
          subtitle={`Are you sure you want to void invoice ${targetInvoice.invoiceNumber}?`}
          maxWidth="md"
        >
          <form onSubmit={handleCancelInvoice} className="space-y-4 text-xs">
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-900">
              <p className="font-semibold">Important:</p>
              <p className="mt-0.5">
                Voiding this bill will mark it as Cancelled in the audit trail. Financial records are never permanently erased.
              </p>
            </div>

            <div>
              <Input
                label="Reason for Cancellation"
                placeholder="e.g. Patient cancelled test before collection / duplicate entry"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                required
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
              <Button type="button" variant="outline" onClick={() => setCancelModalOpen(false)}>
                Back
              </Button>
              <Button type="submit" variant="danger">
                Confirm Void Invoice
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Invoice Viewer Modal */}
      <InvoiceViewerModal
        invoice={selectedInvoice}
        isOpen={!!selectedInvoice}
        onClose={() => setSelectedInvoice(null)}
      />

      {/* Linked Sample Report Viewer Modal */}
      <ReportViewerModal
        report={selectedReport}
        isOpen={!!selectedReport}
        onClose={() => setSelectedReport(null)}
      />
    </div>
  )
}
