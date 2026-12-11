/** 'auto' applies each item's own GST %; a number applies one rate to the whole bill. */
export type GstMode = number | 'auto'

export function priceWithGst(price: number, gstPercent = 0): number {
  return price + Math.round(price * (gstPercent / 100))
}

/**
 * GST is added on top of the price, after the bill discount.
 * In 'auto' mode the discount is spread across items in proportion to their price.
 */
export function calculateGst(
  items: { netPrice: number; gstPercent?: number }[],
  discountAmount: number,
  mode: GstMode
): { taxAmount: number; taxPercent: number } {
  const subtotal = items.reduce((sum, item) => sum + item.netPrice, 0)
  const taxable = Math.max(0, subtotal - discountAmount)

  if (mode !== 'auto') {
    return { taxAmount: Math.round(taxable * (mode / 100)), taxPercent: mode }
  }
  if (subtotal <= 0) return { taxAmount: 0, taxPercent: 0 }

  const weighted = items.reduce((sum, item) => sum + item.netPrice * (item.gstPercent || 0), 0)
  // Effective rate across all items (equals the item rate when they all match)
  const rate = weighted / subtotal
  return {
    taxAmount: Math.round((taxable * rate) / 100),
    taxPercent: Math.round(rate * 100) / 100,
  }
}
