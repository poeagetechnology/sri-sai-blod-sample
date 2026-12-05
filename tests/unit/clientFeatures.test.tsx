import React from 'react'
import { format } from 'date-fns'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '@/context/AuthContext'
import { LaboratoryProvider } from '@/context/LaboratoryContext'
import { patientService } from '@/services/patientService'
import { opdService } from '@/services/opdService'
import { orderService } from '@/services/orderService'
import { resultService } from '@/services/resultService'
import { reportService, matchBillNumber } from '@/services/reportService'
import { billingService } from '@/services/billingService'
import { testService } from '@/services/testService'
import { summaryReportService } from '@/services/summaryReportService'
import { buildPrintableReportHtml, buildPrintableInvoiceHtml } from '@/lib/documentExport'
import { storage } from '@/lib/storage'
import { SEED_USERS } from '@/lib/seedData'
import { DEFAULT_LAB_PROFILE } from '@/config/laboratory'
import { ReportsManagementPage } from '@/features/reports/ReportsManagementPage'
import { ReportViewerModal } from '@/features/reports/ReportViewerModal'
import { ResultEntryPage } from '@/features/results/ResultEntryPage'
import { SampleBarcodeModal } from '@/features/samples/SampleBarcodeModal'
import { CommandPalette } from '@/components/layout/CommandPalette'
import { PosBillingPage } from '@/features/billing/PosBillingPage'
import { PatientDirectoryPage } from '@/features/patients/PatientDirectoryPage'
import { NewPatientModal } from '@/features/patients/NewPatientModal'

function wrapWithProviders(ui: React.ReactNode) {
  return render(
    <AuthProvider>
      <LaboratoryProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </LaboratoryProvider>
    </AuthProvider>
  )
}

