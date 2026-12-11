import { TestDefinition, TestPackage } from '@/types'
import { storage } from '@/lib/storage'
import { auditService } from './auditService'

export const testService = {
  getTests(): TestDefinition[] {
    return storage.getTests()
  },

  getTestById(id: string): TestDefinition | undefined {
    return storage.getTests().find((t) => t.id === id || t.code === id)
  },

  getPackages(): TestPackage[] {
    return storage.getPackages()
  },

  createTest(test: Omit<TestDefinition, 'id' | 'active'>, staffName = 'Admin'): TestDefinition {
    const tests = storage.getTests()
    const newTest: TestDefinition = {
      ...test,
      id: `t-${Date.now()}-${tests.length + 1}`,
      active: true,
    }
    storage.saveTests([...tests, newTest])
    auditService.log(staffName, 'admin', 'CREATE_TEST', 'Settings', newTest.code, `Added test ${newTest.name} at ₹${newTest.standardPrice}`)
    return newTest
  },

  updateTest(id: string, updates: Partial<TestDefinition>, staffName = 'Admin'): TestDefinition | undefined {
    const tests = storage.getTests()
    const index = tests.findIndex((t) => t.id === id || t.code === id)
    if (index === -1) return undefined
    const updated = { ...tests[index], ...updates }
    tests[index] = updated
    storage.saveTests(tests)
    auditService.log(staffName, 'admin', 'UPDATE_TEST', 'Settings', updated.code, `Updated test ${updated.name} (Price: ₹${updated.standardPrice})`)
    return updated
  },

  deleteTest(id: string, staffName = 'Admin'): boolean {
    const tests = storage.getTests()
    const target = tests.find((t) => t.id === id)
    if (!target) return false
    storage.saveTests(tests.filter((t) => t.id !== id))
    auditService.log(staffName, 'admin', 'DELETE_TEST', 'Settings', target.code, `Removed test ${target.name} from rate card`)
    return true
  },

  createPackage(pkg: Omit<TestPackage, 'id' | 'active'>, staffName = 'Admin'): TestPackage {
    const pkgs = storage.getPackages()
    const newPkg: TestPackage = {
      ...pkg,
      id: `pkg-${Date.now()}-${pkgs.length + 1}`,
      active: true,
    }
    storage.savePackages([...pkgs, newPkg])
    auditService.log(staffName, 'admin', 'CREATE_PACKAGE', 'Settings', newPkg.code, `Created package ${newPkg.name} at ₹${newPkg.price}`)
    return newPkg
  },

  updatePackage(id: string, updates: Partial<TestPackage>, staffName = 'Admin'): TestPackage | undefined {
    const pkgs = storage.getPackages()
    const index = pkgs.findIndex((p) => p.id === id || p.code === id)
    if (index === -1) return undefined
    const updated = { ...pkgs[index], ...updates }
    pkgs[index] = updated
    storage.savePackages(pkgs)
    auditService.log(staffName, 'admin', 'UPDATE_PACKAGE', 'Settings', updated.code, `Updated package ${updated.name} (Price: ₹${updated.price})`)
    return updated
  },

  deletePackage(id: string, staffName = 'Admin'): boolean {
    const pkgs = storage.getPackages()
    const target = pkgs.find((p) => p.id === id)
    if (!target) return false
    storage.savePackages(pkgs.filter((p) => p.id !== id))
    auditService.log(staffName, 'admin', 'DELETE_PACKAGE', 'Settings', target.code, `Removed package ${target.name}`)
    return true
  },

  clearPresetPricing(staffName = 'Admin'): void {
    const tests = storage
      .getTests()
      .map((t) => ({ ...t, standardPrice: 0, mrp: undefined, ptr: undefined }))
    const pkgs = storage
      .getPackages()
      .map((p) => ({ ...p, price: 0, mrp: undefined, ptr: undefined }))
    storage.saveTests(tests)
    storage.savePackages(pkgs)
    auditService.log(staffName, 'admin', 'CLEAR_PRICING', 'Settings', 'RATE-CARD', 'Cleared preset prices so custom client rates can be entered')
  },
}
