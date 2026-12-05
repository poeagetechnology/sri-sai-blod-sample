import {
  format,
  startOfDay,
  endOfDay,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  parseISO,
} from 'date-fns'
import { Invoice, LabOrder, LabReport, LaboratoryProfile, Patient } from '@/types'
import { escapeCsvCell, formatDate, formatDateTime, formatINR, triggerBlobDownload } from '@/lib/utils'
import { printHtmlDocument, sanitizeCustomHtml } from '@/lib/documentExport'

export type SummaryPeriod = 'daily' | 'weekly' | 'monthly'

export interface PeriodSummaryReport {
  period: SummaryPeriod
  periodLabel: string
  rangeLabel: string
  startIso: string
  endIso: string
  invoiceCount: number
  orderCount: number
  reportCount: number
  uniquePatientsCount: number
  grossSubtotal: number
  totalDiscount: number
  totalTax: number
  netBilled: number
  totalCollected: number
  outstandingBalance: number
  cancelledCount: number
  paymentBreakdown: Record<'Cash' | 'UPI' | 'Card' | 'Bank Transfer', number>
  topTests: { name: string; count: number; revenue: number }[]
  invoices: Invoice[]
}

function getPeriodBounds(period: SummaryPeriod, anchorDate: string): {
  start: Date
  end: Date
  periodLabel: string
  fileSlug: string
} {
  let baseDate: Date
  if (period === 'monthly') {
    const normalized = /^\d{4}-\d{2}$/.test(anchorDate) ? `${anchorDate}-01` : anchorDate
    baseDate = parseISO(normalized)
    if (Number.isNaN(baseDate.getTime())) baseDate = new Date()
    const start = startOfMonth(baseDate)
    const end = endOfMonth(baseDate)
    return {
      start,
      end,
      periodLabel: `Monthly Summary — ${format(start, 'MMMM yyyy')}`,
      fileSlug: `Monthly_${format(start, 'yyyy-MM')}`,
    }
  }

  baseDate = parseISO(anchorDate)
  if (Number.isNaN(baseDate.getTime())) baseDate = new Date()

  if (period === 'weekly') {
    const start = startOfWeek(baseDate, { weekStartsOn: 1 })
    const end = endOfWeek(baseDate, { weekStartsOn: 1 })
    return {
      start,
      end,
      periodLabel: `Weekly Summary (${format(start, 'dd/MM/yyyy')} – ${format(end, 'dd/MM/yyyy')})`,
      fileSlug: `Weekly_${format(start, 'yyyy-MM-dd')}_to_${format(end, 'yyyy-MM-dd')}`,
    }
  }

  const start = startOfDay(baseDate)
  const end = endOfDay(baseDate)
  return {
    start,
    end,
    periodLabel: `Daily Summary — ${format(start, 'dd MMM yyyy')}`,
    fileSlug: `Daily_${format(start, 'yyyy-MM-dd')}`,
  }
}

