import React, { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ClipboardList,
  Search,
  CheckCircle2,
  ReceiptIndianRupee as Receipt,
  UserPlus,
  MapPin,
  Phone,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { useAuth } from '@/context/AuthContext'
import { opdService } from '@/services/opdService'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import {
  formatPatientLocation,
  getDuplicateNameSet,
  isDuplicatePatientName,
} from '@/lib/utils'
import { OpdVisit, Patient } from '@/types'
import { NewPatientModal } from '@/features/patients/NewPatientModal'

export const OpdRegistrationPage: React.FC = () => {
  const { opdVisits, patients, refreshData } = useLaboratory()
  const { currentUser } = useAuth()
  const navigate = useNavigate()

  const [searchQuery, setSearchQuery] = useState('')
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null)
  const [referredDoctor, setReferredDoctor] = useState('Dr. S. Mohan MBBS, Appakudal Clinic')
  const [complaint, setComplaint] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [newPatientModalOpen, setNewPatientModalOpen] = useState(false)
  const [successVisit, setSuccessVisit] = useState<OpdVisit | null>(null)

  const duplicateNames = useMemo(() => getDuplicateNameSet(patients), [patients])

  const getPatientLocationText = (patientId: string, fallback?: string) => {
    const p = patients.find((pt) => pt.id === patientId || pt.patientId === patientId)
    return p ? formatPatientLocation(p) : fallback || '-'
  }

  const patientSearchResults = searchQuery.trim()
    ? patients
        .filter((p) => {
          const q = searchQuery.trim().toLowerCase()
          return (
            p.fullName.toLowerCase().includes(q) ||
            p.mobileNumber.includes(searchQuery.trim()) ||
            p.patientId.toLowerCase().includes(q) ||
            p.address.toLowerCase().includes(q) ||
            p.city.toLowerCase().includes(q) ||
            p.pincode.includes(searchQuery.trim())
          )
        })
        .slice(0, 6)
    : []

  const handleSelectPatient = (p: Patient) => {
    setSelectedPatient(p)
    setReferredDoctor(p.referredByDoctor || 'Self / Walk-in')
    setSearchQuery('')
  }

  const handleCreateOpd = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedPatient) return

    setIsSubmitting(true)
    try {
      const visit = opdService.createVisit(
        selectedPatient,
        referredDoctor,
        complaint,
        currentUser.name
      )
      refreshData()
      setIsSubmitting(false)
      setSuccessVisit(visit)
      setComplaint('')
    } catch (err) {
      console.error(err)
      setIsSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-teal-700" />
            <span>OPD Visit Registration & Token Counter</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Issue sequential OPD numbers and daily token tokens for front-desk reception.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          icon={<UserPlus className="w-4 h-4 text-teal-600" />}
          onClick={() => setNewPatientModalOpen(true)}
        >
          Register New Patient First
        </Button>
      </div>

      {/* Two Column Section: New OPD Creation Form + Recent OPD Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Form Column */}
        <div className="lg:col-span-5 space-y-4">
          <Card className="border-teal-100 shadow-sm">
            <CardHeader className="bg-teal-50/50 py-3.5 border-b border-teal-100">
              <CardTitle className="text-sm text-teal-950 flex items-center justify-between">
                <span>Fast OPD Check-in</span>
                <span className="text-xs font-normal text-teal-700">Token Generation</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5">
              <form onSubmit={handleCreateOpd} className="space-y-4">
                {/* Patient Search / Selector */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Select Patient <span className="text-rose-500">*</span>
                  </label>
                  {!selectedPatient ? (
                    <div className="relative">
                      <Input
                        placeholder="Type patient name, phone number, address/city, or ID..."
                        icon={<Search className="w-4 h-4" />}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                      {patientSearchResults.length > 0 && (
                        <div className="absolute top-full left-0 right-0 mt-1 bg-white rounded-xl shadow-xl border border-slate-200 z-20 overflow-hidden divide-y divide-slate-100">
                          {patientSearchResults.map((p) => (
                            <div
                              key={p.id}
                              onClick={() => handleSelectPatient(p)}
                              className="p-3 text-left hover:bg-teal-50/60 cursor-pointer transition-colors"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-xs text-slate-900">{p.fullName}</span>
                                  {isDuplicatePatientName(p.fullName, duplicateNames) && (
                                    <Badge variant="amber" size="sm">Same Name</Badge>
                                  )}
                                </div>
                                <Badge variant="teal" size="sm">{p.patientId}</Badge>
                              </div>
                              <p className="text-[11px] text-slate-600 mt-0.5 flex flex-wrap items-center gap-x-2">
                                <span className="inline-flex items-center gap-1 font-mono font-medium">
                                  <Phone className="w-3 h-3 text-teal-600" />
                                  {p.mobileNumber}
                                </span>
                                <span>•</span>
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="w-3 h-3 text-teal-600" />
                                  {formatPatientLocation(p)}
                                </span>
                                <span>• {p.age} Y/{p.gender}</span>
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-3.5 bg-teal-50/70 border border-teal-200 rounded-xl flex items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-semibold text-xs text-teal-950">{selectedPatient.fullName}</h4>
                          <Badge variant="teal" size="sm">{selectedPatient.patientId}</Badge>
                          {isDuplicatePatientName(selectedPatient.fullName, duplicateNames) && (
                            <Badge variant="amber" size="sm">Same Name</Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-teal-800 mt-0.5">
                          <span className="font-mono font-semibold">{selectedPatient.mobileNumber}</span> • {formatPatientLocation(selectedPatient)} • {selectedPatient.age} Y/{selectedPatient.gender}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => setSelectedPatient(null)}
                      >
                        Change
                      </Button>
                    </div>
                  )}
                </div>

                {/* Referring Doctor */}
                <div>
                  <Input
                    label="Referred By Doctor / Clinic"
                    placeholder="e.g. Dr. S. Mohan MBBS, Appakudal Clinic"
                    value={referredDoctor}
                    onChange={(e) => setReferredDoctor(e.target.value)}
                    required
                  />
                </div>

                {/* Clinical reason */}
                <div>
                  <Input
                    label="Chief Complaint / Reason for Visit (Optional)"
                    placeholder="e.g. Fasting sugar, fever 2 days, general wellness"
                    value={complaint}
                    onChange={(e) => setComplaint(e.target.value)}
                  />
                </div>

                {/* Submit */}
                <div className="pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    className="w-full"
                    disabled={!selectedPatient || isSubmitting}
                    isLoading={isSubmitting}
                  >
                    Generate OPD Token & Queue
                  </Button>
                </div>
              </form>

              {/* Success Notification Card */}
              {successVisit && (
                <div className="mt-4 p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-left space-y-2 animate-in fade-in">
                  <div className="flex items-center gap-2 text-emerald-800 font-semibold text-xs">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>OPD Visit Registered Successfully</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600">OPD Number:</span>
                    <span className="font-mono font-bold text-slate-900">{successVisit.opdNumber}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600">Daily Token Number:</span>
                    <span className="px-2 py-0.5 bg-emerald-700 text-white font-bold rounded-md">
                      Token #{successVisit.dailyToken}
                    </span>
                  </div>
                  <div className="pt-2 flex gap-2">
                    <Button
                      size="xs"
                      variant="teal"
                      className="w-full"
                      icon={<Receipt className="w-3.5 h-3.5" />}
                      onClick={() => navigate(`/billing?opdId=${successVisit.id}&patientId=${successVisit.patientId}`)}
                    >
                      Proceed to POS Billing
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* OPD Queue Table Column */}
        <div className="lg:col-span-7">
          <Card>
            <CardHeader className="py-3.5">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm">Today's OPD Queue & Recent Visits</CardTitle>
                <Badge variant="blue" size="sm">{opdVisits.length} visits total</Badge>
              </div>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-2.5">Token #</th>
                    <th className="px-4 py-2.5">OPD Number</th>
                    <th className="px-4 py-2.5">Patient Name</th>
                    <th className="px-4 py-2.5">Doctor</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {opdVisits.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3">
                        <span className="w-7 h-7 rounded-full bg-slate-900 text-white font-bold inline-flex items-center justify-center text-xs shadow-2xs">
                          {v.dailyToken}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-700">
                        {v.opdNumber}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <p className="font-semibold text-slate-900">{v.patientName}</p>
                          {isDuplicatePatientName(v.patientName, duplicateNames) && (
                            <Badge variant="amber" size="sm">Same Name</Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 font-mono">{v.patientPhone}</p>
                        <p className="text-[11px] text-slate-400">
                          {getPatientLocationText(v.patientId, v.patientAddress)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-600 max-w-xs truncate">
                        {v.referredDoctor}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            v.status === 'Completed'
                              ? 'emerald'
                              : v.status === 'Sample Collected'
                              ? 'purple'
                              : v.status === 'Order Created'
                              ? 'teal'
                              : 'amber'
                          }
                          size="sm"
                        >
                          {v.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => navigate(`/billing?opdId=${v.id}&patientId=${v.patientId}`)}
                        >
                          Bill
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>

      <NewPatientModal
        isOpen={newPatientModalOpen}
        onClose={() => setNewPatientModalOpen(false)}
        onSuccess={(created) => handleSelectPatient(created)}
      />
    </div>
  )
}
