import React, { useState } from 'react'
import {
  Bell,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ShieldCheck,
  User,
  Filter,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { auditService } from '@/services/auditService'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { formatDateTime } from '@/lib/utils'

export const NotificationsPage: React.FC = () => {
  const { notifications, markNotificationAsRead } = useLaboratory()
  const auditLogs = auditService.getLogs()

  const [activeTab, setActiveTab] = useState<'notifications' | 'audit'>('notifications')

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Bell className="w-5 h-5 text-teal-700" />
            <span>Operational Alerts & Audit Logs</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Monitor clinical flags, overdue collections, and chronological system activities.
          </p>
        </div>

        {/* Tab switch */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-200/80 rounded-xl">
          <button
            onClick={() => setActiveTab('notifications')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'notifications' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Alerts ({notifications.length})
          </button>
          <button
            onClick={() => setActiveTab('audit')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'audit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Audit Trail ({auditLogs.length})
          </button>
        </div>
      </div>

      {activeTab === 'notifications' ? (
        <Card>
          <CardHeader className="py-3.5 border-b border-slate-100 flex items-center justify-between">
            <CardTitle className="text-sm">Active Laboratory Notifications</CardTitle>
            <Button
              size="xs"
              variant="outline"
              onClick={() => notifications.forEach((n) => markNotificationAsRead(n.id))}
            >
              Mark all as read
            </Button>
          </CardHeader>
          <div className="divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">No active alerts.</div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => markNotificationAsRead(n.id)}
                  className={`p-4 flex items-start justify-between gap-3 hover:bg-slate-50 cursor-pointer transition-colors ${
                    !n.read ? 'bg-teal-50/30' : ''
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5">
                      {n.priority === 'critical' || n.priority === 'high' ? (
                        <AlertTriangle className="w-4 h-4 text-rose-600" />
                      ) : (
                        <Bell className="w-4 h-4 text-teal-600" />
                      )}
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 flex items-center gap-2">
                        <span>{n.title}</span>
                        {!n.read && (
                          <span className="w-2 h-2 rounded-full bg-teal-600 inline-block" />
                        )}
                      </h4>
                      <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                    </div>
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0 font-mono">
                    {formatDateTime(n.createdAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>
      ) : (
        /* Audit Trail Table */
        <Card>
          <CardHeader className="py-3.5 border-b border-slate-100">
            <CardTitle className="text-sm">Compliance & Regulatory Audit Trail</CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Staff User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 text-slate-500 font-mono text-[11px]">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{log.userName}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] uppercase font-bold">
                        {log.userRole}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono font-medium text-teal-800">{log.action}</td>
                    <td className="px-4 py-3 font-mono text-slate-700">{log.entityId}</td>
                    <td className="px-4 py-3 text-slate-600 max-w-sm truncate">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}
