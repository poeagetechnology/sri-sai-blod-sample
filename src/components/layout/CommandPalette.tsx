import React, { useState, useEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Search,
  User,
  FileText,
  FlaskConical,
  ReceiptIndianRupee as Receipt,
  ArrowRight,
  X,
  Download,
  Printer,
  Eye,
  FileCheck2,
  Clock,
  MapPin,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useLaboratory } from '@/context/LaboratoryContext'
import { LabReport } from '@/types'
import { matchBillNumber } from '@/services/reportService'
import {
  formatPatientLocation,
  getDuplicateNameSet,
  isDuplicatePatientName,
} from '@/lib/utils'
import {
  buildPrintableReportHtml,
  downloadReportFile,
  printHtmlDocument,
} from '@/lib/documentExport'
import { ReportViewerModal } from '@/features/reports/ReportViewerModal'

interface CommandPaletteProps {
  isOpen: boolean
  onClose: () => void
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ isOpen, onClose }) => {
  const [query, setQuery] = useState('')
  const [previewReport, setPreviewReport] = useState<LabReport | null>(null)
  const navigate = useNavigate()
  const { profile, patients, orders, samples, reports, invoices } = useLaboratory()

  const duplicateNames = useMemo(() => getDuplicateNameSet(patients), [patients])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (isOpen) onClose()
        else {
          setQuery('')
        }
      }
      if (e.key === 'Escape' && isOpen) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  const q = query.trim().toLowerCase()

  const getPatientAddress = (patientId: string, fallback?: string) => {
    const p = patients.find((pt) => pt.id === patientId || pt.patientId === patientId)
    return p ? formatPatientLocation(p) : fallback || '-'
  }

  // Instant Bill # -> Sample Report Matches (e.g. "0001" or "INV-2026-000001")
  const matchedBillReports = useMemo(() => {
    if (!q) return []
    return invoices
      .filter((inv) => matchBillNumber(inv.invoiceNumber, q))
      .slice(0, 4)
      .map((inv) => {
        const linkedOrder = orders.find(
          (o) => o.id === inv.orderId || o.orderNumber === inv.orderNumber
        )
        const linkedSamples = samples.filter(
          (s) => s.orderId === inv.orderId || s.orderNumber === inv.orderNumber
        )
        const linkedReport = reports.find(
          (r) => r.orderId === inv.orderId || r.orderNumber === inv.orderNumber
        )
        const linkedPatient = patients.find(
          (p) => p.id === inv.patientId || p.patientId === inv.patientId
        )
        return {
          invoice: inv,
          order: linkedOrder,
          samples: linkedSamples,
          report: linkedReport,
          patient: linkedPatient,
        }
      })
  }, [q, invoices, orders, samples, reports, patients])

  const matchedPatients = q
    ? patients
        .filter(
          (p) =>
            p.fullName.toLowerCase().includes(q) ||
            p.mobileNumber.includes(q) ||
            p.patientId.toLowerCase().includes(q) ||
            p.address.toLowerCase().includes(q) ||
            p.city.toLowerCase().includes(q) ||
            p.pincode.includes(q)
        )
        .slice(0, 5)
    : []

  const matchedOrders = q
    ? orders
        .filter(
          (o) =>
            o.orderNumber.toLowerCase().includes(q) ||
            o.patientName.toLowerCase().includes(q) ||
            o.patientPhone.includes(q)
        )
        .slice(0, 3)
    : []

  const matchedSamples = q
    ? samples
        .filter(
          (s) =>
            s.accessionNumber.toLowerCase().includes(q) ||
            s.patientName.toLowerCase().includes(q) ||
            s.patientPhone.includes(q)
        )
        .slice(0, 3)
    : []

  const matchedInvoices = q
    ? invoices
        .filter(
          (i) =>
            matchBillNumber(i.invoiceNumber, q) ||
            i.patientName.toLowerCase().includes(q) ||
            i.patientPhone.includes(q)
        )
        .slice(0, 3)
    : []

  const handleSelect = (path: string) => {
    onClose()
    navigate(path)
  }

  const handleDirectDownload = (
    report: LabReport,
    invoiceNumber: string,
    patientAddress?: string
  ) => {
    downloadReportFile(report, profile, {
      invoiceNumber,
      patientAddress: patientAddress || report.patientAddress,
    })
  }

  const handleDirectPrint = (
    report: LabReport,
    invoiceNumber: string,
    patientAddress?: string
  ) => {
    const html = buildPrintableReportHtml(report, profile, {
      invoiceNumber,
      patientAddress: patientAddress || report.patientAddress,
    })
    printHtmlDocument(html)
  }

  return (
    <>
      {isOpen && (
        <AnimatePresence>
          <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            />

            {/* Command Box */}
            <motion.div
              initial={{ scale: 0.96, opacity: 0, y: -10 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: -10 }}
              transition={{ duration: 0.15 }}
              className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden z-10"
            >
              {/* Input */}
              <div className="flex items-center px-4 py-3.5 border-b border-slate-200">
                <Search className="w-5 h-5 text-teal-600 mr-3" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Enter Bill # (e.g. 0001), Patient Name/Phone, Sample #, or Report #..."
                  className="w-full text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
                {query && (
                  <button
                    onClick={() => setQuery('')}
                    className="p-1 text-slate-400 hover:text-slate-600"
                    aria-label="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Results list */}
              <div className="max-h-[28rem] overflow-y-auto p-2 divide-y divide-slate-100">
                {/* Quick Links */}
                {!q && (
                  <div className="p-2 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2">
                      Quick Actions & Instant Lookup
                    </span>
                    <div
                      onClick={() => handleSelect('/reports')}
                      className="flex items-center justify-between p-2 rounded-lg hover:bg-teal-50 hover:text-teal-900 cursor-pointer text-xs font-medium text-slate-700"
                    >
                      <div className="flex items-center gap-2.5">
                        <FileCheck2 className="w-4 h-4 text-teal-600" />
                        <span>Search Bill # & Download / Print Sample Reports</span>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                    <div
                      onClick={() => handleSelect('/billing')}
                      className="flex items-center justify-between p-2 rounded-lg hover:bg-teal-50 hover:text-teal-900 cursor-pointer text-xs font-medium text-slate-700"
                    >
                      <div className="flex items-center gap-2.5">
                        <Receipt className="w-4 h-4 text-teal-600" />
                        <span>POS Billing & Customizable Pricing Counter</span>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                    <div
                      onClick={() => handleSelect('/samples')}
                      className="flex items-center justify-between p-2 rounded-lg hover:bg-teal-50 hover:text-teal-900 cursor-pointer text-xs font-medium text-slate-700"
                    >
                      <div className="flex items-center gap-2.5">
                        <FlaskConical className="w-4 h-4 text-teal-600" />
                        <span>Blood Sample Tracking Lifecycles</span>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                  </div>
                )}

                {/* Instant Bill # -> Sample Report Retrieval */}
                {matchedBillReports.length > 0 && (
                  <div className="py-2 space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700 px-3 block">
                      Instant Bill & Sample Report Lookup ({matchedBillReports.length})
                    </span>
                    {matchedBillReports.map(({ invoice, order, samples: linkedSamples, report, patient }) => {
                      const addr = patient
                        ? formatPatientLocation(patient)
                        : invoice.patientAddress

                      return (
                        <div
                          key={invoice.id}
                          className="mx-1 p-3 rounded-xl border border-teal-200 bg-teal-50/40 text-xs space-y-2"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-bold text-teal-900">
                                  {invoice.invoiceNumber}
                                </span>
                                <span className="font-semibold text-slate-900">
                                  {invoice.patientName}
                                </span>
                                {isDuplicatePatientName(invoice.patientName, duplicateNames) && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                                    Same Name
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-600 mt-0.5 flex flex-wrap items-center gap-x-2">
                                <span className="font-mono">{invoice.patientPhone}</span>
                                <span>•</span>
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="w-3 h-3 text-slate-400" />
                                  {addr}
                                </span>
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5 font-mono">
                                Samples:{' '}
                                {linkedSamples.length > 0
                                  ? linkedSamples.map((s) => `${s.accessionNumber} (${s.status})`).join(', ')
                                  : order?.orderNumber || invoice.orderNumber}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {report ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onClose()
                                      setPreviewReport(report)
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-[11px]"
                                  >
                                    <Eye className="w-3.5 h-3.5 text-teal-600" />
                                    <span>Preview</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDirectDownload(report, invoice.invoiceNumber, addr)
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-teal-300 bg-white hover:bg-teal-50 text-teal-800 font-semibold text-[11px]"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>Download</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDirectPrint(report, invoice.invoiceNumber, addr)
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold text-[11px]"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                    <span>Print</span>
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSelect(`/results?orderId=${invoice.orderId}`)
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-100 text-amber-900 font-semibold text-[11px] hover:bg-amber-200"
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>
                                    Report Pending ({order?.orderStatus || 'In Progress'})
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* Matched Patients */}
                {matchedPatients.length > 0 && (
                  <div className="py-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-3">
                      Patients ({matchedPatients.length})
                    </span>
                    {matchedPatients.map((p) => (
                      <div
                        key={p.id}
                        onClick={() => handleSelect(`/patients/${p.id}`)}
                        className="flex items-center justify-between px-3 py-2 rounded-lg hover:bg-slate-100 cursor-pointer text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <User className="w-4 h-4 text-teal-600 shrink-0" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="font-semibold text-slate-900">{p.fullName}</p>
                              {isDuplicatePatientName(p.fullName, duplicateNames) && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                                  Same Name
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 truncate">
                              {p.patientId} • {p.mobileNumber} • {formatPatientLocation(p)}
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 font-mono text-slate-600 shrink-0">
                          Open Profile
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Matched Orders */}
                {matchedOrders.length > 0 && (
                  <div className="py-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-3">
                      Test Orders ({matchedOrders.length})
                    </span>
                    {matchedOrders.map((o) => (
                      <div
                        key={o.id}
                        onClick={() => handleSelect('/orders')}
                        className="flex items-center justify-between px-3 py-2 rounded-lg hover:bg-slate-100 cursor-pointer text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <FileText className="w-4 h-4 text-blue-600" />
                          <div>
                            <p className="font-semibold text-slate-900">{o.orderNumber}</p>
                            <p className="text-[11px] text-slate-500">
                              {o.patientName} ({o.patientPhone}) • {getPatientAddress(o.patientId, o.patientAddress)} • ₹{o.totalAmount}
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold">
                          {o.orderStatus}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Matched Samples */}
                {matchedSamples.length > 0 && (
                  <div className="py-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-3">
                      Specimen Samples ({matchedSamples.length})
                    </span>
                    {matchedSamples.map((s) => (
                      <div
                        key={s.id}
                        onClick={() => handleSelect('/samples')}
                        className="flex items-center justify-between px-3 py-2 rounded-lg hover:bg-slate-100 cursor-pointer text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <FlaskConical className="w-4 h-4 text-emerald-600" />
                          <div>
                            <p className="font-semibold text-slate-900">{s.accessionNumber}</p>
                            <p className="text-[11px] text-slate-500">
                              {s.patientName} ({s.patientPhone}) • {getPatientAddress(s.patientId, s.patientAddress)} • {s.tubeType}
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">
                          {s.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Matched Invoices */}
                {matchedInvoices.length > 0 && (
                  <div className="py-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-3">
                      Invoices ({matchedInvoices.length})
                    </span>
                    {matchedInvoices.map((inv) => (
                      <div
                        key={inv.id}
                        onClick={() => handleSelect('/billing/invoices')}
                        className="flex items-center justify-between px-3 py-2 rounded-lg hover:bg-slate-100 cursor-pointer text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <Receipt className="w-4 h-4 text-purple-600" />
                          <div>
                            <p className="font-semibold text-slate-900">{inv.invoiceNumber}</p>
                            <p className="text-[11px] text-slate-500">
                              {inv.patientName} ({inv.patientPhone}) • {getPatientAddress(inv.patientId, inv.patientAddress)} • ₹{inv.totalAmount}
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-purple-50 text-purple-700 font-semibold">
                          {inv.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {q &&
                  matchedBillReports.length === 0 &&
                  matchedPatients.length === 0 &&
                  matchedOrders.length === 0 &&
                  matchedSamples.length === 0 &&
                  matchedInvoices.length === 0 && (
                    <div className="p-8 text-center text-xs text-slate-400">
                      No records matching "{query}"
                    </div>
                  )}
              </div>
            </motion.div>
          </div>
        </AnimatePresence>
      )}

      <ReportViewerModal
        report={previewReport}
        isOpen={Boolean(previewReport)}
        onClose={() => setPreviewReport(null)}
      />
    </>
  )
}
