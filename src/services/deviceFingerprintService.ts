import { DeviceFingerprint } from '@/types'

const DEVICE_ID_KEY = 'sss_lab_device_id'

interface CachedClientHints {
  platform?: string
  platformVersion?: string
  architecture?: string
  model?: string
}

let cachedClientHints: CachedClientHints | null = null

function hashStringFNV1a(input: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0').toUpperCase()
}

function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'DEV-SERVER-0001'
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY)
    if (existing && existing.trim()) return existing.trim()

    let token = ''
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      token = crypto.randomUUID().split('-').slice(0, 2).join('').toUpperCase()
    } else {
      token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`.toUpperCase()
    }
    const generated = `DEV-${token}`
    window.localStorage.setItem(DEVICE_ID_KEY, generated)
    return generated
  } catch {
    return 'DEV-SESSION-FALLBACK'
  }
}

function detectBrowserName(ua: string): string {
  if (/Edg\//i.test(ua)) return 'Microsoft Edge'
  if (/OPR\//i.test(ua) || /Opera/i.test(ua)) return 'Opera'
  if (/Firefox\//i.test(ua)) return 'Mozilla Firefox'
  if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) return 'Google Chrome'
  if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) return 'Safari'
  if (/jsdom/i.test(ua)) return 'JSDOM Test Environment'
  return 'Web Browser'
}

function detectOsDetails(ua: string, platform: string): {
  osName: string
  osVersion: string
  osArchitecture: string
} {
  let osName = 'Unknown OS'
  let osVersion = 'Unknown'
  let osArchitecture = 'x64'

  const hintsPlatform = cachedClientHints?.platform
  const hintsVersion = cachedClientHints?.platformVersion
  const hintsArch = cachedClientHints?.architecture

  if (/Windows/i.test(ua) || /Win/i.test(platform) || hintsPlatform === 'Windows') {
    osName = 'Windows'
    if (hintsVersion) {
      const major = Number.parseInt(hintsVersion.split('.')[0] || '0', 10)
      osVersion = major >= 13 ? `Windows 11 (${hintsVersion})` : `Windows 10 (${hintsVersion})`
    } else if (/Windows NT 10\.0/i.test(ua)) {
      osVersion = 'Windows 10/11 (NT 10.0)'
    } else if (/Windows NT 6\.3/i.test(ua)) {
      osVersion = 'Windows 8.1'
    } else if (/Windows NT 6\.1/i.test(ua)) {
      osVersion = 'Windows 7'
    } else {
      osVersion = 'Windows'
    }
  } else if (/Mac OS X|Macintosh/i.test(ua) || /Mac/i.test(platform) || hintsPlatform === 'macOS') {
    osName = 'macOS'
    const match = ua.match(/Mac OS X ([0-9_]+)/i)
    osVersion = hintsVersion || (match ? `macOS ${match[1].replace(/_/g, '.')}` : 'macOS')
  } else if (/Android/i.test(ua) || hintsPlatform === 'Android') {
    osName = 'Android'
    const match = ua.match(/Android ([0-9.]+)/i)
    osVersion = hintsVersion || (match ? `Android ${match[1]}` : 'Android')
  } else if (/iPhone|iPad|iPod/i.test(ua)) {
    osName = 'iOS'
    osVersion = 'iOS'
  } else if (/Linux/i.test(ua) || /Linux/i.test(platform) || hintsPlatform === 'Linux') {
    osName = 'Linux'
    osVersion = hintsVersion || 'Linux'
  }

  if (hintsArch) {
    osArchitecture = hintsArch
  } else if (/arm64|aarch64/i.test(ua)) {
    osArchitecture = 'arm64'
  } else if (/Win64|x64|x86_64|WOW64|amd64/i.test(ua)) {
    osArchitecture = 'x86_64'
  } else if (platform) {
    osArchitecture = platform
  }

  return { osName, osVersion, osArchitecture }
}

function getWebGlRenderer(): string {
  if (typeof document === 'undefined') return 'no-dom'
  try {
    const canvas = document.createElement('canvas')
    const gl =
      canvas.getContext('webgl') ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null)
    if (!gl) return 'no-webgl'
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info')
    if (!debugInfo) return String(gl.getParameter(gl.RENDERER) || 'webgl')
    const vendor = String(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) || '')
    const renderer = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '')
    return `${vendor}|${renderer}`
  } catch {
    return 'webgl-unavailable'
  }
}

export const deviceFingerprintService = {
  getDeviceIdStorageKey(): string {
    return DEVICE_ID_KEY
  },

  async hydrateHighEntropyHints(): Promise<void> {
    if (typeof navigator === 'undefined') return
    const navWithHints = navigator as Navigator & {
      userAgentData?: {
        platform?: string
        getHighEntropyValues?: (hints: string[]) => Promise<CachedClientHints>
      }
    }
    if (!navWithHints.userAgentData?.getHighEntropyValues) return
    try {
      const hints = await navWithHints.userAgentData.getHighEntropyValues([
        'platform',
        'platformVersion',
        'architecture',
        'model',
      ])
      cachedClientHints = {
        platform: hints.platform || navWithHints.userAgentData.platform,
        platformVersion: hints.platformVersion,
        architecture: hints.architecture,
        model: hints.model,
      }
    } catch {
      // Ignore client hints permission denial cleanly
    }
  },

  getCurrentDeviceFingerprint(): DeviceFingerprint {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : ''
    const rawPlatform = typeof navigator !== 'undefined' ? navigator.platform || '' : 'server'
    const cores = typeof navigator !== 'undefined' ? String(navigator.hardwareConcurrency || 0) : '0'
    const mem =
      typeof navigator !== 'undefined'
        ? String((navigator as Navigator & { deviceMemory?: number }).deviceMemory || 0)
        : '0'
    const screenInfo =
      typeof window !== 'undefined' && window.screen
        ? `${window.screen.width}x${window.screen.height}x${window.screen.colorDepth}`
        : '0x0x0'
    const tz =
      typeof Intl !== 'undefined'
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
        : 'UTC'

    const { osName, osVersion, osArchitecture } = detectOsDetails(ua, rawPlatform)
    const platform = rawPlatform.trim() || osName || 'unknown'
    const browserName = detectBrowserName(ua)
    const webgl = getWebGlRenderer()

    // Hardware + OS binding signature stays stable across runs on the same OS installation,
    // while changing immediately on a different laptop or reinstalled/different OS.
    const rawSignatureInput = [
      osName,
      platform,
      osArchitecture,
      cores,
      mem,
      screenInfo,
      tz,
      webgl,
    ].join('::')

    const hardwareSignature = `OS-SIG-${hashStringFNV1a(rawSignatureInput)}`
    const deviceId = getOrCreateDeviceId()
    const deviceLabel = `${osVersion} • ${browserName}`

    return {
      deviceId,
      osName,
      osVersion,
      osArchitecture,
      browserName,
      platform,
      hardwareSignature,
      deviceLabel,
      userAgent: ua,
    }
  },
}
