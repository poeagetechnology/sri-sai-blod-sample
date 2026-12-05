import { lazy, type ReactNode } from 'react'
import { createBrowserRouter, Navigate } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { LazyPage } from '@/components/auth/LazyPage'
import {
  AdminOnlyRoute,
  PermissionRoute,
  ProtectedRoute,
  PublicOnlyRoute,
} from '@/components/auth/RouteGuards'

const LoginPage = lazy(() =>
  import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
)
const SuperAdminSecurityPage = lazy(() =>
  import('@/features/security/SuperAdminSecurityPage').then((m) => ({
    default: m.SuperAdminSecurityPage,
  }))
)
const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage }))
)
const PatientDirectoryPage = lazy(() =>
  import('@/features/patients/PatientDirectoryPage').then((m) => ({
    default: m.PatientDirectoryPage,
  }))
)
const PatientDetailPage = lazy(() =>
  import('@/features/patients/PatientDetailPage').then((m) => ({
    default: m.PatientDetailPage,
  }))
)
const OpdRegistrationPage = lazy(() =>
  import('@/features/opd/OpdRegistrationPage').then((m) => ({
    default: m.OpdRegistrationPage,
  }))
)
const TestOrdersPage = lazy(() =>
  import('@/features/orders/TestOrdersPage').then((m) => ({ default: m.TestOrdersPage }))
)
const SampleTrackingPage = lazy(() =>
  import('@/features/samples/SampleTrackingPage').then((m) => ({
    default: m.SampleTrackingPage,
  }))
)
const TestCatalogPage = lazy(() =>
  import('@/features/tests/TestCatalogPage').then((m) => ({ default: m.TestCatalogPage }))
)
const ResultEntryPage = lazy(() =>
  import('@/features/results/ResultEntryPage').then((m) => ({ default: m.ResultEntryPage }))
)
const ReportsManagementPage = lazy(() =>
  import('@/features/reports/ReportsManagementPage').then((m) => ({
    default: m.ReportsManagementPage,
  }))
)
const PosBillingPage = lazy(() =>
  import('@/features/billing/PosBillingPage').then((m) => ({ default: m.PosBillingPage }))
)
const InvoiceHistoryPage = lazy(() =>
  import('@/features/billing/InvoiceHistoryPage').then((m) => ({
    default: m.InvoiceHistoryPage,
  }))
)
const OutsideLabPage = lazy(() =>
  import('@/features/outside-labs/OutsideLabPage').then((m) => ({
    default: m.OutsideLabPage,
  }))
)
const WhatsAppCenterPage = lazy(() =>
  import('@/features/whatsapp/WhatsAppCenterPage').then((m) => ({
    default: m.WhatsAppCenterPage,
  }))
)
const FinancialAnalyticsPage = lazy(() =>
  import('@/features/analytics/FinancialAnalyticsPage').then((m) => ({
    default: m.FinancialAnalyticsPage,
  }))
)
const NotificationsPage = lazy(() =>
  import('@/features/notifications/NotificationsPage').then((m) => ({
    default: m.NotificationsPage,
  }))
)
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage }))
)

const wrapLazy = (node: ReactNode) => <LazyPage>{node}</LazyPage>

export const router = createBrowserRouter([
  {
    path: '/login',
    element: <PublicOnlyRoute>{wrapLazy(<LoginPage />)}</PublicOnlyRoute>,
  },
  {
    path: '/',
    element: (
      <ProtectedRoute>
        <AppLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: wrapLazy(<DashboardPage />),
      },
      {
        path: 'patients',
        element: (
          <PermissionRoute permission="view_patients">
            {wrapLazy(<PatientDirectoryPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'patients/:id',
        element: (
          <PermissionRoute permission="view_patients">
            {wrapLazy(<PatientDetailPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'opd',
        element: (
          <PermissionRoute permission="create_opd">
            {wrapLazy(<OpdRegistrationPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'orders',
        element: (
          <PermissionRoute permission="view_orders">
            {wrapLazy(<TestOrdersPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'samples',
        element: (
          <PermissionRoute permission="manage_samples">
            {wrapLazy(<SampleTrackingPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'tests',
        element: wrapLazy(<TestCatalogPage />),
      },
      {
        path: 'results',
        element: (
          <PermissionRoute permission="enter_results">
            {wrapLazy(<ResultEntryPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'reports',
        element: (
          <PermissionRoute permission="view_reports">
            {wrapLazy(<ReportsManagementPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'billing',
        element: (
          <PermissionRoute permission="billing">
            {wrapLazy(<PosBillingPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'billing/invoices',
        element: (
          <PermissionRoute permission="view_invoices">
            {wrapLazy(<InvoiceHistoryPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'invoices',
        element: (
          <PermissionRoute permission="view_invoices">
            {wrapLazy(<InvoiceHistoryPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'outside-labs',
        element: (
          <PermissionRoute permission="outside_lab_dispatch">
            {wrapLazy(<OutsideLabPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'whatsapp',
        element: wrapLazy(<WhatsAppCenterPage />),
      },
      {
        path: 'analytics',
        element: (
          <PermissionRoute permission="view_analytics">
            {wrapLazy(<FinancialAnalyticsPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'notifications',
        element: wrapLazy(<NotificationsPage />),
      },
      {
        path: 'security',
        element: (
          <AdminOnlyRoute>{wrapLazy(<SuperAdminSecurityPage />)}</AdminOnlyRoute>
        ),
      },
      {
        path: 'settings',
        element: <AdminOnlyRoute>{wrapLazy(<SettingsPage />)}</AdminOnlyRoute>,
      },
    ],
  },
  {
    path: '*',
    element: <Navigate to="/" replace />,
  },
])
