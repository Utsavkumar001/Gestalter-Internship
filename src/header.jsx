import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { homeFor, useAuth } from './auth'
import { supabase } from './supabase'
import { Logo } from './ui'
import { showDate } from './util'
import { CONTACT_EMAIL, DOMAINS } from './data'

// Unpaid and Paid: the white bubble slides between the two
function Switch() {
  const { pathname } = useLocation()
  const paid = pathname.startsWith('/paid')
  const active = paid || pathname === '/' || pathname.startsWith('/unpaid')
  const [moved, setMoved] = useState(false)
  const first = useRef(paid)
  useEffect(() => { if (paid !== first.current) setMoved(true) }, [paid])
  return (
    <nav className="seg sw" aria-label="Internship type">
      {active && <span className={`bub${paid ? ' r' : moved ? ' l' : ''}`}><i /></span>}
      <Link to="/unpaid" className={active && !paid ? 'on' : ''}>Unpaid Internship</Link>
      <Link to="/paid" className={paid ? 'on' : ''}>Paid Internship</Link>
    </nav>
  )
}

function Theme() {
  const flip = () => {
    const dark = document.documentElement.classList.toggle('dk')
    try { localStorage.setItem('gi-dark', dark ? '1' : '0') } catch { /* private window */ }
  }
  return (
    <button type="button" className="icb" aria-label="Switch light or dark mode" onClick={flip}>
      <svg className="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></svg>
      <svg className="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></svg>
    </button>
  )
}

// review results, replies to doubts and announcements
function Bell({ userId }) {
  const [list, setList] = useState([])
  const [open, setOpen] = useState(false)
  const key = `gi-seen:${userId}`
  const [seen, setSeen] = useState(() => { try { return localStorage.getItem(key) ?? '' } catch { return '' } })
  const box = useRef(null)
  const { pathname } = useLocation()
  const load = () => supabase.rpc('notifications').then(({ data }) => setList(data ?? []))
  useEffect(() => { load(); setOpen(false) }, [pathname])
  useEffect(() => {
    const timer = setInterval(load, 120000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!open) return
    const out = (e) => { if (!box.current.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', out)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', esc) }
  }, [open])
  const fresh = list.filter((n) => !seen || new Date(n.at) > new Date(seen)).length
  const toggle = () => {
    setOpen(!open)
    if (!open && list[0]) {
      setSeen(list[0].at)
      try { localStorage.setItem(key, list[0].at) } catch { /* private window */ }
    }
  }
  return (
    <span ref={box}>
      <button type="button" className="icb" aria-label={`Notifications${fresh ? `, ${fresh} new` : ''}`} aria-expanded={open} onClick={toggle}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4" /></svg>
        {fresh > 0 && <span className="badge">{fresh}</span>}
      </button>
      {open && (
        <div className="notes">
          {list.length === 0 && <p>Nothing new yet.</p>}
          {list.map((n, i) => (
            <Link key={i} to={n.enrolment_id ? `/learn/${n.enrolment_id}` : '/dashboard'} onClick={() => setOpen(false)}>
              <p><b>{n.title}</b><small>{n.detail}{n.detail ? ' · ' : ''}{showDate(new Date(n.at).toLocaleDateString('en-CA'))}</small></p>
            </Link>
          ))}
        </div>
      )}
    </span>
  )
}

export function Header({ onLogout }) {
  const { session, profile } = useAuth()
  const docs = useLocation().pathname.startsWith('/docs/')
  return (
    <header className="top">
      <div className="wrap bar">
        <Link to="/" className="brand"><Logo /><span>Gestalter <span className="mu" style={{ fontWeight: 600 }}>{docs ? 'Studio Docs' : 'Internships'}</span></span></Link>
        <Switch />
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 14 }}>
          <Theme />
          {session ? (
            <>
              {profile?.role === 'student' && <Bell userId={profile.id} />}
              <Link to={homeFor(profile?.role)} className="btn sm">My account</Link>
              <button type="button" className="lk" onClick={onLogout}>Log out</button>
            </>
          ) : (
            <>
              <Link to="/login">Log in</Link>
              <Link to="/signup" className="btn sm">Sign up</Link>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

export function Footer() {
  const Col = ({ title, links }) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <p style={{ fontWeight: 600 }}>{title}</p>
      {links.map(([to, text]) => <Link key={to} to={to}>{text}</Link>)}
    </div>
  )
  return (
    <footer className="foot noprint">
      <div className="wrap" style={{ display: 'flex', flexWrap: 'wrap', gap: 40, justifyContent: 'space-between', paddingTop: 44, paddingBottom: 36 }}>
        <div style={{ maxWidth: 280 }}>
          <p style={{ font: "700 18px 'Bricolage Grotesque',sans-serif" }}>Gestalter Internships</p>
          <p style={{ marginTop: 6 }}>Internships in Web Development, Python and AI/ML by Gestalter Studio.</p>
          <p style={{ marginTop: 12 }}><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
        </div>
        <Col title="Internships" links={DOMAINS.map((d) => [`/unpaid/${d.slug}`, d.name])} />
        <Col title="Help" links={[['/verify', 'Verify certificate'], ['/faq', 'FAQ'], ['/contact', 'Contact']]} />
        <Col title="Policies" links={[['/terms', 'Terms'], ['/privacy', 'Privacy'], ['/refund', 'Refunds']]} />
      </div>
    </footer>
  )
}