import React, { useState } from 'react'
import {
  TestTubes,
  Search,
  Plus,
  Clock,
  Edit3,
  Trash2,
  Check,
  X,
  RotateCcw,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { useAuth } from '@/context/AuthContext'
import { testService } from '@/services/testService'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { formatINR } from '@/lib/utils'
import { PriceBreakup } from '@/components/pricing/PriceBreakup'
import { SpecimenTubeType, TestCategory, TestDefinition, TestPackage } from '@/types'

export const TestCatalogPage: React.FC = () => {
  const { tests, packages, refreshData } = useLaboratory()
  const { currentUser } = useAuth()

  const [activeCategory, setActiveCategory] = useState<string>('All')
  const [search, setSearch] = useState('')
  const [viewMode, setViewMode] = useState<'individual' | 'packages'>('individual')

  // Inline quick price edit
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null)
  const [editingPriceValue, setEditingPriceValue] = useState<string>('')

  // Add / Edit Test Modal
  const [testModalOpen, setTestModalOpen] = useState(false)
  const [editingTest, setEditingTest] = useState<TestDefinition | null>(null)
  const [testCode, setTestCode] = useState('')
  const [testName, setTestName] = useState('')
  const [testCategory, setTestCategory] = useState<TestCategory>('Biochemistry')
  const [testSampleType, setTestSampleType] = useState('Serum')
  const [testTubeType, setTestTubeType] = useState<SpecimenTubeType>('SST Gel Yellow Top')
  const [testPrice, setTestPrice] = useState('')
  const [testTat, setTestTat] = useState('4')
  const [testMethod, setTestMethod] = useState<'In-House' | 'Outside Lab'>('In-House')

  // MRP / PTR / GST inputs (shared by the test and package modals; only one is open at a time)
  const [mrpInput, setMrpInput] = useState('')
  const [ptrInput, setPtrInput] = useState('')
  const [gstInput, setGstInput] = useState('0')

  const loadPriceInputs = (item?: { mrp?: number; ptr?: number; gstPercent?: number }) => {
    setMrpInput(item?.mrp !== undefined ? String(item.mrp) : '')
    setPtrInput(item?.ptr !== undefined ? String(item.ptr) : '')
    setGstInput(String(item?.gstPercent ?? 0))
  }

  const readPriceInputs = () => {
    const optional = (v: string) => (v.trim() === '' ? undefined : Math.max(0, Number(v) || 0))
    return { mrp: optional(mrpInput), ptr: optional(ptrInput), gstPercent: Number(gstInput) || 0 }
  }

  // Add / Edit Package Modal
  const [pkgModalOpen, setPkgModalOpen] = useState(false)
  const [editingPkg, setEditingPkg] = useState<TestPackage | null>(null)
  const [pkgCode, setPkgCode] = useState('')
  const [pkgName, setPkgName] = useState('')
  const [pkgPrice, setPkgPrice] = useState('')
  const [pkgDescription, setPkgDescription] = useState('')
  const [pkgFasting, setPkgFasting] = useState(false)
  const [pkgTestIds, setPkgTestIds] = useState<string[]>([])

  // Clear preset pricing confirmation
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)

  const categories = [
    'All',
    'Hematology',
    'Biochemistry',
    'Clinical Pathology',
    'Serology & Immunology',
    'Endocrinology',
  ]

  const filteredTests = tests.filter((t) => {
    const matchesCategory = activeCategory === 'All' || t.category === activeCategory
    const matchesSearch =
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.code.toLowerCase().includes(search.toLowerCase())
    return matchesCategory && matchesSearch
  })

  const openAddTestModal = () => {
    setEditingTest(null)
    setTestCode('')
    setTestName('')
    setTestCategory('Biochemistry')
    setTestSampleType('Serum')
    setTestTubeType('SST Gel Yellow Top')
    setTestPrice('')
    setTestTat('4')
    setTestMethod('In-House')
    loadPriceInputs()
    setTestModalOpen(true)
  }

  const openEditTestModal = (test: TestDefinition) => {
    setEditingTest(test)
    setTestCode(test.code)
    setTestName(test.name)
    setTestCategory(test.category)
    setTestSampleType(test.sampleType)
    setTestTubeType(test.tubeType)
    setTestPrice(String(test.standardPrice))
    setTestTat(String(test.turnaroundHours))
    setTestMethod(test.processingMethod)
    loadPriceInputs(test)
    setTestModalOpen(true)
  }

  const handleSaveTest = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanPrice = Math.max(0, Number(testPrice) || 0)
    const cleanTat = Math.max(1, Number(testTat) || 4)

    if (editingTest) {
      testService.updateTest(
        editingTest.id,
        {
          code: testCode.trim().toUpperCase(),
          name: testName.trim(),
          category: testCategory,
          sampleType: testSampleType.trim(),
          tubeType: testTubeType,
          standardPrice: cleanPrice,
          ...readPriceInputs(),
          turnaroundHours: cleanTat,
          processingMethod: testMethod,
        },
        currentUser.name
      )
    } else {
      testService.createTest(
        {
          code: testCode.trim().toUpperCase(),
          name: testName.trim(),
          category: testCategory,
          sampleType: testSampleType.trim(),
          tubeType: testTubeType,
          standardPrice: cleanPrice,
          ...readPriceInputs(),
          turnaroundHours: cleanTat,
          processingMethod: testMethod,
          isPackage: false,
          parameters: [
            {
              id: `p-${Date.now()}`,
              name: testName.trim(),
              code: testCode.trim().toUpperCase(),
              unit: '',
              textReference: 'Normal',
            },
          ],
        },
        currentUser.name
      )
    }

    refreshData()
    setTestModalOpen(false)
  }

  const openAddPkgModal = () => {
    setEditingPkg(null)
    setPkgCode('')
    setPkgName('')
    setPkgPrice('')
    setPkgDescription('')
    setPkgFasting(false)
    setPkgTestIds([])
    loadPriceInputs()
    setPkgModalOpen(true)
  }

  const openEditPkgModal = (pkg: TestPackage) => {
    setEditingPkg(pkg)
    setPkgCode(pkg.code)
    setPkgName(pkg.name)
    setPkgPrice(String(pkg.price))
    setPkgDescription(pkg.description)
    setPkgFasting(Boolean(pkg.fastingRequired))
    setPkgTestIds(pkg.testIds)
    loadPriceInputs(pkg)
    setPkgModalOpen(true)
  }

  const handleSavePkg = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanPrice = Math.max(0, Number(pkgPrice) || 0)
    if (editingPkg) {
      testService.updatePackage(
        editingPkg.id,
        {
          code: pkgCode.trim().toUpperCase(),
          name: pkgName.trim(),
          price: cleanPrice,
          ...readPriceInputs(),
          description: pkgDescription.trim(),
          fastingRequired: pkgFasting,
          testIds: pkgTestIds,
        },
        currentUser.name
      )
    } else {
      testService.createPackage(
        {
          code: pkgCode.trim().toUpperCase(),
          name: pkgName.trim(),
          price: cleanPrice,
          ...readPriceInputs(),
          description: pkgDescription.trim(),
          fastingRequired: pkgFasting,
          testIds: pkgTestIds,
        },
        currentUser.name
      )
    }

    refreshData()
    setPkgModalOpen(false)
  }

  const handleSaveQuickPrice = (kind: 'test' | 'package', id: string) => {
    const newPrice = Math.max(0, Number(editingPriceValue) || 0)
    if (kind === 'test') {
      testService.updateTest(id, { standardPrice: newPrice }, currentUser.name)
    } else {
      testService.updatePackage(id, { price: newPrice }, currentUser.name)
    }
    setEditingPriceId(null)
    refreshData()
  }

  const selectedPackageIndividualSum = pkgTestIds.reduce((sum, tid) => {
    const found = tests.find((t) => t.id === tid)
    return sum + (found?.standardPrice || 0)
  }, 0)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <TestTubes className="w-5 h-5 text-teal-700" />
            <span>Customizable Lab Pricing & Test Catalog</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Add new tests or packages, customize prices anytime, or clear preset rates to build your own rate card.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="text-rose-600 border-rose-200 hover:bg-rose-50"
            icon={<RotateCcw className="w-3.5 h-3.5" />}
            onClick={() => setClearConfirmOpen(true)}
          >
            Clear Preset Prices
          </Button>
          {viewMode === 'individual' ? (
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="w-4 h-4" />}
              onClick={openAddTestModal}
            >
              Add Custom Test
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="w-4 h-4" />}
              onClick={openAddPkgModal}
            >
              Add Custom Package
            </Button>
          )}
        </div>
      </div>

      {/* View mode toggle & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 p-1 bg-slate-200/80 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setViewMode('individual')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              viewMode === 'individual' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Individual Tests ({tests.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('packages')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              viewMode === 'packages' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Custom Packages ({packages.length})
          </button>
        </div>
      </div>

      {viewMode === 'individual' && (
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-col sm:flex-row items-center gap-3">
              <div className="flex-1 w-full">
                <Input
                  placeholder="Search test by name or test code..."
                  icon={<Search className="w-4 h-4" />}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                    activeCategory === cat
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Individual Tests Grid */}
      {viewMode === 'individual' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTests.map((test) => {
            const isEditingThis = editingPriceId === test.id

            return (
              <Card key={test.id} className="hover:border-teal-300 transition-all flex flex-col justify-between">
                <CardHeader className="py-3.5 pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Badge variant="teal" size="sm">{test.code}</Badge>
                      <h3 className="font-bold text-sm text-slate-900 mt-1">{test.name}</h3>
                    </div>
                    <div className="text-right shrink-0">
                      {isEditingThis ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            value={editingPriceValue}
                            onChange={(e) => setEditingPriceValue(e.target.value)}
                            className="w-20 rounded border border-teal-500 px-2 py-1 text-xs font-mono font-bold text-right"
                            aria-label={`Price for ${test.name}`}
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveQuickPrice('test', test.id)}
                            className="p-1 rounded bg-teal-700 text-white"
                            title="Save Price"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPriceId(null)}
                            className="p-1 rounded bg-slate-200 text-slate-700"
                            title="Cancel"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPriceId(test.id)
                            setEditingPriceValue(String(test.standardPrice))
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-teal-50 text-slate-900 hover:text-teal-800 font-bold text-sm font-mono transition-colors"
                          title="Click to customize price"
                        >
                          <span>{formatINR(test.standardPrice)}</span>
                          <Edit3 className="w-3 h-3 text-slate-500" />
                        </button>
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="py-2 space-y-2 text-xs">
                  <PriceBreakup
                    price={test.standardPrice}
                    mrp={test.mrp}
                    ptr={test.ptr}
                    gstPercent={test.gstPercent}
                  />
                  <div className="grid grid-cols-2 gap-2 p-2 bg-slate-50 rounded-lg text-[11px]">
                    <div>
                      <span className="text-slate-400 block">Category</span>
                      <span className="font-semibold text-slate-700">{test.category}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Processing</span>
                      <span className="font-semibold text-slate-700">{test.processingMethod}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Specimen</span>
                      <span className="font-semibold text-slate-700">{test.sampleType}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Container</span>
                      <span className="font-semibold text-slate-700 truncate block">{test.tubeType}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                    <span className="flex items-center gap-1 text-slate-600">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span>TAT: ~{test.turnaroundHours} hrs</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditTestModal(test)}
                        className="text-teal-700 hover:underline font-semibold"
                      >
                        Edit Details
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          testService.deleteTest(test.id, currentUser.name)
                          refreshData()
                        }}
                        className="text-rose-600 hover:text-rose-700"
                        title="Remove test"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      ) : (
        /* Packages Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {packages.map((pkg) => {
            const isEditingThis = editingPriceId === pkg.id

            return (
              <Card key={pkg.id} className="border-teal-200 shadow-sm flex flex-col justify-between">
                <CardHeader className="bg-teal-50/50 py-4 border-b border-teal-100">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Badge variant="emerald" size="sm">{pkg.code}</Badge>
                      <h3 className="font-bold text-base text-slate-900 mt-1">{pkg.name}</h3>
                    </div>
                    <div className="text-right">
                      {isEditingThis ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            value={editingPriceValue}
                            onChange={(e) => setEditingPriceValue(e.target.value)}
                            className="w-24 rounded border border-teal-500 px-2 py-1 text-sm font-mono font-bold text-right bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveQuickPrice('package', pkg.id)}
                            className="p-1.5 rounded bg-teal-700 text-white"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPriceId(null)}
                            className="p-1.5 rounded bg-slate-200 text-slate-700"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPriceId(pkg.id)
                            setEditingPriceValue(String(pkg.price))
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-teal-200 hover:border-teal-400 text-teal-900 font-bold text-lg font-mono"
                          title="Click to customize package price"
                        >
                          <span>{formatINR(pkg.price)}</span>
                          <Edit3 className="w-3.5 h-3.5 text-teal-600" />
                        </button>
                      )}
                      <span className="block text-[10px] text-teal-600 font-semibold uppercase mt-0.5">
                        Package Price
                      </span>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-5 space-y-4 text-xs">
                  <p className="text-slate-600 leading-relaxed">{pkg.description}</p>
                  <PriceBreakup
                    price={pkg.price}
                    mrp={pkg.mrp}
                    ptr={pkg.ptr}
                    gstPercent={pkg.gstPercent}
                  />
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block mb-2">
                      Included Test Profiles:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {pkg.testIds.map((tid) => {
                        const tObj = tests.find((t) => t.id === tid)
                        return (
                          <span
                            key={tid}
                            className="px-2 py-1 rounded-md bg-white border border-slate-200 text-slate-800 text-[11px] font-medium shadow-2xs"
                          >
                            {tObj ? `${tObj.name} (${formatINR(tObj.standardPrice)})` : tid}
                          </span>
                        )
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                    <span>{pkg.fastingRequired ? '10-12 hrs fasting required' : 'No fasting required'}</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openEditPkgModal(pkg)}
                        className="text-teal-700 hover:underline font-semibold"
                      >
                        Edit Package
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          testService.deletePackage(pkg.id, currentUser.name)
                          refreshData()
                        }}
                        className="text-rose-600 hover:text-rose-700"
                        title="Remove package"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Add / Edit Test Modal */}
      <Modal
        isOpen={testModalOpen}
        onClose={() => setTestModalOpen(false)}
        title={editingTest ? 'Edit Test & Rate' : 'Add Custom Test & Price'}
        subtitle="Set your laboratory's custom diagnostic pricing"
        maxWidth="lg"
      >
        <form onSubmit={handleSaveTest} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Test Code"
              placeholder="e.g. CRP"
              value={testCode}
              onChange={(e) => setTestCode(e.target.value)}
              required
            />
            <div className="sm:col-span-2">
              <Input
                label="Test Name"
                placeholder="e.g. C-Reactive Protein (CRP)"
                value={testName}
                onChange={(e) => setTestName(e.target.value)}
                required
              />
            </div>
          </div>

          <Input
            label="Custom Rate / Price (₹)"
            type="number"
            min={0}
            placeholder="e.g. 350"
            value={testPrice}
            onChange={(e) => setTestPrice(e.target.value)}
            required
          />

          <div className="grid grid-cols-3 gap-3">
            <Input
              id="test-mrp"
              label="MRP (₹)"
              type="number"
              min={0}
              placeholder="Optional"
              value={mrpInput}
              onChange={(e) => setMrpInput(e.target.value)}
            />
            <Input
              id="test-ptr"
              label="PTR (₹)"
              type="number"
              min={0}
              placeholder="Optional"
              value={ptrInput}
              onChange={(e) => setPtrInput(e.target.value)}
            />
            <div>
              <label htmlFor="test-gst" className="text-xs font-semibold text-slate-700 block mb-1.5">
                GST (%)
              </label>
              <select
                id="test-gst"
                value={gstInput}
                onChange={(e) => setGstInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="0">0% Exempt</option>
                <option value="5">5%</option>
                <option value="12">12%</option>
                <option value="18">18%</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">Category</label>
              <select
                value={testCategory}
                onChange={(e) => setTestCategory(e.target.value as TestCategory)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="Hematology">Hematology</option>
                <option value="Biochemistry">Biochemistry</option>
                <option value="Clinical Pathology">Clinical Pathology</option>
                <option value="Serology & Immunology">Serology & Immunology</option>
                <option value="Microbiology">Microbiology</option>
                <option value="Endocrinology">Endocrinology</option>
              </select>
            </div>
            <Input
              label="Sample Type"
              value={testSampleType}
              onChange={(e) => setTestSampleType(e.target.value)}
              required
            />
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">Container</label>
              <select
                value={testTubeType}
                onChange={(e) => setTestTubeType(e.target.value as SpecimenTubeType)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="EDTA Purple Top">EDTA Purple Top</option>
                <option value="SST Gel Yellow Top">SST Gel Yellow Top</option>
                <option value="Sodium Fluoride Grey Top">Sodium Fluoride Grey Top</option>
                <option value="Plain Red Top">Plain Red Top</option>
                <option value="Urine Container">Urine Container</option>
                <option value="Sterile Swab">Sterile Swab</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Turnaround (Hours)"
              type="number"
              min={1}
              value={testTat}
              onChange={(e) => setTestTat(e.target.value)}
            />
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">Processing</label>
              <select
                value={testMethod}
                onChange={(e) => setTestMethod(e.target.value as 'In-House' | 'Outside Lab')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="In-House">In-House</option>
                <option value="Outside Lab">Outside Lab</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <Button type="button" variant="outline" onClick={() => setTestModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              {editingTest ? 'Save Test Rate' : 'Add Test to Rate Card'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Package Modal */}
      <Modal
        isOpen={pkgModalOpen}
        onClose={() => setPkgModalOpen(false)}
        title={editingPkg ? 'Edit Package & Pricing' : 'Create Custom Health Package'}
        subtitle="Select included tests and set your custom package price"
        maxWidth="lg"
      >
        <form onSubmit={handleSavePkg} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Package Code"
              placeholder="e.g. PKG-CUSTOM"
              value={pkgCode}
              onChange={(e) => setPkgCode(e.target.value)}
              required
            />
            <div className="sm:col-span-2">
              <Input
                label="Package Name"
                placeholder="e.g. Executive Wellness Checkup"
                value={pkgName}
                onChange={(e) => setPkgName(e.target.value)}
                required
              />
            </div>
          </div>

          <Input
            label={`Custom Package Price (₹) — Sum of tests: ${formatINR(selectedPackageIndividualSum)}`}
            type="number"
            min={0}
            value={pkgPrice}
            onChange={(e) => setPkgPrice(e.target.value)}
            required
          />

          <div className="grid grid-cols-3 gap-3">
            <Input
              id="pkg-mrp"
              label="MRP (₹)"
              type="number"
              min={0}
              placeholder="Optional"
              value={mrpInput}
              onChange={(e) => setMrpInput(e.target.value)}
            />
            <Input
              id="pkg-ptr"
              label="PTR (₹)"
              type="number"
              min={0}
              placeholder="Optional"
              value={ptrInput}
              onChange={(e) => setPtrInput(e.target.value)}
            />
            <div>
              <label htmlFor="pkg-gst" className="text-xs font-semibold text-slate-700 block mb-1.5">
                GST (%)
              </label>
              <select
                id="pkg-gst"
                value={gstInput}
                onChange={(e) => setGstInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="0">0% Exempt</option>
                <option value="5">5%</option>
                <option value="12">12%</option>
                <option value="18">18%</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Select Included Tests
            </label>
            <div className="max-h-40 overflow-y-auto p-2.5 rounded-xl border border-slate-200 bg-slate-50 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {tests.map((t) => {
                const checked = pkgTestIds.includes(t.id)
                return (
                  <label key={t.id} className="flex items-center justify-between p-1.5 rounded bg-white border border-slate-200 cursor-pointer">
                    <span className="flex items-center gap-2 truncate">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) setPkgTestIds((prev) => [...prev, t.id])
                          else setPkgTestIds((prev) => prev.filter((id) => id !== t.id))
                        }}
                        className="rounded text-teal-600"
                      />
                      <span className="truncate">{t.name}</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-600 ml-2">
                      {formatINR(t.standardPrice)}
                    </span>
                  </label>
                )
              })}
            </div>
          </div>

          <Input
            label="Description"
            placeholder="Brief summary of included tests"
            value={pkgDescription}
            onChange={(e) => setPkgDescription(e.target.value)}
          />

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={pkgFasting}
              onChange={(e) => setPkgFasting(e.target.checked)}
              className="rounded text-teal-600"
            />
            <span>10–12 hours fasting required</span>
          </label>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <Button type="button" variant="outline" onClick={() => setPkgModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              {editingPkg ? 'Save Package' : 'Create Package'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Confirm Clear Preset Prices Modal */}
      <Modal
        isOpen={clearConfirmOpen}
        onClose={() => setClearConfirmOpen(false)}
        title="Clear All Preset Prices?"
        subtitle="Set all individual test and package prices to ₹0 so you can enter your own tariff."
        maxWidth="sm"
      >
        <div className="space-y-4 text-xs text-slate-600">
          <p>
            This preserves all test definitions, parameters, and reference ranges, while clearing the preset developer prices to ₹0.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setClearConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                testService.clearPresetPricing(currentUser.name)
                refreshData()
                setClearConfirmOpen(false)
              }}
            >
              Clear All Prices to ₹0
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
