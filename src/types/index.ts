export type UserRole =
  | 'admin'
  | 'management'
  | 'employee'
  | 'billing'
  | 'invoice'
  | 'receptionist'
  | 'technician'
  | 'approver'
  | 'accounts'

export type AccessCategory =
  | 'Super Admin'
  | 'Management'
  | 'Employee'
  | 'Billing'
  | 'Invoice'

export interface StaffUser {
  id: string
  name: string
  role: UserRole
  accessCategory?: AccessCategory
  email: string
  phone: string
  title: string
  signature?: string
  avatar?: string
  firebaseUid?: string
  selfRegistered?: boolean
  createdAt?: string
}

export type PatientType = 'OP' | 'IP'

export interface Patient {
  id: string
  patientType?: PatientType // OP = Out-Patient, IP = In-Patient (missing means OP)
  patientId: string // e.g., PID-2026-0001
  fullName: string
  mobileNumber: string
  whatsappNumber: string
  age: number
  ageUnit: 'years' | 'months' | 'days'
  gender: 'Male' | 'Female' | 'Other'
  address: string
  city: string
  pincode: string
  email?: string
  referredByDoctor: string
  emergencyContact?: string
  clinicalNotes?: string
  registrationDate: string
  communicationConsent: boolean
  status: 'Active' | 'Archived'
  totalVisits: number
  lastVisitDate?: string
}

export interface OpdVisit {
  id: string
  opdNumber: string // OPD-2026-000001
  dailyToken: number // Token #1, #2, etc.
  patientId: string
  patientName: string
  patientAge: number
  patientGender: string
  patientPhone: string
  patientAddress?: string
  visitDate: string // ISO string
  referredDoctor: string
  complaint?: string
  orderId?: string
  invoiceId?: string
  status: 'Queued' | 'Order Created' | 'Sample Collected' | 'Completed' | 'Cancelled'
}

export type TestCategory =
  | 'Hematology'
  | 'Biochemistry'
  | 'Clinical Pathology'
  | 'Serology & Immunology'
  | 'Microbiology'
  | 'Endocrinology'
  | 'Packages'

export type SpecimenTubeType =
  | 'EDTA Purple Top'
  | 'SST Gel Yellow Top'
  | 'Sodium Fluoride Grey Top'
  | 'Plain Red Top'
  | 'Sodium Citrate Light Blue Top'
  | 'Urine Container'
  | 'Sterile Swab'

export interface TestParameter {
  id: string
  name: string
  code: string
  unit: string
  minNormal?: number
  maxNormal?: number
  criticalLow?: number
  criticalHigh?: number
  textReference?: string // e.g. "Negative", "Clear"
  genderSpecific?: {
    male: { min: number; max: number }
    female: { min: number; max: number }
  }
}

export interface TestDefinition {
  id: string
  code: string
  name: string
  category: TestCategory
  sampleType: string
  tubeType: SpecimenTubeType
  standardPrice: number // selling price, before GST
  mrp?: number // Maximum Retail Price
  ptr?: number // Price To Retailer (internal, never printed on bills)
  gstPercent?: number
  turnaroundHours: number
  description?: string
  processingMethod: 'In-House' | 'Outside Lab'
  isPackage: boolean
  parameters: TestParameter[]
  active: boolean
}

export interface TestPackage {
  id: string
  code: string
  name: string
  price: number // selling price, before GST
  mrp?: number
  ptr?: number
  gstPercent?: number
  testIds: string[]
  description: string
  fastingRequired?: boolean
  active: boolean
}

export type OrderStatus =
  | 'Created'
  | 'Sample Pending'
  | 'In Progress'
  | 'Results Ready'
  | 'Approved'
  | 'Completed'
  | 'Cancelled'

export interface OrderItem {
  testId: string
  testCode: string
  testName: string
  price: number
  sampleType: string
  processingMethod: 'In-House' | 'Outside Lab'
}

export interface LabOrder {
  id: string
  orderNumber: string // ORD-2026-000001
  patientId: string
  patientName: string
  patientPhone: string
  patientAddress?: string
  patientAge: number
  patientGender: string
  opdId: string
  opdNumber: string
  referredDoctor: string
  items: OrderItem[]
  totalAmount: number
  orderStatus: OrderStatus
  billingStatus: 'Paid' | 'Partially Paid' | 'Unpaid'
  createdAt: string
  estimatedCompletionAt: string
  sampleIds: string[]
}

export type SampleStatus =
  | 'Awaiting Collection'
  | 'Collected'
  | 'Stored'
  | 'Waiting for Testing'
  | 'Testing In-House'
  | 'Sent to Outside Lab'
  | 'Outside Result Received'
  | 'Testing Completed'
  | 'Result Under Review'
  | 'Report Released'
  | 'Rejected'

export interface SampleTimelineEvent {
  id: string
  status: SampleStatus
  timestamp: string
  performedBy: string
  location?: string
  notes?: string
}

