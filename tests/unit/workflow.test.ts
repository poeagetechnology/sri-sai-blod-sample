import { describe, it, expect, beforeEach } from 'vitest'
import { patientService } from '@/services/patientService'
import { opdService } from '@/services/opdService'
import { orderService } from '@/services/orderService'
import { sampleService } from '@/services/sampleService'
import { resultService } from '@/services/resultService'
import { reportService } from '@/services/reportService'
import { billingService } from '@/services/billingService'
import { outsideLabService } from '@/services/outsideLabService'
import { whatsappService } from '@/services/whatsappService'
import { storage } from '@/lib/storage'
import { SEED_USERS } from '@/lib/seedData'
import { STAFF_CREDENTIALS } from '@/lib/authCredentials'

describe('Sri Sai Sakthi Laboratory Management Acceptance Test Suite', () => {
  beforeEach(() => {
    // Reset database to clean initialized state before each test
    storage.resetDatabase()
  })

  const createHelperPatient = (name = 'Selvaraj M.', phone = '9443312345') => {
    return patientService.createPatient(
      {
        fullName: name,
        mobileNumber: phone,
        whatsappNumber: phone,
        age: 45,
        ageUnit: 'years',
        gender: 'Male',
        address: 'Bhavani Main Road',
        city: 'Appakudal',
        pincode: '638315',
        referredByDoctor: 'Dr. S. Mohan MBBS',
        communicationConsent: true,
      },
      'Priya Sundaram'
    )
  }

  // 1. Patient Management & Duplicate Detection
  it('creates, retrieves, and checks duplicate phone numbers for patients', () => {
    const created = createHelperPatient('Selvaraj M.', '9443312345')

    expect(created.patientId).toMatch(/^PID-2026-\d{4}$/)
    expect(created.fullName).toBe('Selvaraj M.')

    // Check retrieval
    const retrieved = patientService.getPatientById(created.id)
    expect(retrieved).toBeDefined()
    expect(retrieved?.mobileNumber).toBe('9443312345')

    // Duplicate detection check
    const duplicate = patientService.checkDuplicateMobile('9443312345')
    expect(duplicate).toBeDefined()
    expect(duplicate?.id).toBe(created.id)

    // Search query check
    const searchResults = patientService.searchPatients('Selvaraj')
    expect(searchResults.length).toBeGreaterThan(0)
    expect(searchResults[0].fullName).toBe('Selvaraj M.')
  })

  // 2. OPD Token Generation
  it('generates sequential OPD visit numbers and daily tokens', () => {
    const patient = createHelperPatient('Ramasamy K.', '9842112345')

    const visit1 = opdService.createVisit(patient, 'Dr. S. Mohan MBBS', 'Routine follow-up', 'Receptionist')
    expect(visit1.opdNumber).toMatch(/^OPD-2026-\d{6}$/)
    expect(visit1.dailyToken).toBeGreaterThan(0)

    const visit2 = opdService.createVisit(patient, 'Dr. S. Mohan MBBS', 'Evening follow-up', 'Receptionist')
    expect(visit2.dailyToken).toBe(visit1.dailyToken + 1)
  })

  // 3. Multi-Specimen Lab Orders & Sample Tracking
  it('creates test order and automatically splits samples by tube type', () => {
    const patient = createHelperPatient('Kavitha S.', '9500684371')
    const visit = opdService.createVisit(patient, 'Dr. S. Mohan MBBS', 'Full checkup')

    const items = [
      {
        testId: 't-cbc',
        testCode: 'CBC',
        testName: 'Complete Blood Count (CBC)',
        price: 280,
        sampleType: 'Whole Blood',
        processingMethod: 'In-House' as const,
      },
      {
        testId: 't-fbs',
        testCode: 'FBS',
        testName: 'Fasting Blood Sugar',
        price: 70,
        sampleType: 'Fluoride Plasma',
        processingMethod: 'In-House' as const,
      },
    ]

    const { order, samples } = orderService.createOrder(visit, items, 'Priya Sundaram')

    expect(order.orderNumber).toMatch(/^ORD-2026-\d{6}$/)
    expect(order.totalAmount).toBe(350)
    expect(samples.length).toBe(2) // 1 EDTA tube + 1 Sodium Fluoride tube

    // Verify samples independently tracked
    const sample1 = samples[0]
    const sample2 = samples[1]
    expect(sample1.tubeType).not.toBe(sample2.tubeType)

    // Advance status of sample 1
    const updatedSample = sampleService.updateSampleStatus(
      sample1.id,
      'Collected',
      'Murugan K.',
      'Phlebotomy Station Bay 1',
      'Venipuncture successful'
    )
    expect(updatedSample?.status).toBe('Collected')
    expect(updatedSample?.timeline.length).toBeGreaterThanOrEqual(2)
  })

  // 4. Clinical Result Flag Calculation
  it('accurately evaluates clinical reference intervals and flags critical values', () => {
    const glucoseParam = {
      id: 'p-fbs',
      name: 'Fasting Blood Glucose',
      code: 'FBS',
      unit: 'mg/dL',
      minNormal: 70,
      maxNormal: 99,
      criticalLow: 50,
      criticalHigh: 350,
    }

    expect(resultService.calculateFlag('88', glucoseParam)).toBe('Normal')
    expect(resultService.calculateFlag('60', glucoseParam)).toBe('Low')
    expect(resultService.calculateFlag('142', glucoseParam)).toBe('High')
    expect(resultService.calculateFlag('420', glucoseParam)).toBe('Critical')
  })

  // 5. Report Approvals & Pathologist Sign-Off
  it('creates and digitally approves diagnostic report with QR verification', () => {
    const patient = createHelperPatient('Murugan M.', '9788123456')
    const visit = opdService.createVisit(patient, 'Dr. K. Senthilkumar M.D.', 'Routine Check')
    const items = [
      {
        testId: 't-cbc',
        testCode: 'CBC',
        testName: 'Complete Blood Count (CBC)',
        price: 280,
        sampleType: 'Whole Blood',
        processingMethod: 'In-House' as const,
      },
    ]
    const { order } = orderService.createOrder(visit, items, 'Priya Sundaram')

    const result = resultService.saveResult(
      order.id,
      't-cbc',
      'CBC',
      'Complete Blood Count (CBC)',
      [
        { parameterId: 'p-hb', parameterName: 'Hemoglobin', value: '14.2', unit: 'g/dL', referenceInterval: '13.0 - 17.0', flag: 'Normal' },
      ],
      'Normal morphology',
      'Murugan K.'
    )

    const approver = SEED_USERS.find((u) => u.role === 'approver')!
    const report = reportService.generateAndReleaseReport(
      order,
      [result],
      approver,
      order.sampleIds
    )

    expect(report.reportNumber).toMatch(/^REP-2026-\d{6}$/)
    expect(report.status).toBe('Released')
    expect(report.verifiedBy).toBe(approver.name)
    expect(report.qrVerificationCode).toContain(report.reportNumber)
  })

  // 6. POS Billing & Partial Settlement
  it('calculates totals, discounts, partial payments, and updates balance due', () => {
    const patient = createHelperPatient('Govindaraj P.', '9944123456')
    const opd = opdService.createVisit(patient, 'Dr. S. Mohan MBBS', 'Checkup')

    const cartItems = [
      { id: 'i1', testId: 't-cbc', code: 'CBC', description: 'CBC', unitPrice: 280, discount: 0, netPrice: 280 },
      { id: 'i2', testId: 't-lft', code: 'LFT', description: 'LFT', unitPrice: 650, discount: 0, netPrice: 650 },
    ]

    // Total: 930, Discount: 30 => Net Payable: 900
    // Patient pays 500 advance
    const invoice = billingService.createInvoice(
      opd,
      'ord-test-1',
      'ORD-2026-999999',
      cartItems,
      30, // discount
      0, // tax
      { amount: 500, method: 'Cash' },
      'Priya S.'
    )

    expect(invoice.invoiceNumber).toMatch(/^INV-2026-\d{6}$/)
    expect(invoice.totalAmount).toBe(900)
    expect(invoice.paidAmount).toBe(500)
    expect(invoice.balanceDue).toBe(400)
    expect(invoice.status).toBe('Partially Paid')

    // Patient clears remaining balance later
    const settled = billingService.recordAdditionalPayment(
      invoice.id,
      400,
      'UPI',
      'UPI/GPAY/9921',
      'Priya S.'
    )

    expect(settled?.paidAmount).toBe(900)
    expect(settled?.balanceDue).toBe(0)
    expect(settled?.status).toBe('Paid')
  })

  // 7. Outside Laboratory Dispatches
  it('dispatches samples to outside laboratory and records incoming results', () => {
    const dispatch = outsideLabService.createDispatch(
      'olab-01',
      ['SMP-2026-000004'],
      'Courier to Metropolis Erode',
      new Date().toISOString(),
      'Packed with ice pack',
      'Murugan K.'
    )

    expect(dispatch.dispatchNumber).toMatch(/^DISP-2026-\d{4}$/)
    expect(dispatch.status).toBe('Dispatched')

    // Record incoming result
    outsideLabService.recordResultReceived(dispatch.id, 'MET-ERD-4412', 'Murugan K.')
    const updatedDispatches = outsideLabService.getDispatches()
    const found = updatedDispatches.find((d) => d.id === dispatch.id)
    expect(found?.status).toBe('Result Received')
  })

  // 8. WhatsApp Phone Normalization & Sharing
  it('normalizes 10-digit Indian numbers with +91 country prefix', () => {
    expect(whatsappService.normalizePhoneNumber('9894829088')).toBe('919894829088')
    expect(whatsappService.normalizePhoneNumber('+91 95006 84371')).toBe('919500684371')
    expect(whatsappService.normalizePhoneNumber('919894829088')).toBe('919894829088')
  })

  // 9. Staff Character Credentials & Role Authentication
  it('validates 5 distinct character roles with credentials and access permissions', () => {
    expect(STAFF_CREDENTIALS.length).toBe(5)
    const roles = STAFF_CREDENTIALS.map((c) => c.role)
    expect(roles).toEqual(['admin', 'receptionist', 'technician', 'approver', 'accounts'])

    const admin = STAFF_CREDENTIALS.find((c) => c.role === 'admin')
    expect(admin?.email).toBe('joydepth001@gmail.com')
    expect(admin?.password).toBe('admin123')

    const receptionist = STAFF_CREDENTIALS.find((c) => c.role === 'receptionist')
    expect(receptionist?.email).toBe('priya@srisaisakthilab.com')
    expect(receptionist?.password).toBe('reception123')

    const technician = STAFF_CREDENTIALS.find((c) => c.role === 'technician')
    expect(technician?.email).toBe('murugan@srisaisakthilab.com')
    expect(technician?.password).toBe('lab123')

    const approver = STAFF_CREDENTIALS.find((c) => c.role === 'approver')
    expect(approver?.email).toBe('pathologist@srisaisakthilab.com')
    expect(approver?.password).toBe('approver123')

    const accounts = STAFF_CREDENTIALS.find((c) => c.role === 'accounts')
    expect(accounts?.email).toBe('accounts@srisaisakthilab.com')
    expect(accounts?.password).toBe('accounts123')
  })
})
