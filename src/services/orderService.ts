import { LabOrder, OrderItem, BloodSample, SpecimenTubeType, OpdVisit } from '@/types'
import { storage } from '@/lib/storage'
import { auditService } from './auditService'
import { testService } from './testService'
import { opdService } from './opdService'
import { patientService } from './patientService'

export const orderService = {
  getOrders(): LabOrder[] {
    return storage.getOrders()
  },

  getOrderById(id: string): LabOrder | undefined {
    return storage.getOrders().find((o) => o.id === id || o.orderNumber === id)
  },

  createOrder(
    opd: OpdVisit,
    items: OrderItem[],
    staffName = 'Receptionist'
  ): { order: LabOrder; samples: BloodSample[] } {
    const orders = storage.getOrders()
    const nextOrderSeq = orders.length + 1
    const orderNumber = `ORD-2026-${String(nextOrderSeq).padStart(6, '0')}`

    const totalAmount = items.reduce((sum, item) => sum + item.price, 0)
    const orderId = `ord-${Date.now()}-${nextOrderSeq}`

    // Group items by tube type to generate discrete physical samples
    const allTests = testService.getTests()
    const allPackages = testService.getPackages()
    const tubeMap = new Map<SpecimenTubeType, { sampleType: string; testNames: string[] }>()

    const addTubeEntry = (tube: SpecimenTubeType, sampleType: string, testName: string) => {
      if (!tubeMap.has(tube)) {
        tubeMap.set(tube, { sampleType, testNames: [testName] })
      } else if (!tubeMap.get(tube)!.testNames.includes(testName)) {
        tubeMap.get(tube)!.testNames.push(testName)
      }
    }

    for (const item of items) {
      const def = allTests.find((t) => t.id === item.testId || t.code === item.testCode)
      if (def) {
        addTubeEntry(def.tubeType, def.sampleType, item.testName)
        continue
      }

      const pkg = allPackages.find((p) => p.id === item.testId || p.code === item.testCode)
      if (pkg && pkg.testIds.length > 0) {
        let matchedAny = false
        for (const tid of pkg.testIds) {
          const pkgTest = allTests.find((t) => t.id === tid)
          if (pkgTest) {
            addTubeEntry(pkgTest.tubeType, pkgTest.sampleType, pkgTest.name)
            matchedAny = true
          }
        }
        if (matchedAny) continue
      }

      addTubeEntry('SST Gel Yellow Top', item.sampleType || 'Blood', item.testName)
    }

    const currentSamples = storage.getSamples()
    let sampleSeqCounter = currentSamples.length
    const createdSamples: BloodSample[] = []
    const sampleIds: string[] = []

    const resolvedPatientAddress =
      opd.patientAddress || patientService.getPatientLocation(opd.patientId)

    tubeMap.forEach((info, tubeType) => {
      sampleSeqCounter += 1
      const accessionNumber = `SMP-2026-${String(sampleSeqCounter).padStart(6, '0')}`
      const sampleId = `smp-${Date.now()}-${sampleSeqCounter}`
      sampleIds.push(sampleId)

      const newSample: BloodSample = {
        id: sampleId,
        accessionNumber,
        orderId,
        orderNumber,
        patientId: opd.patientId,
        patientName: opd.patientName,
        patientAge: opd.patientAge,
        patientGender: opd.patientGender,
        patientPhone: opd.patientPhone,
        patientAddress: resolvedPatientAddress,
        opdNumber: opd.opdNumber,
        sampleType: info.sampleType,
        tubeType,
        rackLocation: 'Awaiting Phlebotomy Bay',
        status: 'Awaiting Collection',
        specimenCondition: 'Good',
        testNames: info.testNames,
        timeline: [
          {
            id: `tl-${Date.now()}-${sampleSeqCounter}`,
            status: 'Awaiting Collection',
            timestamp: new Date().toISOString(),
            performedBy: staffName,
            notes: `Sample order generated for tests: ${info.testNames.join(', ')}`,
          },
        ],
      }
      createdSamples.push(newSample)
    })

    const newOrder: LabOrder = {
      id: orderId,
      orderNumber,
      patientId: opd.patientId,
      patientName: opd.patientName,
      patientPhone: opd.patientPhone,
      patientAddress: resolvedPatientAddress,
      patientAge: opd.patientAge,
      patientGender: opd.patientGender,
      opdId: opd.id,
      opdNumber: opd.opdNumber,
      referredDoctor: opd.referredDoctor,
      items,
      totalAmount,
      orderStatus: 'Created',
      billingStatus: 'Unpaid',
      createdAt: new Date().toISOString(),
      estimatedCompletionAt: new Date(Date.now() + 4 * 3600 * 1000).toISOString(),
      sampleIds,
    }

    storage.saveOrders([newOrder, ...orders])
    storage.saveSamples([...createdSamples, ...currentSamples])
    opdService.updateVisitStatus(opd.id, 'Order Created', orderId)

    auditService.log(
      staffName,
      'receptionist',
      'CREATE_ORDER',
      'Order',
      orderNumber,
      `Created order ${orderNumber} with ${items.length} tests and ${createdSamples.length} specimen samples`
    )

    return { order: newOrder, samples: createdSamples }
  },

  updateOrderStatus(orderId: string, status: LabOrder['orderStatus']): void {
    const orders = storage.getOrders()
    const order = orders.find((o) => o.id === orderId || o.orderNumber === orderId)
    if (order) {
      order.orderStatus = status
      storage.saveOrders(orders)
    }
  },

  updateBillingStatus(orderId: string, billingStatus: LabOrder['billingStatus']): void {
    const orders = storage.getOrders()
    const order = orders.find((o) => o.id === orderId || o.orderNumber === orderId)
    if (order) {
      order.billingStatus = billingStatus
      storage.saveOrders(orders)
    }
  },
}
