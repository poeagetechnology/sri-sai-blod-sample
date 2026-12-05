import { OutsideLab, OutsideLabDispatch } from '@/types'
import { storage } from '@/lib/storage'
import { auditService } from './auditService'
import { sampleService } from './sampleService'

export const outsideLabService = {
  getOutsideLabs(): OutsideLab[] {
    return storage.getOutsideLabs()
  },

  getDispatches(): OutsideLabDispatch[] {
    return storage.getOutsideDispatches()
  },

  createDispatch(
    outsideLabId: string,
    sampleAccessions: string[],
    courierHandoverDetails: string,
    expectedResultDate: string,
    notes?: string,
    staffName = 'Technician'
  ): OutsideLabDispatch {
    const labs = storage.getOutsideLabs()
    const lab = labs.find((l) => l.id === outsideLabId)
    const outsideLabName = lab?.name || 'Outside Reference Lab'

    const dispatches = storage.getOutsideDispatches()
    const nextSeq = dispatches.length + 1
    const dispatchNumber = `DISP-2026-${String(nextSeq).padStart(4, '0')}`

    const newDispatch: OutsideLabDispatch = {
      id: `disp-${Date.now()}`,
      dispatchNumber,
      outsideLabId,
      outsideLabName,
      sampleIds: sampleAccessions,
      sampleAccessionNumbers: sampleAccessions,
      courierHandoverDetails,
      dispatchedAt: new Date().toISOString(),
      dispatchedBy: staffName,
      expectedResultDate,
      status: 'Dispatched',
      notes,
    }

    storage.saveOutsideDispatches([newDispatch, ...dispatches])

    // Update samples to Sent to Outside Lab
    for (const smpAcc of sampleAccessions) {
      sampleService.updateSampleStatus(
        smpAcc,
        'Sent to Outside Lab',
        staffName,
        `Dispatched to ${outsideLabName}`,
        `Dispatch Ref: ${dispatchNumber}`,
        outsideLabId,
        outsideLabName
      )
    }

    auditService.log(
      staffName,
      'technician',
      'CREATE_DISPATCH',
      'Sample',
      dispatchNumber,
      `Dispatched ${sampleAccessions.length} sample(s) to ${outsideLabName} (${courierHandoverDetails})`
    )

    return newDispatch
  },

  recordResultReceived(dispatchId: string, externalRef: string, staffName = 'Technician', notes?: string): void {
    const dispatches = storage.getOutsideDispatches()
    const disp = dispatches.find((d) => d.id === dispatchId || d.dispatchNumber === dispatchId)
    if (disp) {
      disp.status = 'Result Received'
      disp.receivedAt = new Date().toISOString()
      disp.receivedBy = staffName
      disp.externalReferenceNumber = externalRef
      if (notes) disp.notes = notes
      storage.saveOutsideDispatches(dispatches)

      for (const smpAcc of disp.sampleAccessionNumbers) {
        sampleService.updateSampleStatus(
          smpAcc,
          'Outside Result Received',
          staffName,
          'In-House Verification Station',
          `External result received from ${disp.outsideLabName} (Ref: ${externalRef})`
        )
      }

      auditService.log(
        staffName,
        'technician',
        'OUTSIDE_RESULT_RECEIVED',
        'Sample',
        disp.dispatchNumber,
        `Received external results for ${disp.dispatchNumber} (Ext Ref: ${externalRef})`
      )
    }
  },
}
