import React, { useEffect, useRef } from 'react'
import JsBarcode from 'jsbarcode'

interface BarcodeViewerProps {
  value: string
  width?: number
  height?: number
  displayValue?: boolean
  fontSize?: number
  className?: string
}

export const BarcodeViewer: React.FC<BarcodeViewerProps> = ({
  value,
  width = 1.6,
  height = 42,
  displayValue = true,
  fontSize = 12,
  className = '',
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null)

  useEffect(() => {
    if (svgRef.current && value) {
      try {
        JsBarcode(svgRef.current, value, {
          format: 'CODE128',
          width,
          height,
          displayValue,
          fontSize,
          margin: 4,
          background: 'transparent',
          lineColor: '#0F172A',
        })
      } catch (err) {
        console.error('Barcode generation error:', err)
      }
    }
  }, [value, width, height, displayValue, fontSize])

  return (
    <div className={`flex flex-col items-center justify-center ${className}`}>
      <svg ref={svgRef} className="max-w-full" />
    </div>
  )
}
