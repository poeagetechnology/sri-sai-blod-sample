import React, { useState } from 'react'
import {
  Menu,
  Search,
  Bell,
  Plus,
  Command,
  UserPlus,
  ReceiptIndianRupee as Receipt,
  ClipboardList,
  LogOut,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useLaboratory } from '@/context/LaboratoryContext'
import { getAccessCategoryLabel } from '@/lib/rbac'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { useNavigate } from 'react-router-dom'

interface TopNavbarProps {
  onToggleMobileMenu: () => void
  onOpenCommandPalette: () => void
  onOpenNewPatientModal: () => void
}

export const TopNavbar: React.FC<TopNavbarProps> = ({
  onToggleMobileMenu,
  onOpenCommandPalette,
  onOpenNewPatientModal,
}) => {
  const { currentUser, hasPermission, logout } = useAuth()
  const { notifications, unreadNotificationsCount, markNotificationAsRead } = useLaboratory()
  const navigate = useNavigate()

  const [showNotifications, setShowNotifications] = useState(false)
  const [showQuickMenu, setShowQuickMenu] = useState(false)

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-4 md:px-6 flex items-center justify-between sticky top-0 z-30 shadow-xs">
      {/* Left section: mobile hamburger + search */}
      <div className="flex items-center gap-3">
        <button
          onClick={onToggleMobileMenu}
          className="p-2 -ml-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 md:hidden"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Global Search / Command Bar trigger */}
        <button
          onClick={onOpenCommandPalette}
          className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition-colors text-xs w-48 sm:w-72"
        >
          <Search className="w-3.5 h-3.5 text-slate-400" />
          <span className="flex-1 text-left truncate">Search Bill # (0001), patient, sample...</span>
          <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[10px] font-mono text-slate-500 shadow-2xs">
            <Command className="w-2.5 h-2.5" /> K
          </kbd>
        </button>
      </div>

      {/* Right actions: Quick Action, Notifications, User */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Quick create dropdown */}
        <div className="relative">
          <Button
            size="sm"
            variant="primary"
            icon={<Plus className="w-3.5 h-3.5" />}
            onClick={() => setShowQuickMenu(!showQuickMenu)}
          >
            <span className="hidden sm:inline">Quick Action</span>
          </Button>

          {showQuickMenu && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowQuickMenu(false)}
              />
              <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
                {hasPermission('register_patient') && (
                  <button
                    onClick={() => {
                      setShowQuickMenu(false)
                      onOpenNewPatientModal()
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-900 flex items-center gap-2.5"
                  >
                    <UserPlus className="w-4 h-4 text-teal-600" />
                    <span>Register New Patient</span>
                  </button>
                )}
                {hasPermission('create_opd') && (
                  <button
                    onClick={() => {
                      setShowQuickMenu(false)
                      navigate('/opd')
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-900 flex items-center gap-2.5"
                  >
                    <ClipboardList className="w-4 h-4 text-teal-600" />
                    <span>Create OPD Visit Token</span>
                  </button>
                )}
                {hasPermission('billing') && (
                  <button
                    onClick={() => {
                      setShowQuickMenu(false)
                      navigate('/billing')
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-900 flex items-center gap-2.5"
                  >
                    <Receipt className="w-4 h-4 text-teal-600" />
                    <span>Open POS Billing Counter</span>
                  </button>
                )}
                {!hasPermission('register_patient') && !hasPermission('billing') && (
                  <button
                    onClick={() => {
                      setShowQuickMenu(false)
                      onOpenCommandPalette()
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-900 flex items-center gap-2.5"
                  >
                    <Search className="w-4 h-4 text-teal-600" />
                    <span>Search Bill # / Reports</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* Notifications Bell */}
        <div className="relative">
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="relative p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
          >
            <Bell className="w-4 h-4" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white animate-pulse" />
            )}
          </button>

          {showNotifications && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowNotifications(false)}
              />
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-xl shadow-xl border border-slate-200 z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-xs text-slate-900">Alerts & Notifications</span>
                    {unreadNotificationsCount > 0 && (
                      <Badge variant="rose" size="sm">
                        {unreadNotificationsCount} new
                      </Badge>
                    )}
                  </div>
                  <button
                    onClick={() => {
                      notifications.forEach((n) => markNotificationAsRead(n.id))
                    }}
                    className="text-[11px] text-teal-700 hover:underline font-medium"
                  >
                    Mark all read
                  </button>
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      No notifications
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => {
                          markNotificationAsRead(n.id)
                          if (n.link) {
                            navigate(n.link)
                            setShowNotifications(false)
                          }
                        }}
                        className={`p-3.5 text-left hover:bg-slate-50 transition-colors cursor-pointer ${
                          !n.read ? 'bg-teal-50/40' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-xs font-semibold text-slate-900">{n.title}</h4>
                          <span className="text-[10px] text-slate-400 whitespace-nowrap">
                            {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{n.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* User Badge & Sign Out */}
        <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
          <div className="w-8 h-8 rounded-full bg-teal-800 text-white flex items-center justify-center font-bold text-xs shadow-xs">
            {currentUser.avatar || currentUser.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="hidden lg:flex flex-col text-left">
            <span className="text-xs font-semibold text-slate-900 leading-tight">
              {currentUser.name}
            </span>
            <span className="text-[10px] font-medium text-teal-700 uppercase tracking-wider">
              {getAccessCategoryLabel(currentUser.role)}
            </span>
          </div>

          <button
            onClick={() => {
              logout()
              navigate('/login', { replace: true })
            }}
            className="p-1.5 ml-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
            title="Sign Out"
            aria-label="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  )
}
