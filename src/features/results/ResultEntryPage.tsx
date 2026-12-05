import React, { useState, useMemo } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import {
  FileCheck2,
  CheckCircle2,
  AlertTriangle,
  Save,
  Send,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { useAuth } from '@/context/AuthContext'
import { resultService } from '@/services/resultService'
import { orderService } from '@/services/orderService'
import { Card, CardHeader, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { TestDefinition, ResultValue } from '@/types'
import { formatPatientLocation } from '@/lib/utils'

export const ResultEntryPage: React.FC = () => {
  const [searchParams] = useSearchParams()
  const initialOrderId = searchParams.get('orderId') || ''
  const navigate = useNavigate()

  const { orders, results, patients, tests: allTests, packages: allPackages, refreshData } =
    useLaboratory()
  const { currentUser } = useAuth()

  const getPatientAddress = (patientId: string, fallback?: string) => {
    const p = patients.find((pt) => pt.id === patientId || pt.patientId === patientId)
    return p ? formatPatientLocation(p) : fallback || '-'
  }

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)
  const [selectedTestId, setSelectedTestId] = useState<string>('')
  const [editedValuesByKey, setEditedValuesByKey] = useState<
    Record<string, Record<string, string>>
  >({})
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)

  const preferredOrderId = selectedOrderId ?? (initialOrderId || orders[0]?.id || '')

  const currentOrder = useMemo(
    () =>
      orders.find((o) => o.id === preferredOrderId || o.orderNumber === preferredOrderId) ||
      orders[0],
    [orders, preferredOrderId]
  )

  const orderTests = useMemo<TestDefinition[]>(() => {
    if (!currentOrder) return []
    const resolved: TestDefinition[] = []
    const seenIds = new Set<string>()

    const pushUnique = (def: TestDefinition) => {
      if (seenIds.has(def.id)) return
      seenIds.add(def.id)
      resolved.push(def)
    }

    for (const item of currentOrder.items) {
      const directTest = allTests.find(
        (t) => t.id === item.testId || t.code === item.testCode
      )
      if (directTest) {
        pushUnique(directTest)
        continue
      }

      const matchedPackage = allPackages.find(
        (p) => p.id === item.testId || p.code === item.testCode
      )
      if (matchedPackage && matchedPackage.testIds.length > 0) {
        for (const tid of matchedPackage.testIds) {
          const pkgTest = allTests.find((t) => t.id === tid)
          if (pkgTest) pushUnique(pkgTest)
        }
        continue
      }

      pushUnique({
        id: item.testId,
        code: item.testCode,
        name: item.testName,
        category: 'Biochemistry',
        sampleType: item.sampleType || 'Whole Blood',
        tubeType: 'SST Gel Yellow Top',
        standardPrice: item.price,
        turnaroundHours: 4,
        processingMethod: item.processingMethod,
        isPackage: false,
        active: true,
        parameters: [
          {
            id: `p-${item.testId}`,
            name: item.testName,
            code: item.testCode,
            unit: '',
            textReference: 'Normal',
          },
        ],
      })
    }

    return resolved
  }, [currentOrder, allTests, allPackages])

  const effectiveTestId = useMemo(() => {
    if (selectedTestId && orderTests.some((t) => t.id === selectedTestId || t.code === selectedTestId)) {
      return selectedTestId
    }
    return orderTests[0]?.id || ''
  }, [selectedTestId, orderTests])

  const currentTestDef = useMemo(
    () => orderTests.find((t) => t.id === effectiveTestId || t.code === effectiveTestId),
    [orderTests, effectiveTestId]
  )

  const activeSelectionKey =
    currentOrder && currentTestDef ? `${currentOrder.id}::${currentTestDef.id}` : ''

  const savedValuesForSelection = useMemo(() => {
    if (!currentOrder || !currentTestDef) return {}
    const existing = results.find(
      (r) =>
        r.orderId === currentOrder.id &&
        (r.testId === currentTestDef.id || r.testCode === currentTestDef.code)
    )
    if (!existing) return {}
    const valMap: Record<string, string> = {}
    for (const res of existing.results) {
      valMap[res.parameterId] = res.measuredValue
    }
    return valMap
  }, [currentOrder, currentTestDef, results])

  const measuredValues = useMemo(
    () => ({
      ...savedValuesForSelection,
      ...(activeSelectionKey ? editedValuesByKey[activeSelectionKey] : undefined),
    }),
    [savedValuesForSelection, editedValuesByKey, activeSelectionKey]
  )

  const handleValueChange = (paramId: string, val: string) => {
    if (!activeSelectionKey) return
    setEditedValuesByKey((prev) => ({
      ...prev,
      [activeSelectionKey]: {
        ...(prev[activeSelectionKey] || savedValuesForSelection),
        [paramId]: val,
      },
    }))
    setSaveSuccess(null)
    setValidationError(null)
  }

  const handleSave = (status: 'Draft' | 'Entered' | 'Pending Review') => {
    if (!currentOrder || !currentTestDef) return

    const invalidFields: string[] = []
    const missingFields: string[] = []
    const normalizedMap: Record<string, string> = {}

    for (const param of currentTestDef.parameters) {
      const raw = measuredValues[param.id] ?? ''
      const err = resultService.validateResultInput(raw, param)
      if (err) {
        invalidFields.push(`${param.name}: ${err}`)
        continue
      }

      const normalized = resultService.normalizeMeasuredValue(raw, param)
      normalizedMap[param.id] = normalized

      if (status === 'Pending Review' && !normalized) {
        missingFields.push(param.name)
      }
    }

    if (invalidFields.length > 0) {
      setValidationError(`Please fix invalid entries: ${invalidFields.join('; ')}`)
      setSaveSuccess(null)
      return
    }

    if (missingFields.length > 0) {
      setValidationError(
        `Please enter values for all parameters before submitting for Doctor Review: ${missingFields.join(', ')}`
      )
      setSaveSuccess(null)
      return
    }

    const resultEntries: ResultValue[] = currentTestDef.parameters.map((param) => {
      const measured = normalizedMap[param.id] ?? ''
      const flag = resultService.calculateFlag(measured, param)

      const refText = param.textReference
        ? param.textReference
        : param.minNormal !== undefined && param.maxNormal !== undefined
        ? `${param.minNormal} - ${param.maxNormal} ${param.unit}`.trim()
        : '-'

      return {
        parameterId: param.id,
        parameterName: param.name,
        measuredValue: measured,
        unit: param.unit,
        referenceRangeText: refText,
        flag,
      }
    })

    resultService.saveResult(
      {
        orderId: currentOrder.id,
        testId: currentTestDef.id,
        testName: currentTestDef.name,
        testCode: currentTestDef.code,
        category: currentTestDef.category,
        patientId: currentOrder.patientId,
        patientName: currentOrder.patientName,
        results: resultEntries,
        status,
        enteredBy: currentUser.name,
        processingLab: 'Sri Sai Sakthi Lab (In-House)',
      },
      currentUser.name
    )

    if (status === 'Pending Review') {
      const latestResults = resultService.getResultsByOrderId(currentOrder.id)
      const allReady = orderTests.every((t) =>
        latestResults.some(
          (r) =>
            (r.testId === t.id || r.testCode === t.code) &&
            (r.status === 'Pending Review' || r.status === 'Approved' || r.status === 'Released')
        )
      )
      orderService.updateOrderStatus(currentOrder.id, allReady ? 'Results Ready' : 'In Progress')
    } else if (currentOrder.orderStatus === 'Created' || currentOrder.orderStatus === 'Sample Pending') {
      orderService.updateOrderStatus(currentOrder.id, 'In Progress')
    }

    if (activeSelectionKey) {
      setEditedValuesByKey((prev) => {
        const next = { ...prev }
        delete next[activeSelectionKey]
        return next
      })
    }
    setValidationError(null)
    refreshData()
    setSaveSuccess(
      status === 'Pending Review'
        ? `Submitted ${currentTestDef.code} results for Doctor Review.`
        : `Draft saved for ${currentTestDef.code}.`
    )
    setTimeout(() => setSaveSuccess(null), 3000)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-teal-700" />
            <span>Laboratory Results Entry</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Record clinical analyzer readings with automatic reference-interval validation.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => navigate('/reports')}
        >
          Go to Report Approvals
        </Button>
      </div>

      {orders.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-3 text-xs text-slate-500">
            <p>No test orders are currently queued for result entry.</p>
            <div className="flex justify-center gap-2">
              <Button type="button" size="sm" variant="teal" onClick={() => navigate('/billing')}>
                Create Order & Bill (POS)
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => navigate('/orders')}>
                View Test Orders
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Order Selector Card */}
          <Card>
            <CardContent className="p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="result-order-select"
                    className="text-xs font-semibold text-slate-700 block mb-1.5"
                  >
                    Select Test Order
                  </label>
                  <select
                    id="result-order-select"
                    value={currentOrder?.id || ''}
                    onChange={(e) => {
                      setSelectedOrderId(e.target.value)
                      setSelectedTestId('')
                      setValidationError(null)
                      setSaveSuccess(null)
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    {orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.orderNumber} - {o.patientName} ({o.patientPhone} • {getPatientAddress(o.patientId, o.patientAddress)}) - {o.orderStatus}
                      </option>
                    ))}
                  </select>
                </div>

                {currentOrder && (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{currentOrder.patientName}</span>
                        <Badge variant="teal" size="sm">{currentOrder.patientAge} Y / {currentOrder.patientGender}</Badge>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Ph: {currentOrder.patientPhone} • {getPatientAddress(currentOrder.patientId, currentOrder.patientAddress)} • OPD: {currentOrder.opdNumber}
                      </p>
                    </div>
                    <Badge variant={currentOrder.orderStatus === 'Completed' ? 'emerald' : 'purple'} size="sm">
                      {currentOrder.orderStatus}
                    </Badge>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Test Tabs within Order */}
          {currentOrder && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <span className="text-xs font-bold text-slate-600 uppercase tracking-wider shrink-0 mr-1">
                  Order Tests:
                </span>
                {orderTests.map((testDef) => {
                  const savedForTest = results.find(
                    (r) =>
                      r.orderId === currentOrder.id &&
                      (r.testId === testDef.id || r.testCode === testDef.code)
                  )
                  const isActive = currentTestDef?.id === testDef.id

                  return (
                    <button
                      key={testDef.id}
                      type="button"
                      onClick={() => {
                        setSelectedTestId(testDef.id)
                        setValidationError(null)
                        setSaveSuccess(null)
                      }}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all inline-flex items-center gap-1.5 ${
                        isActive
                          ? 'bg-teal-700 text-white shadow-xs'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>{testDef.code} - {testDef.name}</span>
                      {savedForTest && (
                        <span
                          className={`w-2 h-2 rounded-full ${
                            savedForTest.status === 'Draft' ? 'bg-amber-400' : 'bg-emerald-400'
                          }`}
                          title={savedForTest.status}
                        />
                      )}
                    </button>
                  )
                })}
              </div>

              {/* Result Parameter Table */}
              {currentTestDef ? (
                <Card>
                  <CardHeader className="py-3.5 bg-slate-50 border-b border-slate-100">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-bold text-sm text-slate-900">{currentTestDef.name}</h3>
                        <p className="text-[11px] text-teal-700 font-medium">
                          {currentTestDef.code} • Specimen: {currentTestDef.sampleType} • Container: {currentTestDef.tubeType}
                        </p>
                      </div>
                      <Badge variant="teal" size="sm">{currentTestDef.category}</Badge>
                    </div>
                  </CardHeader>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100/70 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider">
                        <tr>
                          <th className="px-4 py-3">Parameter Name</th>
                          <th className="px-4 py-3 w-52">Measured Value</th>
                          <th className="px-4 py-3">Unit</th>
                          <th className="px-4 py-3">Reference Interval</th>
                          <th className="px-4 py-3">Calculated Flag</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {currentTestDef.parameters.map((param) => {
                          const val = measuredValues[param.id] ?? ''
                          const inputError = resultService.validateResultInput(val, param)
                          const isNumeric = resultService.isNumericParameter(param)
                          const flag = resultService.calculateFlag(val, param)

                          const refText = param.textReference
                            ? param.textReference
                            : param.minNormal !== undefined && param.maxNormal !== undefined
                            ? `${param.minNormal} - ${param.maxNormal}`
                            : '-'

                          return (
                            <tr key={param.id} className="hover:bg-slate-50/60 transition-colors">
                              <td className="px-4 py-3">
                                <span className="font-semibold text-slate-900">{param.name}</span>
                                <span className="text-[10px] text-slate-400 font-mono ml-1.5">
                                  ({param.code})
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <input
                                  type="text"
                                  inputMode={isNumeric ? 'decimal' : 'text'}
                                  value={val}
                                  aria-label={param.name}
                                  placeholder={
                                    param.unit === '%'
                                      ? 'e.g. 45'
                                      : param.textReference
                                      ? `e.g. ${param.textReference}`
                                      : 'Enter value'
                                  }
                                  onChange={(e) => handleValueChange(param.id, e.target.value)}
                                  className={`w-full rounded-md border bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 ${
                                    inputError
                                      ? 'border-rose-400 focus:ring-rose-500'
                                      : 'border-slate-300 focus:ring-teal-600'
                                  }`}
                                />
                                {inputError && (
                                  <p className="text-[10px] text-rose-600 font-medium mt-1">
                                    {inputError}
                                  </p>
                                )}
                              </td>
                              <td className="px-4 py-3 font-mono text-slate-600">{param.unit || '-'}</td>
                              <td className="px-4 py-3 font-mono text-slate-600">{refText}</td>
                              <td className="px-4 py-3">
                                {inputError ? (
                                  <Badge variant="rose" size="sm">Invalid</Badge>
                                ) : val.trim() ? (
                                  <Badge
                                    variant={
                                      flag === 'Normal'
                                        ? 'emerald'
                                        : flag === 'Critical'
                                        ? 'rose'
                                        : 'amber'
                                    }
                                    size="sm"
                                  >
                                    {flag}
                                  </Badge>
                                ) : (
                                  <span className="text-slate-400 italic text-[11px]">Pending</span>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  {validationError && (
                    <div
                      role="alert"
                      className="mx-4 mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span>{validationError}</span>
                    </div>
                  )}

                  {/* Action bar */}
                  <div className="p-4 bg-slate-50/70 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="text-xs text-slate-500">
                      {saveSuccess && (
                        <span className="text-emerald-700 font-semibold flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          {saveSuccess}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        icon={<Save className="w-4 h-4 text-slate-500" />}
                        onClick={() => handleSave('Draft')}
                      >
                        Save Draft
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        icon={<Send className="w-4 h-4" />}
                        onClick={() => handleSave('Pending Review')}
                      >
                        Submit for Doctor Review
                      </Button>
                    </div>
                  </div>
                </Card>
              ) : (
                <p className="text-slate-400 text-xs">Select a test above to enter parameters.</p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
