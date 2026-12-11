import React, { useState, useMemo } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { patientService } from '@/services/patientService'
import { kycService } from '@/services/kycService'
import { useLaboratory } from '@/context/LaboratoryContext'
import { useAuth } from '@/context/AuthContext'
import { Patient, PatientType } from '@/types'
import { AlertCircle, Users, Phone, MapPin, ShieldCheck } from 'lucide-react'
import { formatPatientLocation, normalizePatientName } from '@/lib/utils'

interface NewPatientModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess?: (patient: Patient) => void
}

export const NewPatientModal: React.FC<NewPatientModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const { patients, refreshData } = useLaboratory()
  const { currentUser } = useAuth()

  const [patientType, setPatientType] = useState<PatientType>('OP')
  const [fullName, setFullName] = useState('')
  const [mobileNumber, setMobileNumber] = useState('')
  const [whatsappNumber, setWhatsappNumber] = useState('')
  const [age, setAge] = useState<number | ''>('')
  const [ageUnit, setAgeUnit] = useState<'years' | 'months' | 'days'>('years')
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Male')
  const [address, setAddress] = useState('')
  const [city, setCity] = useState('Appakudal')
  const [pincode, setPincode] = useState('638315')
  const [email, setEmail] = useState('')
  const [referredByDoctor, setReferredByDoctor] = useState('Dr. S. Mohan MBBS, Appakudal Clinic')
  const [clinicalNotes, setClinicalNotes] = useState('')
  const [sameAsMobile, setSameAsMobile] = useState(true)
  const [duplicateWarning, setDuplicateWarning] = useState<Patient | null>(null)
  const [kycStatus, setKycStatus] = useState<{
    tone: 'success' | 'info'
    text: string
  } | null>(null)
  const [isLookingUpKyc, setIsLookingUpKyc] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const sameNameMatches = useMemo(() => {
    const clean = normalizePatientName(fullName)
    if (clean.length < 2) return []
    return patients.filter((p) => normalizePatientName(p.fullName) === clean)
  }, [fullName, patients])

  const handleMobileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '').slice(0, 10)
    setMobileNumber(val)
    if (sameAsMobile) {
      setWhatsappNumber(val)
    }

    if (val.length === 10) {
      const dup = patientService.checkDuplicateMobile(val)
      if (dup) {
        setDuplicateWarning(dup)
      } else {
        setDuplicateWarning(null)
      }
    } else {
      setDuplicateWarning(null)
    }
  }

  const handleUseExistingPatient = (existing: Patient) => {
    onClose()
    if (onSuccess) onSuccess(existing)
  }

  const handleAadhaarKycLookup = async () => {
    setIsLookingUpKyc(true)
    try {
      const res = await kycService.lookupAadhaarByPhone(mobileNumber, {
        actorName: currentUser.name,
      })
      if (res.success) {
        if (res.fullName) setFullName(res.fullName)
        if (res.address) setAddress(res.address)
        if (res.city) setCity(res.city)
        if (res.pincode) setPincode(res.pincode)
        if (res.gender) setGender(res.gender)
        setKycStatus({ tone: 'success', text: res.message })
      } else {
        setKycStatus({ tone: 'info', text: res.message })
      }
    } finally {
      setIsLookingUpKyc(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!fullName.trim() || !mobileNumber || !age) return

    setIsSubmitting(true)
    try {
      const created = patientService.createPatient(
        {
          patientType,
          fullName: fullName.trim(),
          mobileNumber,
          whatsappNumber: sameAsMobile ? mobileNumber : whatsappNumber,
          age: Number(age),
          ageUnit,
          gender,
          address: address.trim() || 'Appakudal',
          city: city.trim() || 'Appakudal',
          pincode: pincode.trim() || '638315',
          email: email.trim() || undefined,
          referredByDoctor: referredByDoctor.trim() || 'Self / Walk-in',
          clinicalNotes: clinicalNotes.trim() || undefined,
          communicationConsent: true,
        },
        currentUser.name
      )

      refreshData()
      setIsSubmitting(false)
      onClose()
      if (onSuccess) onSuccess(created)

      // Reset form
      setPatientType('OP')
      setFullName('')
      setMobileNumber('')
      setWhatsappNumber('')
      setAge('')
      setAddress('')
      setDuplicateWarning(null)
    } catch (err) {
      console.error(err)
      setIsSubmitting(false)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Register New Patient"
      subtitle="Enter patient demographics. Verify phone number and location/address if another patient shares the same name."
      maxWidth="2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Duplicate Phone Warning Banner */}
        {duplicateWarning && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-900 text-xs">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">
                  Existing Patient Found for Phone {duplicateWarning.mobileNumber}: {duplicateWarning.fullName} ({duplicateWarning.patientId})
                </p>
                <p className="text-amber-700 mt-0.5">
                  Location: {formatPatientLocation(duplicateWarning)} • {duplicateWarning.age} Y / {duplicateWarning.gender}
                </p>
              </div>
            </div>
            {onSuccess && (
              <Button
                type="button"
                size="xs"
                variant="teal"
                onClick={() => handleUseExistingPatient(duplicateWarning)}
              >
                Select Existing
              </Button>
            )}
          </div>
        )}

        {/* Duplicate Name Differentiation Info Banner */}
        {sameNameMatches.length > 0 && (
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-blue-950 text-xs space-y-2">
            <div className="flex items-center gap-2 font-semibold">
              <Users className="w-4 h-4 text-blue-600 shrink-0" />
              <span>
                {sameNameMatches.length} existing patient(s) named "{fullName.trim()}" — Differentiate by Phone & Address:
              </span>
            </div>
            <div className="space-y-1.5 max-h-28 overflow-y-auto">
              {sameNameMatches.map((match) => (
                <div
                  key={match.id}
                  className="p-2 bg-white rounded-lg border border-blue-200 flex items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-semibold text-slate-900">{match.fullName}</span>
                    <Badge variant="slate" size="sm" className="ml-2">{match.patientId}</Badge>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 mt-0.5">
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Phone className="w-3 h-3 text-teal-600" />
                        {match.mobileNumber}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-teal-600" />
                        {formatPatientLocation(match)}
                      </span>
                    </div>
                  </div>
                  {onSuccess && (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => handleUseExistingPatient(match)}
                    >
                      Select
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Patient Type: Out-Patient / In-Patient */}
        <fieldset>
          <legend className="text-xs font-semibold text-slate-700 mb-1.5">
            Patient Type <span className="text-rose-500">*</span>
          </legend>
          <div className="flex gap-2">
            {(['OP', 'IP'] as const).map((type) => (
              <label
                key={type}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                  patientType === type
                    ? 'bg-teal-50 border-teal-500 text-teal-900'
                    : 'bg-white border-slate-300 text-slate-600'
                }`}
              >
                <input
                  type="radio"
                  name="patientType"
                  value={type}
                  checked={patientType === type}
                  onChange={() => setPatientType(type)}
                  className="text-teal-600 focus:ring-teal-500"
                />
                <span>{type === 'OP' ? 'OP (Out-Patient)' : 'IP (In-Patient)'}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {/* Row 1: Full Name & Mobile */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Full Name"
            placeholder="e.g. Murugesan V."
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
          <div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Input
                  label="Primary Mobile Number"
                  placeholder="10-digit mobile number"
                  value={mobileNumber}
                  onChange={handleMobileChange}
                  maxLength={10}
                  required
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                isLoading={isLookingUpKyc}
                disabled={mobileNumber.length !== 10 || isLookingUpKyc}
                onClick={handleAadhaarKycLookup}
                icon={<ShieldCheck className="w-3.5 h-3.5 text-teal-700" />}
                title="Auto-fetch verified Name & Address via Aadhaar / KYC API"
              >
                Fetch Aadhaar / KYC
              </Button>
            </div>
            {kycStatus && (
              <p
                role="status"
                className={`mt-1.5 text-[11px] rounded-lg px-2.5 py-1.5 border ${
                  kycStatus.tone === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                {kycStatus.text}
              </p>
            )}
          </div>
        </div>

        {/* Row 2: WhatsApp Number */}
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700">
              WhatsApp Communication Number
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={sameAsMobile}
                onChange={(e) => {
                  setSameAsMobile(e.target.checked)
                  if (e.target.checked) setWhatsappNumber(mobileNumber)
                }}
                className="rounded text-teal-600 focus:ring-teal-500"
              />
              <span>Same as mobile</span>
            </label>
          </div>
          {!sameAsMobile && (
            <Input
              placeholder="WhatsApp number with country code"
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value.replace(/\D/g, ''))}
              maxLength={12}
            />
          )}
          <p className="text-[11px] text-slate-500">
            Official bills and verified test reports will be dispatched to this WhatsApp contact.
          </p>
        </div>

        {/* Row 3: Age & Gender */}
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-1">
            <Input
              label="Age"
              type="number"
              placeholder="Age"
              min={0}
              max={120}
              value={age}
              onChange={(e) => setAge(e.target.value ? Number(e.target.value) : '')}
              required
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">Unit</label>
            <select
              value={ageUnit}
              onChange={(e) => setAgeUnit(e.target.value as 'years' | 'months' | 'days')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="years">Years</option>
              <option value="months">Months</option>
              <option value="days">Days</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">Gender</label>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value as 'Male' | 'Female' | 'Other')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </div>
        </div>

        {/* Row 4: Referring Doctor */}
        <div>
          <Input
            label="Referred By Doctor / Clinic"
            placeholder="e.g. Dr. S. Mohan MBBS / Self / Walk-in"
            value={referredByDoctor}
            onChange={(e) => setReferredByDoctor(e.target.value)}
          />
        </div>

        {/* Row 5: Address, City, PIN */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <Input
              label="Street / Area Address"
              placeholder="Door No, Street / Landmark"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>
          <div>
            <Input
              label="City / Village"
              placeholder="Appakudal"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </div>
          <div>
            <Input
              label="Pincode"
              placeholder="638315"
              value={pincode}
              onChange={(e) => setPincode(e.target.value)}
            />
          </div>
        </div>

        {/* Clinical notes */}
        <div>
          <Input
            label="Clinical Indications / Patient Complaints (Optional)"
            placeholder="e.g. 3-day fever, diabetic checkup, fasting state"
            value={clinicalNotes}
            onChange={(e) => setClinicalNotes(e.target.value)}
          />
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting}>
            Save & Register Patient
          </Button>
        </div>
      </form>
    </Modal>
  )
}
