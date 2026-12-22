import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

// a short message that stays visible even after the screen changes
export const toast = (text, type = 'ok') => window.dispatchEvent(new CustomEvent('toast', { detail: { text, type } }))

export function Toaster() {
  const [list, setList] = useState([])
  useEffect(() => {
    let id = 0
    const add = (e) => {
      const item = { id: ++id, ...e.detail }
      setList((l) => [...l.slice(-2), item])
      setTimeout(() => setList((l) => l.filter((x) => x.id !== item.id)), 5000)
    }
    window.addEventListener('toast', add)
    return () => window.removeEventListener('toast', add)
  }, [])
  return <div className="toasts noprint" role="status">{list.map((t) => <p key={t.id} className={t.type}>{t.text}</p>)}</div>
}

// runs one action at a time, so a double click cannot save twice
export function useBusy() {
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const run = async (action) => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    try { await action() }
    catch { toast('Something went wrong. Please try again.', 'error') }
    finally { lock.current = false; setBusy(false) }
  }
  return [busy, run]
}

export const Loading = () => <p className="muted">Loading…</p>

// first screens have nowhere to go back to
const STARTS = ['/', '/unpaid', '/paid', '/dashboard', '/admin', '/domain-admin']

export function Back() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  if (STARTS.includes(pathname) && !search) return null
  // opened directly from a link: there is no earlier page in this tab, so go home
  const back = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'))
  return <div className="backbar noprint"><button className="link" onClick={back}>← Back</button></div>
}