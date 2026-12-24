import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { homeFor, useAuth } from './auth'
import { peek } from './kept'

// ---- messages ------------------------------------------------------------
let lastOk = 0
// a short message that stays visible even after the screen changes
export const toast = (text, type = 'ok') => {
  if (type === 'ok') lastOk = Date.now()
  window.dispatchEvent(new CustomEvent('toast', { detail: { text, type } }))
}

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

// ---- buttons -------------------------------------------------------------
// ripple starts where the button is pressed
const restart = (el, name) => { el.classList.remove(name); void el.offsetWidth; el.classList.add(name) }
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest?.('.btn')
  if (!b) return
  const r = b.getBoundingClientRect()
  b.style.setProperty('--x', `${e.clientX - r.left}px`)
  b.style.setProperty('--y', `${e.clientY - r.top}px`)
  restart(b, 'go')
})
export const shake = (el) => el && restart(el, 'shake')

// shows a spinner while busy, then a tick if the action succeeded
export function Btn({ busy = false, className = '', children, ...props }) {
  const [done, setDone] = useState(false)
  const started = useRef(0)
  useEffect(() => {
    if (busy) { started.current = Date.now(); return }
    const ok = started.current && lastOk >= started.current
    started.current = 0
    if (!ok) return
    setDone(true)
    const t = setTimeout(() => setDone(false), 900)
    return () => clearTimeout(t)
  }, [busy])
  return (
    <button type="button" {...props} className={`btn ${className}`} data-s={busy ? 'busy' : done ? 'done' : undefined}
      disabled={props.disabled || busy} aria-busy={busy || undefined}>{children}</button>
  )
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

// ---- confetti -------------------------------------------------------------
export function party() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const colors = ['#fb923c', '#101728', '#1f7a4d', '#fda55c', '#8b93ad']
  for (let i = 0; i < 70; i++) {
    const d = document.createElement('i')
    d.className = 'conf'
    d.style.left = `${Math.random() * 100}vw`
    d.style.background = colors[i % colors.length]
    d.style.setProperty('--dx', `${Math.random() * 160 - 80}px`)
    d.style.animationDelay = `${Math.random() * 0.35}s`
    document.body.appendChild(d)
    setTimeout(() => d.remove(), 2400)
  }
}

// ---- drafts ----------------------------------------------------------------
// what a student or admin is typing is kept in this browser until it is sent
const PREFIX = 'gi-draft:'
const read = (key) => { try { return JSON.parse(localStorage.getItem(PREFIX + key)) } catch { return null } }
const write = (key, value) => { try { localStorage.setItem(PREFIX + key, JSON.stringify(value)) } catch { /* private window */ } }
export const clearDraft = (key) => { try { localStorage.removeItem(PREFIX + key) } catch { /* private window */ } }
export const clearAllDrafts = () => {
  try { Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k)) } catch { /* private window */ }
}

export function useDraft(key, initial = '') {
  const [value, setValue] = useState(() => read(key) ?? initial)
  const [saved, setSaved] = useState(false)
  const timer = useRef()
  useEffect(() => () => clearTimeout(timer.current), [])
  const change = (next) => {
    setValue(next)
    setSaved(false)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { write(key, next); setSaved(next !== initial) }, 700)
  }
  const clear = (next = '') => { clearTimeout(timer.current); clearDraft(key); setSaved(false); setValue(next) }
  return [value, change, clear, saved]
}

export const Saved = ({ show }) => (show ? <p className="draftnote" role="status">Draft saved</p> : null)

// a form that remembers its text fields; call clearDraft(draft) after it is saved
export function DraftForm({ draft, children, ...props }) {
  const ref = useRef(null)
  const timer = useRef()
  const [saved, setSaved] = useState(false)
  const fields = () => [...ref.current.elements].filter((f) => f.name && !['password', 'file', 'checkbox', 'radio', 'submit', 'button'].includes(f.type))
  useEffect(() => {
    const kept = draft && read(draft)
    if (kept) for (const f of fields()) if (kept[f.name] != null) f.value = kept[f.name]
    setSaved(false)
    return () => clearTimeout(timer.current)
  }, [draft])
  const onInput = () => {
    if (!draft) return
    setSaved(false)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { write(draft, Object.fromEntries(fields().map((f) => [f.name, f.value]))); setSaved(true) }, 700)
  }
  return (
    <form {...props} ref={ref} onInput={onInput} onReset={() => { clearTimeout(timer.current); setSaved(false) }}>
      {children}
      <Saved show={saved} />
    </form>
  )
}

