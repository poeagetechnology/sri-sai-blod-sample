import { TestResultRecord, ResultValue, TestParameter } from '@/types'
import { storage } from '@/lib/storage'
import { auditService } from './auditService'
import { orderService } from './orderService'

export interface LegacyResultParamInput {
  parameterId: string
  parameterName: string
  value?: string
  measuredValue?: string
  unit: string
  referenceInterval?: string
  referenceRangeText?: string
  flag: ResultValue['flag']
}

export function isNumericParameter(param: TestParameter): boolean {
  return (
    param.minNormal !== undefined ||
    param.maxNormal !== undefined ||
    param.criticalLow !== undefined ||
    param.criticalHigh !== undefined
  )
}

export function parseNumericResult(valueStr: string, unit?: string): number | null {
  let trimmed = valueStr.trim()
  if (!trimmed) return null
  if (unit === '%' && trimmed.endsWith('%')) {
    trimmed = trimmed.slice(0, -1).trim()
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(trimmed)) {
    return null
  }
  const num = Number(trimmed)
  return Number.isFinite(num) ? num : null
}

export function normalizeMeasuredValue(valueStr: string, param: TestParameter): string {
  const trimmed = valueStr.trim()
  if (!trimmed) return ''
  if (isNumericParameter(param) && param.unit === '%' && trimmed.endsWith('%')) {
    const stripped = trimmed.slice(0, -1).trim()
    if (parseNumericResult(stripped, '%') !== null) {
      return stripped
    }
  }
  return trimmed
}

export function validateResultInput(valueStr: string, param: TestParameter): string | null {
  const trimmed = valueStr.trim()
  if (!trimmed) return null

  if (isNumericParameter(param)) {
    const parsed = parseNumericResult(trimmed, param.unit)
    if (parsed === null) {
      return param.unit === '%'
        ? 'Enter a valid percentage number (e.g. 45 or 45.5)'
        : 'Enter a valid numeric value'
    }
    if (parsed < 0) {
      return 'Measured value cannot be negative'
    }
    if (param.unit === '%' && (param.maxNormal === undefined || param.maxNormal <= 100) && parsed > 100) {
      return 'Percentage value cannot exceed 100%'
    }
  }

  return null
}

function saveResultRecord(
  recordData: Omit<TestResultRecord, 'id' | 'enteredAt'>,
  staffName = 'Technician'
): TestResultRecord {
  const allResults = storage.getResults()
  const existingIndex = allResults.findIndex(
    (r) => r.orderId === recordData.orderId && (r.testId === recordData.testId || r.testCode === recordData.testCode)
  )

  let saved: TestResultRecord
  if (existingIndex >= 0) {
    saved = {
      ...allResults[existingIndex],
      ...recordData,
      enteredAt: new Date().toISOString(),
    }
    allResults[existingIndex] = saved
  } else {
    saved = {
      ...recordData,
      id: `res-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      enteredAt: new Date().toISOString(),
    }
    allResults.unshift(saved)
  }

  storage.saveResults(allResults)
  auditService.log(
    staffName,
    'technician',
    'SAVE_RESULT',
    'Result',
    saved.id,
    `Saved ${saved.status} results for test ${saved.testName} (Order ${saved.orderId})`
  )

  if (saved.status === 'Approved') {
    orderService.updateOrderStatus(saved.orderId, 'Approved')
  }

  return saved
}

export const resultService = {
  getResults(): TestResultRecord[] {
    return storage.getResults()
  },

  getResultsByOrderId(orderId: string): TestResultRecord[] {
    return storage.getResults().filter((r) => r.orderId === orderId)
  },

  isNumericParameter,
  parseNumericResult,
  normalizeMeasuredValue,
  validateResultInput,

  calculateFlag(valueStr: string, param: TestParameter): ResultValue['flag'] {
    const trimmed = valueStr.trim()
    if (!trimmed) return 'Normal'

    if (isNumericParameter(param)) {
      const val = parseNumericResult(trimmed, param.unit)
      if (val === null) return 'Normal'
      if (param.criticalLow !== undefined && val <= param.criticalLow) return 'Critical'
      if (param.criticalHigh !== undefined && val >= param.criticalHigh) return 'Critical'
      if (param.minNormal !== undefined && val < param.minNormal) return 'Low'
      if (param.maxNormal !== undefined && val > param.maxNormal) return 'High'
      return 'Normal'
    }

    if (param.textReference && trimmed.toLowerCase() !== param.textReference.toLowerCase()) {
      const lower = trimmed.toLowerCase()
      return lower.includes('pos') || lower.includes('react') || lower.includes('present')
        ? 'Critical'
        : 'High'
    }
    return 'Normal'
  },

  saveResult(
    recordDataOrOrderId: Omit<TestResultRecord, 'id' | 'enteredAt'> | string,
    staffNameOrTestId?: string,
    testCode?: string,
    testName?: string,
    legacyResults?: LegacyResultParamInput[],
    approverComments?: string,
    staffName = 'Technician'
  ): TestResultRecord {
    if (typeof recordDataOrOrderId !== 'string') {
      return saveResultRecord(recordDataOrOrderId, staffNameOrTestId || 'Technician')
    }

    const order = orderService.getOrderById(recordDataOrOrderId)
    const testDef = storage.getTests().find(
      (t) => t.id === staffNameOrTestId || t.code === testCode
    )

    const mappedResults: ResultValue[] = (legacyResults || []).map((item) => ({
      parameterId: item.parameterId,
      parameterName: item.parameterName,
      measuredValue: item.measuredValue ?? item.value ?? '',
      unit: item.unit || '',
      referenceRangeText: item.referenceRangeText ?? item.referenceInterval ?? '-',
      flag: item.flag || 'Normal',
    }))

    return saveResultRecord(
      {
        orderId: order?.id || recordDataOrOrderId,
        testId: testDef?.id || staffNameOrTestId || '',
        testName: testName || testDef?.name || '',
        testCode: testCode || testDef?.code || '',
        category: testDef?.category || 'Hematology',
        patientId: order?.patientId || '',
        patientName: order?.patientName || '',
        results: mappedResults,
        status: 'Pending Review',
        enteredBy: staffName,
        approverComments: approverComments || undefined,
        processingLab: 'Sri Sai Sakthi Lab (In-House)',
      },
      staffName
    )
  },
}
