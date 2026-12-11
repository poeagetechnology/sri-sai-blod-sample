import { Invoice, LabReport, LaboratoryProfile } from '@/types'
import { formatDateTime, formatINR, triggerBlobDownload } from './utils'

function escapeHtml(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return ''
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function sanitizeCustomHtml(html: string | undefined | null): string {
  if (!html) return ''
  return String(html)
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<(iframe|object|embed|link|meta)[^>]*>([\s\S]*?<\/\1>)?/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, '')
    .replace(/javascript\s*:/gi, 'blocked:')
}

function buildCustomOrStandardHeader(
  profile: LaboratoryProfile,
  useCustom: boolean,
  badgeText?: string,
  metaLines: string[] = []
): string {
  const tpl = profile.printTemplate
  if (useCustom && tpl) {
    if (tpl.mode === 'custom_html' && tpl.customHeaderHtml?.trim()) {
      return `<div class="custom-header">${sanitizeCustomHtml(tpl.customHeaderHtml)}</div>`
    }
    if (tpl.mode === 'custom_letterhead' && tpl.customHeaderImageDataUrl) {
      const banner = `<div class="banner-wrap"><img src="${tpl.customHeaderImageDataUrl}" alt="${escapeHtml(profile.name)} Letterhead" class="banner-img" /></div>`
      if (!tpl.showStandardHeaderWithBanner) {
        return banner
      }
      return `${banner}${buildStandardHeader(profile, badgeText, metaLines)}`
    }
  }
  return buildStandardHeader(profile, badgeText, metaLines)
}

function buildStandardHeader(
  profile: LaboratoryProfile,
  badgeText?: string,
  metaLines: string[] = []
): string {
  return `
    <div class="header">
      <div>
        <h1>${escapeHtml(profile.name)}</h1>
        <p class="addr">${escapeHtml(profile.addressLine1)}, ${escapeHtml(profile.city)} - ${escapeHtml(profile.pincode)}</p>
        <p class="branch">${escapeHtml(profile.branchName)} • ${escapeHtml(profile.operatingHours)}</p>
      </div>
      <div class="header-meta">
        ${badgeText ? `<span class="doc-badge">${escapeHtml(badgeText)}</span>` : ''}
        <p><strong>Ph:</strong> ${escapeHtml(profile.phoneNumbers.join(' / '))}</p>
        <p>Email: ${escapeHtml(profile.email)}</p>
        <p>Reg No: ${escapeHtml(profile.licenseNumber)}</p>
        ${metaLines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}
      </div>
    </div>
  `
}

function buildCustomFooter(profile: LaboratoryProfile, useCustom: boolean): string {
  const tpl = profile.printTemplate
  if (!useCustom || !tpl) return ''
  if (tpl.mode === 'custom_html' && tpl.customFooterHtml?.trim()) {
    return `<div class="custom-footer">${sanitizeCustomHtml(tpl.customFooterHtml)}</div>`
  }
  if (tpl.mode === 'custom_letterhead' && tpl.customFooterImageDataUrl) {
    return `<div class="banner-wrap footer-banner"><img src="${tpl.customFooterImageDataUrl}" alt="Footer Banner" class="banner-img" /></div>`
  }
  return ''
}