export const summaryReportService = {
  generateSummary(
    period: SummaryPeriod,
    anchorDate: string,
    data: {
      invoices: Invoice[]
      orders?: LabOrder[]
      reports?: LabReport[]
      patients?: Patient[]
    }
  ): PeriodSummaryReport & { fileSlug: string } {
    const { start, end, periodLabel, fileSlug } = getPeriodBounds(period, anchorDate)
    const startMs = start.getTime()
    const endMs = end.getTime()

    const inRange = (isoDate: string) => {
      const ms = Date.parse(isoDate)
      return !Number.isNaN(ms) && ms >= startMs && ms <= endMs
    }

    const periodInvoices = data.invoices.filter((inv) => inRange(inv.createdAt))
    const activeInvoices = periodInvoices.filter((inv) => inv.status !== 'Cancelled')
    const cancelledCount = periodInvoices.filter((inv) => inv.status === 'Cancelled').length
    const periodOrders = (data.orders || []).filter((ord) => inRange(ord.createdAt))
    const periodReports = (data.reports || []).filter((rep) => inRange(rep.reportDate))

    const uniquePatients = new Set<string>()
    periodInvoices.forEach((inv) => uniquePatients.add(inv.patientId))
    periodOrders.forEach((ord) => uniquePatients.add(ord.patientId))

    const grossSubtotal = activeInvoices.reduce((sum, inv) => sum + inv.subtotal, 0)
    const totalDiscount = activeInvoices.reduce((sum, inv) => sum + inv.discountAmount, 0)
    const totalTax = activeInvoices.reduce((sum, inv) => sum + inv.taxAmount, 0)
    const netBilled = activeInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0)
    const totalCollected = periodInvoices.reduce((sum, inv) => sum + inv.paidAmount, 0)
    const outstandingBalance = activeInvoices.reduce((sum, inv) => sum + inv.balanceDue, 0)

    const paymentBreakdown: Record<'Cash' | 'UPI' | 'Card' | 'Bank Transfer', number> = {
      Cash: 0,
      UPI: 0,
      Card: 0,
      'Bank Transfer': 0,
    }

    for (const inv of data.invoices) {
      for (const tx of inv.paymentTransactions) {
        if (inRange(tx.receivedAt)) {
          paymentBreakdown[tx.paymentMethod] = (paymentBreakdown[tx.paymentMethod] || 0) + tx.amount
        }
      }
    }

    const testStatMap: Record<string, { count: number; revenue: number }> = {}
    for (const inv of activeInvoices) {
      for (const item of inv.items) {
        if (!testStatMap[item.description]) {
          testStatMap[item.description] = { count: 0, revenue: 0 }
        }
        testStatMap[item.description].count += 1
        testStatMap[item.description].revenue += item.netPrice
      }
    }

    const topTests = Object.entries(testStatMap)
      .map(([name, stat]) => ({ name, count: stat.count, revenue: stat.revenue }))
      .sort((a, b) => b.revenue - a.revenue)

    return {
      period,
      periodLabel,
      rangeLabel: `${formatDate(start)} – ${formatDate(end)}`,
      startIso: start.toISOString(),
      endIso: end.toISOString(),
      invoiceCount: periodInvoices.length,
      orderCount: periodOrders.length || periodInvoices.length,
      reportCount: periodReports.length,
      uniquePatientsCount: uniquePatients.size,
      grossSubtotal,
      totalDiscount,
      totalTax,
      netBilled,
      totalCollected,
      outstandingBalance,
      cancelledCount,
      paymentBreakdown,
      topTests,
      invoices: periodInvoices,
      fileSlug,
    }
  },

  buildSummaryCsv(summary: PeriodSummaryReport): string {
    const lines: string[] = []
    lines.push([escapeCsvCell('Sri Sai Sakthi Computerised Laboratory - Summary Report')].join(','))
    lines.push([escapeCsvCell('Period'), escapeCsvCell(summary.periodLabel)].join(','))
    lines.push([escapeCsvCell('Generated At'), escapeCsvCell(formatDateTime(new Date()))].join(','))
    lines.push('')
    lines.push([escapeCsvCell('Metric'), escapeCsvCell('Value')].join(','))
    lines.push([escapeCsvCell('Total Invoices'), escapeCsvCell(summary.invoiceCount)].join(','))
    lines.push([escapeCsvCell('Total Orders'), escapeCsvCell(summary.orderCount)].join(','))
    lines.push([escapeCsvCell('Reports Released'), escapeCsvCell(summary.reportCount)].join(','))
    lines.push([escapeCsvCell('Unique Patients'), escapeCsvCell(summary.uniquePatientsCount)].join(','))
    lines.push([escapeCsvCell('Gross Subtotal (INR)'), escapeCsvCell(summary.grossSubtotal)].join(','))
    lines.push([escapeCsvCell('Total Discounts (INR)'), escapeCsvCell(summary.totalDiscount)].join(','))
    lines.push([escapeCsvCell('Total Tax (INR)'), escapeCsvCell(summary.totalTax)].join(','))
    lines.push([escapeCsvCell('Net Billed (INR)'), escapeCsvCell(summary.netBilled)].join(','))
    lines.push([escapeCsvCell('Total Collected (INR)'), escapeCsvCell(summary.totalCollected)].join(','))
    lines.push([escapeCsvCell('Outstanding Balance (INR)'), escapeCsvCell(summary.outstandingBalance)].join(','))
    lines.push([escapeCsvCell('Cash Collected (INR)'), escapeCsvCell(summary.paymentBreakdown.Cash)].join(','))
    lines.push([escapeCsvCell('UPI Collected (INR)'), escapeCsvCell(summary.paymentBreakdown.UPI)].join(','))
    lines.push([escapeCsvCell('Card Collected (INR)'), escapeCsvCell(summary.paymentBreakdown.Card)].join(','))
    lines.push([escapeCsvCell('Bank Transfer (INR)'), escapeCsvCell(summary.paymentBreakdown['Bank Transfer'])].join(','))
    lines.push('')
    lines.push(
      [
        'Invoice #',
        'OPD #',
        'Patient Name',
        'Phone',
        'Location',
        'Date',
        'Subtotal',
        'Discount',
        'Tax',
        'Total',
        'Paid',
        'Balance Due',
        'Status',
      ]
        .map(escapeCsvCell)
        .join(',')
    )

    for (const inv of summary.invoices) {
      lines.push(
        [
          inv.invoiceNumber,
          inv.opdNumber,
          inv.patientName,
          inv.patientPhone,
          inv.patientAddress,
          formatDateTime(inv.createdAt),
          inv.subtotal,
          inv.discountAmount,
          inv.taxAmount,
          inv.totalAmount,
          inv.paidAmount,
          inv.balanceDue,
          inv.status,
        ]
          .map(escapeCsvCell)
          .join(',')
      )
    }

    return lines.join('\n')
  },

  downloadSummaryCsv(summary: PeriodSummaryReport & { fileSlug: string }): void {
    const csv = this.buildSummaryCsv(summary)
    triggerBlobDownload(
      csv,
      `SriSaiSakthi_${summary.fileSlug}.csv`,
      'text/csv;charset=utf-8'
    )
  },

  buildSummaryHtml(summary: PeriodSummaryReport, profile: LaboratoryProfile): string {
    const esc = (v: string | number) =>
      String(v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')

    const tpl = profile.printTemplate
    const useCustom = Boolean(tpl && tpl.mode !== 'standard' && tpl.useCustomTemplateOnReports)
    const headerBlock =
      useCustom && tpl?.mode === 'custom_html' && tpl.customHeaderHtml
        ? sanitizeCustomHtml(tpl.customHeaderHtml)
        : useCustom && tpl?.mode === 'custom_letterhead' && tpl.customHeaderImageDataUrl
        ? `<div style="margin-bottom:12px;"><img src="${tpl.customHeaderImageDataUrl}" alt="${esc(profile.name)} Letterhead" style="width:100%;max-height:140px;object-fit:contain;" /></div>`
        : ''
    const footerBlock =
      useCustom && tpl?.mode === 'custom_html' && tpl.customFooterHtml
        ? sanitizeCustomHtml(tpl.customFooterHtml)
        : useCustom && tpl?.mode === 'custom_letterhead' && tpl.customFooterImageDataUrl
        ? `<div style="margin-top:16px;"><img src="${tpl.customFooterImageDataUrl}" alt="Footer Banner" style="width:100%;max-height:110px;object-fit:contain;" /></div>`
        : ''

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${esc(summary.periodLabel)}</title>
  <style>
    @page { size: A4 portrait; margin: ${tpl?.topMarginMm ?? 12}mm 12mm ${tpl?.bottomMarginMm ?? 12}mm 12mm; }
    body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 0; padding: 20px; font-size: 12px; }
    .header { border-bottom: 2px solid #0f766e; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; }
    h1 { margin: 0; font-size: 18px; color: #134e4a; }
    h2 { margin: 2px 0; font-size: 13px; color: #0f766e; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; background: #f8fafc; }
    .kpi .lbl { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; display: block; }
    .kpi .val { font-size: 16px; font-weight: 700; color: #0f172a; font-family: Consolas, monospace; margin-top: 4px; display: block; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; font-size: 11px; }
    thead th { background: #f1f5f9; font-weight: 700; }
    .num { text-align: right; font-family: Consolas, monospace; }
  </style>
</head>
<body>
  ${headerBlock}
  <div class="header">
    <div>
      <h1>${esc(profile.name)}</h1>
      <h2>${esc(summary.periodLabel)}</h2>
      <p style="margin:2px 0;color:#475569;font-size:11px;">${esc(profile.addressLine1)}, ${esc(profile.city)} - ${esc(profile.pincode)}</p>
    </div>
    <div style="text-align:right;font-size:11px;color:#475569;">
      <p style="margin:2px 0;"><strong>Generated:</strong> ${esc(formatDateTime(new Date()))}</p>
      <p style="margin:2px 0;">Range: ${esc(summary.rangeLabel)}</p>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi"><span class="lbl">Net Billed</span><span class="val">${esc(formatINR(summary.netBilled))}</span></div>
    <div class="kpi"><span class="lbl">Collected</span><span class="val">${esc(formatINR(summary.totalCollected))}</span></div>
    <div class="kpi"><span class="lbl">Balance Due</span><span class="val">${esc(formatINR(summary.outstandingBalance))}</span></div>
    <div class="kpi"><span class="lbl">Orders / Reports</span><span class="val">${summary.orderCount} / ${summary.reportCount}</span></div>
  </div>

  <h3>Payment Mode Breakdown</h3>
  <table>
    <thead><tr><th>Mode</th><th class="num">Amount Collected</th></tr></thead>
    <tbody>
      <tr><td>Cash</td><td class="num">${esc(formatINR(summary.paymentBreakdown.Cash))}</td></tr>
      <tr><td>UPI</td><td class="num">${esc(formatINR(summary.paymentBreakdown.UPI))}</td></tr>
      <tr><td>Card</td><td class="num">${esc(formatINR(summary.paymentBreakdown.Card))}</td></tr>
      <tr><td>Bank Transfer</td><td class="num">${esc(formatINR(summary.paymentBreakdown['Bank Transfer']))}</td></tr>
    </tbody>
  </table>

  <h3>Invoices Register (${summary.invoices.length})</h3>
  <table>
    <thead>
      <tr>
        <th>Invoice #</th>
        <th>Patient</th>
        <th>Phone</th>
        <th>Date</th>
        <th class="num">Total</th>
        <th class="num">Paid</th>
        <th class="num">Balance</th>
        <th>Status</th>
      </tr>
    </thead>
    <tbody>
      ${
        summary.invoices.length === 0
          ? '<tr><td colspan="8" style="text-align:center;color:#64748b;">No invoices recorded in this period.</td></tr>'
          : summary.invoices
              .map(
                (inv) => `<tr>
          <td style="font-family:Consolas,monospace;font-weight:700;">${esc(inv.invoiceNumber)}</td>
          <td>${esc(inv.patientName)}</td>
          <td style="font-family:Consolas,monospace;">${esc(inv.patientPhone)}</td>
          <td>${esc(formatDateTime(inv.createdAt))}</td>
          <td class="num">${esc(formatINR(inv.totalAmount))}</td>
          <td class="num">${esc(formatINR(inv.paidAmount))}</td>
          <td class="num">${esc(formatINR(inv.balanceDue))}</td>
          <td>${esc(inv.status)}</td>
        </tr>`
              )
              .join('')
      }
    </tbody>
  </table>
  ${footerBlock}
</body>
</html>`
  },

  downloadSummaryHtml(summary: PeriodSummaryReport & { fileSlug: string }, profile: LaboratoryProfile): void {
    const html = this.buildSummaryHtml(summary, profile)
    triggerBlobDownload(
      html,
      `SriSaiSakthi_${summary.fileSlug}.html`,
      'text/html;charset=utf-8'
    )
  },

  printSummary(summary: PeriodSummaryReport, profile: LaboratoryProfile): void {
    const html = this.buildSummaryHtml(summary, profile)
    printHtmlDocument(html)
  },
}
