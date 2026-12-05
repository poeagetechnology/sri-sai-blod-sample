import { AccessCategory, UserRole } from '@/types'

export interface RoleOptionMeta {
  role: Extract<UserRole, 'admin' | 'management' | 'employee' | 'billing' | 'invoice'>
  category: AccessCategory
  description: string
  defaultTitle: string
  badgeVariant: 'emerald' | 'purple' | 'blue' | 'teal' | 'amber'
  requiresSuperAdmin2FAForSignup: boolean
}

export const ACCESS_CATEGORY_OPTIONS: RoleOptionMeta[] = [
  {
    role: 'admin',
    category: 'Super Admin',
    description:
      'Full system control, laboratory settings, Email 2FA enforcement, device & OS binding, and staff oversight.',
    defaultTitle: 'Super Admin & Managing Director',
    badgeVariant: 'emerald',
    requiresSuperAdmin2FAForSignup: true,
  },
  {
    role: 'management',
    category: 'Management',
    description:
      'Operational oversight, report review/sign-off, patient & OPD visibility, Daily/Weekly/Monthly analytics.',
    defaultTitle: 'Laboratory Operations Manager',
    badgeVariant: 'purple',
    requiresSuperAdmin2FAForSignup: false,
  },
  {
    role: 'employee',
    category: 'Employee',
    description:
      'Patient registration, OPD tokens, test orders, barcode sample tracking, outside labs & analyzer result entry.',
    defaultTitle: 'Laboratory Executive / Technician',
    badgeVariant: 'blue',
    requiresSuperAdmin2FAForSignup: false,
  },
  {
    role: 'billing',
    category: 'Billing',
    description:
      'High-speed POS billing counter, customizable rate card pricing, OPD walk-in billing, and payment collection.',
    defaultTitle: 'Billing Counter Officer',
    badgeVariant: 'teal',
    requiresSuperAdmin2FAForSignup: false,
  },
  {
    role: 'invoice',
    category: 'Invoice',
    description:
      'Invoice ledger, bill number lookup & instant report retrieval, payment settlements, refunds & summary exports.',
    defaultTitle: 'Invoice & Accounts Officer',
    badgeVariant: 'amber',
    requiresSuperAdmin2FAForSignup: false,
  },
]

export function getAccessCategoryLabel(role: UserRole): AccessCategory {
  switch (role) {
    case 'admin':
      return 'Super Admin'
    case 'management':
    case 'approver':
      return 'Management'
    case 'billing':
      return 'Billing'
    case 'invoice':
    case 'accounts':
      return 'Invoice'
    case 'employee':
    case 'receptionist':
    case 'technician':
    default:
      return 'Employee'
  }
}

export function getDefaultTitleForRole(role: UserRole): string {
  switch (role) {
    case 'admin':
      return 'Super Admin & Managing Director'
    case 'management':
      return 'Laboratory Operations Manager'
    case 'approver':
      return 'Consultant Clinical Pathologist'
    case 'billing':
      return 'Billing Counter Officer'
    case 'invoice':
      return 'Invoice & Accounts Officer'
    case 'accounts':
      return 'Billing & Accounts Officer'
    case 'technician':
      return 'Senior Medical Laboratory Technologist'
    case 'receptionist':
      return 'Front Desk & OPD Coordinator'
    case 'employee':
    default:
      return 'Laboratory Executive / Technician'
  }
}

export function checkRolePermission(role: UserRole, perm: string): boolean {
  if (role === 'admin') return true

  switch (perm) {
    case 'manage_settings':
    case 'manage_security':
      return false

    case 'view_patients':
      return role !== 'invoice' && role !== 'accounts'

    case 'register_patient':
    case 'create_opd':
    case 'book_tests':
      return (
        role === 'management' ||
        role === 'employee' ||
        role === 'receptionist' ||
        role === 'billing'
      )

    case 'view_orders':
      return role !== 'invoice' && role !== 'accounts'

    case 'collect_sample':
    case 'manage_samples':
    case 'enter_results':
    case 'outside_lab_dispatch':
      return role === 'employee' || role === 'technician'

    case 'approve_report':
    case 'amend_report':
      return role === 'management' || role === 'approver'

    case 'view_reports':
      return (
        role === 'management' ||
        role === 'approver' ||
        role === 'employee' ||
        role === 'technician' ||
        role === 'receptionist' ||
        role === 'invoice' ||
        role === 'accounts'
      )

    case 'manage_pricing':
      return role === 'management' || role === 'billing'

    case 'billing':
      return role === 'billing' || role === 'receptionist' || role === 'management'

    case 'view_invoices':
      return (
        role === 'invoice' ||
        role === 'accounts' ||
        role === 'billing' ||
        role === 'receptionist' ||
        role === 'management'
      )

    case 'collect_payment':
      return (
        role === 'billing' ||
        role === 'invoice' ||
        role === 'accounts' ||
        role === 'receptionist'
      )

    case 'refund':
    case 'cancel_invoice':
      return role === 'invoice' || role === 'accounts' || role === 'management'

    case 'view_analytics':
      return role === 'invoice' || role === 'accounts' || role === 'management'

    default:
      return true
  }
}
