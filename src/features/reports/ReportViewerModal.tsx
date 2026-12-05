import React from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { QrCodeViewer } from '@/components/ui/QrCodeViewer'
import { LabReport } from '@/types'
import { useLaboratory } from '@/context/LaboratoryContext'
import { whatsappService } from '@/services/whatsappService'
import {
  Printer,
  Share2,
  Download,
  CheckCircle2,
} from 'lucide-react'
import { formatDateTime, formatPatientLocation } from '@/lib/utils'
import {
  buildPrintableReportHtml,
  downloadReportFile,
  printHtmlDocument,
  sanitizeCustomHtml,
} from '@/lib/documentExport'

interface ReportViewerModalProps {
  report: LabReport | null
  isOpen: boolean
  onClose: () => void
}

export const ReportViewerModal: React.FC<ReportViewerModalProps> = ({ report, isOpen, onClose }) => {
  const { profile, patients, invoices } = useLaboratory()

  if (!report) return null

  const patient = patients.find((p) => p.id === report.patientId || p.patientId === report.patientId)
  const linkedInvoice = invoices.find(
    (inv) => inv.orderId === report.orderId || inv.orderNumber === report.orderNumber
  )
  const resolvedAddress = patient ? formatPatientLocation(patient) : report.patientAddress

  const tpl = profile.printTemplate
  const useCustomTemplate = Boolean(tpl && tpl.mode !== 'standard' && tpl.useCustomTemplateOnReports)

  const handlePrint = () => {
    const html = buildPrintableReportHtml(report, profile, {
      invoiceNumber: linkedInvoice?.invoiceNumber,
      patientAddress: resolvedAddress,
    })
    printHtmlDocument(html)
  }

  const handleDownload = () => {
    downloadReportFile(report, profile, {
      invoiceNumber: linkedInvoice?.invoiceNumber,
      patientAddress: resolvedAddress,
    })
  }

  const handleShareWhatsApp = () => {
    if (patient) {
      const url = whatsappService.generateReportWhatsAppUrl(patient, report)
      whatsappService.logManualMessage(
        patient,
        'Report',
        report.id,
        report.reportNumber,
        `Shared diagnostic report ${report.reportNumber}`
      )
      window.open(url, '_blank')
    } else {
      const genericUrl = `https://wa.me/91${report.patientPhone}?text=${encodeURIComponent(
        `Dear ${report.patientName}, your test report ${report.reportNumber} from Sri Sai Sakthi Lab is ready: ${report.qrVerificationCode}`
      )}`
      window.open(genericUrl, '_blank')
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Official Laboratory Diagnostic Report"
      subtitle={`Previewing report ${report.reportNumber} for ${report.patientName}`}
      maxWidth="4xl"
    >
      <div className="space-y-6">
        {/* Actions bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl no-print">
          <div className="flex items-center gap-2">
            <Badge variant="emerald" size="md">
              <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
              Verified & Released
            </Badge>
            <span className="text-xs text-slate-500 font-mono">Version {report.version}.0</span>
            {linkedInvoice && (
              <Badge variant="teal" size="sm">
                Bill: {linkedInvoice.invoiceNumber}
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={<Share2 className="w-3.5 h-3.5 text-teal-600" />}
              onClick={handleShareWhatsApp}
            >
              Share via WhatsApp
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<Download className="w-4 h-4 text-teal-700" />}
              onClick={handleDownload}
            >
              Download Report
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<Printer className="w-4 h-4" />}
              onClick={handlePrint}
            >
              Print A4 Report
            </Button>
          </div>
        </div>

        {/* Printable Diagnostic Report Layout */}
        <div
          id="printable-report"
          className="bg-white p-8 border border-slate-300 rounded-2xl shadow-xs print:border-none print:shadow-none print:p-0 space-y-6 text-slate-900"
        >
          {/* Diagnostic Centre Letterhead (Custom Template or Standard) */}
          {useCustomTemplate && tpl?.mode === 'custom_html' && tpl.customHeaderHtml ? (
            <div dangerouslySetInnerHTML={{ __html: sanitizeCustomHtml(tpl.customHeaderHtml) }} />
          ) : (
            <>
              {useCustomTemplate && tpl?.mode === 'custom_letterhead' && tpl.customHeaderImageDataUrl && (
                <div className="mb-2">
                  <img
                    src={tpl.customHeaderImageDataUrl}
                    alt={`${profile.name} Custom Letterhead`}
                    className="w-full max-h-40 object-contain"
                  />
                </div>
              )}

              {(!useCustomTemplate ||
                tpl?.mode !== 'custom_letterhead' ||
                tpl.showStandardHeaderWithBanner) && (
                <div className="border-b-2 border-teal-800 pb-4 flex flex-col sm:flex-row items-start justify-between gap-4">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-teal-900 tracking-tight leading-tight">
                      {profile.name}
                    </h1>
                    <p className="text-xs text-slate-600 mt-1 font-medium">
                      {profile.addressLine1}, {profile.city} - {profile.pincode}
                    </p>
                    <p className="text-[11px] text-teal-700 font-semibold mt-0.5">
                      {profile.branchName} • 24/7 Hours • Home Collection Available
                    </p>
                  </div>

                  <div className="text-left sm:text-right shrink-0">
                    <div className="inline-block p-1.5 bg-teal-50 border border-teal-200 rounded-lg text-left text-[11px] space-y-0.5">
                      <p className="text-teal-900 font-bold">Phone: {profile.phoneNumbers.join(' / ')}</p>
                      <p className="text-slate-600">Email: {profile.email}</p>
                      <p className="text-slate-600">Reg No: {profile.licenseNumber}</p>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Patient Demographics & Accession Header */}
          <div className="p-4 bg-slate-50/80 border border-slate-200 rounded-xl grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Patient Name</span>
              <span className="font-bold text-slate-900 text-sm">{report.patientName}</span>
              <span className="block text-[11px] text-slate-500">{report.patientAge} Y / {report.patientGender}</span>
              <span className="block text-[11px] font-mono text-slate-600">Ph: {report.patientPhone}</span>
            </div>

            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Location & IDs</span>
              <span className="font-semibold text-slate-800 block">{resolvedAddress}</span>
              <span className="block font-mono text-[11px] text-slate-700">{report.patientId}</span>
              <span className="block font-mono text-[11px] text-slate-600">{report.opdNumber}</span>
            </div>

            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Referred By</span>
              <span className="font-semibold text-slate-800">{report.referredDoctor}</span>
              {linkedInvoice && (
                <span className="block font-mono text-[11px] text-teal-800 mt-0.5">
                  Bill: {linkedInvoice.invoiceNumber}
                </span>
              )}
              <span className="block font-mono text-[11px] text-slate-500">
                Sample: {report.sampleAccessions.join(', ') || report.orderNumber}
              </span>
            </div>

            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Report No & Date</span>
              <span className="font-mono font-bold text-teal-800">{report.reportNumber}</span>
              <span className="block text-[11px] text-slate-600">{formatDateTime(report.reportDate)}</span>
            </div>
          </div>

          {/* Test Results Sections */}
          <div className="space-y-6">
            {report.testResults.map((record) => (
              <div key={record.id} className="space-y-2">
                <div className="flex items-center justify-between border-b border-slate-300 pb-1.5 pt-2">
                  <h3 className="font-bold text-sm text-teal-900 tracking-wide uppercase">
                    {record.testName} ({record.testCode})
                  </h3>
                  <span className="text-[11px] text-slate-500 font-medium">
                    Method: {record.processingLab}
                  </span>
                </div>

                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">Test Investigation</th>
                      <th className="py-2 px-3 text-right">Observed Value</th>
                      <th className="py-2 px-3">Unit</th>
                      <th className="py-2 px-3">Biological Reference Range</th>
                      <th className="py-2 px-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {record.results.map((param, pIdx) => (
                      <tr key={pIdx} className="hover:bg-slate-50/50">
                        <td className="py-2.5 px-3 font-medium text-slate-800">
                          {param.parameterName}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                          {param.measuredValue}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600">{param.unit || '-'}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-600 text-[11px]">
                          {param.referenceRangeText}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                              param.flag === 'Normal'
                                ? 'bg-emerald-100 text-emerald-800'
                                : param.flag === 'Critical'
                                ? 'bg-rose-100 text-rose-800 font-black'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {param.flag.toUpperCase()}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>

          {/* Clinical Footer & Pathologist Signature */}
          <div className="pt-6 border-t-2 border-slate-300 mt-8 flex flex-col sm:flex-row items-end justify-between gap-6">
            {/* QR verification & Disclaimers */}
            <div className="flex items-center gap-4">
              <QrCodeViewer
                value={report.qrVerificationCode}
                size={80}
              />
              <div className="text-[10px] text-slate-500 max-w-sm space-y-0.5">
                <p className="font-semibold text-slate-700">Digital Report Authentication</p>
                <p>Scan QR code with smartphone to verify authenticity online.</p>
                <p className="italic">Results relate strictly to the sample received and tested.</p>
              </div>
            </div>

            {/* Pathologist Electronic Signature */}
            <div className="text-right">
              <div className="font-serif italic font-bold text-base text-teal-900 mb-1">
                {report.signatureText}
              </div>
              <div className="border-t border-slate-400 pt-1">
                <p className="text-xs font-bold text-slate-900">{report.verifiedBy}</p>
                <p className="text-[11px] text-slate-600">{report.verifiedByTitle}</p>
                <p className="text-[10px] text-teal-700 font-medium">{profile.name}</p>
              </div>
            </div>
          </div>

          {useCustomTemplate && tpl?.mode === 'custom_html' && tpl.customFooterHtml && (
            <div dangerouslySetInnerHTML={{ __html: sanitizeCustomHtml(tpl.customFooterHtml) }} />
          )}
          {useCustomTemplate && tpl?.mode === 'custom_letterhead' && tpl.customFooterImageDataUrl && (
            <div className="pt-2">
              <img
                src={tpl.customFooterImageDataUrl}
                alt="Custom Footer Banner"
                className="w-full max-h-28 object-contain"
              />
            </div>
          )}
        </div>

        {/* Modal footer close */}
        <div className="flex justify-end pt-2 no-print">
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  )
}
