import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, useLocation } from 'react-router-dom'
import App from './App'
import { AuthProvider } from '@/contexts/AuthContext'
import { LanguageProvider, getStoredLanguage } from '@/contexts/LanguageContext'
import { loadLanguage } from '@/lib/i18n'
import { NotificationProvider } from '@/contexts/NotificationContext'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { getAccessToken } from '@/api/client'
import './styles/app.css'

// Keep remote font CSS off the render-blocking path, even under a strict script CSP.
const fonts = document.getElementById('web-fonts')
if (fonts) fonts.media = 'all'

function preconnectApi() {
  const base = import.meta.env.VITE_API_BASE_URL
  if (!base || document.getElementById('api-connection')) return
  const url = URL.parse?.(base, location.href)
  if (!url || url.protocol !== 'https:' || url.origin === location.origin) return
  const hint = document.createElement('link')
  hint.id = 'api-connection'
  hint.rel = 'preconnect'
  hint.crossOrigin = 'anonymous'
  hint.href = url.origin
  document.head.append(hint)
}

function RoutedLanguageProvider({ children }) {
  const { pathname } = useLocation()
  React.useEffect(() => prepareRoute(pathname), [pathname])
  const landingOnly = pathname === '/' && !getAccessToken()
  return <LanguageProvider landingOnly={landingOnly}>{children}</LanguageProvider>
}

// Start non-landing reads together, including navigation from the public hero.
function prepareRoute(pathname) {
  const signedIn = Boolean(getAccessToken())
  if (pathname === '/' && !signedIn) return
  preconnectApi()
  loadLanguage(getStoredLanguage()).catch(() => {})
  // Speculative imports only. The router still handles errors and retries.
  if (signedIn && pathname === '/dashboard') {
    import('./components/layout/AppLayout').catch(() => {})
    import('./pages/DashboardPage').catch(() => {})
  } else if (!signedIn && ['/login', '/auth/sign-in'].includes(pathname)) {
    import('./pages/LoginPage').catch(() => {})
  } else if (!signedIn && ['/sign-up', '/auth/sign-up'].includes(pathname)) {
    import('./pages/SignUpPage').catch(() => {})
  }
}

prepareRoute(window.location.pathname)

// Automatically reload the page when a dynamic chunk fails to load due to a new build / deployment
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    console.warn('[Vite] Preload error detected, reloading page with latest build...', event)
    window.location.reload()
  })
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <RoutedLanguageProvider>
          <AuthProvider>
            <NotificationProvider>
              <App />
            </NotificationProvider>
          </AuthProvider>
        </RoutedLanguageProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>
)
