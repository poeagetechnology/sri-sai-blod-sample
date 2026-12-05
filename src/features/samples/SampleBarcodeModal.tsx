import React from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { BarcodeViewer } from '@/components/ui/BarcodeViewer'
import { QrCodeViewer } from '@/components/ui/QrCodeViewer'
import { BloodSample } from '@/types'
import { Printer, Tag } from 'lucide-react'
import { formatDate, formatDateTime } from '@/lib/utils'

interface SampleBarcodeModalProps {
  sample: BloodSample | null
  isOpen: boolean
  onClose: () => void
}

export const SampleBarcodeModal: React.FC<SampleBarcodeModalProps> = ({ sample, isOpen, onClose }) => {
  if (!sample) return null

  const handlePrint = () => {
    window.print()
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Sample Accession Barcode Label"
      subtitle={`Printable specimen tube identification sticker for ${sample.accessionNumber}`}
      maxWidth="md"
    >
      <div className="space-y-6">
        {/* Printable Label Preview Box */}
        <div
          id="printable-barcode"
          className="p-4 bg-white border-2 border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center text-center shadow-xs print:border-solid print:shadow-none"
        >
          {/* Label Header */}
          <div className="w-full text-center pb-2 border-b border-slate-100">
            <h4 className="font-bold text-xs text-slate-900 tracking-tight">
              Sri Sai Sakthi Computerised Lab
            </h4>
            <p className="text-[10px] text-teal-700 font-medium">
              Appakudal • Ph: 98948 29088
            </p>
          </div>

          {/* Barcode representation */}
          <div className="py-2 w-full flex justify-center">
            <BarcodeViewer
              value={sample.accessionNumber}
              width={1.6}
              height={44}
              fontSize={11}
              displayValue={true}
            />
          </div>

          {/* Tube & Patient Details */}
          <div className="w-full text-left text-[11px] space-y-1 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
            <div className="flex justify-between font-semibold text-slate-900">
              <span>{sample.patientName}</span>
              <span>{sample.patientAge}Y / {sample.patientGender.charAt(0)}</span>
            </div>
            <div className="flex justify-between text-slate-600 text-[10px]">
              <span>PID: {sample.patientId}</span>
              <span>OPD: {sample.opdNumber}</span>
            </div>
            <div className="flex justify-between text-slate-700 font-medium text-[10px]">
              <span className="text-teal-800 font-semibold">{sample.tubeType}</span>
              <span>{sample.sampleType}</span>
            </div>
            <div className="text-[10px] text-slate-500 pt-0.5 border-t border-slate-200 flex justify-between">
              <span>Coll: {sample.collectedAt ? formatDateTime(sample.collectedAt) : 'Pending'}</span>
              <span>Loc: {sample.rackLocation.slice(0, 16)}</span>
            </div>
          </div>
        </div>

        {/* Modal actions */}
        <div className="flex items-center justify-end gap-3 pt-2 no-print">
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button
            type="button"
            variant="primary"
            icon={<Printer className="w-4 h-4" />}
            onClick={handlePrint}
          >
            Print Barcode Label
          </Button>
        </div>
      </div>
    </Modal>
  )
}
