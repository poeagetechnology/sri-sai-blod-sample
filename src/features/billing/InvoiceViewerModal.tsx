import React from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { QrCodeViewer } from '@/components/ui/QrCodeViewer'
import { Invoice } from '@/types'
import { useLaboratory } from '@/context/LaboratoryContext'
import { whatsappService } from '@/services/whatsappService'
import {
  Printer,
  Share2,
} from 'lucide-react'
import { formatINR, formatDateTime, formatPatientLocation } from '@/lib/utils'
import {
  buildPrintableInvoiceHtml,
  printHtmlDocument,
  sanitizeCustomHtml,
} from '@/lib/documentExport'

interface InvoiceViewerModalProps {
  invoice: Invoice | null
  isOpen: boolean
  onClose: () => void
}

export const InvoiceViewerModal: React.FC<InvoiceViewerModalProps> = ({ invoice, isOpen, onClose }) => {
  const { profile, patients } = useLaboratory()

  if (!invoice) return null

  const patient = patients.find((p) => p.id === invoice.patientId || p.patientId === invoice.patientId)
  const resolvedAddress = patient ? formatPatientLocation(patient) : invoice.patientAddress

  const tpl = profile.printTemplate
  const useCustomTemplate = Boolean(tpl && tpl.mode !== 'standard' && tpl.useCustomTemplateOnInvoices)

  const handlePrint = () => {
    const html = buildPrintableInvoiceHtml(invoice, profile, resolvedAddress)
    printHtmlDocument(html)
  }

  const handleWhatsAppSend = () => {
    if (patient) {
      const url = whatsappService.generateInvoiceWhatsAppUrl(patient, invoice)
      whatsappService.logManualMessage(
        patient,
        'Invoice',
        invoice.id,
        invoice.invoiceNumber,
        `Shared bill ${invoice.invoiceNumber} for Rs. ${invoice.totalAmount}`
      )
      window.open(url, '_blank')
    } else {
      const genericUrl = `https://wa.me/91${invoice.patientPhone}?text=${encodeURIComponent(
        `Dear ${invoice.patientName}, your invoice ${invoice.invoiceNumber} from Sri Sai Sakthi Lab for Rs. ${invoice.totalAmount} is generated. Status: ${invoice.status}`
      )}`
      window.open(genericUrl, '_blank')
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Official Laboratory Billing Receipt"
      subtitle={`Tax invoice & receipt for ${invoice.invoiceNumber}`}
      maxWidth="2xl"
    >
      <div className="space-y-6">
        {/* Actions bar */}
        <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-xl no-print">
          <div className="flex items-center gap-2">
            <Badge
              variant={invoice.status === 'Paid' ? 'emerald' : invoice.status === 'Partially Paid' ? 'amber' : 'rose'}
              size="md"
            >
              {invoice.status}
            </Badge>
            <span className="text-xs text-slate-500 font-mono">{invoice.invoiceNumber}</span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={<Share2 className="w-3.5 h-3.5 text-teal-600" />}
              onClick={handleWhatsAppSend}
            >
              Send via WhatsApp
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<Printer className="w-4 h-4" />}
              onClick={handlePrint}
            >
              Print Receipt
            </Button>
          </div>
        </div>

        {/* Printable Invoice Container */}
        <div
          id="printable-invoice"
          className="bg-white p-6 border border-slate-300 rounded-2xl shadow-xs print:border-none print:shadow-none print:p-0 space-y-5 text-slate-900"
        >
          {/* Header with custom or standard branding */}
          {useCustomTemplate && tpl?.mode === 'custom_html' && tpl.customHeaderHtml ? (
            <div dangerouslySetInnerHTML={{ __html: sanitizeCustomHtml(tpl.customHeaderHtml) }} />
          ) : (
            <>
              {useCustomTemplate && tpl?.mode === 'custom_letterhead' && tpl.customHeaderImageDataUrl && (
                <div className="mb-2">
                  <img
                    src={tpl.customHeaderImageDataUrl}
                    alt={`${profile.name} Custom Letterhead`}
                    className="w-full max-h-36 object-contain"
                  />
                </div>
              )}

              {(!useCustomTemplate ||
                tpl?.mode !== 'custom_letterhead' ||
                tpl.showStandardHeaderWithBanner) && (
                <div className="border-b-2 border-teal-800 pb-4 flex flex-col sm:flex-row items-start justify-between gap-3">
                  <div>
                    <h1 className="text-lg sm:text-xl font-black text-teal-900 tracking-tight leading-tight">
                      {profile.name}
                    </h1>
                    <p className="text-xs text-slate-600 mt-1 font-medium">
                      {profile.addressLine1}, {profile.city} - {profile.pincode}
                    </p>
                    <p className="text-[11px] text-teal-700 font-semibold">
                      {profile.branchName} • 24/7 Hours • Home Collection
                    </p>
                  </div>

                  <div className="text-left sm:text-right shrink-0 text-xs space-y-0.5">
                    <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-900 font-bold border border-teal-200 inline-block mb-1">
                      BILL RECEIPT
                    </span>
                    <p className="font-mono font-bold text-slate-900">{invoice.invoiceNumber}</p>
                    <p className="text-slate-600">{formatDateTime(invoice.createdAt)}</p>
                    <p className="text-slate-600">Ph: {profile.phoneNumbers.join(', ')}</p>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Patient Details */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Patient & Location</span>
              <span className="font-bold text-slate-900 text-sm">{invoice.patientName}</span>
              <span className="block text-[11px] text-slate-600 font-mono">Mobile: {invoice.patientPhone}</span>
              <span className="block text-[11px] text-slate-600">{resolvedAddress}</span>
            </div>

            <div className="text-right">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Identifiers</span>
              <span className="font-mono font-semibold text-slate-800 block">Bill: {invoice.invoiceNumber}</span>
              <span className="font-mono font-semibold text-slate-800 block">PID: {invoice.patientId}</span>
              <span className="font-mono font-semibold text-teal-800 block">OPD: {invoice.opdNumber}</span>
            </div>
          </div>

          {/* Itemized Table */}
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200">
              <tr>
                <th className="py-2 px-3">#</th>
                <th className="py-2 px-3">Investigation Description</th>
                <th className="py-2 px-3 text-right">MRP</th>
                <th className="py-2 px-3 text-right">Price</th>
                <th className="py-2 px-3 text-right">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoice.items.map((item, idx) => (
                <tr key={item.id || idx}>
                  <td className="py-2.5 px-3 text-slate-400 font-mono">{idx + 1}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-800">
                    {item.description}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-slate-500">
                    {item.mrp !== undefined ? formatINR(item.mrp) : '-'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                    {formatINR(item.unitPrice)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                    {formatINR(item.netPrice)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals Summary */}
          <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4 text-xs">
            {/* Left QR & Payments List */}
            <div className="flex items-center gap-3">
              <QrCodeViewer
                value={`https://srisaisakthilab.com/bill/${invoice.invoiceNumber}`}
                size={70}
              />
              <div className="text-[10px] text-slate-500 space-y-0.5">
                <p className="font-semibold text-slate-700">Digital Bill Authentication</p>
                <p>Issued by: {invoice.createdBy}</p>
                {invoice.paymentTransactions.map((tx, idx) => (
                  <p key={idx} className="font-mono text-emerald-700 font-medium">
                    • Paid {formatINR(tx.amount)} via {tx.paymentMethod}
                  </p>
                ))}
              </div>
            </div>

            {/* Right Totals Box */}
            <div className="w-full sm:w-64 space-y-1 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal:</span>
                <span className="font-mono">{formatINR(invoice.subtotal)}</span>
              </div>
              {invoice.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Authorized Discount:</span>
                  <span className="font-mono">- {formatINR(invoice.discountAmount)}</span>
                </div>
              )}
              {invoice.taxAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>GST ({invoice.taxPercent}%):</span>
                  <span className="font-mono">{formatINR(invoice.taxAmount)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-slate-900 text-sm pt-1 border-t border-slate-200">
                <span>Total Amount:</span>
                <span className="font-mono">{formatINR(invoice.totalAmount)}</span>
              </div>
              <div className="flex justify-between font-semibold text-emerald-800">
                <span>Amount Paid:</span>
                <span className="font-mono">{formatINR(invoice.paidAmount)}</span>
              </div>
              <div className="flex justify-between font-bold text-amber-800 pt-0.5 border-t border-slate-200">
                <span>Balance Due:</span>
                <span className="font-mono">{formatINR(invoice.balanceDue)}</span>
              </div>
            </div>
          </div>

          <div className="pt-2 text-center text-[10px] text-slate-400 border-t border-slate-100">
            Thank you for choosing {profile.name}. For inquiries: {profile.phoneNumbers.join(' / ')}
          </div>

          {useCustomTemplate && tpl?.mode === 'custom_html' && tpl.customFooterHtml && (
            <div dangerouslySetInnerHTML={{ __html: tpl.customFooterHtml }} />
          )}
          {useCustomTemplate && tpl?.mode === 'custom_letterhead' && tpl.customFooterImageDataUrl && (
            <div className="pt-2">
              <img
                src={tpl.customFooterImageDataUrl}
                alt="Custom Footer Banner"
                className="w-full max-h-24 object-contain"
              />
            </div>
          )}
        </div>

        <div className="flex justify-end pt-2 no-print">
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  )
}
