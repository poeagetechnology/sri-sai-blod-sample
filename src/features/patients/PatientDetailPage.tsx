import React, { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  User,
  Phone,
  MessageSquare,
  MapPin,
  Calendar,
  Clock,
  ClipboardList,
  FlaskConical,
  ReceiptIndianRupee as Receipt,
  FileCheck2,
  FileText,
  Activity,
  ArrowLeft,
  Share2,
  CreditCard,
  Edit,
  ExternalLink,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { useAuth } from '@/context/AuthContext'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Tabs } from '@/components/ui/Tabs'
import { formatDate, formatDateTime, formatINR, formatPatientLocation } from '@/lib/utils'
import { whatsappService } from '@/services/whatsappService'
import { patientService } from '@/services/patientService'
import { PatientType } from '@/types'

export const PatientDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { patients, opdVisits, orders, samples, reports, invoices, refreshData } = useLaboratory()
  const { currentUser, hasPermission } = useAuth()

  const [activeTab, setActiveTab] = useState('overview')

  const patient = patients.find((p) => p.id === id || p.patientId === id)

  if (!patient) {
    return (
      <div className="p-8 text-center">
        <h2 className="text-base font-semibold text-slate-800">Patient record not found.</h2>
        <Button variant="outline" size="sm" className="mt-4" onClick={() => navigate('/patients')}>
          Return to Patients
        </Button>
      </div>
    )
  }

  const patientOpdVisits = opdVisits.filter((v) => v.patientId === patient.id)
  const patientOrders = orders.filter((o) => o.patientId === patient.id)
  const patientSamples = samples.filter((s) => s.patientId === patient.id)
  const patientReports = reports.filter((r) => r.patientId === patient.id)
  const patientInvoices = invoices.filter((i) => i.patientId === patient.id)

  const tabOptions = [
    { id: 'overview', label: 'Overview' },
    { id: 'opd', label: 'OPD Visits', count: patientOpdVisits.length },
    { id: 'orders', label: 'Test Orders', count: patientOrders.length },
    { id: 'samples', label: 'Sample History', count: patientSamples.length },
    { id: 'reports', label: 'Diagnostic Reports', count: patientReports.length },
    { id: 'billing', label: 'Billing & Invoices', count: patientInvoices.length },
    { id: 'timeline', label: 'Timeline' },
  ]

  const handleOpenWhatsAppChat = () => {
    const phone = patient.whatsappNumber || patient.mobileNumber
    const url = `https://wa.me/${whatsappService.normalizePhoneNumber(phone)}?text=${encodeURIComponent(
      `Hello ${patient.fullName}, greetings from Sri Sai Sakthi Computerised Laboratory, Appakudal.`
    )}`
    window.open(url, '_blank')
  }

  return (
    <div className="space-y-6">
      {/* Top back button & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            icon={<ArrowLeft className="w-4 h-4" />}
            onClick={() => navigate('/patients')}
          >
            Back
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                {patient.fullName}
              </h1>
              <Badge variant="teal">{patient.patientId}</Badge>
              <Badge variant={patient.patientType === 'IP' ? 'purple' : 'emerald'}>
                {patient.patientType === 'IP' ? 'IP (In-Patient)' : 'OP (Out-Patient)'}
              </Badge>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Registered on {formatDate(patient.registrationDate)} • {patient.totalVisits} total visits
            </p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            icon={<Share2 className="w-3.5 h-3.5 text-teal-600" />}
            onClick={handleOpenWhatsAppChat}
          >
            WhatsApp Message
          </Button>
          <Button
            variant="teal"
            size="sm"
            icon={<Receipt className="w-3.5 h-3.5" />}
            onClick={() => navigate(`/billing?patientId=${patient.id}`)}
          >
            New Bill
          </Button>
        </div>
      </div>

      {/* Patient Summary Header Card */}
      <Card className="bg-gradient-to-r from-slate-900 to-slate-800 text-white">
        <CardContent className="p-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <span className="text-slate-400 block text-[11px]">Age & Gender</span>
              <span className="font-semibold text-slate-100 text-sm">
                {patient.age} {patient.ageUnit} • {patient.gender}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">Primary Contact</span>
              <span className="font-semibold text-slate-100 font-mono text-sm">
                {patient.mobileNumber}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">Location / Address</span>
              <span className="font-semibold text-slate-100 truncate block">
                {formatPatientLocation(patient)}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">Referred By</span>
              <span className="font-semibold text-teal-300 truncate block">
                {patient.referredByDoctor}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tab Navigation */}
      <Tabs
        options={tabOptions}
        activeId={activeTab}
        onChange={setActiveTab}
      />

      {/* Tab Contents */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Demographic Profile</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Full Name</span>
                <span className="font-semibold text-slate-900">{patient.fullName}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Patient ID</span>
                <span className="font-mono font-semibold text-slate-900">{patient.patientId}</span>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Patient Type</span>
                {hasPermission('register_patient') ? (
                  <select
                    value={patient.patientType || 'OP'}
                    aria-label="Patient Type"
                    onChange={(e) => {
                      patientService.updatePatient(
                        patient.id,
                        { patientType: e.target.value as PatientType },
                        currentUser.name
                      )
                      refreshData()
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900"
                  >
                    <option value="OP">OP (Out-Patient)</option>
                    <option value="IP">IP (In-Patient)</option>
                  </select>
                ) : (
                  <span className="font-semibold text-slate-900">{patient.patientType || 'OP'}</span>
                )}
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Mobile Number</span>
                <span className="font-mono text-slate-900">{patient.mobileNumber}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">WhatsApp Number</span>
                <span className="font-mono text-slate-900">{patient.whatsappNumber || patient.mobileNumber}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Street Address</span>
                <span className="text-slate-900">{patient.address}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Town / Village</span>
                <span className="text-slate-900">{patient.city}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-500">Pincode</span>
                <span className="font-mono text-slate-900">{patient.pincode}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Clinical & Laboratory Notes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-[11px] font-semibold text-slate-500 uppercase block mb-1">
                  Referring Physician
                </span>
                <p className="font-semibold text-slate-800 text-sm">{patient.referredByDoctor}</p>
              </div>

              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-[11px] font-semibold text-slate-500 uppercase block mb-1">
                  Clinical History / Notes
                </span>
                <p className="text-slate-700 leading-relaxed">
                  {patient.clinicalNotes || 'No specific clinical allergy or prior medical notes recorded.'}
                </p>
              </div>

              <div className="p-3 bg-teal-50/60 rounded-lg border border-teal-100 text-teal-900 text-xs flex items-center justify-between">
                <span>WhatsApp Delivery Consent</span>
                <Badge variant="teal" size="sm">Consented & Active</Badge>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* OPD Visits Tab */}
      {activeTab === 'opd' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">OPD Visit Tokens</CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase">
                <tr>
                  <th className="px-4 py-3">OPD Number</th>
                  <th className="px-4 py-3">Daily Token</th>
                  <th className="px-4 py-3">Visit Date & Time</th>
                  <th className="px-4 py-3">Doctor</th>
                  <th className="px-4 py-3">Reason / Complaint</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {patientOpdVisits.map((v) => (
                  <tr key={v.id}>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-800">{v.opdNumber}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold">
                        Token #{v.dailyToken}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDateTime(v.visitDate)}</td>
                    <td className="px-4 py-3 text-slate-800">{v.referredDoctor}</td>
                    <td className="px-4 py-3 text-slate-600">{v.complaint || '-'}</td>
                    <td className="px-4 py-3">
                      <Badge variant="emerald" size="sm">{v.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Test Orders Tab */}
      {activeTab === 'orders' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Laboratory Test Orders</CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase">
                <tr>
                  <th className="px-4 py-3">Order #</th>
                  <th className="px-4 py-3">OPD Number</th>
                  <th className="px-4 py-3">Tests Included</th>
                  <th className="px-4 py-3">Total Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Billing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {patientOrders.map((ord) => (
                  <tr key={ord.id}>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-800">{ord.orderNumber}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">{ord.opdNumber}</td>
                    <td className="px-4 py-3">
                      {ord.items.map((i) => i.testName).join(', ')}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{formatINR(ord.totalAmount)}</td>
                    <td className="px-4 py-3">
                      <Badge variant="teal" size="sm">{ord.orderStatus}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={ord.billingStatus === 'Paid' ? 'emerald' : 'amber'} size="sm">
                        {ord.billingStatus}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Sample History Tab */}
      {activeTab === 'samples' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Specimen Samples Collected</CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase">
                <tr>
                  <th className="px-4 py-3">Accession ID</th>
                  <th className="px-4 py-3">Sample & Tube Type</th>
                  <th className="px-4 py-3">Location / Rack</th>
                  <th className="px-4 py-3">Collected At</th>
                  <th className="px-4 py-3">Collected By</th>
                  <th className="px-4 py-3">Current Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {patientSamples.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-mono font-bold text-slate-800">{s.accessionNumber}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{s.sampleType}</p>
                      <p className="text-[11px] text-slate-500">{s.tubeType}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{s.rackLocation}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDateTime(s.collectedAt)}</td>
                    <td className="px-4 py-3 text-slate-700">{s.collectedBy || '-'}</td>
                    <td className="px-4 py-3">
                      <Badge variant={s.status === 'Report Released' ? 'emerald' : 'purple'} size="sm">
                        {s.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Reports Tab */}
      {activeTab === 'reports' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Approved Diagnostic Reports</CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase">
                <tr>
                  <th className="px-4 py-3">Report Number</th>
                  <th className="px-4 py-3">Order Number</th>
                  <th className="px-4 py-3">Date Released</th>
                  <th className="px-4 py-3">Verified By</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {patientReports.map((rep) => (
                  <tr key={rep.id}>
                    <td className="px-4 py-3 font-mono font-bold text-teal-700">{rep.reportNumber}</td>
                    <td className="px-4 py-3 font-mono text-slate-700">{rep.orderNumber}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDateTime(rep.reportDate)}</td>
                    <td className="px-4 py-3 text-slate-800">{rep.verifiedBy}</td>
                    <td className="px-4 py-3">
                      <Badge variant="emerald" size="sm">{rep.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => navigate(`/reports?reportId=${rep.id}`)}
                      >
                        View & Print
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Billing Tab */}
      {activeTab === 'billing' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Invoices & Financial Records</CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase">
                <tr>
                  <th className="px-4 py-3">Invoice #</th>
                  <th className="px-4 py-3">OPD #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Total Amount</th>
                  <th className="px-4 py-3">Paid Amount</th>
                  <th className="px-4 py-3">Balance Due</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {patientInvoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-3 font-mono font-bold text-slate-800">{inv.invoiceNumber}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">{inv.opdNumber}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDateTime(inv.createdAt)}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{formatINR(inv.totalAmount)}</td>
                    <td className="px-4 py-3 text-emerald-700 font-semibold">{formatINR(inv.paidAmount)}</td>
                    <td className="px-4 py-3 text-amber-700 font-semibold">{formatINR(inv.balanceDue)}</td>
                    <td className="px-4 py-3">
                      <Badge variant={inv.status === 'Paid' ? 'emerald' : 'amber'} size="sm">
                        {inv.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => navigate(`/billing/invoices?invoiceId=${inv.id}`)}
                      >
                        Print Slip
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Timeline Tab */}
      {activeTab === 'timeline' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Patient Activity Timeline</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4 pl-4 border-l-2 border-slate-200">
              <div className="relative">
                <span className="absolute -left-[23px] top-1 w-3 h-3 rounded-full bg-teal-600 ring-4 ring-white" />
                <p className="text-xs font-semibold text-slate-900">Patient Profile Created</p>
                <p className="text-[11px] text-slate-500">{formatDateTime(patient.registrationDate)}</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Registered at Sri Sai Sakthi Computerised Laboratory, Appakudal.
                </p>
              </div>

              {patientOpdVisits.map((v) => (
                <div key={v.id} className="relative">
                  <span className="absolute -left-[23px] top-1 w-3 h-3 rounded-full bg-blue-600 ring-4 ring-white" />
                  <p className="text-xs font-semibold text-slate-900">OPD Visit {v.opdNumber} (Token #{v.dailyToken})</p>
                  <p className="text-[11px] text-slate-500">{formatDateTime(v.visitDate)}</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Referred by {v.referredDoctor} • Complaint: {v.complaint || 'None'}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
