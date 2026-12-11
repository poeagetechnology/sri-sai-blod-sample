import { describe, it, expect } from 'vitest'
import { calculateGst, priceWithGst } from '@/lib/pricing'

describe('GST pricing', () => {
  const items = [
    { netPrice: 100, gstPercent: 18 },
    { netPrice: 300, gstPercent: 5 },
  ]

  it('applies each item rate in auto mode', () => {
    expect(calculateGst(items, 0, 'auto').taxAmount).toBe(33)
  })

  it('spreads the discount across items before GST', () => {
    expect(calculateGst(items, 200, 'auto').taxAmount).toBe(17) // 16.5 rounded
  })

  it('applies one rate to the whole bill when overridden', () => {
    expect(calculateGst(items, 0, 12)).toEqual({ taxAmount: 48, taxPercent: 12 })
  })

  it('charges no GST when items have no rate or the cart is empty', () => {
    expect(calculateGst([{ netPrice: 500 }], 0, 'auto').taxAmount).toBe(0)
    expect(calculateGst([], 0, 'auto').taxAmount).toBe(0)
  })

  it('computes the price including GST', () => {
    expect(priceWithGst(350, 18)).toBe(413)
  })
})
