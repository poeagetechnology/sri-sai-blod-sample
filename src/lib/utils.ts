import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { format, parseISO } from 'date-fns'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(amount)
}

export function formatDate(date: string | Date | undefined, formatStr = 'dd/MM/yyyy'): string {
  if (!date) return '-'
  try {
    const d = typeof date === 'string' ? parseISO(date) : date
    return format(d, formatStr)
  } catch {
    return String(date)
  }
}

export function formatDateTime(date: string | Date | undefined): string {
  return formatDate(date, 'dd/MM/yyyy hh:mm a')
}

export function generateId(prefix: string): string {
  const timestamp = Date.now().toString().slice(-4)
  const random = Math.floor(1000 + Math.random() * 9000)
  return `${prefix}-${timestamp}-${random}`
}

export function formatPatientLocation(patient?: {
  address?: string
  city?: string
  pincode?: string
} | null): string {
  if (!patient) return '-'
  const parts: string[] = []
  if (patient.address && patient.address.trim()) parts.push(patient.address.trim())
  if (
    patient.city &&
    patient.city.trim() &&
    patient.city.trim().toLowerCase() !== (patient.address || '').trim().toLowerCase()
  ) {
    parts.push(patient.city.trim())
  }
  const base = parts.join(', ')
  if (patient.pincode && patient.pincode.trim()) {
    return base ? `${base} - ${patient.pincode.trim()}` : patient.pincode.trim()
  }
  return base || '-'
}

export function normalizePatientName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

export function getDuplicateNameSet(patients: { fullName: string }[]): Set<string> {
  const counts = new Map<string, number>()
  for (const p of patients) {
    const key = normalizePatientName(p.fullName)
    if (!key) continue
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  const duplicates = new Set<string>()
  counts.forEach((count, key) => {
    if (count > 1) duplicates.add(key)
  })
  return duplicates
}

export function isDuplicatePatientName(
  fullName: string,
  duplicateSet: Set<string>
): boolean {
  return duplicateSet.has(normalizePatientName(fullName))
}

export function escapeCsvCell(value: string | number | undefined | null): string {
  const str = value === undefined || value === null ? '' : String(value)
  const escaped = str.replace(/"/g, '""')
  return `"${escaped}"`
}

export function triggerBlobDownload(
  content: BlobPart,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