// ---- small pieces ------------------------------------------------------------
export function Password({ label, ...props }) {
  const [shown, setShown] = useState(false)
  return (
    <label className="fld">{label}
      <span className="pw">
        <input required {...props} type={shown ? 'text' : 'password'} />
        <button type="button" className="eye" aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</button>
      </span>
    </label>
  )
}

const Lines = ({ widths }) => (
  <>
    <div className="sk" style={{ width: '40%', height: 24, margin: 0 }} />
    {widths.map((w) => <div key={w} className="sk" style={{ width: w }} />)}
  </>
)
export const Loading = () => <div aria-busy="true" aria-label="Loading"><Lines widths={['90%', '70%', '80%']} /></div>
export const PageLoading = () => (
  <div className="wrap page top-pad" aria-busy="true" aria-label="Loading">
    <div className="sk" style={{ width: 260, maxWidth: '100%', height: 38 }} />
    <div className="sk" style={{ width: 320, maxWidth: '100%', marginBottom: 34 }} />
    <div className="flex">
      <div className="f1"><div className="surf pad"><Lines widths={['90%', '70%', '80%', '55%']} /></div></div>
      <div className="f2"><div className="surf pad"><Lines widths={['90%', '70%']} /></div></div>
    </div>
  </div>
)

export function Logo({ size = 38 }) {
  const dots = [[477, 197], [672, 218], [825, 340], [302, 285], [202, 453], [209, 649], [320, 810], [501, 886], [694, 853], [838, 720]]
  return (
    <svg width={size} height={size} viewBox="0 0 1080 1080" aria-hidden="true">
      <rect width="1080" height="1080" rx="240" fill="#101728" />
      <g fill="#f7f5f0">{dots.map(([x, y]) => <circle key={x} cx={x} cy={y} r="40" />)}</g>
      <rect x="605" y="501" width="323" height="78" rx="39" fill="#fb923c" />
    </svg>
  )
}

// first screens have nowhere to go back to
// "Back" goes one level up, whatever was opened before. Start pages have no Back.
const STARTS = ['/', '/unpaid', '/paid', '/dashboard']

function parentOf(pathname, search, role) {
  const [, page, id, item] = pathname.split('/')
  const tab = new URLSearchParams(search).get('tab')
  if (page === 'admin' || page === 'domain-admin') return tab ? `/${page}` : null
  if (STARTS.includes(pathname)) return null
  if (page === 'docs') {
    const week = peek(`plan:${id}`)?.find((x) => String(x.item_id) === item)?.week
    return `/learn/${id}${week ? `#week-${week}` : ''}`
  }
  if (['learn', 'joining-letter', 'receipt', 'enrol'].includes(page)) return '/dashboard'
  if (page === 'profile') return homeFor(role)
  if (page === 'document') return role === 'main_admin' ? '/admin?tab=Certificates' : homeFor(role)
  if (page === 'forgot-password' || page === 'reset-password') return '/login'
  return '/unpaid'
}

export function Back() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const role = useAuth()?.profile?.role
  if (!parentOf(pathname, search, role)) return null
  // worked out again on click, when the page has loaded which week this is
  const back = () => navigate(parentOf(pathname, search, role))
  return <div className="backlink noprint"><button type="button" className="lk" onClick={back}>Back</button></div>
}

// text typed by an admin, with web addresses made clickable
export function Linked({ text }) {
  return String(text ?? '').split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]'])/).map((part, i) =>
    i % 2 ? <a className="lk" key={i} href={part} target="_blank" rel="noreferrer">{part}</a> : part)
}

// shown in place of a screen whose data could not be fetched
export function LoadError({ onRetry }) {
  return (
    <div className="wrap page w500">
      <div className="surf pad" style={{ padding: 36 }} role="alert">
        <h1 className="pg">Could not load</h1>
        <p style={{ margin: '16px 0 22px' }}>Check your internet connection and try again.</p>
        <button type="button" className="btn" onClick={onRetry}>Try again</button>
      </div>
    </div>
  )
}