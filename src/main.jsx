import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AuthProvider, Guard, homeFor, useAuth } from './auth'
import { supabase } from './supabase'
import { CONTACT_EMAIL } from './data'
import { Unpaid, Domain, Paid } from './pages/Public'
import { Faq, Contact, Terms, Privacy, Refund } from './pages/Info'
import { Login, Signup, Forgot, Reset } from './pages/Account'
import { Profile, Dashboard, DomainAdmin, Admin } from './pages/Private'
import { Enrol } from './pages/Enrol'
import { Learn } from './pages/Learn'
import { DocumentPage, Verify } from './pages/Documents'
import { Back, Toaster, toast } from './ui'
import './styles.css'

function Layout() {
  const { session, profile } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  const logout = async () => {
    navigate('/unpaid', { replace: true })
    await supabase.auth.signOut()
    toast('You are logged out.')
  }
  return (
    <>
      <header>
        <div className="bar">
          <Link to="/" className="brand"><i />Gestalter <span>Internships</span></Link>
          <nav aria-label="Internship type">
            <NavLink to="/unpaid">Unpaid Internship</NavLink>
            <NavLink to="/paid">Paid Internship</NavLink>
          </nav>
          <div className="account">
            {session ? (
              <>
                <Link to={homeFor(profile?.role)} className="btn">My account</Link>
                <button className="link" onClick={logout}>Log out</button>
              </>
            ) : (
              <>
                <Link to="/login">Log in</Link>
                <Link to="/signup" className="btn">Sign up</Link>
              </>
            )}
          </div>
        </div>
      </header>
      <main>
        <Back />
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
          <Route path="/verify" element={<Verify />} />
          <Route path="/verify/:code" element={<Verify />} />
          <Route path="/document/:code" element={<Guard><DocumentPage /></Guard>} />
          <Route path="/domain-admin" element={<Guard role="domain_admin"><DomainAdmin /></Guard>} />
          <Route path="/admin" element={<Guard role="main_admin"><Admin /></Guard>} />
          <Route path="*" element={<Navigate to="/unpaid" replace />} />
        </Routes>
      </main>
      <Toaster />
      <footer>
        <div className="bar">
          <Link to="/verify">Verify certificate</Link><Link to="/faq">FAQ</Link><Link to="/contact">Contact</Link><Link to="/terms">Terms</Link>
          <Link to="/privacy">Privacy</Link><Link to="/refund">Refunds</Link>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </div>
      </footer>
    </>
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter><AuthProvider><Layout /></AuthProvider></BrowserRouter>
  </StrictMode>,
)