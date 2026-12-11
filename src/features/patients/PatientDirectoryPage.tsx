import React, { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Users,
  Search,
  Plus,
  Phone,
  MessageSquare,
  ReceiptIndianRupee as Receipt,
  Eye,
  Filter,
  MapPin,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { useAuth } from '@/context/AuthContext'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import {
  formatDate,
  formatPatientLocation,
  getDuplicateNameSet,
  isDuplicatePatientName,
} from '@/lib/utils'
import { NewPatientModal } from './NewPatientModal'

export const PatientDirectoryPage: React.FC = () => {
  const { patients } = useLaboratory()
  const { hasPermission } = useAuth()
  const navigate = useNavigate()

  const [search, setSearch] = useState('')
  const [genderFilter, setGenderFilter] = useState<string>('All')
  const [typeFilter, setTypeFilter] = useState<'All' | 'OP' | 'IP'>('All')
  const [modalOpen, setModalOpen] = useState(false)

  const duplicateNames = useMemo(() => getDuplicateNameSet(patients), [patients])

  const filteredPatients = patients.filter((p) => {
    const q = search.trim().toLowerCase()
    const matchesSearch =
      !q ||
      p.fullName.toLowerCase().includes(q) ||
      p.mobileNumber.includes(search.trim()) ||
      p.patientId.toLowerCase().includes(q) ||
      p.address.toLowerCase().includes(q) ||
      p.city.toLowerCase().includes(q) ||
      p.pincode.includes(search.trim())

    const matchesGender = genderFilter === 'All' || p.gender === genderFilter
    const matchesType = typeFilter === 'All' || (p.patientType || 'OP') === typeFilter
    return matchesSearch && matchesGender && matchesType
  })

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Users className="w-5 h-5 text-teal-700" />
            <span>Patient Directory</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage registered patients, OPD histories, and diagnostic records.
          </p>
        </div>

        {hasPermission('register_patient') && (
          <Button
            variant="primary"
            icon={<Plus className="w-4 h-4" />}
            onClick={() => setModalOpen(true)}
          >
            Register Patient
          </Button>
        )}
      </div>

      {/* OP / IP division */}
      <div className="flex items-center gap-1.5 p-1 bg-slate-200/80 rounded-xl w-fit">
        {(['All', 'OP', 'IP'] as const).map((type) => (
          <button
            key={type}
            type="button"
            aria-pressed={typeFilter === type}
            onClick={() => setTypeFilter(type)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              typeFilter === type ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {type === 'All' ? 'All Patients' : type === 'OP' ? 'OP (Out-Patient)' : 'IP (In-Patient)'}{' '}
            ({type === 'All' ? patients.length : patients.filter((p) => (p.patientType || 'OP') === type).length})
          </button>
        ))}
      </div>

      {/* Search and Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="flex-1 w-full">
              <Input
                placeholder="Search patient by name, phone number, address/city, PIN, or Patient ID..."
                icon={<Search className="w-4 h-4" />}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Filter className="w-4 h-4 text-slate-400" />
              <select
                value={genderFilter}
                onChange={(e) => setGenderFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-teal-600"
              >
                <option value="All">All Genders</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Patients Table */}
      <Card>
        <CardHeader className="py-3.5">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">
              Registered Patients ({filteredPatients.length})
            </CardTitle>
            <span className="text-xs text-slate-400">
              Showing all active lab profiles
            </span>
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Patient ID</th>
                <th className="px-4 py-3">Patient Name</th>
                <th className="px-4 py-3">Age / Gender</th>
                <th className="px-4 py-3">Contact Details</th>
                <th className="px-4 py-3">Referred Doctor</th>
                <th className="px-4 py-3">Visits</th>
                <th className="px-4 py-3">Last Visit</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPatients.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-400">
                    No matching patients found.
                  </td>
                </tr>
              ) : (
                filteredPatients.map((p) => {
                  const isDup = isDuplicatePatientName(p.fullName, duplicateNames)
                  return (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-700">
                      {p.patientId}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-semibold text-slate-900">{p.fullName}</p>
                        <Badge variant={p.patientType === 'IP' ? 'purple' : 'teal'} size="sm">
                          {p.patientType || 'OP'}
                        </Badge>
                        {isDup && (
                          <Badge variant="amber" size="sm">
                            Same Name
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{formatPatientLocation(p)}</span>
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {p.age} {p.ageUnit} • {p.gender}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-mono text-slate-700">
                        <Phone className="w-3 h-3 text-slate-400" />
                        <span>{p.mobileNumber}</span>
                      </div>
                      {p.whatsappNumber && (
                        <div className="flex items-center gap-1 text-[11px] text-teal-600 mt-0.5">
                          <MessageSquare className="w-3 h-3" />
                          <span>WhatsApp verified</span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs truncate">
                      {p.referredByDoctor}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="teal" size="sm">
                        {p.totalVisits} {p.totalVisits === 1 ? 'visit' : 'visits'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {formatDate(p.lastVisitDate)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          size="xs"
                          variant="outline"
                          icon={<Eye className="w-3.5 h-3.5" />}
                          onClick={() => navigate(`/patients/${p.id}`)}
                        >
                          Profile
                        </Button>
                        <Button
                          size="xs"
                          variant="ghost"
                          title="Generate POS Bill"
                          className="text-teal-700 hover:text-teal-800 hover:bg-teal-50"
                          onClick={() => navigate(`/billing?patientId=${p.id}`)}
                        >
                          <Receipt className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <NewPatientModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={(created) => navigate(`/patients/${created.id}`)}
      />
    </div>
  )
}
