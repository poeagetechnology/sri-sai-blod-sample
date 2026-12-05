import React from 'react'
import { RouterProvider } from 'react-router-dom'
import { AuthProvider } from '@/context/AuthContext'
import { LaboratoryProvider } from '@/context/LaboratoryContext'
import { ErrorBoundary } from '@/components/ui/ErrorBoundary'
import { router } from '@/router'

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <LaboratoryProvider>
          <RouterProvider router={router} />
        </LaboratoryProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}

export default App
