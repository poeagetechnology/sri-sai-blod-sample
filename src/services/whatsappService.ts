import { WhatsAppMessage, Invoice, LabReport, Patient } from '@/types'
import { storage } from '@/lib/storage'
import { auditService } from './auditService'
import { firebaseBackendService } from './firebaseBackendService'
import { formatINR } from '@/lib/utils'

export const whatsappService = {
  getMessages(): WhatsAppMessage[] {
    return storage.getWhatsAppLogs()
  },

  normalizePhoneNumber(phone: string): string {
    const digitsOnly = phone.replace(/\D/g, '')
    if (digitsOnly.length === 10) {
      return `91${digitsOnly}`
    }
    if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
      return digitsOnly
    }
    return digitsOnly
  },

  generateInvoiceWhatsAppUrl(patient: Patient, invoice: Invoice): string {
    const normalizedPhone = this.normalizePhoneNumber(patient.whatsappNumber || patient.mobileNumber)
    const profile = storage.getProfile()

    const text = `🏥 *${profile.name}*
📍 ${profile.addressLine1}, ${profile.city}
📞 Ph: ${profile.phoneNumbers.join(' / ')}
----------------------------------
Dear *${patient.fullName}*,
Thank you for visiting Sri Sai Sakthi Laboratory.

📄 *Bill / Invoice Details:*
• Invoice No: *${invoice.invoiceNumber}*
• OPD No: *${invoice.opdNumber}*
• Total Amount: *${formatINR(invoice.totalAmount)}*
• Amount Paid: *${formatINR(invoice.paidAmount)}*
• Balance Due: *${formatINR(invoice.balanceDue)}*
• Status: *${invoice.status.toUpperCase()}*

🔍 *Tests Ordered:*
${invoice.items.map((i) => `• ${i.description}: ${formatINR(i.netPrice)}`).join('\n')}

${invoice.balanceDue > 0 ? `⚠️ *Note:* Pending balance of ${formatINR(invoice.balanceDue)} can be cleared upon report collection.\n` : '✅ *Payment fully cleared. Thank you!*\n'}
View & download your official e-receipt:
https://srisaisakthilab.com/bill/${invoice.invoiceNumber}

_Home Collection Available: 98948 29088 / 95006 84371_`

    const encodedText = encodeURIComponent(text)
    return `https://wa.me/${normalizedPhone}?text=${encodedText}`
  },

  generateReportWhatsAppUrl(patient: Patient, report: LabReport): string {
    const normalizedPhone = this.normalizePhoneNumber(patient.whatsappNumber || patient.mobileNumber)
    const profile = storage.getProfile()

    const text = `🏥 *${profile.name}*
📍 ${profile.addressLine1}, ${profile.city}
📞 Ph: ${profile.phoneNumbers.join(' / ')}
----------------------------------
Dear *${patient.fullName}*,

Your diagnostic laboratory test report is now *APPROVED & RELEASED*.

📋 *Report Summary:*
• Report No: *${report.reportNumber}*
• Order No: *${report.orderNumber}*
• Referring Doctor: *${report.referredDoctor}*
• Verified By: *${report.verifiedBy} (${report.verifiedByTitle})*

📥 *Download Official Diagnostic Report (PDF):*
https://srisaisakthilab.com/verify/${report.reportNumber}

_Please discuss these results with your consulting physician._
_For inquiries or repeat tests: 98948 29088 / 95006 84371_`

    const encodedText = encodeURIComponent(text)
    return `https://wa.me/${normalizedPhone}?text=${encodedText}`
  },

  logManualMessage(
    patient: Patient,
    docType: WhatsAppMessage['documentType'],
    docId: string,
    docNumber: string,
    messageBody: string,
    staffName = 'Receptionist'
  ): WhatsAppMessage {
    const logs = storage.getWhatsAppLogs()
    const newMsg: WhatsAppMessage = {
      id: `wa-${Date.now()}`,
      recipientPhone: patient.whatsappNumber || patient.mobileNumber,
      recipientName: patient.fullName,
      documentType: docType,
      documentId: docId,
      documentNumber: docNumber,
      messageBody,
      status: 'Sent',
      deliveryMethod: 'Manual Link',
      sentAt: new Date().toISOString(),
      deliveredAt: new Date(Date.now() + 15000).toISOString(),
    }

    storage.saveWhatsAppLogs([newMsg, ...logs])
    if (firebaseBackendService.isConfigured()) {
      void firebaseBackendService.endpoints.sendWhatsAppMessage(newMsg)
    }
    auditService.log(
      staffName,
      'receptionist',
      'WHATSAPP_SHARED',
      docType === 'Invoice' ? 'Invoice' : 'Report',
      docNumber,
      `Shared ${docType} ${docNumber} with patient ${patient.fullName} via WhatsApp`
    )
    return newMsg
  },

  sendAutomatedCloudMessage(
    patient: Patient,
    docType: WhatsAppMessage['documentType'],
    docId: string,
    docNumber: string,
    staffName = 'System'
  ): WhatsAppMessage {
    const logs = storage.getWhatsAppLogs()
    const profile = storage.getProfile()

    const isConfigured = profile.whatsappCloudApiConfigured

    const newMsg: WhatsAppMessage = {
      id: `wa-cloud-${Date.now()}`,
      recipientPhone: patient.whatsappNumber || patient.mobileNumber,
      recipientName: patient.fullName,
      documentType: docType,
      documentId: docId,
      documentNumber: docNumber,
      messageBody: `[Automated Cloud WhatsApp Template: ${profile.whatsappTemplateName || 'standard'}] Sent ${docType} ${docNumber} with secure signed PDF download link.`,
      status: isConfigured ? 'Delivered' : 'Sent',
      deliveryMethod: 'Cloud API',
      sentAt: new Date().toISOString(),
      deliveredAt: isConfigured ? new Date().toISOString() : undefined,
    }

    storage.saveWhatsAppLogs([newMsg, ...logs])
    if (firebaseBackendService.isConfigured()) {
      void firebaseBackendService.endpoints.sendWhatsAppMessage(newMsg)
    }
    auditService.log(
      staffName,
      'admin',
      'WHATSAPP_CLOUD_DISPATCH',
      docType === 'Invoice' ? 'Invoice' : 'Report',
      docNumber,
      `Dispatched automated WhatsApp template to ${patient.fullName} (${patient.mobileNumber})`
    )
    return newMsg
  },
}
