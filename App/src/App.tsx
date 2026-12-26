import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router'
import { AuthProvider } from './auth/AuthProvider'
import { DataProvider } from './data/DataProvider'
import { FeatureFlagsProvider } from './lib/FeatureFlagsProvider'
import { MetricsProvider } from './lib/MetricsProvider'
import { SyncBattlesProvider } from './lib/SyncBattlesProvider'
import { ProtectedRoute } from './auth/ProtectedRoute'
import { AdminRoute } from './auth/AdminRoute'
import { FeatureFlagRoute } from './components/FeatureFlagRoute'
import { SyncBattlesGuard } from './components/SyncBattlesGuard'
import { Layout } from './components/Layout'
import { Spinner } from './components/Spinner'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'
import { HomePage } from './pages/HomePage'
import { MyMonsterPage } from './pages/MyMonsterPage'
import { UserCardPage } from './pages/UserCardPage'

const MyQrPage = lazy(() => import('./pages/MyQrPage').then(m => ({ default: m.MyQrPage })))
const ScanPage = lazy(() => import('./pages/ScanPage').then(m => ({ default: m.ScanPage })))
const ContactsPage = lazy(() => import('./pages/ContactsPage').then(m => ({ default: m.ContactsPage })))
const BattlePage = lazy(() => import('./pages/BattlePage').then(m => ({ default: m.BattlePage })))
const ChallengeWaitingPage = lazy(() => import('./pages/ChallengeWaitingPage').then(m => ({ default: m.ChallengeWaitingPage })))
const SyncBattlePage = lazy(() => import('./pages/SyncBattlePage').then(m => ({ default: m.SyncBattlePage })))
const AchievementsPage = lazy(() => import('./pages/AchievementsPage').then(m => ({ default: m.AchievementsPage })))
const TalkCheckInPage = lazy(() => import('./pages/TalkCheckInPage').then(m => ({ default: m.TalkCheckInPage })))
const QrInfoPage = lazy(() => import('./pages/QrInfoPage').then(m => ({ default: m.QrInfoPage })))
const RankingsPage = lazy(() => import('./pages/RankingsPage').then(m => ({ default: m.RankingsPage })))
const PublicDashboardPage = lazy(() => import('./pages/PublicDashboardPage').then(m => ({ default: m.PublicDashboardPage })))
const PublicResultsPage = lazy(() => import('./pages/PublicResultsPage').then(m => ({ default: m.PublicResultsPage })))
const AdminPage = lazy(() => import('./pages/AdminPage').then(m => ({ default: m.AdminPage })))
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage').then(m => ({ default: m.AdminUsersPage })))
const AdminFlagsPage = lazy(() => import('./pages/AdminFlagsPage').then(m => ({ default: m.AdminFlagsPage })))
const AdminLayout = lazy(() => import('./components/admin/AdminLayout').then(m => ({ default: m.AdminLayout })))
const AdminAchievements = lazy(() => import('./components/admin/AdminAchievements').then(m => ({ default: m.AdminAchievements })))
const AdminObjects = lazy(() => import('./components/admin/AdminObjects').then(m => ({ default: m.AdminObjects })))
const AdminQrs = lazy(() => import('./components/admin/AdminQrs').then(m => ({ default: m.AdminQrs })))
const InventoryPage = lazy(() => import('./pages/InventoryPage').then(m => ({ default: m.InventoryPage })))
const MissionsPage = lazy(() => import('./pages/MissionsPage').then(m => ({ default: m.MissionsPage })))
const DevSeedPage = lazy(() => import('./pages/DevSeedPage').then(m => ({ default: m.DevSeedPage })))
const RehearsalPage = lazy(() => import('./pages/RehearsalPage').then(m => ({ default: m.RehearsalPage })))

function LazyFallback() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <Spinner size={48} />
    </div>
  )
}

function useViewportReset() {
  // Mitiga el viewport "encogido" en iOS al volver de OAuth/auto-zoom.
  useEffect(() => {
    const meta = document.querySelector('meta[name="viewport"]')
    const content = meta?.getAttribute('content') ?? 'width=device-width, initial-scale=1.0'
    const reset = () => {
      window.scrollTo(0, 0)
      meta?.setAttribute('content', content + ',maximum-scale=1')
      window.setTimeout(() => meta?.setAttribute('content', content), 60)
    }
    reset()
    window.addEventListener('pageshow', reset)
    return () => window.removeEventListener('pageshow', reset)
  }, [])
}

