import React from 'react'
import { QRCodeSVG } from 'qrcode.react'

interface QrCodeViewerProps {
  value: string
  size?: number
  className?: string
  includeMargin?: boolean
}

export const QrCodeViewer: React.FC<QrCodeViewerProps> = ({
  value,
  size = 96,
  className = '',
  includeMargin = true,
}) => {
  return (
    <div className={`inline-flex items-center justify-center p-1.5 bg-white rounded-lg border border-slate-200 shadow-2xs ${className}`}>
      <QRCodeSVG
        value={value}
        size={size}
        level="M"
        includeMargin={includeMargin}
        fgColor="#0F172A"
      />
    </div>
  )
}
