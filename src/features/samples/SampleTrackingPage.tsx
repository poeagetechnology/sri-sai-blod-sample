import React, { useState, useMemo } from 'react'
import {
  FlaskConical,
  Search,
  Filter,
  Barcode,
  CheckCircle2,
  Clock,
  MapPin,
  ArrowRight,
  Printer,
  AlertCircle,
  Building2,
  Calendar,
  Layers,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { useAuth } from '@/context/AuthContext'
import { sampleService } from '@/services/sampleService'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import {
  formatDateTime,
  formatPatientLocation,
  getDuplicateNameSet,
  isDuplicatePatientName,
} from '@/lib/utils'
import { BloodSample, SampleStatus } from '@/types'
import { STORAGE_LOCATIONS } from '@/config/laboratory'
import { SampleBarcodeModal } from './SampleBarcodeModal'

export const SampleTrackingPage: React.FC = () => {
  const { samples, patients, refreshData } = useLaboratory()
  const { currentUser } = useAuth()

  const duplicateNames = useMemo(() => getDuplicateNameSet(patients), [patients])

  const getPatientAddress = (patientId: string, fallback?: string) => {
    const p = patients.find((pt) => pt.id === patientId || pt.patientId === patientId)
    return p ? formatPatientLocation(p) : fallback || '-'
  }

  const [search, setSearch] = useState('')
  const [activeTab, setActiveTab] = useState<string>('all')
  const [selectedSample, setSelectedSample] = useState<BloodSample | null>(null)
  const [barcodeModalSample, setBarcodeModalSample] = useState<BloodSample | null>(null)

  // Status transition state
  const [transitionModalOpen, setTransitionModalOpen] = useState(false)
  const [newStatus, setNewStatus] = useState<SampleStatus>('Collected')
  const [newLocation, setNewLocation] = useState(STORAGE_LOCATIONS[0])
  const [statusNotes, setStatusNotes] = useState('')

  const statusCategories: { id: string; label: string; count: number }[] = [
    { id: 'all', label: 'All Samples', count: samples.length },
    { id: 'awaiting', label: 'Awaiting Collection', count: samples.filter((s) => s.status === 'Awaiting Collection').length },
    { id: 'collected', label: 'Collected / Stored', count: samples.filter((s) => s.status === 'Collected' || s.status === 'Stored').length },
    { id: 'inhouse', label: 'In-House Testing', count: samples.filter((s) => s.status === 'Testing In-House' || s.status === 'Waiting for Testing').length },
    { id: 'outside', label: 'Sent to Outside Lab', count: samples.filter((s) => s.status === 'Sent to Outside Lab').length },
    { id: 'released', label: 'Report Released', count: samples.filter((s) => s.status === 'Report Released').length },
  ]

  const filteredSamples = samples.filter((s) => {
    const matchesSearch =
      s.accessionNumber.toLowerCase().includes(search.toLowerCase()) ||
      s.patientName.toLowerCase().includes(search.toLowerCase()) ||
      s.orderNumber.toLowerCase().includes(search.toLowerCase()) ||
      s.tubeType.toLowerCase().includes(search.toLowerCase())

    if (!matchesSearch) return false

    if (activeTab === 'awaiting') return s.status === 'Awaiting Collection'
    if (activeTab === 'collected') return s.status === 'Collected' || s.status === 'Stored'
    if (activeTab === 'inhouse') return s.status === 'Testing In-House' || s.status === 'Waiting for Testing'
    if (activeTab === 'outside') return s.status === 'Sent to Outside Lab'
    if (activeTab === 'released') return s.status === 'Report Released'
    return true
  })

  const handleOpenTransitionModal = (s: BloodSample) => {
    setSelectedSample(s)
    setNewStatus(
      s.status === 'Awaiting Collection'
        ? 'Collected'
        : s.status === 'Collected'
        ? 'Stored'
        : s.status === 'Stored'
        ? 'Waiting for Testing'
        : s.status === 'Waiting for Testing'
        ? 'Testing In-House'
        : s.status === 'Testing In-House'
        ? 'Testing Completed'
        : s.status === 'Testing Completed'
        ? 'Result Under Review'
        : s.status === 'Sent to Outside Lab'
        ? 'Outside Result Received'
        : 'Report Released'
    )
    setNewLocation(s.rackLocation || STORAGE_LOCATIONS[0])
    setStatusNotes('')
    setTransitionModalOpen(true)
  }

  const handleSaveTransition = () => {
    if (!selectedSample) return

    sampleService.updateSampleStatus(
      selectedSample.id,
      newStatus,
      currentUser.name,
      newLocation,
      statusNotes.trim() || undefined
    )

    refreshData()
    setTransitionModalOpen(false)
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-teal-700" />
            <span>Specimen Accession & Sample Tracking</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time multi-stage laboratory logistics, barcode labeling, and specimen custody audit.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="teal" size="md">
            24/7 Phlebotomy Active
          </Badge>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {statusCategories.map((cat) => (
          <button
            key={cat.id}
            onClick={() => setActiveTab(cat.id)}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
              activeTab === cat.id
                ? 'bg-teal-700 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <span>{cat.label}</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                activeTab === cat.id ? 'bg-teal-800 text-teal-100' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {cat.count}
            </span>
          </button>
        ))}
      </div>

      {/* Search Input */}
      <Card>
        <CardContent className="p-4">
          <Input
            placeholder="Search samples by Accession # (SMP-2026-...), Patient Name, Order #, or Tube Type..."
            icon={<Search className="w-4 h-4" />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </CardContent>
      </Card>

      {/* Samples Table */}
      <Card>
        <CardHeader className="py-3.5">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">
              Specimen Samples ({filteredSamples.length})
            </CardTitle>
            <span className="text-xs text-slate-400">Barcode-enabled custody</span>
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Accession Number</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Specimen & Tube</th>
                <th className="px-4 py-3">Storage / Rack</th>
                <th className="px-4 py-3">Tests</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSamples.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                    No samples found matching criteria.
                  </td>
                </tr>
              ) : (
                filteredSamples.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold text-slate-800">
                      <div className="flex items-center gap-2">
                        <span>{s.accessionNumber}</span>
                        <button
                          onClick={() => setBarcodeModalSample(s)}
                          className="p-1 rounded text-teal-600 hover:bg-teal-50"
                          title="View Barcode Label"
                        >
                          <Barcode className="w-4 h-4" />
                        </button>
                      </div>
                      <span className="text-[10px] text-slate-400 font-normal block">
                        Order: {s.orderNumber}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <p className="font-semibold text-slate-900">{s.patientName}</p>
                        {isDuplicatePatientName(s.patientName, duplicateNames) && (
                          <Badge variant="amber" size="sm">Same Name</Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {s.patientAge} Y/{s.patientGender} • {s.patientPhone}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate max-w-[180px]">
                        {getPatientAddress(s.patientId, s.patientAddress)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{s.sampleType}</p>
                      <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium mt-0.5">
                        {s.tubeType}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <div className="flex items-center gap-1.5 text-slate-600">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate max-w-[180px]">{s.rackLocation}</span>
                      </div>
                      {s.collectedBy && (
                        <span className="text-[10px] text-slate-400 block mt-0.5">
                          By: {s.collectedBy}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 max-w-xs truncate text-slate-700">
                      {s.testNames.join(', ')}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          s.status === 'Report Released'
                            ? 'emerald'
                            : s.status === 'Testing In-House'
                            ? 'purple'
                            : s.status === 'Sent to Outside Lab'
                            ? 'amber'
                            : s.status === 'Collected'
                            ? 'blue'
                            : 'slate'
                        }
                        size="sm"
                      >
                        {s.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => setSelectedSample(s)}
                        >
                          Timeline
                        </Button>
                        <Button
                          size="xs"
                          variant="teal"
                          onClick={() => handleOpenTransitionModal(s)}
                        >
                          Update
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Sample Detail & Timeline Modal */}
      {selectedSample && !transitionModalOpen && (
        <Modal
          isOpen={!!selectedSample}
          onClose={() => setSelectedSample(null)}
          title={`Sample Custody Timeline: ${selectedSample.accessionNumber}`}
          subtitle={`${selectedSample.patientName} (${selectedSample.sampleType} • ${selectedSample.tubeType})`}
          maxWidth="lg"
        >
          <div className="space-y-6">
            {/* Specimen Info Card */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs grid grid-cols-2 gap-2">
              <div>
                <span className="text-slate-400 block">Specimen Condition:</span>
                <span className="font-semibold text-slate-800">{selectedSample.specimenCondition}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Current Location:</span>
                <span className="font-semibold text-slate-800">{selectedSample.rackLocation}</span>
              </div>
              <div className="col-span-2">
                <span className="text-slate-400 block">Assigned Tests:</span>
                <span className="font-semibold text-teal-800">{selectedSample.testNames.join(', ')}</span>
              </div>
            </div>

            {/* Stepper Timeline */}
            <div>
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-4">
                Chain of Custody Events
              </h4>
              <div className="space-y-4 pl-4 border-l-2 border-teal-600 text-xs">
                {selectedSample.timeline.map((evt, idx) => (
                  <div key={idx} className="relative">
                    <span className="absolute -left-[23px] top-1 w-3 h-3 rounded-full bg-teal-600 ring-4 ring-white" />
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{evt.status}</span>
                      <span className="text-[10px] text-slate-400">{formatDateTime(evt.timestamp)}</span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Handled by: <span className="font-medium text-slate-800">{evt.performedBy}</span>
                      {evt.location && <span> • Location: {evt.location}</span>}
                    </p>
                    {evt.notes && (
                      <p className="text-[11px] text-slate-500 italic mt-0.5">{evt.notes}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-200">
              <Button
                variant="outline"
                size="sm"
                icon={<Barcode className="w-4 h-4 text-teal-600" />}
                onClick={() => {
                  setBarcodeModalSample(selectedSample)
                }}
              >
                Print Label
              </Button>
              <Button
                variant="teal"
                size="sm"
                onClick={() => handleOpenTransitionModal(selectedSample)}
              >
                Advance Status
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Transition Modal */}
      {transitionModalOpen && selectedSample && (
        <Modal
          isOpen={transitionModalOpen}
          onClose={() => setTransitionModalOpen(false)}
          title="Update Sample Lifecycle Status"
          subtitle={`Advance tracking status for ${selectedSample.accessionNumber}`}
          maxWidth="md"
        >
          <div className="space-y-4 text-xs">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                New Target Status
              </label>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as SampleStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="Awaiting Collection">Awaiting Collection</option>
                <option value="Collected">Collected</option>
                <option value="Stored">Stored in Cold Rack</option>
                <option value="Waiting for Testing">Waiting for Testing</option>
                <option value="Testing In-House">Testing In-House</option>
                <option value="Sent to Outside Lab">Sent to Outside Lab</option>
                <option value="Outside Result Received">Outside Result Received</option>
                <option value="Testing Completed">Testing Completed</option>
                <option value="Result Under Review">Result Under Review</option>
                <option value="Report Released">Report Released</option>
                <option value="Rejected">Rejected (Specimen Issue)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Storage / Handling Location
              </label>
              <select
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {STORAGE_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <Input
                label="Transition Notes / Observations (Optional)"
                placeholder="e.g. Specimen clear, loaded into biochemistry analyzer"
                value={statusNotes}
                onChange={(e) => setStatusNotes(e.target.value)}
              />
            </div>

            <div className="p-3 bg-teal-50 rounded-lg text-teal-900 text-[11px]">
              Responsible staff member recorded: <span className="font-semibold">{currentUser.name}</span> ({currentUser.title})
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
              <Button variant="outline" onClick={() => setTransitionModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleSaveTransition}>
                Confirm Status Transition
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Barcode Modal */}
      <SampleBarcodeModal
        sample={barcodeModalSample}
        isOpen={!!barcodeModalSample}
        onClose={() => setBarcodeModalSample(null)}
      />
    </div>
  )
}
