import { AuditLogItem, UserRole } from '@/types'
import { storage } from '@/lib/storage'

export const auditService = {
  getLogs(): AuditLogItem[] {
    return storage.getAuditLogs()
  },

  log(
    userName: string,
    userRole: UserRole,
    action: string,
    entityType: AuditLogItem['entityType'],
    entityId: string,
    details: string,
    userId = 'current-user'
  ): void {
    const logs = storage.getAuditLogs()
    const newEntry: AuditLogItem = {
      id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
      userId,
      userName,
      userRole,
      action,
      entityType,
      entityId,
      details,
    }
    storage.saveAuditLogs([newEntry, ...logs.slice(0, 199)]) // keep recent 200 logs
  },
}
