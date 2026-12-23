import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './hooks/useAuth'
import { FriendsProvider } from './hooks/useFriends'
import { PulsosProvider } from './hooks/usePulsos'
import { nextFromSearch, safeInvitePath } from './lib/authRedirect'
import { hasSeenOnboarding, onboardingContinuePath, onboardingEntryPath } from './lib/onboarding'
import Home from './pages/Home'
import CirculoExpandido from './pages/CirculoExpandido'
import Login from './pages/Login'
import Cadastro from './pages/Cadastro'
import Onboarding from './pages/Onboarding'
import AuthCallback from './pages/AuthCallback'
import AdicionarAmigo from './pages/AdicionarAmigo'
import Convite from './pages/Convite'
import CriarPulso from './pages/CriarPulso'
import ConfigurarCirculos from './pages/ConfigurarCirculos'
import ConfigurarNotificacoes from './pages/ConfigurarNotificacoes'
import Perfil from './pages/Perfil'
import OfflineBanner from './components/OfflineBanner'
import PwaInstallBanner from './components/PwaInstallBanner'
import PushSubscriptionSync from './components/PushSubscriptionSync'
import { NotificationPrefsProvider } from './hooks/useNotificationPreferences'
import { ConnectionRequestsProvider } from './hooks/useConnectionRequests'

function LoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f8f4ee] text-sm font-medium uppercase tracking-[0.2em] text-[#7c6a5f]">
      Carregando círculo...
    </div>
  )
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return <LoadingScreen />
  }

  if (user) return children

  const next = safeInvitePath(location.pathname) ? location.pathname : ''
  return <Navigate to={next ? `/login?next=${encodeURIComponent(next)}` : '/login'} replace />
}

function GuestRoute({ children }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return <LoadingScreen />
  }

  const next = nextFromSearch(location.search) || '/'
  return user ? <Navigate to={next} replace /> : children
}

function AppRoutes() {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return <LoadingScreen />
  }

  const onOnboarding = location.pathname === '/onboarding'
  const onAuthCallback = location.pathname.startsWith('/auth/callback')

  if (user && onOnboarding) {
    const after = onboardingContinuePath(location.search)
    return <Navigate to={safeInvitePath(after) || '/'} replace />
  }

  if (!user && !hasSeenOnboarding() && !onOnboarding && !onAuthCallback) {
    const next = onboardingEntryPath(location.pathname, location.search)
    return <Navigate to={`/onboarding?next=${encodeURIComponent(next)}`} replace />
  }

  return (
    <Routes>
              <Route path="/onboarding" element={<Onboarding />} />
              <Route
                path="/login"
                element={
                  <GuestRoute>
                    <Login />
                  </GuestRoute>
                }
              />
              <Route
                path="/cadastro"
                element={
                  <GuestRoute>
                    <Cadastro />
                  </GuestRoute>
                }
              />
              <Route path="/auth/callback" element={<AuthCallback />} />
              <Route path="/convite/:token" element={<Convite />} />
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <Home />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/circulo-expandido"
                element={
                  <ProtectedRoute>
                    <CirculoExpandido />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/adicionar-amigo"
                element={
                  <ProtectedRoute>
                    <AdicionarAmigo />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/criar-pulso"
                element={
                  <ProtectedRoute>
                    <CriarPulso />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/configurar-circulos"
                element={
                  <ProtectedRoute>
                    <ConfigurarCirculos />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/configurar-notificacoes"
                element={
                  <ProtectedRoute>
                    <ConfigurarNotificacoes />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/perfil"
                element={
                  <ProtectedRoute>
                    <Perfil />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/perfil/:userId"
                element={
                  <ProtectedRoute>
                    <Perfil />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <FriendsProvider>
        <NotificationPrefsProvider>
          <PulsosProvider>
            <ConnectionRequestsProvider>
              <BrowserRouter>
                <OfflineBanner />
                <PushSubscriptionSync />
                <AppRoutes />
                <PwaInstallBanner />
              </BrowserRouter>
            </ConnectionRequestsProvider>
          </PulsosProvider>
        </NotificationPrefsProvider>
      </FriendsProvider>
    </AuthProvider>
  )
}
