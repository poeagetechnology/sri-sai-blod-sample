import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import {
  AccountRegistrationInput,
  AccountRegistrationResult,
  AuthSession,
  LoginResult,
  StaffUser,
  TwoFactorChallenge,
  UserRole,
} from '@/types'
import { storage } from '@/lib/storage'
import { SEED_USERS } from '@/lib/seedData'
import { checkRolePermission } from '@/lib/rbac'
import { authService } from '@/services/authService'
import { deviceFingerprintService } from '@/services/deviceFingerprintService'
import { firebaseBackendService } from '@/services/firebaseBackendService'

interface AuthContextType {
  currentUser: StaffUser
  isAuthenticated: boolean
  session: AuthSession | null
  users: StaffUser[]
  switchUser: (userId: string) => void
  switchRole: (role: UserRole) => void
  hasPermission: (permission: string) => boolean
  login: (identifier: string, password: string, rememberMe?: boolean) => LoginResult
  registerAccount: (input: AccountRegistrationInput) => AccountRegistrationResult
  verifyTwoFactor: (challengeId: string, code: string) => LoginResult
  resendTwoFactor: (challengeId: string) => TwoFactorChallenge | null
  logout: () => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [initialAuth] = useState(() => authService.getActiveSession())
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => Boolean(initialAuth))
  const [session, setSession] = useState<AuthSession | null>(() => initialAuth?.session ?? null)
  const [currentUser, setCurrentUserState] = useState<StaffUser>(
    () => initialAuth?.user ?? storage.getCurrentUser()
  )
  const [users, setUsers] = useState<StaffUser[]>(() => storage.getUsers() || SEED_USERS)

  const syncAuthFromStorage = useCallback(() => {
    setUsers(storage.getUsers() || SEED_USERS)
    const active = authService.getActiveSession()
    if (active) {
      setIsAuthenticated(true)
      setSession(active.session)
      setCurrentUserState(active.user)
    } else {
      setIsAuthenticated(false)
      setSession(null)
    }
  }, [])

  useEffect(() => {
    void deviceFingerprintService.hydrateHighEntropyHints()

    const handleStorageUpdate = (e: Event) => {
      const customEvent = e as CustomEvent
      if (customEvent.detail?.key === 'sss_lab_current_user') {
        const active = authService.getActiveSession()
        if (active) {
          setCurrentUserState(active.user)
        }
      } else if (
        customEvent.detail?.key === 'sss_lab_users' ||
        customEvent.detail?.key === 'sss_lab_approved_devices' ||
        customEvent.detail?.key === 'sss_lab_security_policy'
      ) {
        syncAuthFromStorage()
      }
    }

    const handleNativeStorage = (e: StorageEvent) => {
      if (
        e.key === authService.getSessionStorageKey() ||
        e.key === 'sss_lab_approved_devices' ||
        e.key === 'sss_lab_security_policy' ||
        e.key === null
      ) {
        syncAuthFromStorage()
      }
    }

    const handleWindowFocus = () => {
      syncAuthFromStorage()
    }

    window.addEventListener('sss_lab_storage_update', handleStorageUpdate)
    window.addEventListener('storage', handleNativeStorage)
    window.addEventListener('focus', handleWindowFocus)
    return () => {
      window.removeEventListener('sss_lab_storage_update', handleStorageUpdate)
      window.removeEventListener('storage', handleNativeStorage)
      window.removeEventListener('focus', handleWindowFocus)
    }
  }, [syncAuthFromStorage])

  const switchUser = (userId: string) => {
    const target = users.find((u) => u.id === userId)
    if (!target) return
    // Prevent non-admin sessions from escalating to Super Admin without 2FA
    if (target.role === 'admin' && session && !session.twoFactorVerified) {
      return
    }
    storage.setCurrentUser(target)
    setCurrentUserState(target)
    const updatedSession = authService.updateActiveSessionUser(target)
    if (updatedSession) {
      setSession(updatedSession)
    }
  }

  const switchRole = (role: UserRole) => {
    // Only an active 2FA-verified Super Admin session may preview other roles or return to admin
    if (role === 'admin' && session && !session.twoFactorVerified) {
      return
    }
    const existing = users.find((u) => u.role === role)
    const target: StaffUser =
      existing || {
        ...currentUser,
        role,
        title: `${role.charAt(0).toUpperCase()}${role.slice(1)} Preview`,
      }
    storage.setCurrentUser(target)
    setCurrentUserState(target)
    const updatedSession = authService.updateActiveSessionUser(target)
    if (updatedSession) {
      setSession(updatedSession)
    }
  }

  const hasPermission = (perm: string): boolean => {
    return checkRolePermission(currentUser.role, perm)
  }

  const login = (identifier: string, password: string, rememberMe = true): LoginResult => {
    const result = authService.authenticate(identifier, password, rememberMe)
    if (result.success && result.user && result.session) {
      setIsAuthenticated(true)
      setSession(result.session)
      setCurrentUserState(result.user)
    }
    return result
  }

  const registerAccount = (input: AccountRegistrationInput): AccountRegistrationResult => {
    const result = authService.registerAccount(input)
    setUsers(storage.getUsers() || SEED_USERS)
    if (result.success && result.user && result.session) {
      setIsAuthenticated(true)
      setSession(result.session)
      setCurrentUserState(result.user)
    }
    return result
  }

  const verifyTwoFactor = (challengeId: string, code: string): LoginResult => {
    const result = authService.verifyTwoFactorLogin(challengeId, code)
    if (result.success && result.user && result.session) {
      setIsAuthenticated(true)
      setSession(result.session)
      setCurrentUserState(result.user)
    }
    return result
  }

  const resendTwoFactor = (challengeId: string): TwoFactorChallenge | null => {
    return authService.resendTwoFactorLogin(challengeId)
  }

  const logout = () => {
    authService.clearSession(isAuthenticated ? currentUser : undefined)
    void firebaseBackendService.signOutFirebase()
    setIsAuthenticated(false)
    setSession(null)
  }

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        isAuthenticated,
        session,
        users,
        switchUser,
        switchRole,
        hasPermission,
        login,
        registerAccount,
        verifyTwoFactor,
        resendTwoFactor,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within an AuthProvider')
  return context
}
