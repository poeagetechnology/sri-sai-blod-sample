import { LaboratoryProfile } from '@/types'

export const DEFAULT_LAB_PROFILE: LaboratoryProfile = {
  name: 'Sri Sai Sakthi Computerised Laboratory',
  tagline: 'Computerised Laboratory • 24/7 Hours • Home Collection Available',
  addressLine1: '39/B, Siva Complex, Anthiyur Main Road',
  addressLine2: 'Appakudal, Bhavani TK, Erode DT',
  city: 'Appakudal',
  state: 'Tamil Nadu',
  pincode: '638315',
  branchName: 'Branch: V. Muniyappanpalayam',
  phoneNumbers: ['98948 29088', '95006 84371'],
  email: 'srisaisakthilab@gmail.com',
  operatingHours: '24 Hours / 7 Days (24/7)',
  homeCollectionAvailable: true,
  gstin: '33AAACS1234F1Z8',
  licenseNumber: 'TN-ERD-LAB-2024-0419',
  defaultPathologistName: 'Dr. K. Senthilkumar M.D.',
  defaultPathologistDegree: 'Consultant Clinical Pathologist & Lab In-charge',
  whatsappCloudApiConfigured: false,
  whatsappApiPhoneNumberId: '',
  whatsappBusinessAccountId: '',
  whatsappTemplateName: 'lab_invoice_report_v1',
  reportFooterNotes: '• Reports are intended for clinical guidance by referring physicians.\n• Critical findings must be clinically correlated with patient signs and symptoms.\n• Test results relate strictly to the specimen analyzed.',
  printTemplate: {
    mode: 'standard',
    useCustomTemplateOnReports: true,
    useCustomTemplateOnInvoices: true,
    showStandardHeaderWithBanner: false,
    topMarginMm: 10,
    bottomMarginMm: 10,
  },
}

export const STORAGE_LOCATIONS = [
  'Fridge A - Rack 1 (Hematology / EDTA)',
  'Fridge A - Rack 2 (Biochemistry / Serum)',
  'Fridge B - Rack 1 (Serology / Fluoride)',
  'Room Temp Shelf 1 (Urine & Stool)',
  'Centrifuge Station Batch Tray',
  'Outside Lab Dispatch Box (Cold Pack)',
]