export default function App() {
  useViewportReset()
  return (
    <BrowserRouter>
      <DataProvider>
        <FeatureFlagsProvider>
          <AuthProvider>
            <MetricsProvider>
              <SyncBattlesProvider>
                <Suspense fallback={<LazyFallback />}>
                  <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/dashboard" element={<PublicDashboardPage />} />
                  <Route path="/dashboard-public-results" element={<PublicResultsPage />} />
                  <Route path="/" element={
                    <ProtectedRoute>
                      <Layout><HomePage /></Layout>
                    </ProtectedRoute>
                  } />
                  <Route path="/qr" element={
                    <ProtectedRoute>
                      <Layout><MyQrPage /></Layout>
                    </ProtectedRoute>
                  } />
                  <Route path="/my-monster" element={
                    <ProtectedRoute>
                      <Layout><MyMonsterPage /></Layout>
                    </ProtectedRoute>
                  } />
                  <Route path="/scan" element={
                    <ProtectedRoute>
                      <Layout><ScanPage /></Layout>
                    </ProtectedRoute>
                  } />
                  <Route path="/user/:id" element={
                    <ProtectedRoute>
                      <Layout><UserCardPage /></Layout>
                    </ProtectedRoute>
                  } />
                  <Route path="/contacts" element={
                    <ProtectedRoute>
                      <Layout><ContactsPage /></Layout>
                    </ProtectedRoute>
                  } />
                  <Route path="/battle/waiting/:roomId" element={
                    <ProtectedRoute>
                      <SyncBattlesGuard>
                        <ChallengeWaitingPage />
                      </SyncBattlesGuard>
                    </ProtectedRoute>
                  } />
                  <Route path="/battle/sync/:roomId" element={
                    <ProtectedRoute>
                      <SyncBattlesGuard>
                        <SyncBattlePage />
                      </SyncBattlesGuard>
                    </ProtectedRoute>
                  } />
                  <Route path="/battle/:id" element={
                    <ProtectedRoute>
                      <BattlePage />
                    </ProtectedRoute>
                  } />
                  <Route path="/achievements" element={
                    <ProtectedRoute>
                      <Layout><AchievementsPage /></Layout>
                    </ProtectedRoute>
                  } />
                  <Route path="/rankings" element={
                    <ProtectedRoute>
                      <Layout><RankingsPage /></Layout>
                    </ProtectedRoute>
                  } />
                  <Route path="/inventory" element={
                    <ProtectedRoute>
                      <FeatureFlagRoute flag="inventory">
                        <Layout><InventoryPage /></Layout>
                      </FeatureFlagRoute>
                    </ProtectedRoute>
                  } />
                  <Route path="/missions" element={
                    <ProtectedRoute>
                      <FeatureFlagRoute flag="missions">
                        <Layout><MissionsPage /></Layout>
                      </FeatureFlagRoute>
                    </ProtectedRoute>
                  } />
                  <Route path="/talk-checkin" element={
                    <ProtectedRoute>
                      <TalkCheckInPage />
                    </ProtectedRoute>
                  } />
                  <Route path="/qr-info" element={
                    <ProtectedRoute>
                      <QrInfoPage />
                    </ProtectedRoute>
                  } />
                  <Route path="/admin" element={
                    <AdminRoute>
                      <AdminLayout />
                    </AdminRoute>
                  }>
                    <Route index element={<AdminPage />} />
                    <Route path="users" element={<AdminUsersPage />} />
                    <Route path="flags" element={<AdminFlagsPage />} />
                    <Route path="achievements" element={<AdminAchievements />} />
                    <Route path="objects" element={<AdminObjects />} />
                    <Route path="qrs" element={<AdminQrs />} />
                  </Route>
                  <Route path="/dev-seed" element={<DevSeedPage />} />
                  <Route path="/rehearsal" element={<RehearsalPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </Suspense>
              </SyncBattlesProvider>
            </MetricsProvider>
          </AuthProvider>
        </FeatureFlagsProvider>
      </DataProvider>
    </BrowserRouter>
  )
}
