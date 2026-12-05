import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import {
  Patient,
  OpdVisit,
  LabOrder,
  BloodSample,
  TestResultRecord,
  LabReport,
  Invoice,
  NotificationItem,
  LaboratoryProfile,
  TestDefinition,
  TestPackage,
} from '@/types'
import { storage } from '@/lib/storage'
import { firebaseBackendService } from '@/services/firebaseBackendService'

interface LaboratoryContextType {
  profile: LaboratoryProfile
  patients: Patient[]
  opdVisits: OpdVisit[]
  orders: LabOrder[]
  samples: BloodSample[]
  results: TestResultRecord[]
  reports: LabReport[]
  invoices: Invoice[]
  tests: TestDefinition[]
  packages: TestPackage[]
  notifications: NotificationItem[]
  unreadNotificationsCount: number
  refreshData: () => void
  markNotificationAsRead: (id: string) => void
  addNotification: (title: string, message: string, priority: NotificationItem['priority'], category: NotificationItem['category'], link?: string) => void
  resetAllData: () => void
}

const LaboratoryContext = createContext<LaboratoryContextType | undefined>(undefined)

export const LaboratoryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profile, setProfile] = useState<LaboratoryProfile>(() => storage.getProfile())
  const [patients, setPatients] = useState<Patient[]>(() => storage.getPatients())
  const [opdVisits, setOpdVisits] = useState<OpdVisit[]>(() => storage.getOpdVisits())
  const [orders, setOrders] = useState<LabOrder[]>(() => storage.getOrders())
  const [samples, setSamples] = useState<BloodSample[]>(() => storage.getSamples())
  const [results, setResults] = useState<TestResultRecord[]>(() => storage.getResults())
  const [reports, setReports] = useState<LabReport[]>(() => storage.getReports())
  const [invoices, setInvoices] = useState<Invoice[]>(() => storage.getInvoices())
  const [tests, setTests] = useState<TestDefinition[]>(() => storage.getTests())
  const [packages, setPackages] = useState<TestPackage[]>(() => storage.getPackages())
  const [notifications, setNotifications] = useState<NotificationItem[]>(() => storage.getNotifications())

  const refreshData = useCallback(() => {
    setProfile(storage.getProfile())
    setPatients(storage.getPatients())
    setOpdVisits(storage.getOpdVisits())
    setOrders(storage.getOrders())
    setSamples(storage.getSamples())
    setResults(storage.getResults())
    setReports(storage.getReports())
    setInvoices(storage.getInvoices())
    setTests(storage.getTests())
    setPackages(storage.getPackages())
    setNotifications(storage.getNotifications())
  }, [])

  useEffect(() => {
    const handleStorageUpdate = () => {
      refreshData()
    }
    window.addEventListener('sss_lab_storage_update', handleStorageUpdate)
    void firebaseBackendService.hydrateLocalFromFirebase()
    return () => window.removeEventListener('sss_lab_storage_update', handleStorageUpdate)
  }, [refreshData])

  const markNotificationAsRead = (id: string) => {
    const updated = notifications.map((n) => (n.id === id ? { ...n, read: true } : n))
    storage.saveNotifications(updated)
    setNotifications(updated)
  }

  const addNotification = (
    title: string,
    message: string,
    priority: NotificationItem['priority'],
    category: NotificationItem['category'],
    link?: string
  ) => {
    const newNotif: NotificationItem = {
      id: `notif-${Date.now()}`,
      title,
      message,
      priority,
      category,
      link,
      read: false,
      createdAt: new Date().toISOString(),
    }
    const updated = [newNotif, ...notifications]
    storage.saveNotifications(updated)
    setNotifications(updated)
  }

  const resetAllData = () => {
    storage.resetDatabase()
    refreshData()
  }

  const unreadNotificationsCount = notifications.filter((n) => !n.read).length

  return (
    <LaboratoryContext.Provider
      value={{
        profile,
        patients,
        opdVisits,
        orders,
        samples,
        results,
        reports,
        invoices,
        tests,
        packages,
        notifications,
        unreadNotificationsCount,
        refreshData,
        markNotificationAsRead,
        addNotification,
        resetAllData,
      }}
    >
      {children}
    </LaboratoryContext.Provider>
  )
}

export const useLaboratory = () => {
  const context = useContext(LaboratoryContext)
  if (!context) throw new Error('useLaboratory must be used within a LaboratoryProvider')
  return context
}
