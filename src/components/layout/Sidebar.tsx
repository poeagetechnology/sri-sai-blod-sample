import React from 'react'
import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  Users,
  ClipboardList,
  FlaskConical,
  TestTubes,
  FileSpreadsheet,
  Receipt,
  FileText,
  FileCheck2,
  Share2,
  Building2,
  BarChart3,
  Bell,
  Settings,
  ShieldAlert,
  ShieldCheck,
  PhoneCall,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useLaboratory } from '@/context/LaboratoryContext'
import { getAccessCategoryLabel } from '@/lib/rbac'
import { cn } from '@/lib/utils'

interface SidebarProps {
  collapsed?: boolean
  onCloseMobile?: () => void
}

export const Sidebar: React.FC<SidebarProps> = ({ onCloseMobile }) => {
  const { currentUser, session, switchRole, hasPermission } = useAuth()
  const { profile, samples, orders, unreadNotificationsCount } = useLaboratory()

  const activeSamplesCount = samples.filter(
    (s) => s.status !== 'Report Released' && s.status !== 'Rejected'
  ).length

  const pendingOrdersCount = orders.filter((o) => o.orderStatus !== 'Completed').length

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/patients', label: 'Patients', icon: Users, perm: 'view_patients' },
    { to: '/opd', label: 'OPD Registration', icon: ClipboardList, perm: 'create_opd' },
    { to: '/orders', label: 'Test Orders', icon: FileSpreadsheet, badge: pendingOrdersCount, perm: 'view_orders' },
    { to: '/samples', label: 'Sample Tracking', icon: FlaskConical, badge: activeSamplesCount, perm: 'manage_samples' },
    { to: '/tests', label: 'Lab Tests', icon: TestTubes },
    { to: '/results', label: 'Results Entry', icon: FileCheck2, perm: 'enter_results' },
    { to: '/reports', label: 'Reports & Releases', icon: FileCheck2, perm: 'view_reports' },
    { to: '/billing', label: 'POS Billing', icon: Receipt, perm: 'billing', end: true },
    { to: '/billing/invoices', label: 'Invoices History', icon: FileText, perm: 'view_invoices', end: true },
    { to: '/outside-labs', label: 'Outside Lab Centers', icon: Building2, perm: 'outside_lab_dispatch' },
    { to: '/whatsapp', label: 'WhatsApp Hub', icon: Share2 },
    { to: '/analytics', label: 'Financial Analytics', icon: BarChart3, perm: 'view_analytics' },
    { to: '/notifications', label: 'Alerts', icon: Bell, badge: unreadNotificationsCount },
    { to: '/security', label: 'Security & Devices', icon: ShieldAlert, perm: 'manage_settings' },
    { to: '/settings', label: 'Settings', icon: Settings, perm: 'manage_settings' },
  ]

  return (
    <aside className="w-64 bg-slate-900 text-slate-200 flex flex-col h-full border-r border-slate-800 select-none">
      {/* Brand Header */}
      <div className="p-4 border-b border-slate-800/80 bg-slate-950/40">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center text-white font-bold shadow-md shadow-teal-900/30 shrink-0">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div className="flex flex-col min-w-0">
            <h1 className="font-bold text-sm text-white tracking-tight truncate leading-snug">
              Sri Sai Sakthi
            </h1>
            <p className="text-[11px] text-teal-400 font-medium truncate">
              Diagnostic Laboratory
            </p>
            <div className="flex items-center gap-1.5 mt-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              <span className="text-[10px] text-slate-400">24/7 Computerised Lab</span>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation items */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Main Navigation
        </div>
        {navItems
          .filter((item) => !item.perm || hasPermission(item.perm))
          .map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onCloseMobile}
              end={item.end !== undefined ? item.end : item.to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all group',
                  isActive
                    ? 'bg-teal-700 text-white shadow-xs font-semibold'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                )
              }
            >
              <div className="flex items-center gap-2.5 truncate">
                <item.icon className="w-4 h-4 shrink-0 text-slate-400 group-hover:text-white group-data-[active=true]:text-white" />
                <span className="truncate">{item.label}</span>
              </div>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-teal-500/20 text-teal-300 border border-teal-500/30">
                  {item.badge}
                </span>
              )}
            </NavLink>
          ))}
      </div>

      {/* Location / 24/7 Notice */}
      <div className="px-4 py-2 bg-slate-950/60 border-t border-slate-800/80 text-[11px] text-slate-400 flex flex-col gap-1">
        <div className="flex items-center gap-1.5 text-teal-400 font-medium">
          <PhoneCall className="w-3 h-3" />
          <span>Home Collection Available</span>
        </div>
        <p className="text-[10px] text-slate-400 leading-tight">
          Appakudal • Ph: {profile.phoneNumbers[0]}
        </p>
      </div>

      {/* Role Switcher for seamless workflow testing */}
      <div className="p-3 border-t border-slate-800 bg-slate-950/80">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
            <span>Active Role:</span>
          </div>
          <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-teal-900/60 text-teal-300 border border-teal-700/50">
            {getAccessCategoryLabel(currentUser.role)}
          </span>
        </div>

        {session?.twoFactorVerified ? (
          <select
            value={currentUser.role}
            onChange={(e) => switchRole(e.target.value as any)}
            aria-label="Preview staff role"
            className="w-full text-xs bg-slate-900 text-slate-200 border border-slate-700 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-teal-500"
          >
            <option value="admin">Super Admin (Dr. Rajesh)</option>
            <option value="management">Management (Operations)</option>
            <option value="employee">Employee (Lab / Front Desk)</option>
            <option value="billing">Billing (POS Counter)</option>
            <option value="invoice">Invoice (Accounts & Ledger)</option>
            <option value="receptionist">Receptionist (Priya S.)</option>
            <option value="technician">Lab Technician (Murugan K.)</option>
            <option value="approver">Report Approver (Dr. Senthilkumar)</option>
            <option value="accounts">Accounts Staff (Anitha R.)</option>
          </select>
        ) : (
          <div className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-300">
            {currentUser.title}
          </div>
        )}

        <div className="mt-2 text-[10px] text-slate-400 flex items-center justify-between">
          <span className="truncate">{currentUser.name}</span>
          <span className="text-teal-400/80 font-mono">v2.4.0</span>
        </div>
      </div>
    </aside>
  )
}
