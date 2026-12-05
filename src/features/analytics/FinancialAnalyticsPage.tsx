import React, { useMemo, useState } from 'react'
import { format, subDays } from 'date-fns'
import {
  BarChart3,
  Download,
  Calendar,
  Printer,
  FileSpreadsheet,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { summaryReportService, SummaryPeriod } from '@/services/summaryReportService'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { formatINR } from '@/lib/utils'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts'

export const FinancialAnalyticsPage: React.FC = () => {
  const { profile, invoices, orders, reports, patients } = useLaboratory()

  const [{ todayDate, todayStr, currentMonthStr }] = useState(() => {
    const now = new Date()
    const localDay = format(now, 'yyyy-MM-dd')
    return {
      todayDate: now,
      todayStr: localDay,
      currentMonthStr: localDay.slice(0, 7),
    }
  })

  const [summaryPeriod, setSummaryPeriod] = useState<SummaryPeriod>('daily')
  const [selectedDate, setSelectedDate] = useState<string>(todayStr)
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthStr)

  const activeSummary = useMemo(
    () =>
      summaryReportService.generateSummary(
        summaryPeriod,
        summaryPeriod === 'monthly' ? selectedMonth : selectedDate,
        { invoices, orders, reports, patients }
      ),
    [summaryPeriod, selectedMonth, selectedDate, invoices, orders, reports, patients]
  )

  const todaysInvoices = invoices.filter((i) => i.createdAt.startsWith(todayStr))
  const todayRevenue = todaysInvoices.reduce((sum, i) => sum + i.paidAmount, 0)

  const totalRevenue = invoices.reduce((sum, i) => sum + i.paidAmount, 0)
  const totalBilled = invoices.reduce((sum, i) => (i.status !== 'Cancelled' ? sum + i.totalAmount : sum), 0)
  const totalOutstanding = invoices.reduce((sum, i) => (i.status !== 'Cancelled' ? sum + i.balanceDue : sum), 0)

  // Payment method breakdown
  const paymentMethodCounts: Record<string, number> = { Cash: 0, UPI: 0, Card: 0, 'Bank Transfer': 0 }
  invoices.forEach((inv) => {
    inv.paymentTransactions.forEach((tx) => {
      paymentMethodCounts[tx.paymentMethod] = (paymentMethodCounts[tx.paymentMethod] || 0) + tx.amount
    })
  })

  const paymentData = [
    { name: 'Cash', value: paymentMethodCounts['Cash'] || 0 },
    { name: 'UPI (GPay/PhonePe)', value: paymentMethodCounts['UPI'] || 0 },
    { name: 'Card', value: paymentMethodCounts['Card'] || 0 },
    { name: 'Bank Transfer', value: paymentMethodCounts['Bank Transfer'] || 0 },
  ]

  const COLORS = ['#0F766E', '#2563EB', '#8B5CF6', '#F59E0B']

  // Dynamic 7-day revenue trend from actual invoices (local calendar date)
  const dailyData = Array.from({ length: 7 }).map((_, i) => {
    const d = subDays(todayDate, 6 - i)
    const dateStr = format(d, 'yyyy-MM-dd')
    const dayInvoices = invoices.filter((inv) => {
      const parsed = new Date(inv.createdAt)
      return !Number.isNaN(parsed.getTime()) && format(parsed, 'yyyy-MM-dd') === dateStr
    })
    const dayRevenue = dayInvoices.reduce((sum, inv) => sum + inv.paidAmount, 0)
    const dateLabel = i === 6 ? 'Today' : format(d, 'd MMM')
    return {
      date: dateLabel,
      revenue: dayRevenue,
      count: dayInvoices.length,
    }
  })

  // Dynamic top tests by volume from actual invoices
  const testStats: Record<string, { count: number; revenue: number }> = {}
  invoices.forEach((inv) => {
    inv.items.forEach((item) => {
      if (!testStats[item.description]) {
        testStats[item.description] = { count: 0, revenue: 0 }
      }
      testStats[item.description].count += 1
      testStats[item.description].revenue += item.netPrice
    })
  })
  const topTestsData = Object.entries(testStats)
    .map(([name, stat]) => ({ name, count: stat.count, revenue: stat.revenue }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)

  const handleQuickDownload = (period: SummaryPeriod) => {
    const summary = summaryReportService.generateSummary(
      period,
      period === 'monthly' ? selectedMonth : selectedDate,
      { invoices, orders, reports, patients }
    )
    summaryReportService.downloadSummaryCsv(summary)
  }

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-teal-700" />
            <span>Billing & Financial Analytics</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time collection reports and downloadable Daily, Weekly, and Monthly ledger summaries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="xs"
            icon={<Download className="w-3.5 h-3.5 text-teal-700" />}
            onClick={() => handleQuickDownload('daily')}
          >
            Daily CSV
          </Button>
          <Button
            variant="outline"
            size="xs"
            icon={<Download className="w-3.5 h-3.5 text-teal-700" />}
            onClick={() => handleQuickDownload('weekly')}
          >
            Weekly CSV
          </Button>
          <Button
            variant="outline"
            size="xs"
            icon={<Download className="w-3.5 h-3.5 text-teal-700" />}
            onClick={() => handleQuickDownload('monthly')}
          >
            Monthly CSV
          </Button>
          <Badge variant="teal" size="md">
            INR (₹)
          </Badge>
        </div>
      </div>

      {/* Downloadable Daily / Weekly / Monthly Summary Reports Panel */}
      <Card className="border-teal-200 bg-teal-50/20">
        <CardHeader className="py-3.5 bg-teal-50/60 border-b border-teal-100">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm text-teal-950 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-teal-700" />
                <span>Downloadable Summary Reports (Daily / Weekly / Monthly)</span>
              </CardTitle>
              <p className="text-[11px] text-slate-600 mt-0.5">
                {activeSummary.periodLabel} • {activeSummary.rangeLabel}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
                {(['daily', 'weekly', 'monthly'] as const).map((period) => (
                  <button
                    key={period}
                    type="button"
                    onClick={() => setSummaryPeriod(period)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition-all ${
                      summaryPeriod === period
                        ? 'bg-teal-700 text-white shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {period}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1">
                <Calendar className="w-3.5 h-3.5 text-teal-700" />
                {summaryPeriod === 'monthly' ? (
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    aria-label="Select summary month"
                    className="text-xs font-mono text-slate-800 focus:outline-none"
                  />
                ) : (
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    aria-label="Select summary date"
                    className="text-xs font-mono text-slate-800 focus:outline-none"
                  />
                )}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div className="p-3 bg-white rounded-xl border border-slate-200">
              <span className="text-[11px] text-slate-500 block">Invoices / Orders</span>
              <span className="text-lg font-bold font-mono text-slate-900">
                {activeSummary.invoiceCount} / {activeSummary.orderCount}
              </span>
            </div>
            <div className="p-3 bg-white rounded-xl border border-slate-200">
              <span className="text-[11px] text-slate-500 block">Net Billed</span>
              <span className="text-lg font-bold font-mono text-slate-900">
                {formatINR(activeSummary.netBilled)}
              </span>
            </div>
            <div className="p-3 bg-white rounded-xl border border-slate-200">
              <span className="text-[11px] text-slate-500 block">Collected</span>
              <span className="text-lg font-bold font-mono text-emerald-700">
                {formatINR(activeSummary.totalCollected)}
              </span>
            </div>
            <div className="p-3 bg-white rounded-xl border border-slate-200">
              <span className="text-[11px] text-slate-500 block">Balance Due</span>
              <span className="text-lg font-bold font-mono text-amber-700">
                {formatINR(activeSummary.outstandingBalance)}
              </span>
            </div>
            <div className="p-3 bg-white rounded-xl border border-slate-200">
              <span className="text-[11px] text-slate-500 block">Reports Released</span>
              <span className="text-lg font-bold font-mono text-teal-800">
                {activeSummary.reportCount}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-[11px] text-slate-600 flex flex-wrap gap-3 font-mono">
              <span>Cash: {formatINR(activeSummary.paymentBreakdown.Cash)}</span>
              <span>•</span>
              <span>UPI: {formatINR(activeSummary.paymentBreakdown.UPI)}</span>
              <span>•</span>
              <span>Card: {formatINR(activeSummary.paymentBreakdown.Card)}</span>
              <span>•</span>
              <span>Bank: {formatINR(activeSummary.paymentBreakdown['Bank Transfer'])}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                icon={<Download className="w-3.5 h-3.5 text-teal-700" />}
                onClick={() => summaryReportService.downloadSummaryCsv(activeSummary)}
              >
                Download CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                icon={<Download className="w-3.5 h-3.5 text-teal-700" />}
                onClick={() => summaryReportService.downloadSummaryHtml(activeSummary, profile)}
              >
                Download Summary Report
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<Printer className="w-3.5 h-3.5" />}
                onClick={() => summaryReportService.printSummary(activeSummary, profile)}
              >
                Print Summary
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* KPI Cards Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="border-teal-100">
          <CardContent className="p-4">
            <span className="text-xs font-semibold text-slate-500 block">Today's Collection</span>
            <span className="text-2xl font-bold text-teal-800 font-mono mt-1 block">
              {formatINR(todayRevenue)}
            </span>
            <span className="text-[11px] text-emerald-600 font-medium">Settled collections</span>
          </CardContent>
        </Card>

        <Card className="border-blue-100">
          <CardContent className="p-4">
            <span className="text-xs font-semibold text-slate-500 block">Total Revenue</span>
            <span className="text-2xl font-bold text-blue-800 font-mono mt-1 block">
              {formatINR(totalRevenue)}
            </span>
            <span className="text-[11px] text-blue-600 font-medium">Recorded cashflow</span>
          </CardContent>
        </Card>

        <Card className="border-amber-100">
          <CardContent className="p-4">
            <span className="text-xs font-semibold text-slate-500 block">Outstanding Dues</span>
            <span className="text-2xl font-bold text-amber-800 font-mono mt-1 block">
              {formatINR(totalOutstanding)}
            </span>
            <span className="text-[11px] text-amber-600 font-medium">Pending collection</span>
          </CardContent>
        </Card>

        <Card className="border-purple-100">
          <CardContent className="p-4">
            <span className="text-xs font-semibold text-slate-500 block">Average Invoice Value</span>
            <span className="text-2xl font-bold text-purple-800 font-mono mt-1 block">
              {formatINR(Math.round(totalBilled / (invoices.length || 1)))}
            </span>
            <span className="text-[11px] text-purple-600 font-medium">{invoices.length} invoices issued</span>
          </CardContent>
        </Card>
      </div>

      {/* Two Column Grid: Daily Trend & Payment Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Daily Trend Chart */}
        <Card className="lg:col-span-2">
          <CardHeader className="py-3.5 border-b border-slate-100">
            <CardTitle className="text-sm flex items-center justify-between">
              <span>Daily Revenue Trend (Past 7 Days)</span>
              <Badge variant="teal" size="sm">Daily Cashflow</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="h-64 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyData}>
                <defs>
                  <linearGradient id="finGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0F766E" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#0F766E" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} tickFormatter={(v) => `₹${v}`} />
                <Tooltip
                  formatter={(val: any) => [`₹${val}`, 'Collections']}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#0F766E"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#finGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Payment Methods Breakdown */}
        <Card>
          <CardHeader className="py-3.5 border-b border-slate-100">
            <CardTitle className="text-sm">Payment Collection Modes</CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-3">
            {totalRevenue === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-slate-400 text-center px-4">
                No payment transactions recorded yet.
              </div>
            ) : (
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={paymentData}
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={65}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {paymentData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val: any) => [`₹${val}`, 'Amount']} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="space-y-1.5 text-xs">
              {paymentData.map((entry, index) => (
                <div key={entry.name} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORS[index] }} />
                    <span className="text-slate-600">{entry.name}</span>
                  </div>
                  <span className="font-mono font-bold text-slate-900">{formatINR(entry.value)}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Top Tests by Volume & Revenue Table */}
      <Card>
        <CardHeader className="py-3.5 border-b border-slate-100">
          <CardTitle className="text-sm">Top Tests by Revenue & Order Volume</CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Investigation Name</th>
                <th className="px-4 py-3 text-center">Tests Conducted</th>
                <th className="px-4 py-3 text-right">Total Revenue Generated</th>
                <th className="px-4 py-3 text-right">Avg Price</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {topTestsData.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                    No billed tests recorded yet.
                  </td>
                </tr>
              ) : (
                topTestsData.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-semibold text-slate-900">{item.name}</td>
                    <td className="px-4 py-3 text-center">
                      <Badge variant="teal" size="sm">{item.count} orders</Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                      {formatINR(item.revenue)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-600">
                      {formatINR(Math.round(item.revenue / (item.count || 1)))}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
