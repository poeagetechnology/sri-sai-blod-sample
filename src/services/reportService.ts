import {
  LabReport,
  LabOrder,
  TestResultRecord,
  StaffUser,
  Invoice,
  BloodSample,
  Patient,
} from '@/types'
import { storage } from '@/lib/storage'
import { auditService } from './auditService'
import { orderService } from './orderService'
import { sampleService } from './sampleService'
import { patientService } from './patientService'

export interface BillReportLookupResult {
  invoice: Invoice
  order?: LabOrder
  samples: BloodSample[]
  report?: LabReport
  patient?: Patient
}

export function matchBillNumber(invoiceNumber: string, query: string): boolean {
  const cleanQuery = query.trim().toLowerCase()
  if (!cleanQuery) return false

  const normalizedInvoice = invoiceNumber.toLowerCase()
  const digitsOnlyQuery = cleanQuery.replace(/[^0-9]/g, '')
  const isNumericQuery =
    /^\d+$/.test(cleanQuery) || (/^\d+$/.test(digitsOnlyQuery) && cleanQuery.startsWith('#'))

  // Match numeric bill shortcut strictly against the trailing sequence number
  // (e.g. "0001", "1", "#0001" matches "INV-2026-000001" but NOT "INV-2026-000011")
  if (isNumericQuery) {
    const queryNum = Number.parseInt(digitsOnlyQuery, 10)
    const lastSegment = normalizedInvoice.split('-').pop() || ''
    const invoiceSeqNum = Number.parseInt(lastSegment, 10)
    if (!Number.isNaN(queryNum) && !Number.isNaN(invoiceSeqNum)) {
      return invoiceSeqNum === queryNum
    }
    return false
  }

  return normalizedInvoice.includes(cleanQuery)
}

export const reportService = {
  getReports(): LabReport[] {
    return storage.getReports()
  },

  getReportById(id: string): LabReport | undefined {
    return storage.getReports().find((r) => r.id === id || r.reportNumber === id)
  },

  getReportByOrderId(orderId: string): LabReport | undefined {
    return storage.getReports().find((r) => r.orderId === orderId || r.orderNumber === orderId)
  },

  getReportByInvoice(invoice: Invoice): LabReport | undefined {
    return storage.getReports().find(
      (r) => r.orderId === invoice.orderId || r.orderNumber === invoice.orderNumber
    )
  },

  findByBillQuery(query: string): BillReportLookupResult[] {
    const cleanQuery = query.trim()
    if (!cleanQuery) return []

    const invoices = storage.getInvoices()
    const orders = storage.getOrders()
    const samples = storage.getSamples()
    const reports = storage.getReports()
    const patients = storage.getPatients()

    const matchedInvoices = invoices.filter((inv) => matchBillNumber(inv.invoiceNumber, cleanQuery))
    return matchedInvoices.map((invoice) => {
      const order = orders.find(
        (o) => o.id === invoice.orderId || o.orderNumber === invoice.orderNumber
      )
      const linkedSamples = samples.filter(
        (s) => s.orderId === invoice.orderId || s.orderNumber === invoice.orderNumber
      )
      const report = reports.find(
        (r) => r.orderId === invoice.orderId || r.orderNumber === invoice.orderNumber
      )
      const patient = patients.find(
        (p) => p.id === invoice.patientId || p.patientId === invoice.patientId
      )
      return { invoice, order, samples: linkedSamples, report, patient }
    })
  },

  generateAndReleaseReport(
    order: LabOrder,
    results: TestResultRecord[],
    approver: StaffUser,
    sampleAccessions: string[]
  ): LabReport {
    const reports = storage.getReports()
    const nextSeq = reports.length + 1
    const reportNumber = `REP-2026-${String(nextSeq).padStart(6, '0')}`

    // Ensure results are approved
    const approvedResults = results.map((r) => ({
      ...r,
      status: 'Approved' as const,
      reviewedBy: approver.name,
      reviewedAt: new Date().toISOString(),
    }))

    const resolvedAddress =
      order.patientAddress || patientService.getPatientLocation(order.patientId)

    const newReport: LabReport = {
      id: `rep-${Date.now()}-${nextSeq}`,
      reportNumber,
      orderId: order.id,
      orderNumber: order.orderNumber,
      patientId: order.patientId,
      patientName: order.patientName,
      patientAge: order.patientAge,
      patientGender: order.patientGender,
      patientPhone: order.patientPhone,
      patientAddress: resolvedAddress,
      opdNumber: order.opdNumber,
      referredDoctor: order.referredDoctor,
      sampleAccessions,
      collectionDate: new Date().toISOString(),
      reportDate: new Date().toISOString(),
      testResults: approvedResults,
      status: 'Released',
      verifiedBy: approver.name,
      verifiedByTitle: approver.title || 'Consultant Clinical Pathologist',
      signatureText: approver.signature || approver.name,
      version: 1,
      isAmended: false,
      qrVerificationCode: `https://srisaisakthilab.com/verify/${reportNumber}`,
    }

    storage.saveReports([newReport, ...reports])

    // Update order status to Completed
    orderService.updateOrderStatus(order.id, 'Completed')

    // Mark samples as Report Released
    for (const smpId of sampleAccessions) {
      sampleService.updateSampleStatus(smpId, 'Report Released', approver.name, undefined, 'Report verified and issued.')
    }

    auditService.log(
      approver.name,
      'approver',
      'RELEASE_REPORT',
      'Report',
      reportNumber,
      `Approved and released diagnostic report ${reportNumber} for ${order.patientName}`
    )

    return newReport
  },

  amendReport(
    reportId: string,
    updatedResults: TestResultRecord[],
    reason: string,
    approver: StaffUser
  ): LabReport | undefined {
    const reports = storage.getReports()
    const reportIndex = reports.findIndex((r) => r.id === reportId || r.reportNumber === reportId)
    if (reportIndex === -1) return undefined

    const current = reports[reportIndex]
    const amended: LabReport = {
      ...current,
      testResults: updatedResults,
      version: current.version + 1,
      isAmended: true,
      amendmentReason: reason,
      reportDate: new Date().toISOString(),
      verifiedBy: approver.name,
      verifiedByTitle: approver.title,
    }

    reports[reportIndex] = amended
    storage.saveReports(reports)

    auditService.log(
      approver.name,
      'approver',
      'AMEND_REPORT',
      'Report',
      amended.reportNumber,
      `Amended report to version ${amended.version}: ${reason}`
    )

    return amended
  },
}
