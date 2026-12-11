import { format } from 'date-fns'
import { Invoice, InvoiceItem, PaymentTransaction, OpdVisit } from '@/types'
import { storage } from '@/lib/storage'
import { calculateGst, GstMode } from '@/lib/pricing'
import { auditService } from './auditService'
import { orderService } from './orderService'
import { opdService } from './opdService'
import { patientService } from './patientService'

export const billingService = {
  getInvoices(): Invoice[] {
    return storage.getInvoices()
  },

  getInvoiceById(id: string): Invoice | undefined {
    return storage.getInvoices().find((inv) => inv.id === id || inv.invoiceNumber === id)
  },

  getInvoiceByOrderId(orderId: string): Invoice | undefined {
    return storage.getInvoices().find((inv) => inv.orderId === orderId || inv.orderNumber === orderId)
  },

  createInvoice(
    opd: OpdVisit,
    orderId: string,
    orderNumber: string,
    items: InvoiceItem[],
    discountAmount: number,
    gstMode: GstMode,
    initialPayment: {
      amount: number
      method: PaymentTransaction['paymentMethod']
      reference?: string
      notes?: string
    } | null,
    staffName = 'Receptionist'
  ): Invoice {
    const invoices = storage.getInvoices()
    const nextSeq = invoices.length + 1
    const invoiceNumber = `INV-2026-${String(nextSeq).padStart(6, '0')}`

    const subtotal = items.reduce((sum, item) => sum + item.netPrice, 0)
    const taxableAmount = Math.max(0, subtotal - discountAmount)
    const { taxAmount, taxPercent } = calculateGst(items, discountAmount, gstMode)
    const totalAmount = taxableAmount + taxAmount

    const invoiceId = `inv-${Date.now()}-${nextSeq}`
    const transactions: PaymentTransaction[] = []

    let paidAmount = 0
    if (initialPayment && initialPayment.amount > 0) {
      paidAmount = Math.min(totalAmount, initialPayment.amount)
      transactions.push({
        id: `pay-${Date.now()}-1`,
        invoiceId,
        amount: paidAmount,
        paymentMethod: initialPayment.method,
        referenceNumber: initialPayment.reference || `TXN-${Date.now().toString().slice(-6)}`,
        receivedAt: new Date().toISOString(),
        receivedBy: staffName,
        notes: initialPayment.notes,
      })
    }

    const balanceDue = Math.max(0, totalAmount - paidAmount)
    const status: Invoice['status'] =
      balanceDue === 0 ? 'Paid' : paidAmount > 0 ? 'Partially Paid' : 'Unpaid'

    const resolvedAddress =
      opd.patientAddress || patientService.getPatientLocation(opd.patientId)

    const newInvoice: Invoice = {
      id: invoiceId,
      invoiceNumber,
      orderId,
      orderNumber,
      opdNumber: opd.opdNumber,
      patientId: opd.patientId,
      patientName: opd.patientName,
      patientPhone: opd.patientPhone,
      patientAddress: resolvedAddress,
      items,
      subtotal,
      discountAmount,
      discountPercent: subtotal > 0 ? Math.round((discountAmount / subtotal) * 100) : 0,
      taxAmount,
      taxPercent,
      totalAmount,
      paidAmount,
      balanceDue,
      status,
      createdAt: new Date().toISOString(),
      createdBy: staffName,
      paymentTransactions: transactions,
    }

    storage.saveInvoices([newInvoice, ...invoices])
    opdService.updateVisitStatus(opd.id, opd.status, orderId, invoiceId)
    orderService.updateBillingStatus(
      orderId,
      status === 'Paid' ? 'Paid' : status === 'Partially Paid' ? 'Partially Paid' : 'Unpaid'
    )

    auditService.log(
      staffName,
      'receptionist',
      'CREATE_INVOICE',
      'Invoice',
      invoiceNumber,
      `Issued invoice ${invoiceNumber} for ₹${totalAmount} (Paid: ₹${paidAmount}, Balance: ₹${balanceDue})`
    )

    return newInvoice
  },

  recordAdditionalPayment(
    invoiceId: string,
    amount: number,
    paymentMethod: PaymentTransaction['paymentMethod'],
    referenceNumber: string,
    staffName: string,
    notes?: string
  ): Invoice | undefined {
    const invoices = storage.getInvoices()
    const index = invoices.findIndex((i) => i.id === invoiceId || i.invoiceNumber === invoiceId)
    if (index === -1) return undefined

    const inv = invoices[index]
    const validAmount = Math.min(inv.balanceDue, amount)
    if (validAmount <= 0) return inv

    const newTx: PaymentTransaction = {
      id: `pay-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      invoiceId: inv.id,
      amount: validAmount,
      paymentMethod,
      referenceNumber: referenceNumber || `REC-${Date.now().toString().slice(-6)}`,
      receivedAt: new Date().toISOString(),
      receivedBy: staffName,
      notes,
    }

    inv.paymentTransactions = [...inv.paymentTransactions, newTx]
    inv.paidAmount += validAmount
    inv.balanceDue = Math.max(0, inv.totalAmount - inv.paidAmount)
    inv.status = inv.balanceDue === 0 ? 'Paid' : 'Partially Paid'

    invoices[index] = inv
    storage.saveInvoices(invoices)

    orderService.updateBillingStatus(inv.orderId, inv.status === 'Paid' ? 'Paid' : 'Partially Paid')

    auditService.log(
      staffName,
      'accounts',
      'RECORD_PAYMENT',
      'Invoice',
      inv.invoiceNumber,
      `Collected ₹${validAmount} via ${paymentMethod} for ${inv.invoiceNumber}. Remaining balance: ₹${inv.balanceDue}`
    )

    return inv
  },

  cancelInvoice(invoiceId: string, reason: string, staffName: string): Invoice | undefined {
    const invoices = storage.getInvoices()
    const index = invoices.findIndex((i) => i.id === invoiceId || i.invoiceNumber === invoiceId)
    if (index === -1) return undefined

    const inv = invoices[index]
    inv.status = 'Cancelled'
    inv.cancelledAt = new Date().toISOString()
    inv.cancellationReason = reason

    invoices[index] = inv
    storage.saveInvoices(invoices)

    auditService.log(
      staffName,
      'accounts',
      'CANCEL_INVOICE',
      'Invoice',
      inv.invoiceNumber,
      `Cancelled invoice ${inv.invoiceNumber}: ${reason}`
    )

    return inv
  },

  recordRefund(invoiceId: string, refundAmount: number, reason: string, staffName: string): Invoice | undefined {
    const invoices = storage.getInvoices()
    const index = invoices.findIndex((i) => i.id === invoiceId || i.invoiceNumber === invoiceId)
    if (index === -1) return undefined

    const inv = invoices[index]
    inv.refundAmount = refundAmount
    inv.refundReason = reason
    inv.status = 'Refunded'

    invoices[index] = inv
    storage.saveInvoices(invoices)

    auditService.log(
      staffName,
      'accounts',
      'REFUND_INVOICE',
      'Invoice',
      inv.invoiceNumber,
      `Refunded ₹${refundAmount} for ${inv.invoiceNumber}: ${reason}`
    )

    return inv
  },

  getDailyCollections(dateStr?: string) {
    const targetDate = dateStr || format(new Date(), 'yyyy-MM-dd')
    const invoices = storage.getInvoices()
    const allTxs: PaymentTransaction[] = []

    for (const inv of invoices) {
      for (const tx of inv.paymentTransactions) {
        const parsed = new Date(tx.receivedAt)
        const txDate = Number.isNaN(parsed.getTime()) ? '' : format(parsed, 'yyyy-MM-dd')
        if (txDate === targetDate || tx.receivedAt.startsWith(targetDate)) {
          allTxs.push(tx)
        }
      }
    }

    const totalCollected = allTxs.reduce((sum, tx) => sum + tx.amount, 0)
    const byMethod = allTxs.reduce((acc, tx) => {
      acc[tx.paymentMethod] = (acc[tx.paymentMethod] || 0) + tx.amount
      return acc
    }, {} as Record<string, number>)

    return {
      targetDate,
      totalCollected,
      transactionCount: allTxs.length,
      byMethod,
      transactions: allTxs,
    }
  },
}