export interface BloodSample {
  id: string
  accessionNumber: string // SMP-2026-000001
  orderId: string
  orderNumber: string
  patientId: string
  patientName: string
  patientAge: number
  patientGender: string
  patientPhone: string
  patientAddress?: string
  opdNumber: string
  sampleType: string
  tubeType: SpecimenTubeType
  rackLocation: string // e.g., "Fridge A - Tray 2 - Slot 14"
  status: SampleStatus
  specimenCondition: 'Good' | 'Hemolyzed' | 'Lipemic' | 'Insufficient' | 'Clotted'
  testNames: string[]
  collectedAt?: string
  collectedBy?: string
  outsideLabId?: string
  outsideLabName?: string
  timeline: SampleTimelineEvent[]
  remarks?: string
}

export interface OutsideLab {
  id: string
  name: string
  contactPerson: string
  phone: string
  email: string
  address: string
  city: string
  testsOffered: string[]
  turnaroundAvgHours: number
  active: boolean
}

export interface OutsideLabDispatch {
  id: string
  dispatchNumber: string // DISP-2026-0001
  outsideLabId: string
  outsideLabName: string
  sampleIds: string[]
  sampleAccessionNumbers: string[]
  courierHandoverDetails: string
  dispatchedAt: string
  dispatchedBy: string
  expectedResultDate: string
  receivedAt?: string
  receivedBy?: string
  externalReferenceNumber?: string
  status: 'Dispatched' | 'Received by Outside Lab' | 'Result Received' | 'Completed'
  notes?: string
}

export interface ResultValue {
  parameterId: string
  parameterName: string
  measuredValue: string
  unit: string
  referenceRangeText: string
  flag: 'Normal' | 'Low' | 'High' | 'Critical'
  notes?: string
}

export interface TestResultRecord {
  id: string
  orderId: string
  testId: string
  testName: string
  testCode: string
  category: TestCategory
  patientId: string
  patientName: string
  results: ResultValue[]
  status: 'Draft' | 'Entered' | 'Pending Review' | 'Correction Requested' | 'Approved' | 'Released'
  enteredBy: string
  enteredAt: string
  reviewedBy?: string
  reviewedAt?: string
  approverComments?: string
  processingLab: string // e.g. "Sri Sai Sakthi Lab (In-House)" or outside lab name
}

export interface LabReport {
  id: string
  reportNumber: string // REP-2026-000001
  orderId: string
  orderNumber: string
  patientId: string
  patientName: string
  patientAge: number
  patientGender: string
  patientPhone: string
  patientAddress: string
  opdNumber: string
  referredDoctor: string
  sampleAccessions: string[]
  collectionDate: string
  reportDate: string
  testResults: TestResultRecord[]
  status: 'Draft' | 'Approved' | 'Released'
  verifiedBy: string
  verifiedByTitle: string
  signatureText: string
  version: number
  isAmended: boolean
  amendmentReason?: string
  qrVerificationCode: string
}

export interface InvoiceItem {
  id: string
  testId: string
  code: string
  description: string
  unitPrice: number
  discount: number
  netPrice: number
  mrp?: number
  gstPercent?: number
}

export interface PaymentTransaction {
  id: string
  invoiceId: string
  amount: number
  paymentMethod: 'Cash' | 'UPI' | 'Card' | 'Bank Transfer'
  referenceNumber?: string
  receivedAt: string
  receivedBy: string
  notes?: string
}

export interface Invoice {
  id: string
  invoiceNumber: string // INV-2026-000001
  orderId: string
  orderNumber: string
  opdNumber: string
  patientId: string
  patientName: string
  patientPhone: string
  patientAddress: string
  items: InvoiceItem[]
  subtotal: number
  discountAmount: number
  discountPercent: number
  taxAmount: number
  taxPercent: number
  totalAmount: number
  paidAmount: number
  balanceDue: number
  status: 'Paid' | 'Partially Paid' | 'Unpaid' | 'Cancelled' | 'Refunded'
  createdAt: string
  createdBy: string
  paymentTransactions: PaymentTransaction[]
  refundAmount?: number
  refundReason?: string
  cancelledAt?: string
  cancellationReason?: string
}

export interface WhatsAppMessage {
  id: string
  recipientPhone: string
  recipientName: string
  documentType: 'Invoice' | 'Report' | 'Token / OPD' | 'Alert'
  documentId: string
  documentNumber: string
  messageBody: string
  status: 'Sent' | 'Delivered' | 'Read' | 'Failed'
  deliveryMethod: 'Manual Link' | 'Cloud API'
  sentAt: string
  deliveredAt?: string
  readAt?: string
  failureReason?: string
}

export interface NotificationItem {
  id: string
  title: string
  message: string
  priority: 'low' | 'medium' | 'high' | 'critical'
  category: 'sample' | 'report' | 'billing' | 'outside_lab' | 'system'
  link?: string
  read: boolean
  createdAt: string
}

export interface AccountRegistrationInput {
  fullName: string
  email: string
  phone: string
  role: UserRole
  password: string
  title?: string
  twoFactorChallengeId?: string
  twoFactorCode?: string
}

