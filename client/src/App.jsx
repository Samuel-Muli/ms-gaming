import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { ThemeProvider } from './context/ThemeContext'
import RoleProvider from './context/RoleProvider'
import Layout from './components/Layout'
import Home from './pages/Home'
import SocialPopup from './components/SocialPopup'
import RoleChangePopup from './components/RoleChangePopup'
import { PageLoader } from './components/Loader'

// Everything except Home is code-split — previously every page (including
// AdminDashboard, which ~0% of visitors ever open) was a static import, so
// it all shipped in one bundle on first load regardless of which page
// someone actually landed on.
const GamingPhones = lazy(() => import('./pages/GamingPhones'))
const GamingLaptops = lazy(() => import('./pages/GamingLaptops'))
const UpcomingGames = lazy(() => import('./pages/UpcomingGames'))
const Community = lazy(() => import('./pages/Community'))
const CommunityPost = lazy(() => import('./pages/CommunityPost'))
const Article = lazy(() => import('./pages/Article'))
const PubgArticles = lazy(() => import('./pages/PubgArticles'))
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'))
const Search = lazy(() => import('./pages/Search'))
const Compare = lazy(() => import('./pages/Compare'))
const Bookmarks = lazy(() => import('./pages/Bookmarks'))
const NotFound = lazy(() => import('./pages/NotFound'))

// The client route is public. The API authorizes each operation separately.
const ADMIN_PATH = import.meta.env.VITE_ADMIN_PATH || 'ctrl-panel-x9m2f7'

export default function App() {
  return (
    <ThemeProvider>
      <RoleProvider>
        <BrowserRouter>
          <SocialPopup />
          <RoleChangePopup />
          <Suspense fallback={<PageLoader label="Loading…" />}>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Home />} />
                <Route path="search" element={<Search />} />
                <Route path="compare" element={<Compare />} />
                <Route path="bookmarks" element={<Bookmarks />} />
                <Route path="pubg-articles" element={<PubgArticles />} />
                <Route path="gaming-phones" element={<GamingPhones />} />
                <Route path="gaming-phones/:slug" element={<Article category="phone" />} />
                <Route path="laptops-consoles" element={<GamingLaptops />} />
                <Route path="laptops-consoles/:slug" element={<Article category="laptop" />} />
                <Route path="upcoming-games" element={<UpcomingGames />} />
                <Route path="upcoming-games/:slug" element={<Article category="event" />} />
                <Route path="community" element={<Community />} />
                <Route path="community/:id" element={<CommunityPost />} />
                <Route path="articles/:slug" element={<Article category="pubg" />} />
                <Route path={ADMIN_PATH} element={<AdminDashboard />} />

                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
      </RoleProvider>
    </ThemeProvider>
  )
}
