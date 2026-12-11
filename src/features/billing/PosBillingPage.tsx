import React, { useState, useMemo } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import {
  ReceiptIndianRupee as Receipt,
  Search,
  Plus,
  Trash2,
  Package,
  Edit3,
  Check,
  X,
  MapPin,
  Phone,
  Sliders,
  AlertTriangle,
  UserPlus,
} from 'lucide-react'
import { useLaboratory } from '@/context/LaboratoryContext'
import { useAuth } from '@/context/AuthContext'
import { billingService } from '@/services/billingService'
import { orderService } from '@/services/orderService'
import { testService } from '@/services/testService'
import { opdService } from '@/services/opdService'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import {
  formatINR,
  formatPatientLocation,
  getDuplicateNameSet,
  isDuplicatePatientName,
} from '@/lib/utils'
import { calculateGst, GstMode } from '@/lib/pricing'
import { PriceBreakup } from '@/components/pricing/PriceBreakup'
import {
  TestDefinition,
  TestPackage,
  InvoiceItem,
  Invoice,
  PaymentTransaction,
  TestCategory,
  SpecimenTubeType,
} from '@/types'
import { InvoiceViewerModal } from './InvoiceViewerModal'
import { NewPatientModal } from '@/features/patients/NewPatientModal'

const CURRENT_YEAR = new Date().getFullYear()

