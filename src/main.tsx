import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { getFirebaseInstances, initFirebaseAnalytics } from '@/lib/firebase'

// Initialize Firebase App, Auth, Firestore, Storage & Analytics on startup
getFirebaseInstances()
void initFirebaseAnalytics()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
