import { UserRole } from '@/types'

export interface StaffCredential {
  role: UserRole
  roleLabel: string
  name: string
  userId: string
  email: string
  password: string
  title: string
  responsibilities: string
  badgeVariant: 'emerald' | 'teal' | 'blue' | 'purple' | 'amber'
}

export const STAFF_CREDENTIALS: StaffCredential[] = [
  {
    role: 'admin',
    roleLabel: 'Administrator',
    name: 'Dr. Rajesh Kumar',
    userId: 'usr-admin-01',
    email: 'joydepth001@gmail.com',
    password: 'admin123',
    title: 'Managing Director & Chief Administrator',
    responsibilities: 'Full system control, staff oversight, laboratory master settings, audit logs & all diagnostic modules',
    badgeVariant: 'emerald',
  },
  {
    role: 'receptionist',
    roleLabel: 'Receptionist',
    name: 'Priya Sundaram',
    userId: 'usr-recep-01',
    email: 'priya@srisaisakthilab.com',
    password: 'reception123',
    title: 'Senior Front Desk & OPD Receptionist',
    responsibilities: 'Patient registration, OPD token queue, POS billing counter, WhatsApp invoice forwarding',
    badgeVariant: 'teal',
  },
  {
    role: 'technician',
    roleLabel: 'Lab Technician',
    name: 'Murugan K.',
    userId: 'usr-tech-01',
    email: 'murugan@srisaisakthilab.com',
    password: 'lab123',
    title: 'Senior Medical Laboratory Technologist (DMLT)',
    responsibilities: 'Phlebotomy sample barcode tracking, specimen handling, analyzer result entry',
    badgeVariant: 'blue',
  },
  {
    role: 'approver',
    roleLabel: 'Report Approver / Pathologist',
    name: 'Dr. K. Senthilkumar M.D.',
    userId: 'usr-appr-01',
    email: 'pathologist@srisaisakthilab.com',
    password: 'approver123',
    title: 'Consultant Clinical Pathologist',
    responsibilities: 'Clinical result review, report authorization, digital signature & release with QR verification',
    badgeVariant: 'purple',
  },
  {
    role: 'accounts',
    roleLabel: 'Accounts Staff',
    name: 'Anitha Raman',
    userId: 'usr-acc-01',
    email: 'accounts@srisaisakthilab.com',
    password: 'accounts123',
    title: 'Billing & Accounts Officer',
    responsibilities: 'Daily cash collections, partial settlements, payment refunds, financial revenue analytics',
    badgeVariant: 'amber',
  },
]