export interface AccountRegistrationResult {
  success: boolean
  user?: StaffUser
  session?: AuthSession
  requiresTwoFactor?: boolean
  twoFactorChallengeId?: string
  twoFactorEmail?: string
  deviceBlocked?: boolean
  error?: string
}

export interface KycLookupResult {
  success: boolean
  source: 'kyc_api' | 'verified_lab_record' | 'consent_required'
  phoneNumber: string
  fullName?: string
  address?: string
  city?: string
  pincode?: string
  gender?: 'Male' | 'Female' | 'Other'
  aadhaarLast4?: string
  requiresOtpConsent: boolean
  providerConfigured: boolean
  message: string
}

export interface AuditLogItem {
  id: string
  timestamp: string
  userId: string
  userName: string
  userRole: UserRole
  action: string
  entityType:
    | 'Patient'
    | 'OPD'
    | 'Order'
    | 'Sample'
    | 'Result'
    | 'Report'
    | 'Invoice'
    | 'Settings'
    | 'Auth'
    | 'Account'
    | 'Security'
    | 'Device'
    | 'KYC'
  entityId: string
  details: string
}

export interface DeviceFingerprint {
  deviceId: string
  osName: string
  osVersion: string
  osArchitecture: string
  browserName: string
  platform: string
  hardwareSignature: string
  deviceLabel: string
  userAgent: string
}

export interface ApprovedDevice {
  id: string
  deviceId: string
  deviceLabel: string
  osName: string
  osVersion: string
  osArchitecture: string
  browserName: string
  platform: string
  hardwareSignature: string
  status: 'Approved' | 'Pending' | 'Revoked'
  approvedBy?: string
  approvedAt?: string
  lastSeenAt: string
  lastAttemptedUserEmail?: string
  notes?: string
}

export interface SuperAdminSecurityPolicy {
  superAdminEmail: string
  superAdminMobile: string
  enforceTwoFactorForSuperAdmin: boolean
  enforceDeviceBinding: boolean
  maxApprovedDevices: number
  boundPrimaryDeviceId?: string
  boundPrimaryHardwareSignature?: string
  updatedAt: string
}

export type TwoFactorPurpose =
  | 'super_admin_login'
  | 'device_limit_override'
  | 'device_approval'

export interface TwoFactorChallenge {
  challengeId: string
  purpose: TwoFactorPurpose
  userId: string
  email: string
  code: string
  deviceId: string
  rememberMe?: boolean
  issuedAt: string
  expiresAt: string
  attemptsRemaining: number
  verified: boolean
}

export interface SecurityDispatchLog {
  id: string
  channel: 'Email' | 'SMS'
  recipient: string
  subject: string
  body: string
  eventType:
    | '2FA_OTP'
    | 'UNAUTHORIZED_DEVICE_SMS'
    | 'OS_CHANGE_INTIMATION'
    | 'DEVICE_LIMIT_OVERRIDE_OTP'
    | 'DEVICE_APPROVED'
  deliveryMode: 'Webhook / Edge Function' | 'Offline Simulator'
  status: 'Dispatched' | 'Simulated (Offline)' | 'Failed'
  createdAt: string
  otpCodePreview?: string
}

export interface AuthSession {
  userId: string
  email: string
  role: UserRole
  deviceId?: string
  hardwareSignature?: string
  twoFactorVerified?: boolean
  issuedAt: string
  expiresAt: string
  rememberMe: boolean
}

export interface LoginResult {
  success: boolean
  user?: StaffUser
  session?: AuthSession
  error?: string
  lockedUntil?: number
  remainingAttempts?: number
  requiresTwoFactor?: boolean
  twoFactorChallengeId?: string
  twoFactorEmail?: string
  deviceBlocked?: boolean
  devicePendingApproval?: boolean
  limitReached?: boolean
  detectedDevice?: DeviceFingerprint
}

export interface PrintTemplateConfig {
  mode: 'standard' | 'custom_letterhead' | 'custom_html'
  customHeaderImageDataUrl?: string
  customFooterImageDataUrl?: string
  customHeaderHtml?: string
  customFooterHtml?: string
  useCustomTemplateOnReports: boolean
  useCustomTemplateOnInvoices: boolean
  showStandardHeaderWithBanner: boolean
  topMarginMm: number
  bottomMarginMm: number
}

export interface LaboratoryProfile {
  name: string
  tagline: string
  addressLine1: string
  addressLine2: string
  city: string
  state: string
  pincode: string
  branchName: string
  phoneNumbers: string[]
  email: string
  operatingHours: string
  homeCollectionAvailable: boolean
  gstin?: string
  licenseNumber: string
  defaultPathologistName: string
  defaultPathologistDegree: string
  whatsappCloudApiConfigured: boolean
  whatsappApiPhoneNumberId?: string
  whatsappBusinessAccountId?: string
  whatsappTemplateName?: string
  reportFooterNotes: string
  printTemplate?: PrintTemplateConfig
}
