import React, { Suspense } from 'react'

export const RouteLoader: React.FC = () => (
  <div className="min-h-[40vh] flex items-center justify-center p-6 text-xs text-slate-500">
    <div className="flex items-center gap-2.5">
      <span className="w-4 h-4 rounded-full border-2 border-teal-600/30 border-t-teal-600 animate-spin" />
      <span>Loading clinical module...</span>
    </div>
  </div>
)

export const LazyPage: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Suspense fallback={<RouteLoader />}>{children}</Suspense>
)
