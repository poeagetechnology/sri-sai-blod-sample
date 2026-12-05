import { KycLookupResult } from '@/types'
import { storage } from '@/lib/storage'
import { getFirebaseFunctionsBaseUrl, isFirebaseConfigured } from '@/lib/firebase'
import { auditService } from './auditService'
import { firebaseBackendService } from './firebaseBackendService'

function readKycEndpoint(): string {
  const nodeEnv = typeof process !== 'undefined' && process.env ? process.env : undefined
  const viteEnv =
    typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, string | undefined> }).env
      ? (import.meta as { env?: Record<string, string | undefined> }).env
      : undefined
  const explicit = String(
    (nodeEnv && Object.prototype.hasOwnProperty.call(nodeEnv, 'VITE_KYC_API_ENDPOINT')
      ? nodeEnv.VITE_KYC_API_ENDPOINT
      : viteEnv?.VITE_KYC_API_ENDPOINT) ?? ''
  ).trim()
  if (explicit) return explicit

  const fnBase = getFirebaseFunctionsBaseUrl()
  if (isFirebaseConfigured() && fnBase) {
    return `${fnBase.replace(/\/$/, '')}/kyc/aadhaar-lookup`
  }
  return ''
}

export const kycService = {
  isKycProviderConfigured(): boolean {
    return Boolean(readKycEndpoint())
  },

  getKycFeasibilityInfo(): {
    providerConfigured: boolean
    endpoint: string
    summary: string
    complianceNote: string
    estimatedCostNote: string
  } {
    const endpoint = readKycEndpoint()
    return {
      providerConfigured: Boolean(endpoint),
      endpoint,
      summary:
        'Aadhaar Name & Address auto-fetch requires licensed KUA / GSP KYC API integration + explicit resident OTP consent.',
      complianceNote:
        'Under UIDAI Aadhaar Act regulations, Name & Address cannot be queried from a phone number alone without the patient providing Aadhaar/VID + OTP consent.',
      estimatedCostNote:
        'Indicative aggregator onboarding & e-KYC API fee check pending approval with Vignesh anna (typical licensed KYC gateways charge per verified OTP session plus setup/compliance fees).',
    }
  },

  async lookupAadhaarByPhone(
    mobileNumber: string,
    options?: { aadhaarOrVid?: string; otp?: string; actorName?: string }
  ): Promise<KycLookupResult> {
    const cleanPhone = mobileNumber.replace(/\D/g, '').slice(0, 10)
    const actorName = options?.actorName || 'Receptionist'

    if (cleanPhone.length !== 10) {
      return {
        success: false,
        source: 'consent_required',
        phoneNumber: cleanPhone,
        requiresOtpConsent: true,
        providerConfigured: this.isKycProviderConfigured(),
        message: 'Enter a valid 10-digit mobile number first.',
      }
    }

    const endpoint = readKycEndpoint()
    if (endpoint && isFirebaseConfigured() && firebaseBackendService.isConfigured()) {
      const remote = await firebaseBackendService.endpoints.lookupKycByPhoneOrAadhaar({
        mobileNumber: cleanPhone,
        aadhaarOrVid: options?.aadhaarOrVid,
        otp: options?.otp,
      })
      if (remote.ok && remote.data) {
        auditService.log(
          actorName,
          'receptionist',
          'KYC_LOOKUP',
          'KYC',
          cleanPhone,
          `Aadhaar/KYC lookup via backend (${remote.data.source}) for mobile ******${cleanPhone.slice(-4)}`
        )
        return remote.data
      }
    } else if (endpoint && typeof fetch === 'function') {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mobileNumber: cleanPhone,
            aadhaarOrVid: options?.aadhaarOrVid,
            otp: options?.otp,
          }),
        })
        if (res.ok) {
          const data = (await res.json()) as KycLookupResult
          auditService.log(
            actorName,
            'receptionist',
            'KYC_LOOKUP',
            'KYC',
            cleanPhone,
            `Aadhaar/KYC lookup via external KYC endpoint for mobile ******${cleanPhone.slice(-4)}`
          )
          return data
        }
      } catch {
        // Fall through cleanly to verified lab phone lookup + consent notice
      }
    }

    // Verified lab patient directory fallback when repeat mobile number is already on file
    const existingPatient = storage
      .getPatients()
      .find((p) => p.mobileNumber.replace(/\D/g, '').slice(-10) === cleanPhone)

    if (existingPatient) {
      auditService.log(
        actorName,
        'receptionist',
        'KYC_PHONE_MATCH',
        'KYC',
        existingPatient.patientId,
        `Auto-filled verified lab profile for phone ******${cleanPhone.slice(-4)} (${existingPatient.patientId})`
      )
      return {
        success: true,
        source: 'verified_lab_record',
        phoneNumber: cleanPhone,
        fullName: existingPatient.fullName,
        address: existingPatient.address,
        city: existingPatient.city,
        pincode: existingPatient.pincode,
        gender: existingPatient.gender,
        requiresOtpConsent: !endpoint,
        providerConfigured: Boolean(endpoint),
        message: `Auto-filled Name & Address from existing verified lab record (${existingPatient.patientId}). Note: external UIDAI Aadhaar e-KYC requires licensed KYC API & resident OTP consent.`,
      }
    }

    auditService.log(
      actorName,
      'receptionist',
      'KYC_CONSENT_REQUIRED',
      'KYC',
      cleanPhone,
      `Aadhaar auto-fetch requested for ******${cleanPhone.slice(-4)} — UIDAI OTP KYC API integration pending`
    )

    return {
      success: false,
      source: 'consent_required',
      phoneNumber: cleanPhone,
      requiresOtpConsent: true,
      providerConfigured: Boolean(endpoint),
      message:
        'Aadhaar lookup requires a licensed KYC API (KUA/GSP) + Aadhaar/VID OTP consent from the patient. Verify KYC API pricing & onboarding with Vignesh anna, or enter Name & Address manually.',
    }
  },
}
