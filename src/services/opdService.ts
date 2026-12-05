import { format } from 'date-fns'
import { OpdVisit, Patient } from '@/types'
import { storage } from '@/lib/storage'
import { formatPatientLocation } from '@/lib/utils'
import { auditService } from './auditService'
import { patientService } from './patientService'

export const opdService = {
  getVisits(): OpdVisit[] {
    return storage.getOpdVisits()
  },

  getVisitById(id: string): OpdVisit | undefined {
    return storage.getOpdVisits().find((v) => v.id === id || v.opdNumber === id)
  },

  createVisit(
    patient: Patient,
    referredDoctor: string,
    complaint?: string,
    staffName = 'Receptionist'
  ): OpdVisit {
    const visits = storage.getOpdVisits()
    const nextSeq = visits.length + 1
    const opdNumber = `OPD-2026-${String(nextSeq).padStart(6, '0')}`

    // Calculate today's token using local clinic calendar date
    const todayStr = format(new Date(), 'yyyy-MM-dd')
    const todaysVisits = visits.filter((v) => {
      const parsed = new Date(v.visitDate)
      return !Number.isNaN(parsed.getTime()) && format(parsed, 'yyyy-MM-dd') === todayStr
    })
    const dailyToken = todaysVisits.length + 1

    const newVisit: OpdVisit = {
      id: `opd-${Date.now()}-${nextSeq}`,
      opdNumber,
      dailyToken,
      patientId: patient.id,
      patientName: patient.fullName,
      patientAge: patient.age,
      patientGender: patient.gender,
      patientPhone: patient.mobileNumber,
      patientAddress: formatPatientLocation(patient),
      visitDate: new Date().toISOString(),
      referredDoctor: referredDoctor || 'Self / Walk-in',
      complaint,
      status: 'Queued',
    }

    storage.saveOpdVisits([newVisit, ...visits])
    patientService.incrementVisit(patient.id)
    auditService.log(staffName, 'receptionist', 'CREATE_OPD', 'OPD', opdNumber, `Generated OPD token #${dailyToken} for ${patient.fullName}`)
    return newVisit
  },

  updateVisitStatus(id: string, status: OpdVisit['status'], orderId?: string, invoiceId?: string): void {
    const visits = storage.getOpdVisits()
    const visit = visits.find((v) => v.id === id || v.opdNumber === id)
    if (visit) {
      visit.status = status
      if (orderId) visit.orderId = orderId
      if (invoiceId) visit.invoiceId = invoiceId
      storage.saveOpdVisits(visits)
    }
  },
}
