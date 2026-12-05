import React from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'

export const ProtectedRoute: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated } = useAuth()
  const location = useLocation()

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return children ? <>{children}</> : <Outlet />
}

export const AdminOnlyRoute: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, currentUser, session } = useAuth()
  const location = useLocation()

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  if (currentUser.role !== 'admin' || !session?.twoFactorVerified) {
    return <Navigate to="/" replace />
  }

  return children ? <>{children}</> : <Outlet />
}

export const PermissionRoute: React.FC<{
  permission: string
  children?: React.ReactNode
}> = ({ permission, children }) => {
  const { isAuthenticated, hasPermission } = useAuth()
  const location = useLocation()

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  if (!hasPermission(permission)) {
    return <Navigate to="/" replace />
  }

  return children ? <>{children}</> : <Outlet />
}

export const PublicOnlyRoute: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated } = useAuth()
  const location = useLocation()

  if (isAuthenticated) {
    const fromState = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from
    const target =
      fromState?.pathname && fromState.pathname !== '/login'
        ? `${fromState.pathname}${fromState.search ?? ''}`
        : '/'
    return <Navigate to={target} replace />
  }

  return children ? <>{children}</> : <Outlet />
}