describe('Client Review Features Suite', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    storage.resetDatabase()
  })

  afterEach(() => {
    cleanup()
  })

  it('matches short bill numbers like 0001 and retrieves linked sample reports with real address', () => {
    expect(matchBillNumber('INV-2026-000001', '0001')).toBe(true)
    expect(matchBillNumber('INV-2026-000011', '0001')).toBe(false)
    expect(matchBillNumber('INV-2026-000001', 'INV-2026-000001')).toBe(true)

    const patient = patientService.createPatient(
      {
        fullName: 'Vignesh K.',
        mobileNumber: '9876543210',
        whatsappNumber: '9876543210',
        age: 32,
        ageUnit: 'years',
        gender: 'Male',
        address: '12 Temple Street',
        city: 'Bhavani',
        pincode: '638301',
        referredByDoctor: 'Dr. S. Mohan MBBS',
        communicationConsent: true,
      },
      'Priya Sundaram'
    )

    const opd = opdService.createVisit(patient, 'Dr. S. Mohan MBBS', 'Fever', 'Priya Sundaram')
    const { order } = orderService.createOrder(
      opd,
      [
        {
          testId: 't-cbc',
          testCode: 'CBC',
          testName: 'Complete Blood Count (CBC)',
          price: 280,
          sampleType: 'Whole Blood',
          processingMethod: 'In-House',
        },
      ],
      'Priya Sundaram'
    )
    const invoice = billingService.createInvoice(
      opd,
      order.id,
      order.orderNumber,
      [
        {
          id: 'i1',
          testId: 't-cbc',
          code: 'CBC',
          description: 'Complete Blood Count (CBC)',
          unitPrice: 280,
          discount: 0,
          netPrice: 280,
        },
      ],
      0,
      0,
      { amount: 280, method: 'UPI' },
      'Priya Sundaram'
    )

    const result = resultService.saveResult(
      order.id,
      't-cbc',
      'CBC',
      'Complete Blood Count (CBC)',
      [
        {
          parameterId: 'p-hb',
          parameterName: 'Hemoglobin',
          value: '14.5',
          unit: 'g/dL',
          referenceInterval: '13 - 17',
          flag: 'Normal',
        },
      ],
      '',
      'Murugan K.'
    )

    const approver = SEED_USERS.find((u) => u.role === 'approver')!
    const report = reportService.generateAndReleaseReport(order, [result], approver, order.sampleIds)

    expect(invoice.patientAddress).toContain('12 Temple Street, Bhavani')
    expect(report.patientAddress).toContain('12 Temple Street, Bhavani')

    const billLookup = reportService.findByBillQuery('0001')
    expect(billLookup).toHaveLength(1)
    expect(billLookup[0].report?.reportNumber).toBe(report.reportNumber)

    // Verify ReportsManagementPage search by "0001" shows Download & Print
    wrapWithProviders(<ReportsManagementPage />)
    const searchInput = screen.getByPlaceholderText(/enter bill #/i)
    fireEvent.change(searchInput, { target: { value: '0001' } })

    expect(screen.getByText(report.reportNumber)).toBeTruthy()
    expect(screen.getByRole('button', { name: /download/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^print$/i })).toBeTruthy()

    cleanup()

    // Verify CommandPalette instant bill lookup by "0001"
    wrapWithProviders(<CommandPalette isOpen={true} onClose={() => {}} />)
    const paletteInput = screen.getByPlaceholderText(/enter bill #/i)
    fireEvent.change(paletteInput, { target: { value: '0001' } })

    expect(screen.getByText(/instant bill & sample report lookup/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /download/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /print/i })).toBeTruthy()
  })

  it('supports customizable pricing card, live price editing, automatic totals, and clearing presets', () => {
    const patient = patientService.createPatient(
      {
        fullName: 'Gowri S.',
        mobileNumber: '9443311223',
        whatsappNumber: '9443311223',
        age: 29,
        ageUnit: 'years',
        gender: 'Female',
        address: '45 Bazaar Road',
        city: 'Appakudal',
        pincode: '638315',
        referredByDoctor: 'Self',
        communicationConsent: true,
      },
      'Priya Sundaram'
    )

    wrapWithProviders(<PosBillingPage />)

    // Add a custom priced test directly using Customizable Pricing Card
    fireEvent.change(screen.getByPlaceholderText(/crp quantitative/i), {
      target: { value: 'Custom Wellness Panel' },
    })
    fireEvent.change(screen.getByPlaceholderText(/^crp$/i), {
      target: { value: 'CWP' },
    })
    fireEvent.change(screen.getByLabelText(/custom price/i), {
      target: { value: '450' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^add$/i }))

    const itemPriceInput = screen.getByLabelText(/price for custom wellness panel/i) as HTMLInputElement
    expect(itemPriceInput.value).toBe('450')
    expect(screen.getAllByText('₹450').length).toBeGreaterThan(0)

    // Edit price inline inside cart -> totals recalculate automatically
    fireEvent.change(itemPriceInput, { target: { value: '600' } })
    expect(screen.getAllByText('₹600').length).toBeGreaterThan(0)

    // Verify clearPresetPricing resets preset prices to 0 while keeping definitions
    testService.clearPresetPricing('Dr. Rajesh Kumar')
    expect(testService.getTests().every((t) => t.standardPrice === 0)).toBe(true)
    expect(testService.getPackages().every((p) => p.price === 0)).toBe(true)
    expect(patient.fullName).toBe('Gowri S.')
  })

  it('differentiates duplicate patient names with phone number and location/address', () => {
    patientService.createPatient(
      {
        fullName: 'Vignesh',
        mobileNumber: '9876500001',
        whatsappNumber: '9876500001',
        age: 28,
        ageUnit: 'years',
        gender: 'Male',
        address: '10 North Car Street',
        city: 'Appakudal',
        pincode: '638315',
        referredByDoctor: 'Self',
        communicationConsent: true,
      },
      'Priya Sundaram'
    )
    patientService.createPatient(
      {
        fullName: 'Vignesh',
        mobileNumber: '9876500002',
        whatsappNumber: '9876500002',
        age: 41,
        ageUnit: 'years',
        gender: 'Male',
        address: '88 Mettur Main Road',
        city: 'Bhavani',
        pincode: '638301',
        referredByDoctor: 'Self',
        communicationConsent: true,
      },
      'Priya Sundaram'
    )

    wrapWithProviders(<PatientDirectoryPage />)

    expect(screen.getAllByText('Same Name')).toHaveLength(2)
    expect(screen.getByText('9876500001')).toBeTruthy()
    expect(screen.getByText('9876500002')).toBeTruthy()
    expect(screen.getByText(/10 North Car Street, Appakudal - 638315/i)).toBeTruthy()
    expect(screen.getByText(/88 Mettur Main Road, Bhavani - 638301/i)).toBeTruthy()
  })

  it('generates Daily, Weekly, and Monthly summary reports in CSV and printable HTML', () => {
    const patient = patientService.createPatient(
      {
        fullName: 'Arun M.',
        mobileNumber: '9988776655',
        whatsappNumber: '9988776655',
        age: 35,
        ageUnit: 'years',
        gender: 'Male',
        address: 'Main Road',
        city: 'Appakudal',
        pincode: '638315',
        referredByDoctor: 'Self',
        communicationConsent: true,
      },
      'Priya Sundaram'
    )
    const opd = opdService.createVisit(patient, 'Self', 'Routine')
    const invoice = billingService.createInvoice(
      opd,
      'ord-1',
      'ORD-2026-000001',
      [
        {
          id: 'item-1',
          testId: 't-cbc',
          code: 'CBC',
          description: 'Complete Blood Count',
          unitPrice: 300,
          discount: 0,
          netPrice: 300,
        },
      ],
      50,
      0,
      { amount: 250, method: 'Cash' },
      'Priya Sundaram'
    )

    const today = format(new Date(), 'yyyy-MM-dd')
    const month = today.slice(0, 7)

    const daily = summaryReportService.generateSummary('daily', today, { invoices: [invoice] })
    const weekly = summaryReportService.generateSummary('weekly', today, { invoices: [invoice] })
    const monthly = summaryReportService.generateSummary('monthly', month, { invoices: [invoice] })

    expect(daily.netBilled).toBe(250)
    expect(daily.totalCollected).toBe(250)
    expect(daily.paymentBreakdown.Cash).toBe(250)
    expect(weekly.invoiceCount).toBe(1)
    expect(monthly.invoiceCount).toBe(1)

    const csv = summaryReportService.buildSummaryCsv(daily)
    expect(csv).toContain('INV-2026-000001')
    expect(csv).toContain('"Net Billed (INR)","250"')

    const html = summaryReportService.buildSummaryHtml(monthly, DEFAULT_LAB_PROFILE)
    expect(html).toContain('Monthly Summary')
    expect(html).toContain('INV-2026-000001')
  })

  it('honors custom print template configuration on downloadable report and invoice HTML', () => {
    const customProfile = {
      ...DEFAULT_LAB_PROFILE,
      printTemplate: {
        mode: 'custom_html' as const,
        customHeaderHtml: '<div class="client-softcopy">CUSTOM CLIENT LETTERHEAD</div>',
        customFooterHtml: '<div class="client-footer">CUSTOM CLIENT FOOTER</div>',
        useCustomTemplateOnReports: true,
        useCustomTemplateOnInvoices: true,
        showStandardHeaderWithBanner: false,
        topMarginMm: 12,
        bottomMarginMm: 12,
      },
    }

    const reportHtml = buildPrintableReportHtml(
      {
        id: 'rep-1',
        reportNumber: 'REP-2026-000001',
        orderId: 'ord-1',
        orderNumber: 'ORD-2026-000001',
        patientId: 'PID-2026-0001',
        patientName: 'Gowri R.',
        patientAge: 30,
        patientGender: 'Female',
        patientPhone: '9876543210',
        patientAddress: '22 Colony Road, Erode - 638001',
        opdNumber: 'OPD-2026-000001',
        referredDoctor: 'Dr. S. Mohan',
        sampleAccessions: ['SMP-2026-000001'],
        collectionDate: new Date().toISOString(),
        reportDate: new Date().toISOString(),
        testResults: [],
        status: 'Released',
        verifiedBy: 'Dr. K. Senthilkumar M.D.',
        verifiedByTitle: 'Pathologist',
        signatureText: 'Dr. K. Senthilkumar',
        version: 1,
        isAmended: false,
        qrVerificationCode: 'https://srisaisakthilab.com/verify/REP-2026-000001',
      },
      customProfile,
      { invoiceNumber: 'INV-2026-000001' }
    )

    expect(reportHtml).toContain('CUSTOM CLIENT LETTERHEAD')
    expect(reportHtml).toContain('CUSTOM CLIENT FOOTER')
    expect(reportHtml).toContain('22 Colony Road, Erode - 638001')

    const invoiceHtml = buildPrintableInvoiceHtml(
      {
        id: 'inv-1',
        invoiceNumber: 'INV-2026-000001',
        orderId: 'ord-1',
        orderNumber: 'ORD-2026-000001',
        opdNumber: 'OPD-2026-000001',
        patientId: 'PID-2026-0001',
        patientName: 'Gowri R.',
        patientPhone: '9876543210',
        patientAddress: '22 Colony Road, Erode - 638001',
        items: [],
        subtotal: 200,
        discountAmount: 0,
        discountPercent: 0,
        taxAmount: 0,
        taxPercent: 0,
        totalAmount: 200,
        paidAmount: 200,
        balanceDue: 0,
        status: 'Paid',
        createdAt: new Date().toISOString(),
        createdBy: 'Priya',
        paymentTransactions: [],
      },
      customProfile
    )

    expect(invoiceHtml).toContain('CUSTOM CLIENT LETTERHEAD')
    expect(invoiceHtml).toContain('22 Colony Road, Erode - 638001')
  })

  it('marks modal chrome and close button as no-print so only the report or label prints', () => {
    const sampleReport = {
      id: 'rep-print-1',
      reportNumber: 'REP-2026-000010',
      orderId: 'ord-print-1',
      orderNumber: 'ORD-2026-000010',
      patientId: 'PID-2026-0010',
      patientName: 'Anandhi R.',
      patientAge: 34,
      patientGender: 'Female',
      patientPhone: '9876543210',
      patientAddress: 'Main Road, Appakudal - 638315',
      opdNumber: 'OPD-2026-000010',
      referredDoctor: 'Dr. S. Mohan',
      sampleAccessions: ['SMP-2026-000010'],
      collectionDate: new Date().toISOString(),
      reportDate: new Date().toISOString(),
      testResults: [],
      status: 'Released' as const,
      verifiedBy: 'Dr. K. Senthilkumar M.D.',
      verifiedByTitle: 'Consultant Clinical Pathologist',
      signatureText: 'Dr. K. Senthilkumar',
      version: 1,
      isAmended: false,
      qrVerificationCode: 'https://srisaisakthilab.com/verify/REP-2026-000010',
    }

    wrapWithProviders(
      <ReportViewerModal report={sampleReport} isOpen={true} onClose={() => {}} />
    )

    const closeModalBtn = screen.getByRole('button', { name: /close modal/i })
    expect(closeModalBtn.closest('.no-print')).not.toBeNull()
    expect(document.getElementById('printable-report')).not.toBeNull()
    expect(document.getElementById('printable-report')?.querySelector('[aria-label="Close modal"]')).toBeNull()

    cleanup()

    wrapWithProviders(
      <SampleBarcodeModal
        sample={{
          id: 'smp-1',
          accessionNumber: 'SMP-2026-000010',
          orderId: 'ord-print-1',
          orderNumber: 'ORD-2026-000010',
          patientId: 'PID-2026-0010',
          patientName: 'Anandhi R.',
          patientAge: 34,
          patientGender: 'Female',
          patientPhone: '9876543210',
          opdNumber: 'OPD-2026-000010',
          sampleType: 'Whole Blood',
          tubeType: 'EDTA Purple Top',
          rackLocation: 'Fridge A - Rack 1',
          status: 'Collected',
          specimenCondition: 'Good',
          testNames: ['CBC'],
          timeline: [],
        }}
        isOpen={true}
        onClose={() => {}}
      />
    )

    expect(document.getElementById('printable-barcode')).not.toBeNull()
    expect(screen.getByRole('button', { name: /close modal/i }).closest('.no-print')).not.toBeNull()
    expect(screen.getByRole('button', { name: /print barcode label/i }).closest('.no-print')).not.toBeNull()
  })

  it('retains typed result values, validates percentage inputs, expands packages, and computes flags accurately', () => {
    expect(resultService.parseNumericResult('62%', '%')).toBe(62)
    expect(resultService.parseNumericResult('12abc')).toBeNull()
    expect(
      resultService.calculateFlag('', {
        id: 'p-u-col',
        name: 'Colour',
        code: 'U-COL',
        unit: '',
        textReference: 'Pale Yellow',
      })
    ).toBe('Normal')

    const patient = patientService.createPatient(
      {
        fullName: 'Karthik M.',
        mobileNumber: '9876501234',
        whatsappNumber: '9876501234',
        age: 38,
        ageUnit: 'years',
        gender: 'Male',
        address: '15 East Street',
        city: 'Appakudal',
        pincode: '638315',
        referredByDoctor: 'Dr. S. Mohan',
        communicationConsent: true,
      },
      'Priya Sundaram'
    )
    const opd = opdService.createVisit(patient, 'Dr. S. Mohan', 'Diabetes profile')
    const { order, samples } = orderService.createOrder(
      opd,
      [
        {
          testId: 'pkg-diabetic',
          testCode: 'PKG-DIABETIC',
          testName: 'Diabetic Health & Monitoring Package',
          price: 650,
          sampleType: 'Mixed',
          processingMethod: 'In-House',
        },
      ],
      'Priya Sundaram'
    )

    // Package creates distinct specimen tubes (Sodium Fluoride, EDTA, Urine)
    expect(samples.length).toBe(3)

    wrapWithProviders(<ResultEntryPage />)

    // Click HbA1c tab expanded from PKG-DIABETIC
    fireEvent.click(screen.getByRole('button', { name: /HBA1C - HbA1c/i }))

    const hba1cInput = screen.getByLabelText(/Glycated Hemoglobin/i) as HTMLInputElement
    const eagInput = screen.getByLabelText(/Estimated Average Glucose/i) as HTMLInputElement

    // Reject invalid percentage (>100 or non-numeric)
    fireEvent.change(hba1cInput, { target: { value: '150' } })
    expect(hba1cInput.value).toBe('150')
    expect(screen.getByText(/cannot exceed 100%/i)).toBeTruthy()
    expect(screen.getByText('Invalid')).toBeTruthy()

    fireEvent.change(eagInput, { target: { value: '110' } })
    fireEvent.click(screen.getByRole('button', { name: /submit for doctor review/i }))
    expect(screen.getByRole('alert').textContent).toMatch(/invalid entries/i)

    // Enter valid percentage with trailing % and verify it stays intact, normalizes, and saves
    fireEvent.change(hba1cInput, { target: { value: '6.8%' } })
    expect(hba1cInput.value).toBe('6.8%')
    expect(screen.getByText('High')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /submit for doctor review/i }))

    const saved = resultService.getResultsByOrderId(order.id)
    expect(saved).toHaveLength(1)
    expect(saved[0].testCode).toBe('HBA1C')
    expect(saved[0].results[0].measuredValue).toBe('6.8')
    expect(saved[0].results[0].flag).toBe('High')
  })

  it('sanitizes custom print templates, includes custom headers in summary HTML, and supports Aadhaar KYC button in patient modal', async () => {
    const customProfile = {
      ...DEFAULT_LAB_PROFILE,
      printTemplate: {
        mode: 'custom_html' as const,
        customHeaderHtml: '<div class="hdr">SAFE HDR</div><script>alert(1)</script><img src=x onerror="evil()" />',
        customFooterHtml: '<div class="ftr" onclick="bad()">SAFE FTR</div>',
        useCustomTemplateOnReports: true,
        useCustomTemplateOnInvoices: true,
        showStandardHeaderWithBanner: false,
        topMarginMm: 10,
        bottomMarginMm: 10,
      },
    }

    const repHtml = buildPrintableReportHtml(
      {
        id: 'rep-sec',
        reportNumber: 'REP-2026-000099',
        orderId: 'ord-sec',
        orderNumber: 'ORD-2026-000099',
        patientId: 'PID-2026-0099',
        patientName: 'Suresh R.',
        patientAge: 40,
        patientGender: 'Male',
        patientPhone: '9876543210',
        patientAddress: 'Appakudal',
        opdNumber: 'OPD-2026-000099',
        referredDoctor: 'Self',
        sampleAccessions: ['SMP-2026-000099'],
        collectionDate: new Date().toISOString(),
        reportDate: new Date().toISOString(),
        testResults: [],
        status: 'Released',
        verifiedBy: 'Dr. K. Senthilkumar',
        verifiedByTitle: 'Pathologist',
        signatureText: 'Dr. K. Senthilkumar',
        version: 1,
        isAmended: false,
        qrVerificationCode: 'https://srisaisakthilab.com/verify/REP-2026-000099',
      },
      customProfile
    )

    expect(repHtml).toContain('SAFE HDR')
    expect(repHtml).not.toContain('<script>')
    expect(repHtml).not.toContain('onerror=')
    expect(repHtml).not.toContain('onclick=')

    const summary = summaryReportService.generateSummary('daily', '2026-12-03', { invoices: [] })
    const sumHtml = summaryReportService.buildSummaryHtml(summary, customProfile)
    expect(sumHtml).toContain('SAFE HDR')
    expect(sumHtml).not.toContain('<script>')

    // Verify Fetch Aadhaar / KYC button in NewPatientModal for repeat patient
    patientService.createPatient(
      {
        fullName: 'Meenakshi Sundaram',
        mobileNumber: '9876599999',
        whatsappNumber: '9876599999',
        age: 34,
        ageUnit: 'years',
        gender: 'Female',
        address: '19 Bus Stand Road',
        city: 'Bhavani',
        pincode: '638301',
        referredByDoctor: 'Self',
        communicationConsent: true,
      },
      'Receptionist'
    )

    wrapWithProviders(<NewPatientModal isOpen={true} onClose={() => {}} />)
    fireEvent.change(screen.getByPlaceholderText(/10-digit mobile number/i), {
      target: { value: '9876599999' },
    })
    fireEvent.click(screen.getByRole('button', { name: /fetch aadhaar \/ kyc/i }))

    const nameInput = await screen.findByPlaceholderText(/e\.g\. Murugesan V\./i)
    expect((nameInput as HTMLInputElement).value).toBe('Meenakshi Sundaram')
    expect(screen.getByRole('status').textContent).toMatch(/Auto-filled/i)
  })
})
