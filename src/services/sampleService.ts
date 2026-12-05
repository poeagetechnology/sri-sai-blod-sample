import { BloodSample, SampleStatus, SampleTimelineEvent } from '@/types'
import { storage } from '@/lib/storage'
import { auditService } from './auditService'
import { orderService } from './orderService'

export const sampleService = {
  getSamples(): BloodSample[] {
    return storage.getSamples()
  },

  getSampleById(id: string): BloodSample | undefined {
    return storage.getSamples().find((s) => s.id === id || s.accessionNumber === id)
  },

  getSamplesByOrderId(orderId: string): BloodSample[] {
    return storage.getSamples().filter((s) => s.orderId === orderId || s.orderNumber === orderId)
  },

  updateSampleStatus(
    sampleId: string,
    newStatus: SampleStatus,
    performedBy: string,
    location?: string,
    notes?: string,
    outsideLabId?: string,
    outsideLabName?: string
  ): BloodSample | undefined {
    const samples = storage.getSamples()
    const index = samples.findIndex((s) => s.id === sampleId || s.accessionNumber === sampleId)
    if (index === -1) return undefined

    const sample = samples[index]
    sample.status = newStatus

    if (newStatus === 'Collected' && !sample.collectedAt) {
      sample.collectedAt = new Date().toISOString()
      sample.collectedBy = performedBy
    }

    if (location) {
      sample.rackLocation = location
    }

    if (outsideLabId) {
      sample.outsideLabId = outsideLabId
      sample.outsideLabName = outsideLabName
    }

    if (notes) {
      sample.remarks = notes
    }

    const event: SampleTimelineEvent = {
      id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      status: newStatus,
      timestamp: new Date().toISOString(),
      performedBy,
      location: location || sample.rackLocation,
      notes,
    }

    sample.timeline = [...sample.timeline, event]
    samples[index] = sample
    storage.saveSamples(samples)

    // Sync order status
    if (newStatus === 'Testing In-House' || newStatus === 'Sent to Outside Lab') {
      orderService.updateOrderStatus(sample.orderId, 'In Progress')
    } else if (newStatus === 'Testing Completed') {
      orderService.updateOrderStatus(sample.orderId, 'Results Ready')
    } else if (newStatus === 'Report Released') {
      orderService.updateOrderStatus(sample.orderId, 'Completed')
    }

    auditService.log(
      performedBy,
      'technician',
      'SAMPLE_STATUS_UPDATE',
      'Sample',
      sample.accessionNumber,
      `Transitioned sample ${sample.accessionNumber} to "${newStatus}" (${location || 'Standard location'})`
    )

    return sample
  },

  updateSpecimenCondition(sampleId: string, condition: BloodSample['specimenCondition'], staff: string, notes?: string): void {
    const samples = storage.getSamples()
    const sample = samples.find((s) => s.id === sampleId || s.accessionNumber === sampleId)
    if (sample) {
      sample.specimenCondition = condition
      if (notes) sample.remarks = notes
      storage.saveSamples(samples)
      auditService.log(staff, 'technician', 'UPDATE_SPECIMEN_CONDITION', 'Sample', sample.accessionNumber, `Condition flagged as ${condition}`)
    }
  },
}
