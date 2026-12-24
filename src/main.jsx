import { StrictMode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AuthProvider, Guard } from './auth'
import { supabase } from './supabase'
import { Unpaid, Domain, Paid } from './pages/Public'
import { Faq, Contact, Terms, Privacy, Refund } from './pages/Info'
import { Login, Signup, Forgot, Reset } from './pages/Account'
import { Profile, DomainAdmin, Admin } from './pages/Private'
import { Dashboard } from './pages/Dashboard'
import { Enrol } from './pages/Enrol'
import { Learn } from './pages/Learn'
import { DocumentPage, Verify } from './pages/Documents'
import { JoiningLetter, Receipt } from './pages/Records'
import { Docs } from './pages/Docs'
import { Back, LoadError, Toaster, clearAllDrafts, toast } from './ui'
import { clearFailed, useLoadFailed } from './net'
import { forgetKept } from './kept'
import { Footer, Header } from './header'
import './styles.css'

// each page fades in; switching between Unpaid and Paid slides sideways
function useEntry(pathname) {
  const last = useRef(pathname)
  const cls = useRef('view')
  if (last.current !== pathname) {
    const paid = (p) => p.startsWith('/paid')
    const home = (p) => p === '/unpaid' || paid(p)
    cls.current = home(last.current) && home(pathname) ? (paid(pathname) ? 'from-r' : 'from-l') : 'view'
    last.current = pathname
  }
  return cls.current
}

function Layout() {
  const { pathname, search } = useLocation()
  const failed = useLoadFailed()
  const [attempt, setAttempt] = useState(0)
  // drop whatever a failed load left behind, so it is never shown as if it were real
  const forget = () => { forgetKept(); clearFailed() }
  const screen = useRef(pathname + search)
  useEffect(() => {
    if (screen.current === pathname + search) return
    screen.current = pathname + search
    if (failed) forget()
  }, [pathname, search])
  const navigate = useNavigate()
  const entry = useEntry(pathname)
  // switching domain on "See details" keeps the chosen duration
  const key = pathname.startsWith('/unpaid/') ? 'details' : pathname
  useEffect(() => { window.scrollTo(0, 0) }, [key])
  const logout = async () => {
    navigate('/unpaid', { replace: true })
    clearAllDrafts()
    await supabase.auth.signOut()
    toast('You are logged out.')
  }
  return (
    <div className="pg-root">
      <Header onLogout={logout} />
      <main className={entry} key={key}>
        <Back />
        {failed && <LoadError onRetry={() => { forget(); setAttempt(attempt + 1) }} />}
        <div key={attempt} style={{ display: failed ? 'none' : 'contents' }}>
        <Routes>
          <Route path="/" element={<Navigate to="/unpaid" replace />} />
          <Route path="/unpaid" element={<Unpaid />} />
          <Route path="/unpaid/:slug" element={<Domain />} />
          <Route path="/paid" element={<Paid />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/refund" element={<Refund />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/forgot-password" element={<Forgot />} />
          <Route path="/reset-password" element={<Reset />} />
          <Route path="/profile" element={<Guard><Profile /></Guard>} />
          <Route path="/dashboard" element={<Guard role="student"><Dashboard /></Guard>} />
          <Route path="/enrol" element={<Guard role="student"><Enrol /></Guard>} />
          <Route path="/learn/:id" element={<Guard role="student"><Learn /></Guard>} />
          <Route path="/joining-letter/:id" element={<Guard role="student"><JoiningLetter /></Guard>} />
          <Route path="/receipt/:id" element={<Guard role="student"><Receipt /></Guard>} />
          <Route path="/docs/:id/:item" element={<Guard role="student"><Docs /></Guard>} />
          <Route path="/verify" element={<Verify />} />
          <Route path="/verify/:code" element={<Verify />} />
          <Route path="/document/:code" element={<Guard><DocumentPage /></Guard>} />
          <Route path="/domain-admin" element={<Guard role="domain_admin"><DomainAdmin /></Guard>} />
          <Route path="/admin" element={<Guard role="main_admin"><Admin /></Guard>} />
          <Route path="*" element={<Navigate to="/unpaid" replace />} />
        </Routes>
        </div>
      </main>
      <Toaster />
      <Footer />
    </div>
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter><AuthProvider><Layout /></AuthProvider></BrowserRouter>
  </StrictMode>,
)