import { useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Layout } from './components/Layout'
import { I18nProvider } from './lib/i18n'
import { StoreProvider } from './lib/store'
import { BannerPage } from './pages/BannerPage'
import { BannersPage } from './pages/BannersPage'
import { AchievementsPage } from './pages/AchievementsPage'
import { CollectionPage } from './pages/CollectionPage'
import { MaterialsPage } from './pages/MaterialsPage'
import { GuidePage } from './pages/GuidePage'
import { ImportPage } from './pages/ImportPage'
import { PlannerPage } from './pages/PlannerPage'
import { FaqPage, SafetyPage, PrivacyPage, TermsPage } from './pages/InfoPages'
import { DemoPage, OverviewPage } from './pages/OverviewPage'
import { ProfilePage } from './pages/ProfilePage'
import { SharedPage } from './pages/SharedPage'

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export default function App() {
  return (
    <I18nProvider>
      <StoreProvider>
        <HashRouter>
          <ScrollTop />
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<OverviewPage />} />
              <Route path="pool/:poolId" element={<BannerPage />} />
              <Route path="import" element={<ImportPage />} />
              <Route path="guide" element={<GuidePage />} />
              <Route path="collection" element={<CollectionPage />} />
              <Route path="materials" element={<MaterialsPage />} />
              <Route path="achievements" element={<AchievementsPage />} />
              <Route path="banners" element={<BannersPage />} />
              <Route path="planner" element={<PlannerPage />} />
              <Route path="faq" element={<FaqPage />} />
              <Route path="safety" element={<SafetyPage />} />
              <Route path="privacy" element={<PrivacyPage />} />
              <Route path="terms" element={<TermsPage />} />
              <Route path="demo" element={<DemoPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="u/:shareId" element={<SharedPage />} />
              <Route path="u/:shareId/pool/:poolId" element={<SharedPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </HashRouter>
      </StoreProvider>
    </I18nProvider>
  )
}