export const PosBillingPage: React.FC = () => {
  const [searchParams] = useSearchParams()
  const initialPatientId = searchParams.get('patientId') || ''
  const initialOpdId = searchParams.get('opdId') || ''
  const navigate = useNavigate()

  const { patients, opdVisits, tests: allTests, packages: allPackages, refreshData } =
    useLaboratory()
  const { currentUser } = useAuth()

  // Patient & OPD selection states
  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    initialPatientId || patients[0]?.id || ''
  )
  const [patientFilter, setPatientFilter] = useState('')
  const [selectedOpdId, setSelectedOpdId] = useState<string>(initialOpdId || '')
  const [newPatientModalOpen, setNewPatientModalOpen] = useState(false)

  // Cart items
  const [cartItems, setCartItems] = useState<InvoiceItem[]>([])
  const [cartPriceDrafts, setCartPriceDrafts] = useState<Record<string, string>>({})
  const [discountAmount, setDiscountAmount] = useState<number>(0)
  const [gstMode, setGstMode] = useState<GstMode>('auto')

  // Payment inputs
  const [paymentMethod, setPaymentMethod] = useState<PaymentTransaction['paymentMethod']>('Cash')
  const [paidAmountOverride, setPaidAmountOverride] = useState<string | null>(null)
  const [paymentRef, setPaymentRef] = useState<string>('')

  // Catalog search & filter
  const [testSearch, setTestSearch] = useState<string>('')
  const [selectedCategory, setSelectedCategory] = useState<string>('All')

  // Inline catalog price editor
  const [editingRateId, setEditingRateId] = useState<string | null>(null)
  const [editingRateValue, setEditingRateValue] = useState<string>('')

  // Customizable Pricing Card inputs
  const [customTestName, setCustomTestName] = useState('')
  const [customTestCode, setCustomTestCode] = useState('')
  const [customTestPrice, setCustomTestPrice] = useState('')
  const [customSampleType, setCustomSampleType] = useState('Whole Blood')
  const [saveCustomToCatalog, setSaveCustomToCatalog] = useState(true)

  // Modals
  const [generatedInvoice, setGeneratedInvoice] = useState<Invoice | null>(null)
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)

  const duplicateNames = useMemo(() => getDuplicateNameSet(patients), [patients])

  const filteredPatients = useMemo(() => {
    const q = patientFilter.trim().toLowerCase()
    if (!q) return patients
    return patients.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.mobileNumber.includes(patientFilter.trim()) ||
        p.patientId.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        p.pincode.includes(patientFilter.trim())
    )
  }, [patients, patientFilter])

  const effectivePatientId = useMemo(() => {
    if (selectedPatientId && patients.some((p) => p.id === selectedPatientId)) {
      return selectedPatientId
    }
    return patients[0]?.id || ''
  }, [selectedPatientId, patients])

  const selectedPatient = patients.find((p) => p.id === effectivePatientId)

  const patientVisits = useMemo(
    () => opdVisits.filter((v) => !effectivePatientId || v.patientId === effectivePatientId),
    [opdVisits, effectivePatientId]
  )

  const effectiveOpdId = useMemo(() => {
    if (selectedOpdId && patientVisits.some((v) => v.id === selectedOpdId)) {
      return selectedOpdId
    }
    return patientVisits[0]?.id || ''
  }, [selectedOpdId, patientVisits])

  const selectedOpd = opdVisits.find((v) => v.id === effectiveOpdId)

  // Cart calculations (always automatic when items/prices/discount/tax change)
  const subtotal = cartItems.reduce((sum, item) => sum + item.netPrice, 0)
  const effectiveDiscount = Math.min(subtotal, Math.max(0, discountAmount))
  const taxableAmount = Math.max(0, subtotal - effectiveDiscount)
  const { taxAmount, taxPercent } = calculateGst(cartItems, effectiveDiscount, gstMode)
  const totalAmount = taxableAmount + taxAmount

  const paidAmountInput =
    paidAmountOverride !== null ? paidAmountOverride : String(totalAmount)
  const paidAmount = Math.max(0, Number(paidAmountInput) || 0)
  const balanceDue = Math.max(0, totalAmount - paidAmount)

  const handleAddTest = (test: TestDefinition) => {
    if (cartItems.some((i) => i.testId === test.id)) return

    const newItem: InvoiceItem = {
      id: `item-${test.id}-${cartItems.length + 1}`,
      testId: test.id,
      code: test.code,
      description: test.name,
      unitPrice: test.standardPrice,
      discount: 0,
      netPrice: test.standardPrice,
      mrp: test.mrp,
      gstPercent: test.gstPercent,
    }
    setCartItems((prev) => [...prev, newItem])
    setPaidAmountOverride(null)
  }

  const handleAddPackage = (pkg: TestPackage) => {
    if (cartItems.some((i) => i.testId === pkg.id)) return
    const includedTests = allTests.filter((t) => pkg.testIds.includes(t.id))

    const packageItem: InvoiceItem = {
      id: `item-pkg-${pkg.id}-${cartItems.length + 1}`,
      testId: pkg.id,
      code: pkg.code,
      description: `${pkg.name} (${includedTests.map((t) => t.code).join(', ')})`,
      unitPrice: pkg.price,
      discount: 0,
      netPrice: pkg.price,
      mrp: pkg.mrp,
      gstPercent: pkg.gstPercent,
    }

    setCartItems((prev) => [...prev, packageItem])
    setPaidAmountOverride(null)
  }

  const handleAddCustomPricingItem = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = customTestName.trim()
    const numericPrice = Math.max(0, Number(customTestPrice) || 0)
    if (!cleanName) return

    const cleanCode =
      customTestCode.trim().toUpperCase() ||
      cleanName
        .replace(/[^A-Za-z0-9]/g, '')
        .slice(0, 8)
        .toUpperCase() ||
      'CUSTOM'

    let targetTestId = `custom-${Date.now()}`

    if (saveCustomToCatalog) {
      const createdTest = testService.createTest(
        {
          code: cleanCode,
          name: cleanName,
          category: 'Biochemistry' as TestCategory,
          sampleType: customSampleType,
          tubeType: 'SST Gel Yellow Top' as SpecimenTubeType,
          standardPrice: numericPrice,
          turnaroundHours: 4,
          processingMethod: 'In-House',
          isPackage: false,
          parameters: [
            {
              id: `p-${Date.now()}`,
              name: cleanName,
              code: cleanCode,
              unit: '',
              textReference: 'Normal',
            },
          ],
        },
        currentUser.name
      )
      targetTestId = createdTest.id
      refreshData()
    }

    const customItem: InvoiceItem = {
      id: `item-${targetTestId}-${cartItems.length + 1}`,
      testId: targetTestId,
      code: cleanCode,
      description: cleanName,
      unitPrice: numericPrice,
      discount: 0,
      netPrice: numericPrice,
    }

    setCartItems((prev) => [...prev, customItem])
    setPaidAmountOverride(null)
    setCustomTestName('')
    setCustomTestCode('')
    setCustomTestPrice('')
  }

  const handleCartItemPriceChange = (itemId: string, rawVal: string) => {
    setCartPriceDrafts((prev) => ({ ...prev, [itemId]: rawVal }))
    const newPrice = rawVal.trim() === '' ? 0 : Math.max(0, Number(rawVal) || 0)
    setCartItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? {
              ...item,
              unitPrice: newPrice,
              netPrice: Math.max(0, newPrice - item.discount),
            }
          : item
      )
    )
    setPaidAmountOverride(null)
  }

  const handleSaveCartRateToCatalog = (item: InvoiceItem) => {
    const existingTest = allTests.find((t) => t.id === item.testId)
    if (existingTest) {
      testService.updateTest(existingTest.id, { standardPrice: item.unitPrice }, currentUser.name)
      refreshData()
      return
    }
    const existingPkg = allPackages.find((p) => p.id === item.testId)
    if (existingPkg) {
      testService.updatePackage(existingPkg.id, { price: item.unitPrice }, currentUser.name)
      refreshData()
    }
  }

  const handleSaveInlineCatalogRate = (kind: 'test' | 'package', id: string) => {
    const newPrice = Math.max(0, Number(editingRateValue) || 0)
    if (kind === 'test') {
      testService.updateTest(id, { standardPrice: newPrice }, currentUser.name)
    } else {
      testService.updatePackage(id, { price: newPrice }, currentUser.name)
    }
    setCartItems((prev) =>
      prev.map((item) =>
        item.testId === id
          ? { ...item, unitPrice: newPrice, netPrice: Math.max(0, newPrice - item.discount) }
          : item
      )
    )
    setEditingRateId(null)
    setPaidAmountOverride(null)
    refreshData()
  }

  const handleRemoveItem = (itemId: string) => {
    setCartItems((prev) => prev.filter((i) => i.id !== itemId))
    setPaidAmountOverride(null)
  }

  const handleGenerateBill = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedPatient || cartItems.length === 0) return

    setIsSubmitting(true)

    try {
      let effectiveOpd = selectedOpd
      if (!effectiveOpd) {
        effectiveOpd = opdService.createVisit(
          selectedPatient,
          selectedPatient.referredByDoctor || 'Self / Walk-in',
          'POS Walk-in Billing',
          currentUser.name
        )
      }

      const orderItems = cartItems.map((ci) => {
        const testDef = allTests.find((t) => t.id === ci.testId || t.code === ci.code)
        return {
          testId: ci.testId,
          testCode: ci.code,
          testName: ci.description,
          price: ci.netPrice,
          sampleType: testDef?.sampleType || 'Whole Blood',
          processingMethod: testDef?.processingMethod || 'In-House',
        }
      })

      const { order } = orderService.createOrder(effectiveOpd, orderItems, currentUser.name)

      const initialPayment =
        paidAmount > 0
          ? {
              amount: paidAmount,
              method: paymentMethod,
              reference: paymentRef.trim() || undefined,
            }
          : null

      const invoice = billingService.createInvoice(
        effectiveOpd,
        order.id,
        order.orderNumber,
        cartItems,
        effectiveDiscount,
        gstMode,
        initialPayment,
        currentUser.name
      )

      refreshData()
      setIsSubmitting(false)
      setGeneratedInvoice(invoice)
      setCartItems([])
      setDiscountAmount(0)
      setPaidAmountOverride(null)
      setPaymentRef('')
    } catch (err) {
      console.error(err)
      setIsSubmitting(false)
    }
  }

  const categories = [
    'All',
    'Hematology',
    'Biochemistry',
    'Clinical Pathology',
    'Serology & Immunology',
  ]

  const filteredTests = allTests.filter((t) => {
    const matchesCategory = selectedCategory === 'All' || t.category === selectedCategory
    const matchesSearch =
      t.name.toLowerCase().includes(testSearch.toLowerCase()) ||
      t.code.toLowerCase().includes(testSearch.toLowerCase())
    return matchesCategory && matchesSearch
  })

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Receipt className="w-5 h-5 text-teal-700" />
            <span>High-Speed POS Billing Counter</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Customizable rate card, duplicate-safe patient lookup, automatic totals, and instant billing.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/tests')}>
            Manage Full Rate Card
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate('/billing/invoices')}>
            View Invoices History
          </Button>
        </div>
      </div>

      {/* 2-Column POS Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Section (7 cols): Patient Select, Custom Pricing Card, Catalog & Packages */}
        <div className="lg:col-span-7 space-y-4">
          {/* Patient & OPD Selector Card */}
          <Card className="border-teal-100">
            <CardHeader className="py-3 bg-teal-50/50 border-b border-teal-100">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-xs uppercase font-bold tracking-wider text-teal-900">
                  Step 1: Patient & Visit Assignment
                </CardTitle>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setNewPatientModalOpen(true)}
                    className="text-[11px] text-teal-700 font-semibold hover:underline inline-flex items-center gap-1"
                  >
                    <UserPlus className="w-3 h-3" />
                    <span>New Patient</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/opd')}
                    className="text-[11px] text-teal-700 font-semibold hover:underline"
                  >
                    + New OPD Token
                  </button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              {/* Patient Search Filter to differentiate same names by Phone & Address */}
              <div>
                <Input
                  placeholder="Filter patient by Name, Phone Number, Location/Address, or Patient ID..."
                  icon={<Search className="w-4 h-4" />}
                  value={patientFilter}
                  onChange={(e) => setPatientFilter(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Select Patient (Name • Phone • Location) <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={effectivePatientId}
                    onChange={(e) => setSelectedPatientId(e.target.value)}
                    disabled={filteredPatients.length === 0}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    {filteredPatients.length === 0 ? (
                      <option value="">No matching patients</option>
                    ) : (
                      filteredPatients.map((p) => {
                        const isDup = isDuplicatePatientName(p.fullName, duplicateNames)
                        return (
                          <option key={p.id} value={p.id}>
                            {p.fullName}
                            {isDup ? ' [Same Name]' : ''} • {p.mobileNumber} • {formatPatientLocation(p)} ({p.patientId})
                          </option>
                        )
                      })
                    )}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Linked OPD Visit
                  </label>
                  <select
                    value={effectiveOpdId}
                    onChange={(e) => setSelectedOpdId(e.target.value)}
                    disabled={patients.length === 0}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    {patientVisits.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.opdNumber} (Token #{v.dailyToken} • {v.referredDoctor})
                      </option>
                    ))}
                    <option value="">+ Auto-Generate OPD Visit</option>
                  </select>
                </div>
              </div>

              {patients.length === 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs flex items-center justify-between text-amber-900">
                  <span>No patients in database. Register a patient to generate bills.</span>
                  <Button size="xs" variant="teal" onClick={() => setNewPatientModalOpen(true)}>
                    + Register Patient
                  </Button>
                </div>
              )}

              {selectedPatient && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">{selectedPatient.fullName}</span>
                      <Badge variant="slate" size="sm">{selectedPatient.patientId}</Badge>
                      {isDuplicatePatientName(selectedPatient.fullName, duplicateNames) && (
                        <Badge variant="amber" size="sm">
                          <AlertTriangle className="w-3 h-3" />
                          Same Name — Verify Phone & Address
                        </Badge>
                      )}
                    </div>
                    <Badge variant="teal" size="sm">
                      Referred: {selectedPatient.referredByDoctor}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-800">
                      <Phone className="w-3 h-3 text-teal-600" />
                      {selectedPatient.mobileNumber}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-teal-600" />
                      {formatPatientLocation(selectedPatient)}
                    </span>
                    <span>
                      {selectedPatient.age} {selectedPatient.ageUnit} / {selectedPatient.gender}
                    </span>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Customizable Pricing Card: Add any test/price directly */}
          <Card className="border-teal-200 bg-teal-50/20">
            <CardHeader className="py-2.5 bg-teal-50/60 border-b border-teal-100">
              <div className="flex items-center justify-between">
                <CardTitle className="text-xs font-bold text-teal-950 uppercase flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-teal-700" />
                  <span>Customizable Pricing Card — Add Custom Test & Rate</span>
                </CardTitle>
                <span className="text-[10px] text-teal-700 font-medium">
                  Totals update automatically
                </span>
              </div>
            </CardHeader>
            <CardContent className="p-3.5">
              <form onSubmit={handleAddCustomPricingItem} className="space-y-2.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-5">
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Test / Service Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={customTestName}
                      onChange={(e) => setCustomTestName(e.target.value)}
                      placeholder="e.g. CRP Quantitative / Home Visit Fee"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Code
                    </label>
                    <input
                      type="text"
                      value={customTestCode}
                      onChange={(e) => setCustomTestCode(e.target.value)}
                      placeholder="CRP"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="custom-test-price"
                      className="text-[11px] font-semibold text-slate-700 block mb-1"
                    >
                      Custom Price (₹) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="custom-test-price"
                      type="number"
                      min={0}
                      value={customTestPrice}
                      onChange={(e) => setCustomTestPrice(e.target.value)}
                      placeholder="0"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Button type="submit" variant="teal" size="sm" className="w-full" icon={<Plus className="w-3.5 h-3.5" />}>
                      Add
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveCustomToCatalog}
                      onChange={(e) => setSaveCustomToCatalog(e.target.checked)}
                      className="rounded text-teal-600 focus:ring-teal-500"
                    />
                    <span>Save this test & price to Lab Rate Card for future bills</span>
                  </label>
                  <select
                    value={customSampleType}
                    onChange={(e) => setCustomSampleType(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] text-slate-700"
                    aria-label="Sample Type"
                  >
                    <option value="Whole Blood">Whole Blood</option>
                    <option value="Serum">Serum</option>
                    <option value="Fluoride Plasma">Fluoride Plasma</option>
                    <option value="Urine">Urine</option>
                    <option value="Other / Service">Other / Service</option>
                  </select>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Master Packages Bar with inline price edit */}
          <Card>
            <CardHeader className="py-2.5 bg-slate-50 border-b border-slate-100">
              <div className="flex items-center justify-between">
                <CardTitle className="text-xs font-bold text-slate-700 uppercase flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-teal-600" />
                  <span>Health Packages (Click Price Icon to Customize)</span>
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
                {allPackages.map((pkg) => {
                  const isEditingThis = editingRateId === pkg.id

                  return (
                    <div
                      key={pkg.id}
                      className="p-2.5 rounded-xl border border-teal-200 bg-teal-50/40 flex flex-col justify-between"
                    >
                      <button
                        type="button"
                        onClick={() => handleAddPackage(pkg)}
                        className="text-left group"
                      >
                        <span className="text-[10px] font-bold text-teal-800 uppercase block">{pkg.code}</span>
                        <h4 className="text-xs font-semibold text-slate-900 truncate leading-tight mt-0.5 group-hover:text-teal-800">
                          {pkg.name}
                        </h4>
                      </button>

                      <div className="mt-2 pt-1.5 border-t border-teal-200/60 flex items-center justify-between gap-1">
                        {isEditingThis ? (
                          <div className="flex items-center gap-1 w-full">
                            <input
                              type="number"
                              min={0}
                              value={editingRateValue}
                              onChange={(e) => setEditingRateValue(e.target.value)}
                              className="w-16 rounded border border-teal-400 bg-white px-1.5 py-0.5 text-xs font-mono font-bold"
                              aria-label={`Edit price for ${pkg.name}`}
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveInlineCatalogRate('package', pkg.id)}
                              className="p-1 rounded bg-teal-700 text-white"
                              title="Save Price"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRateId(null)}
                              className="p-1 rounded bg-slate-200 text-slate-700"
                              title="Cancel"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="font-bold text-xs text-teal-900 font-mono">
                              {formatINR(pkg.price)}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRateId(pkg.id)
                                  setEditingRateValue(String(pkg.price))
                                }}
                                className="p-1 rounded hover:bg-teal-100 text-slate-500 hover:text-teal-800"
                                title="Edit package price"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAddPackage(pkg)}
                                className="p-1 rounded bg-teal-700 hover:bg-teal-800 text-white"
                                title="Add package to bill"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </CardContent>
          </Card>

          {/* Test Catalog Search & Click-to-Add Grid with Inline Rate Editing */}
          <Card>
            <CardHeader className="py-3 border-b border-slate-100">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2">
                <div className="w-full sm:w-72">
                  <Input
                    placeholder="Quick search test code or name..."
                    icon={<Search className="w-4 h-4" />}
                    value={testSearch}
                    onChange={(e) => setTestSearch(e.target.value)}
                  />
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                        selectedCategory === cat
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <div className="max-h-80 overflow-y-auto p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filteredTests.map((test) => {
                const isSelected = cartItems.some((i) => i.testId === test.id)
                const isEditingThis = editingRateId === test.id

                return (
                  <div
                    key={test.id}
                    className={`p-3 rounded-xl border text-left flex items-start justify-between gap-2 transition-all ${
                      isSelected
                        ? 'bg-slate-50 border-slate-200 opacity-75'
                        : 'bg-white border-slate-200 hover:border-teal-400 hover:shadow-xs'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleAddTest(test)}
                      disabled={isSelected}
                      className="min-w-0 flex-1 text-left disabled:cursor-not-allowed"
                    >
                      <div className="flex items-center gap-1.5">
                        <Badge variant="teal" size="sm">{test.code}</Badge>
                        <span className="text-[10px] text-slate-400">{test.category}</span>
                      </div>
                      <h4 className="text-xs font-semibold text-slate-900 mt-1 truncate">
                        {test.name}
                      </h4>
                      <PriceBreakup
                        price={test.standardPrice}
                        mrp={test.mrp}
                        ptr={test.ptr}
                        gstPercent={test.gstPercent}
                      />
                    </button>

                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                      {isEditingThis ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            value={editingRateValue}
                            onChange={(e) => setEditingRateValue(e.target.value)}
                            className="w-16 rounded border border-teal-500 px-1.5 py-0.5 text-xs font-mono font-bold text-right"
                            aria-label={`Edit rate for ${test.name}`}
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveInlineCatalogRate('test', test.id)}
                            className="p-1 rounded bg-teal-700 text-white"
                            title="Save Price"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingRateId(null)}
                            className="p-1 rounded bg-slate-200 text-slate-700"
                            title="Cancel"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-1">
                            <span className="text-xs font-bold text-slate-900 font-mono">
                              {formatINR(test.standardPrice)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRateId(test.id)
                                setEditingRateValue(String(test.standardPrice))
                              }}
                              className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-teal-700"
                              title="Edit catalog price"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                          </div>
                          {isSelected ? (
                            <span className="text-[10px] font-bold text-emerald-600">Added</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleAddTest(test)}
                              className="text-[10px] text-teal-700 font-semibold hover:underline"
                            >
                              + Add
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>
        </div>

        {/* Right Section (5 cols): Itemized Cart (Editable Prices), Discount, Tax, Payment & Action */}
        <div className="lg:col-span-5 space-y-4">
          <Card className="border-teal-200 shadow-md">
            <CardHeader className="py-3.5 bg-slate-900 text-white flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold text-white flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-teal-400" />
                  <span>Itemized Invoice Cart</span>
                </CardTitle>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {cartItems.length} item(s) • Edit any price below to auto-calculate totals
                </p>
              </div>
              <Badge variant="teal" size="sm">
                INV-{CURRENT_YEAR}
              </Badge>
            </CardHeader>

            <CardContent className="p-4 space-y-4">
              {/* Cart Items List with Editable Prices */}
              <div className="space-y-2.5 max-h-60 overflow-y-auto divide-y divide-slate-100">
                {cartItems.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    Your cart is empty. Add tests from the catalog or use the Customizable Pricing Card above.
                  </div>
                ) : (
                  cartItems.map((item) => {
                    const catalogTest = allTests.find((t) => t.id === item.testId)
                    const catalogPkg = allPackages.find((p) => p.id === item.testId)
                    const catalogPrice = catalogTest?.standardPrice ?? catalogPkg?.price
                    const priceDiffersFromCatalog =
                      catalogPrice !== undefined && catalogPrice !== item.unitPrice

                    return (
                      <div key={item.id} className="pt-2.5 first:pt-0 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <span className="font-semibold text-slate-900 block truncate">
                            {item.description}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-slate-400 font-mono">{item.code}</span>
                            {priceDiffersFromCatalog && (
                              <button
                                type="button"
                                onClick={() => handleSaveCartRateToCatalog(item)}
                                className="text-[10px] text-teal-700 hover:underline font-medium"
                              >
                                Save ₹{item.unitPrice} to Rate Card
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] text-slate-400">₹</span>
                          <input
                            type="number"
                            min={0}
                            value={cartPriceDrafts[item.id] ?? String(item.unitPrice)}
                            onChange={(e) => handleCartItemPriceChange(item.id, e.target.value)}
                            onBlur={() =>
                              setCartPriceDrafts((prev) => {
                                const next = { ...prev }
                                delete next[item.id]
                                return next
                              })
                            }
                            aria-label={`Price for ${item.description}`}
                            className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-600"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                            aria-label={`Remove ${item.description}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>

              {/* Discounts & Calculations Box */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal:</span>
                  <span className="font-mono font-semibold">{formatINR(subtotal)}</span>
                </div>

                {/* Discount input */}
                <div className="flex items-center justify-between gap-3">
                  <label className="text-slate-600 text-xs">Discount (₹):</label>
                  <input
                    type="number"
                    min={0}
                    max={subtotal}
                    value={discountAmount || ''}
                    placeholder="0"
                    onChange={(e) => {
                      setDiscountAmount(Math.min(subtotal, Math.max(0, Number(e.target.value) || 0)))
                      setPaidAmountOverride(null)
                    }}
                    className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-right text-xs font-mono font-bold text-emerald-700 focus:outline-none focus:ring-1 focus:ring-teal-600"
                  />
                </div>

                {/* Tax toggle */}
                <div className="flex items-center justify-between gap-3">
                  <label className="text-slate-600 text-xs">GST / Tax (%):</label>
                  <select
                    value={gstMode}
                    aria-label="GST rate"
                    onChange={(e) => {
                      setGstMode(e.target.value === 'auto' ? 'auto' : Number(e.target.value))
                      setPaidAmountOverride(null)
                    }}
                    className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-right text-xs font-mono focus:outline-none focus:ring-1 focus:ring-teal-600"
                  >
                    <option value="auto">As per test</option>
                    <option value={0}>0% Exempt</option>
                    <option value={5}>5% GST</option>
                    <option value={12}>12% GST</option>
                    <option value={18}>18% GST</option>
                  </select>
                </div>

                <div className="flex justify-between text-slate-600">
                  <span>GST Amount ({taxPercent}%):</span>
                  <span className="font-mono font-semibold">{formatINR(taxAmount)}</span>
                </div>

                {/* Total */}
                <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                  <span className="text-sm font-bold text-slate-900">Total Payable:</span>
                  <span className="text-lg font-black text-teal-900 font-mono">
                    {formatINR(totalAmount)}
                  </span>
                </div>
              </div>

              {/* Payment Method Selector */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-2">
                  Payment Collection Method
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['Cash', 'UPI', 'Card', 'Bank Transfer'] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      className={`p-2 rounded-lg text-xs font-semibold border transition-all text-center ${
                        paymentMethod === method
                          ? 'bg-teal-700 text-white border-teal-800 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>
              </div>

              {/* Payment Amount & Partial Settlement */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Amount Paid Now (₹)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={totalAmount}
                    value={paidAmountInput}
                    onChange={(e) => setPaidAmountOverride(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Balance Due (₹)
                  </label>
                  <div className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm font-mono font-bold text-amber-800">
                    {formatINR(balanceDue)}
                  </div>
                </div>
              </div>

              {/* Transaction Ref / Notes */}
              <div>
                <Input
                  label="Reference / Transaction # (Optional for UPI/Card)"
                  placeholder="e.g. PhonePe UPI ID / Card slip #"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                />
              </div>

              {/* Generate Bill Button */}
              <div className="pt-2">
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full text-sm font-bold shadow-md"
                  icon={<Receipt className="w-4 h-4" />}
                  disabled={cartItems.length === 0 || !selectedPatient || isSubmitting}
                  isLoading={isSubmitting}
                  onClick={handleGenerateBill}
                >
                  Generate Bill & Issue Receipt
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Invoice Viewer / Print / WhatsApp Modal */}
      <InvoiceViewerModal
        invoice={generatedInvoice}
        isOpen={!!generatedInvoice}
        onClose={() => setGeneratedInvoice(null)}
      />

      {/* Quick Patient Registration Modal */}
      <NewPatientModal
        isOpen={newPatientModalOpen}
        onClose={() => setNewPatientModalOpen(false)}
        onSuccess={(created) => setSelectedPatientId(created.id)}
      />
    </div>
  )
}
