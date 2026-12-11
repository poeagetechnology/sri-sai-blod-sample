import React from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Users,
  ClipboardList,
  FlaskConical,
  FileCheck2,
  ReceiptIndianRupee as Receipt,
  ArrowUpRight,
  TrendingUp,
  Clock,
  Building2,
  AlertTriangle,
  CheckCircle2,
  PlusCircle,
  ChevronRight,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { useAuth } from '@/context/AuthContext'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { formatINR, formatDate, formatDateTime } from '@/lib/utils'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
} from 'recharts'

export const DashboardPage: React.FC = () => {
  const { patients, opdVisits, orders, samples, reports, invoices } = useLaboratory()
  const { currentUser } = useAuth()
  const navigate = useNavigate()

  // Dynamic calculations
  const totalPatients = patients.length
  const todayStr = new Date().toISOString().slice(0, 10)

  const todaysVisits = opdVisits.filter((v) => v.visitDate.startsWith(todayStr))
  const todaysOrders = orders.filter((o) => o.createdAt.startsWith(todayStr))
  
  const samplesCollected = samples.filter(
    (s) => s.status !== 'Awaiting Collection' && s.status !== 'Rejected'
  ).length

  const pendingTests = orders.filter((o) => o.orderStatus !== 'Completed').length
  const outsideLabSamples = samples.filter((s) => s.status === 'Sent to Outside Lab').length
  const reportsReady = reports.length

  const todaysInvoices = invoices.filter((i) => i.createdAt.startsWith(todayStr))
  const todayCollections = todaysInvoices.reduce((sum, inv) => sum + inv.paidAmount, 0)
  const outstandingBalance = invoices.reduce((sum, inv) => sum + inv.balanceDue, 0)

  // Dynamic 7-day revenue and test volume
  const revenueChartData = Array.from({ length: 7 }).map((_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (6 - i))
    const dateStr = d.toISOString().slice(0, 10)
    const dayLabel = i === 6 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' })
    const dayInvoices = invoices.filter((inv) => inv.createdAt.startsWith(dateStr))
    const dayOrders = orders.filter((o) => o.createdAt.startsWith(dateStr))
    const dayRevenue = dayInvoices.reduce((sum, inv) => sum + inv.paidAmount, 0)
    return {
      day: dayLabel,
      revenue: dayRevenue,
      tests: dayOrders.length,
    }
  })

  // Status breakdown funnel
  const sampleFunnel = [
    { label: 'Awaiting Collection', count: samples.filter((s) => s.status === 'Awaiting Collection').length, color: 'bg-amber-500' },
    { label: 'Collected / Stored', count: samples.filter((s) => s.status === 'Collected' || s.status === 'Stored').length, color: 'bg-blue-500' },
    { label: 'In-House Testing', count: samples.filter((s) => s.status === 'Testing In-House' || s.status === 'Waiting for Testing').length, color: 'bg-purple-500' },
    { label: 'Sent to Outside Lab', count: outsideLabSamples, color: 'bg-orange-500' },
    { label: 'Report Released', count: samples.filter((s) => s.status === 'Report Released').length, color: 'bg-emerald-500' },
  ]

  return (
    <div className="space-y-6">
      {/* Top Banner with Sri Sai Sakthi Lab Greeting */}
      <div className="bg-gradient-to-r from-teal-800 via-teal-900 to-slate-900 rounded-2xl p-6 text-white shadow-md relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300 border border-teal-400/30 text-[11px] font-semibold tracking-wide">
                Sri Sai Sakthi Computerised Laboratory • Appakudal
              </span>
              <span className="text-xs text-slate-300">|</span>
              <span className="text-xs text-teal-300 font-medium">Branch: V. Muniyappanpalayam</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Diagnostic Centre Operational Portal
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl">
              Welcome back, <span className="font-semibold text-white">{currentUser.name}</span> ({currentUser.title}). You have{' '}
              <span className="text-teal-300 font-semibold">{pendingTests} pending test orders</span> and{' '}
              <span className="text-amber-300 font-semibold">{outsideLabSamples} outside lab dispatch samples</span> today.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Button
              variant="teal"
              size="sm"
              icon={<PlusCircle className="w-4 h-4" />}
              onClick={() => navigate('/billing')}
            >
              POS Billing Counter
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="bg-white/10 text-white border-white/20 hover:bg-white/20"
              icon={<FlaskConical className="w-4 h-4" />}
              onClick={() => navigate('/samples')}
            >
              Sample Tracker
            </Button>
          </div>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {/* Total Patients */}
        <Card className="hover:border-teal-300 transition-all">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-semibold">Total Patients</span>
              <Users className="w-4 h-4 text-teal-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 tracking-tight">{totalPatients}</div>
            <div className="flex items-center gap-1 text-[11px] text-emerald-600 mt-1">
              <TrendingUp className="w-3 h-3" />
              <span>+{todaysVisits.length} today</span>
            </div>
          </CardContent>
        </Card>

        {/* Today's OPD Visits */}
        <Card className="hover:border-teal-300 transition-all">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-semibold">Today's OPD</span>
              <ClipboardList className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 tracking-tight">{todaysVisits.length}</div>
            <div className="text-[11px] text-slate-500 mt-1">Token queue active</div>
          </CardContent>
        </Card>

        {/* Samples Collected */}
        <Card className="hover:border-teal-300 transition-all">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-semibold">Samples Collected</span>
              <FlaskConical className="w-4 h-4 text-purple-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 tracking-tight">{samplesCollected}</div>
            <div className="text-[11px] text-purple-600 font-medium mt-1">
              {samples.filter((s) => s.status === 'Testing In-House').length} in analyzer
            </div>
          </CardContent>
        </Card>

        {/* Today's Collections */}
        <Card className="hover:border-teal-300 transition-all">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-semibold">Today's Collections</span>
              <Receipt className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-emerald-700 tracking-tight">
              {formatINR(todayCollections)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">Cash & UPI Settled</div>
          </CardContent>
        </Card>

        {/* Outstanding Dues */}
        <Card className="hover:border-teal-300 transition-all col-span-2 sm:col-span-1">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-semibold">Outstanding Dues</span>
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-bold text-amber-700 tracking-tight">
              {formatINR(outstandingBalance)}
            </div>
            <div className="text-[11px] text-amber-600 font-medium mt-1">
              Pending collection
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Sample Workflow Lifecycle Funnel & Outside Lab Section */}
      <Card>
        <CardHeader className="py-3.5">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-teal-600" />
              <span>Sample Lifecycle & Laboratory Pipeline</span>
            </CardTitle>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => navigate('/samples')}
              className="text-teal-700 hover:text-teal-800"
            >
              Open Full Tracker <ChevronRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="pt-2 pb-5">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {sampleFunnel.map((step, idx) => (
              <div
                key={idx}
                onClick={() => navigate('/samples')}
                className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 hover:bg-slate-100 transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-1.5 mb-1">
                  <span className={`w-2 h-2 rounded-full ${step.color}`} />
                  <span className="text-[11px] font-medium text-slate-500 truncate">{step.label}</span>
                </div>
                <div className="text-xl font-bold text-slate-900">{step.count}</div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Two Column Grid: Revenue Chart & Pending Reports */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Revenue Analytics Chart */}
        <Card className="lg:col-span-2">
          <CardHeader className="py-3.5">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                <span>Daily Revenue & Test Volume (Past 7 Days)</span>
              </CardTitle>
              <Badge variant="emerald" size="sm">
                INR (₹) Asia/Kolkata
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="h-64 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={revenueChartData}>
                <defs>
                  <linearGradient id="revenueGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0F766E" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#0F766E" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="day" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} tickFormatter={(val) => `₹${val}`} />
                <Tooltip
                  formatter={(val: any) => [`₹${val}`, 'Daily Revenue']}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#0F766E"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#revenueGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Quick Actions Panel */}
        <Card className="flex flex-col justify-between">
          <CardHeader className="py-3.5">
            <CardTitle className="text-sm">Front-Desk & Lab Shortcuts</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 pt-0">
            <button
              onClick={() => navigate('/billing')}
              className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-teal-400 hover:bg-teal-50/50 transition-all flex items-center justify-between group"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-teal-100 text-teal-800 flex items-center justify-center font-bold">
                  <Receipt className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-slate-900 group-hover:text-teal-900">
                    POS Billing Counter
                  </h4>
                  <p className="text-[11px] text-slate-500">Create bill, discount & payment</p>
                </div>
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-teal-600" />
            </button>

            <button
              onClick={() => navigate('/opd')}
              className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/50 transition-all flex items-center justify-between group"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-800 flex items-center justify-center font-bold">
                  <ClipboardList className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-slate-900 group-hover:text-blue-900">
                    OPD Visit Registration
                  </h4>
                  <p className="text-[11px] text-slate-500">Daily token # & doctor referral</p>
                </div>
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600" />
            </button>

            <button
              onClick={() => navigate('/results')}
              className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-purple-400 hover:bg-purple-50/50 transition-all flex items-center justify-between group"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center font-bold">
                  <FileCheck2 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-slate-900 group-hover:text-purple-900">
                    Enter Test Results
                  </h4>
                  <p className="text-[11px] text-slate-500">In-house parameter readings</p>
                </div>
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-purple-600" />
            </button>

            <button
              onClick={() => navigate('/reports')}
              className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/50 transition-all flex items-center justify-between group"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-slate-900 group-hover:text-emerald-900">
                    Doctor Review & Release
                  </h4>
                  <p className="text-[11px] text-slate-500">Sign & approve A4 PDF report</p>
                </div>
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600" />
            </button>
          </CardContent>
        </Card>
      </div>

      {/* Recent Patients & Pending Orders Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Patients Table */}
        <Card>
          <CardHeader className="py-3.5">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm">Recently Registered Patients</CardTitle>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => navigate('/patients')}
                className="text-teal-700 hover:text-teal-800"
              >
                View All ({patients.length}) <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-2.5">Patient ID</th>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Mobile</th>
                  <th className="px-4 py-2.5">Town / Village</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {patients.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      No registered patients in database yet. Click &ldquo;POS Billing Counter&rdquo; or OPD to begin.
                    </td>
                  </tr>
                ) : (
                  patients.slice(0, 5).map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3 font-mono font-medium text-slate-700">{p.patientId}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{p.fullName}</p>
                        <p className="text-[11px] text-slate-400">{p.age} Y • {p.gender}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600 font-mono">{p.mobileNumber}</td>
                      <td className="px-4 py-3 text-slate-600">{p.city}</td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => navigate(`/patients/${p.id}`)}
                        >
                          Profile
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Pending Orders & Status */}
        <Card>
          <CardHeader className="py-3.5">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm">Active Test Orders</CardTitle>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => navigate('/orders')}
                className="text-teal-700 hover:text-teal-800"
              >
                View Orders ({orders.length}) <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-2.5">Order #</th>
                  <th className="px-4 py-2.5">Patient</th>
                  <th className="px-4 py-2.5">Tests</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Billing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      No active test orders in laboratory queue.
                    </td>
                  </tr>
                ) : (
                  orders.slice(0, 5).map((ord) => (
                    <tr key={ord.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3 font-mono font-medium text-slate-700">{ord.orderNumber}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{ord.patientName}</p>
                        <p className="text-[11px] text-slate-400">{ord.opdNumber}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {ord.items.map((i) => i.testCode).join(', ')}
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
                              : 'amber'
                          }
                          size="sm"
                        >
                          {ord.orderStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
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
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  )
}
