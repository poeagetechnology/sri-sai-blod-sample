import React, { useState } from 'react'
import {
  Building2,
  Plus,
  Send,
  CheckCircle2,
  Clock,
  Phone,
  Mail,
  MapPin,
  FileCheck2,
  Search,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { useAuth } from '@/context/AuthContext'
import { outsideLabService } from '@/services/outsideLabService'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { formatDateTime, formatDate } from '@/lib/utils'

export const OutsideLabPage: React.FC = () => {
  const { samples, refreshData } = useLaboratory()
  const { currentUser } = useAuth()

  const labs = outsideLabService.getOutsideLabs()
  const dispatches = outsideLabService.getDispatches()

  const [dispatchModalOpen, setDispatchModalOpen] = useState(false)
  const [receiveModalOpen, setReceiveModalOpen] = useState(false)
  const [selectedDispatchId, setSelectedDispatchId] = useState<string | null>(null)

  // Dispatch form state
  const [selectedLabId, setSelectedLabId] = useState(labs[0]?.id || '')
  const [selectedSamples, setSelectedSamples] = useState<string[]>([])
  const [courierDetails, setCourierDetails] = useState('Bike Logistics Handover to Erode Hub')
  const [expectedDate, setExpectedDate] = useState(
    new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10)
  )
  const [dispatchNotes, setDispatchNotes] = useState('Cold chain pack 2-8°C')

  // Receive form state
  const [externalRef, setExternalRef] = useState('')
  const [receiveNotes, setReceiveNotes] = useState('Result verified and received in good condition')

  // Samples eligible for dispatch
  const pendingDispatchSamples = samples.filter(
    (s) =>
      s.status === 'Awaiting Collection' ||
      s.status === 'Collected' ||
      s.status === 'Stored' ||
      s.status === 'Waiting for Testing'
  )

  const handleCreateDispatch = (e: React.FormEvent) => {
    e.preventDefault()
    if (selectedSamples.length === 0) return

    outsideLabService.createDispatch(
      selectedLabId,
      selectedSamples,
      courierDetails,
      new Date(expectedDate).toISOString(),
      dispatchNotes,
      currentUser.name
    )

    refreshData()
    setDispatchModalOpen(false)
    setSelectedSamples([])
  }

  const handleReceiveResult = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedDispatchId || !externalRef.trim()) return

    outsideLabService.recordResultReceived(
      selectedDispatchId,
      externalRef.trim(),
      currentUser.name,
      receiveNotes
    )

    refreshData()
    setReceiveModalOpen(false)
    setSelectedDispatchId(null)
    setExternalRef('')
  }

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Building2 className="w-5 h-5 text-teal-700" />
            <span>Outside Referral Laboratories</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage outsourced esoteric tests, sample cold-chain dispatches, and incoming verification.
          </p>
        </div>

        <Button
          variant="primary"
          icon={<Send className="w-4 h-4" />}
          onClick={() => setDispatchModalOpen(true)}
        >
          Create Lab Dispatch
        </Button>
      </div>

      {/* Outside Labs Directory Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {labs.map((lab) => (
          <Card key={lab.id} className="border-teal-100">
            <CardHeader className="py-3.5 bg-slate-50 border-b border-slate-100">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-bold text-sm text-slate-900">{lab.name}</h3>
                  <p className="text-[11px] text-teal-700 font-medium">{lab.city} Center</p>
                </div>
                <Badge variant="teal" size="sm">Partner Lab</Badge>
              </div>
            </CardHeader>
            <CardContent className="p-4 space-y-2.5 text-xs">
              <div className="flex items-center gap-2 text-slate-600">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                <span className="font-mono">{lab.phone} ({lab.contactPerson})</span>
              </div>
              <div className="flex items-center gap-2 text-slate-600">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                <span>{lab.address}, {lab.city}</span>
              </div>
              <div className="pt-1">
                <span className="text-[11px] text-slate-400 block mb-1">Assigned Test Capabilities:</span>
                <div className="flex flex-wrap gap-1">
                  {lab.testsOffered.map((t, idx) => (
                    <span key={idx} className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px]">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Dispatches History Table */}
      <Card>
        <CardHeader className="py-3.5">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">
              Dispatched Samples & Handover Records ({dispatches.length})
            </CardTitle>
            <span className="text-xs text-slate-400">Cold chain tracking</span>
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Dispatch #</th>
                <th className="px-4 py-3">Outside Lab Partner</th>
                <th className="px-4 py-3">Samples Dispatched</th>
                <th className="px-4 py-3">Dispatched At / By</th>
                <th className="px-4 py-3">Expected Result</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dispatches.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No active dispatches.
                  </td>
                </tr>
              ) : (
                dispatches.map((disp) => (
                  <tr key={disp.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold text-slate-800">
                      {disp.dispatchNumber}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{disp.outsideLabName}</p>
                      <p className="text-[11px] text-slate-400">{disp.courierHandoverDetails}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">
                      {disp.sampleAccessionNumbers.join(', ')}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {formatDateTime(disp.dispatchedAt)}
                      <span className="block text-[10px] text-slate-400">By: {disp.dispatchedBy}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {formatDate(disp.expectedResultDate)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          disp.status === 'Result Received'
                            ? 'emerald'
                            : disp.status === 'Received by Outside Lab'
                            ? 'blue'
                            : 'amber'
                        }
                        size="sm"
                      >
                        {disp.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {disp.status === 'Dispatched' && (
                        <Button
                          size="xs"
                          variant="outline"
                          icon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                          onClick={() => {
                            setSelectedDispatchId(disp.id)
                            setReceiveModalOpen(true)
                          }}
                        >
                          Receive Result
                        </Button>
                      )}
                      {disp.externalReferenceNumber && (
                        <span className="text-[11px] font-mono text-slate-500">
                          Ref: {disp.externalReferenceNumber}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* New Dispatch Modal */}
      {dispatchModalOpen && (
        <Modal
          isOpen={dispatchModalOpen}
          onClose={() => setDispatchModalOpen(false)}
          title="Create Outside Laboratory Dispatch"
          subtitle="Select specimen tubes to courier to external reference laboratories."
          maxWidth="lg"
        >
          <form onSubmit={handleCreateDispatch} className="space-y-4 text-xs">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Target Referral Laboratory
              </label>
              <select
                value={selectedLabId}
                onChange={(e) => setSelectedLabId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {labs.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.city})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Select Available Sample(s) to Dispatch ({pendingDispatchSamples.length} available)
              </label>
              <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1.5 bg-slate-50">
                {pendingDispatchSamples.length === 0 ? (
                  <p className="p-3 text-center text-slate-400">No samples waiting for dispatch.</p>
                ) : (
                  pendingDispatchSamples.map((s) => {
                    const isChecked = selectedSamples.includes(s.accessionNumber)
                    return (
                      <label
                        key={s.id}
                        className={`flex items-center justify-between p-2 rounded-lg border transition-all cursor-pointer ${
                          isChecked
                            ? 'bg-teal-50 border-teal-300 text-teal-900'
                            : 'bg-white border-slate-200 hover:bg-slate-100 text-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedSamples([...selectedSamples, s.accessionNumber])
                              } else {
                                setSelectedSamples(selectedSamples.filter((id) => id !== s.accessionNumber))
                              }
                            }}
                            className="rounded text-teal-600 focus:ring-teal-500"
                          />
                          <div>
                            <span className="font-mono font-semibold">{s.accessionNumber}</span>
                            <span className="text-slate-500 text-[11px] ml-2">
                              {s.patientName} ({s.tubeType})
                            </span>
                          </div>
                        </div>
                        <Badge variant="slate" size="sm">{s.sampleType}</Badge>
                      </label>
                    )
                  })
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Courier / Logistics Handover Details"
                placeholder="e.g. Courier Handover to Agent Mr. Sundaram"
                value={courierDetails}
                onChange={(e) => setCourierDetails(e.target.value)}
                required
              />
              <Input
                label="Expected Result Date"
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
                required
              />
            </div>

            <Input
              label="Packaging / Dispatch Notes"
              placeholder="e.g. Cold storage packed with dry ice gel packs"
              value={dispatchNotes}
              onChange={(e) => setDispatchNotes(e.target.value)}
            />

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
              <Button type="button" variant="outline" onClick={() => setDispatchModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={selectedSamples.length === 0}>
                Confirm Dispatch ({selectedSamples.length} sample(s))
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Receive Result Modal */}
      {receiveModalOpen && (
        <Modal
          isOpen={receiveModalOpen}
          onClose={() => setReceiveModalOpen(false)}
          title="Record Outside Result Receipt"
          subtitle="Record arrival of external diagnostic result sheet"
          maxWidth="md"
        >
          <form onSubmit={handleReceiveResult} className="space-y-4 text-xs">
            <Input
              label="External Reference / Report Number"
              placeholder="e.g. MET-ERD-2026-99214"
              value={externalRef}
              onChange={(e) => setExternalRef(e.target.value)}
              required
            />
            <Input
              label="Verification Notes"
              placeholder="Result values verified by technician"
              value={receiveNotes}
              onChange={(e) => setReceiveNotes(e.target.value)}
            />
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
              <Button type="button" variant="outline" onClick={() => setReceiveModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Record Result Received
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
