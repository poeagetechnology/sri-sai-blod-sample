import React, { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  FileSpreadsheet,
  Search,
  Filter,
  Plus,
  FlaskConical,
  ReceiptIndianRupee as Receipt,
  FileCheck2,
  Clock,
  ArrowRight,
  MapPin,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import {
  formatDate,
  formatDateTime,
  formatINR,
  formatPatientLocation,
  getDuplicateNameSet,
  isDuplicatePatientName,
} from '@/lib/utils'

export const TestOrdersPage: React.FC = () => {
  const { orders, samples, invoices, patients } = useLaboratory()
  const navigate = useNavigate()

  const duplicateNames = useMemo(() => getDuplicateNameSet(patients), [patients])

  const getPatientAddress = (patientId: string, fallback?: string) => {
    const p = patients.find((pt) => pt.id === patientId || pt.patientId === patientId)
    return p ? formatPatientLocation(p) : fallback || '-'
  }

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')

  const filteredOrders = orders.filter((o) => {
    const addr = getPatientAddress(o.patientId, o.patientAddress).toLowerCase()
    const q = search.trim().toLowerCase()
    const matchesSearch =
      !q ||
      o.orderNumber.toLowerCase().includes(q) ||
      o.patientName.toLowerCase().includes(q) ||
      o.patientPhone.includes(search.trim()) ||
      addr.includes(q) ||
      o.opdNumber.toLowerCase().includes(q)

    const matchesStatus = statusFilter === 'All' || o.orderStatus === statusFilter
    return matchesSearch && matchesStatus
  })

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-teal-700" />
            <span>Test Orders Management</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Diagnostic test orders, specimen allocations, and linked billing states.
          </p>
        </div>

        <Button
          variant="primary"
          icon={<Plus className="w-4 h-4" />}
          onClick={() => navigate('/billing')}
        >
          New Order & Bill (POS)
        </Button>
      </div>

      {/* Filter and Search */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="flex-1 w-full">
              <Input
                placeholder="Search orders by Order #, Patient name, Phone, or OPD #..."
                icon={<Search className="w-4 h-4" />}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Filter className="w-4 h-4 text-slate-400" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-teal-600"
              >
                <option value="All">All Statuses</option>
                <option value="Created">Created</option>
                <option value="Sample Pending">Sample Pending</option>
                <option value="In Progress">In Progress</option>
                <option value="Results Ready">Results Ready</option>
                <option value="Approved">Approved</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Orders Table */}
      <Card>
        <CardHeader className="py-3.5">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">
              Laboratory Orders ({filteredOrders.length})
            </CardTitle>
            <span className="text-xs text-slate-400">Order-level tracking</span>
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Order Number</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">OPD Reference</th>
                <th className="px-4 py-3">Tests Ordered</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Order Status</th>
                <th className="px-4 py-3">Billing</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-400">
                    No matching test orders found.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((ord) => {
                  const linkedSamples = samples.filter((s) => s.orderId === ord.id)

                  return (
                    <tr key={ord.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3 font-mono font-bold text-slate-800">
                        {ord.orderNumber}
                        <span className="block text-[10px] text-slate-400 font-normal">
                          {formatDateTime(ord.createdAt)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <p className="font-semibold text-slate-900">{ord.patientName}</p>
                          {isDuplicatePatientName(ord.patientName, duplicateNames) && (
                            <Badge variant="amber" size="sm">Same Name</Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {ord.patientAge} Y/{ord.patientGender} • {ord.patientPhone}
                        </p>
                        <p className="text-[11px] text-slate-400 flex items-center gap-1">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate max-w-[180px]">
                            {getPatientAddress(ord.patientId, ord.patientAddress)}
                          </span>
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {ord.opdNumber}
                        <span className="block text-[11px] text-slate-400 font-sans truncate">
                          {ord.referredDoctor}
                        </span>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="flex flex-wrap gap-1">
                          {ord.items.map((i, idx) => (
                            <span
                              key={idx}
                              className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium"
                            >
                              {i.testCode}
                            </span>
                          ))}
                        </div>
                        <span className="block text-[10px] text-teal-700 mt-1 font-medium">
                          {linkedSamples.length} specimen tube(s)
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {formatINR(ord.totalAmount)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            ord.orderStatus === 'Completed'
                              ? 'emerald'
                              : ord.orderStatus === 'Approved'
                              ? 'teal'
                              : ord.orderStatus === 'Results Ready'
                              ? 'blue'
                              : ord.orderStatus === 'In Progress'
                              ? 'purple'
                              : 'amber'
                          }
                          size="sm"
                        >
                          {ord.orderStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            ord.billingStatus === 'Paid'
                              ? 'emerald'
                              : ord.billingStatus === 'Partially Paid'
                              ? 'amber'
                              : 'rose'
                          }
                          size="sm"
                        >
                          {ord.billingStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="xs"
                            variant="outline"
                            title="Sample Tracking"
                            onClick={() => navigate(`/samples?search=${ord.orderNumber}`)}
                          >
                            <FlaskConical className="w-3.5 h-3.5 text-purple-600" />
                          </Button>
                          <Button
                            size="xs"
                            variant="outline"
                            title="Results Entry"
                            onClick={() => navigate(`/results?orderId=${ord.id}`)}
                          >
                            <FileCheck2 className="w-3.5 h-3.5 text-teal-600" />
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
    </div>
  )
}