export function buildPrintableReportHtml(
  report: LabReport,
  profile: LaboratoryProfile,
  options?: { invoiceNumber?: string; patientAddress?: string }
): string {
  const tpl = profile.printTemplate
  const useCustom = Boolean(tpl && tpl.mode !== 'standard' && tpl.useCustomTemplateOnReports)
  const topMargin = tpl?.topMarginMm ?? 10
  const bottomMargin = tpl?.bottomMarginMm ?? 10
  const patientAddress = options?.patientAddress || report.patientAddress || '-'

  const testSections = report.testResults
    .map(
      (record) => `
      <div class="test-section">
        <div class="test-title-row">
          <h3>${escapeHtml(record.testName)} (${escapeHtml(record.testCode)})</h3>
          <span>Method: ${escapeHtml(record.processingLab)}</span>
        </div>
        <table>
          <thead>
            <tr>
              <th>Test Investigation</th>
              <th class="num">Observed Value</th>
              <th>Unit</th>
              <th>Biological Reference Range</th>
              <th class="center">Status</th>
            </tr>
          </thead>
          <tbody>
            ${record.results
              .map(
                (param) => `
              <tr>
                <td>${escapeHtml(param.parameterName)}</td>
                <td class="num bold">${escapeHtml(param.measuredValue)}</td>
                <td>${escapeHtml(param.unit || '-')}</td>
                <td class="mono">${escapeHtml(param.referenceRangeText)}</td>
                <td class="center"><span class="flag flag-${escapeHtml(param.flag.toLowerCase())}">${escapeHtml(param.flag.toUpperCase())}</span></td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `
    )
    .join('')

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Report ${escapeHtml(report.reportNumber)} - ${escapeHtml(report.patientName)}</title>
  <style>
    @page { size: A4 portrait; margin: ${topMargin}mm 12mm ${bottomMargin}mm 12mm; }
    * { box-sizing: border-box; }
    body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #fff; font-size: 12px; }
    .container { max-width: 820px; margin: 0 auto; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid #0f766e; padding-bottom: 12px; margin-bottom: 16px; }
    .header h1 { margin: 0; font-size: 20px; color: #134e4a; }
    .header .addr { margin: 2px 0 0; color: #475569; font-size: 11px; }
    .header .branch { margin: 2px 0 0; color: #0f766e; font-size: 11px; font-weight: 600; }
    .header-meta { text-align: right; font-size: 11px; color: #334155; }
    .header-meta p { margin: 2px 0; }
    .doc-badge { display: inline-block; padding: 2px 8px; border-radius: 4px; background: #f0fdfa; border: 1px solid #99f6e4; color: #115e59; font-weight: 700; margin-bottom: 4px; }
    .banner-wrap { margin-bottom: 14px; }
    .banner-img { width: 100%; max-height: 160px; object-fit: contain; display: block; }
    .patient-box { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; margin-bottom: 18px; }
    .patient-box .label { display: block; font-size: 10px; text-transform: uppercase; font-weight: 700; color: #64748b; margin-bottom: 2px; }
    .patient-box .val { font-weight: 700; color: #0f172a; }
    .patient-box .sub { display: block; font-size: 11px; color: #475569; margin-top: 2px; }
    .mono { font-family: Consolas, monospace; }
    .test-section { margin-bottom: 18px; }
    .test-title-row { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-bottom: 6px; }
    .test-title-row h3 { margin: 0; font-size: 13px; color: #134e4a; text-transform: uppercase; }
    .test-title-row span { font-size: 11px; color: #64748b; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 7px 8px; border-bottom: 1px solid #e2e8f0; text-align: left; }
    thead th { background: #f1f5f9; font-size: 11px; color: #334155; }
    .num { text-align: right; font-family: Consolas, monospace; }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .flag { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700; }
    .flag-normal { background: #dcfce7; color: #166534; }
    .flag-critical { background: #fee2e2; color: #991b1b; }
    .flag-low, .flag-high { background: #fef3c7; color: #92400e; }
    .footer-sign { border-top: 2px solid #cbd5e1; margin-top: 26px; padding-top: 14px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
    .verify-box { font-size: 10px; color: #475569; max-width: 360px; }
    .verify-box p { margin: 2px 0; }
    .sig-box { text-align: right; }
    .sig-text { font-family: Georgia, serif; font-style: italic; font-weight: 700; font-size: 15px; color: #134e4a; margin-bottom: 4px; }
    .sig-line { border-top: 1px solid #94a3b8; padding-top: 4px; font-size: 11px; }
    .disclaimer { margin-top: 16px; font-size: 10px; color: #64748b; white-space: pre-line; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <div class="container">
    ${buildCustomOrStandardHeader(profile, useCustom, 'DIAGNOSTIC REPORT', [
      `Report: ${report.reportNumber}`,
      options?.invoiceNumber ? `Bill: ${options.invoiceNumber}` : `Order: ${report.orderNumber}`,
    ])}

    <div class="patient-box">
      <div>
        <span class="label">Patient Name</span>
        <span class="val">${escapeHtml(report.patientName)}</span>
        <span class="sub">${report.patientAge} Y / ${escapeHtml(report.patientGender)}</span>
        <span class="sub">Ph: ${escapeHtml(report.patientPhone)}</span>
      </div>
      <div>
        <span class="label">Location / Address</span>
        <span class="val">${escapeHtml(patientAddress)}</span>
        <span class="sub mono">PID: ${escapeHtml(report.patientId)}</span>
      </div>
      <div>
        <span class="label">Referred By</span>
        <span class="val">${escapeHtml(report.referredDoctor)}</span>
        <span class="sub mono">OPD: ${escapeHtml(report.opdNumber)}</span>
        ${options?.invoiceNumber ? `<span class="sub mono">Bill: ${escapeHtml(options.invoiceNumber)}</span>` : ''}
      </div>
      <div>
        <span class="label">Report & Sample</span>
        <span class="val mono">${escapeHtml(report.reportNumber)}</span>
        <span class="sub">${escapeHtml(formatDateTime(report.reportDate))}</span>
        <span class="sub mono">${escapeHtml(report.sampleAccessions.join(', ') || report.orderNumber)}</span>
      </div>
    </div>

    ${testSections}

    <div class="footer-sign">
      <div class="verify-box">
        <p><strong>Digital Report Authentication</strong></p>
        <p class="mono">${escapeHtml(report.qrVerificationCode)}</p>
        <p>Samples: ${escapeHtml(report.sampleAccessions.join(', ') || '-')}</p>
        <p>Version ${report.version}.0 ${report.isAmended ? '(Amended)' : ''}</p>
      </div>
      <div class="sig-box">
        <div class="sig-text">${escapeHtml(report.signatureText)}</div>
        <div class="sig-line">
          <strong>${escapeHtml(report.verifiedBy)}</strong><br/>
          <span>${escapeHtml(report.verifiedByTitle)}</span><br/>
          <span>${escapeHtml(profile.name)}</span>
        </div>
      </div>
    </div>

    <div class="disclaimer">${escapeHtml(profile.reportFooterNotes)}</div>
    ${buildCustomFooter(profile, useCustom)}
  </div>
</body>
</html>`
}

export function downloadReportFile(
  report: LabReport,
  profile: LaboratoryProfile,
  options?: { invoiceNumber?: string; patientAddress?: string }
): void {
  const html = buildPrintableReportHtml(report, profile, options)
  triggerBlobDownload(
    html,
    `SriSaiSakthi_Report_${report.reportNumber}.html`,
    'text/html;charset=utf-8'
  )
}

export function buildPrintableInvoiceHtml(
  invoice: Invoice,
  profile: LaboratoryProfile,
  patientAddress?: string
): string {
  const tpl = profile.printTemplate
  const useCustom = Boolean(tpl && tpl.mode !== 'standard' && tpl.useCustomTemplateOnInvoices)
  const topMargin = tpl?.topMarginMm ?? 10
  const bottomMargin = tpl?.bottomMarginMm ?? 10
  const resolvedAddr = patientAddress || invoice.patientAddress || '-'

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Invoice ${escapeHtml(invoice.invoiceNumber)} - ${escapeHtml(invoice.patientName)}</title>
  <style>
    @page { size: A4 portrait; margin: ${topMargin}mm 12mm ${bottomMargin}mm 12mm; }
    * { box-sizing: border-box; }
    body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #fff; font-size: 12px; }
    .container { max-width: 780px; margin: 0 auto; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid #0f766e; padding-bottom: 12px; margin-bottom: 16px; }
    .header h1 { margin: 0; font-size: 19px; color: #134e4a; }
    .header .addr, .header .branch { margin: 2px 0 0; font-size: 11px; color: #475569; }
    .header-meta { text-align: right; font-size: 11px; }
    .header-meta p { margin: 2px 0; }
    .doc-badge { display: inline-block; padding: 2px 8px; border-radius: 4px; background: #f0fdfa; border: 1px solid #99f6e4; color: #115e59; font-weight: 700; margin-bottom: 4px; }
    .banner-wrap { margin-bottom: 14px; }
    .banner-img { width: 100%; max-height: 150px; object-fit: contain; display: block; }
    .patient-box { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; margin-bottom: 16px; }
    .label { display: block; font-size: 10px; text-transform: uppercase; font-weight: 700; color: #64748b; }
    .mono { font-family: Consolas, monospace; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    th, td { padding: 7px 8px; border-bottom: 1px solid #e2e8f0; text-align: left; }
    thead th { background: #f1f5f9; font-size: 11px; }
    .num { text-align: right; font-family: Consolas, monospace; }
    .totals { margin-left: auto; width: 260px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; }
    .totals-row { display: flex; justify-content: space-between; margin: 4px 0; }
    .totals-row.grand { border-top: 1px solid #cbd5e1; padding-top: 6px; font-weight: 700; font-size: 13px; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <div class="container">
    ${buildCustomOrStandardHeader(profile, useCustom, 'BILL RECEIPT', [
      `Bill: ${invoice.invoiceNumber}`,
      `Date: ${formatDateTime(invoice.createdAt)}`,
    ])}

    <div class="patient-box">
      <div>
        <span class="label">Patient & Contact</span>
        <strong>${escapeHtml(invoice.patientName)}</strong><br/>
        <span class="mono">Ph: ${escapeHtml(invoice.patientPhone)}</span><br/>
        <span>${escapeHtml(resolvedAddr)}</span>
      </div>
      <div style="text-align:right">
        <span class="label">Identifiers</span>
        <span class="mono">Bill: ${escapeHtml(invoice.invoiceNumber)}</span><br/>
        <span class="mono">PID: ${escapeHtml(invoice.patientId)}</span><br/>
        <span class="mono">OPD: ${escapeHtml(invoice.opdNumber)}</span>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Investigation Description</th>
          <th class="num">MRP</th>
          <th class="num">Unit Price</th>
          <th class="num">Net</th>
        </tr>
      </thead>
      <tbody>
        ${invoice.items
          .map(
            (item, idx) => `
          <tr>
            <td class="mono">${idx + 1}</td>
            <td>${escapeHtml(item.description)}</td>
            <td class="num">${item.mrp !== undefined ? escapeHtml(formatINR(item.mrp)) : '-'}</td>
            <td class="num">${escapeHtml(formatINR(item.unitPrice))}</td>
            <td class="num"><strong>${escapeHtml(formatINR(item.netPrice))}</strong></td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>

    <div class="totals">
      <div class="totals-row"><span>Subtotal:</span><span class="mono">${escapeHtml(formatINR(invoice.subtotal))}</span></div>
      ${invoice.discountAmount > 0 ? `<div class="totals-row"><span>Discount:</span><span class="mono">- ${escapeHtml(formatINR(invoice.discountAmount))}</span></div>` : ''}
      ${invoice.taxAmount > 0 ? `<div class="totals-row"><span>GST (${invoice.taxPercent}%):</span><span class="mono">${escapeHtml(formatINR(invoice.taxAmount))}</span></div>` : ''}
      <div class="totals-row grand"><span>Total Amount:</span><span class="mono">${escapeHtml(formatINR(invoice.totalAmount))}</span></div>
      <div class="totals-row"><span>Amount Paid:</span><span class="mono">${escapeHtml(formatINR(invoice.paidAmount))}</span></div>
      <div class="totals-row"><span>Balance Due:</span><span class="mono">${escapeHtml(formatINR(invoice.balanceDue))}</span></div>
    </div>

    ${buildCustomFooter(profile, useCustom)}
  </div>
</body>
</html>`
}

export function printHtmlDocument(html: string): void {
  if (typeof document === 'undefined') return

  try {
    const iframe = document.createElement('iframe')
    iframe.style.position = 'fixed'
    iframe.style.right = '0'
    iframe.style.bottom = '0'
    iframe.style.width = '0'
    iframe.style.height = '0'
    iframe.style.border = '0'
    iframe.setAttribute('aria-hidden', 'true')
    document.body.appendChild(iframe)

    const doc = iframe.contentWindow?.document
    if (!doc) {
      document.body.removeChild(iframe)
      window.print()
      return
    }

    doc.open()
    doc.write(html)
    doc.close()

    const cleanup = () => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe)
    }

    if (iframe.contentWindow) {
      iframe.contentWindow.onafterprint = cleanup
    }

    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus()
        iframe.contentWindow?.print()
      } catch {
        cleanup()
        window.print()
      }
    }, 150)

    // Fallback cleanup in case onafterprint does not fire
    window.setTimeout(cleanup, 60_000)
  } catch {
    window.print()
  }
}
