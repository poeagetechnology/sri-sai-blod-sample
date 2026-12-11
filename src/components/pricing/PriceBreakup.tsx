import React from 'react'
import { formatINR } from '@/lib/utils'
import { priceWithGst } from '@/lib/pricing'

interface PriceBreakupProps {
  price: number
  mrp?: number
  ptr?: number
  gstPercent?: number
}

/** One-line MRP / PTR / GST summary for a test or package (staff-facing). */
export const PriceBreakup: React.FC<PriceBreakupProps> = ({ price, mrp, ptr, gstPercent = 0 }) => (
  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500 mt-1">
    <span>
      MRP: <strong className="text-slate-700">{mrp !== undefined ? formatINR(mrp) : '-'}</strong>
    </span>
    <span>
      PTR: <strong className="text-slate-700">{ptr !== undefined ? formatINR(ptr) : '-'}</strong>
    </span>
    <span>
      GST {gstPercent}%:{' '}
      <strong className="text-slate-700">{formatINR(priceWithGst(price, gstPercent) - price)}</strong>
    </span>
    <span>
      With GST: <strong className="text-teal-800">{formatINR(priceWithGst(price, gstPercent))}</strong>
    </span>
  </div>
)
