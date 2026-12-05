import { Patient } from '@/types'
import { storage } from '@/lib/storage'
import { formatPatientLocation, normalizePatientName } from '@/lib/utils'
import { auditService } from './auditService'

export const patientService = {
  getPatients(): Patient[] {
    return storage.getPatients()
  },

  getPatientById(id: string): Patient | undefined {
    return storage.getPatients().find((p) => p.id === id || p.patientId === id)
  },

  searchPatients(query: string): Patient[] {
    const q = query.trim().toLowerCase()
    if (!q) return storage.getPatients()
    return storage.getPatients().filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.mobileNumber.includes(q) ||
        p.patientId.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        p.pincode.includes(q)
    )
  },

  findDuplicatesByName(fullName: string, excludeId?: string): Patient[] {
    const clean = normalizePatientName(fullName)
    if (!clean) return []
    return storage.getPatients().filter(
      (p) => normalizePatientName(p.fullName) === clean && p.id !== excludeId
    )
  },

  getPatientLocation(patientIdOrRecord: string | Patient | undefined): string {
    if (!patientIdOrRecord) return '-'
    const patient =
      typeof patientIdOrRecord === 'string'
        ? this.getPatientById(patientIdOrRecord)
        : patientIdOrRecord
    return formatPatientLocation(patient)
  },

  checkDuplicateMobile(mobileNumber: string, excludeId?: string): Patient | undefined {
    const cleanNumber = mobileNumber.replace(/\D/g, '')
    return storage.getPatients().find(
      (p) => p.mobileNumber.replace(/\D/g, '') === cleanNumber && p.id !== excludeId
    )
  },

  createPatient(data: Omit<Patient, 'id' | 'patientId' | 'registrationDate' | 'totalVisits' | 'status'>, staffName = 'Receptionist'): Patient {
    const patients = storage.getPatients()
    const nextSeq = patients.length + 1
    const patientId = `PID-2026-${String(nextSeq).padStart(4, '0')}`
    
    const newPatient: Patient = {
      ...data,
      id: `pat-${Date.now()}-${nextSeq}`,
      patientId,
      registrationDate: new Date().toISOString(),
      totalVisits: 1,
      lastVisitDate: new Date().toISOString(),
      status: 'Active',
    }

    storage.savePatients([newPatient, ...patients])
    auditService.log(staffName, 'receptionist', 'REGISTER_PATIENT', 'Patient', patientId, `Registered new patient ${newPatient.fullName} (${newPatient.mobileNumber})`)
    return newPatient
  },

  updatePatient(id: string, updates: Partial<Patient>, staffName = 'Staff'): Patient | undefined {
    const patients = storage.getPatients()
    const index = patients.findIndex((p) => p.id === id || p.patientId === id)
    if (index === -1) return undefined

    const updated = { ...patients[index], ...updates }
    patients[index] = updated
    storage.savePatients(patients)
    auditService.log(staffName, 'receptionist', 'UPDATE_PATIENT', 'Patient', updated.patientId, `Updated patient record for ${updated.fullName}`)
    return updated
  },

  incrementVisit(patientId: string): void {
    const patients = storage.getPatients()
    const patient = patients.find((p) => p.id === patientId || p.patientId === patientId)
    if (patient) {
      patient.totalVisits += 1
      patient.lastVisitDate = new Date().toISOString()
      storage.savePatients(patients)
    }
  },
}
