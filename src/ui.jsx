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
// the same rules Supabase checks, so the form never sends a password it will refuse
const RULES = [
  { key: '8+', name: 'length', need: '8 characters', test: (v) => v.length >= 8 },
  { key: 'a', name: 'lowercase', test: (v) => /[a-z]/.test(v) },
  { key: 'A', name: 'uppercase', test: (v) => /[A-Z]/.test(v) },
  { key: '1', name: 'digit', test: (v) => /[0-9]/.test(v) },
  { key: '#', name: 'symbol', test: (v) => /[!@#$%^&*()_+\-=\[\]{};'\\:"|<>?,./`~]/.test(v) },
]

// with `rules`, five keys under the box press down and light up as the password meets them
export function Password({ label, rules = false, ...props }) {
  const [shown, setShown] = useState(false)
  const [value, setValue] = useState('')
  const input = useRef(null)
  const met = RULES.map((r) => r.test(value))
  const count = met.filter(Boolean).length
  const missing = RULES.filter((_, i) => !met[i]).map((r) => r.need ?? r.name).join(', ')
  useEffect(() => { if (rules) input.current.setCustomValidity(value && missing ? `Still needed: ${missing}` : '') }, [rules, value, missing])
  return (
    <div>
      <label className="fld">{label}
        <span className="pw">
          <input ref={input} required {...props} type={shown ? 'text' : 'password'} onChange={(e) => setValue(e.target.value)} />
          <button type="button" className="eye" aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</button>
        </span>
      </label>
      {rules && (
        <div className={`pwrules${count === RULES.length ? ' all' : ''}`}>
          <div className="pwmeter" aria-hidden="true"><i style={{ transform: `scaleX(${count / RULES.length})` }} /></div>
          <ul aria-label="Password needs">
            {RULES.map((r, i) => (
              <li key={r.key} className={met[i] ? 'met' : ''}>
                <b aria-hidden="true">{r.key}</b><span>{r.name}<span className="sr">{met[i] ? ', done' : ', needed'}</span></span>
              </li>
            ))}
          </ul>
          <p className="pwsay" role="status">{count === RULES.length ? 'Strong password. All set.' : ''}</p>
        </div>
      )}
    </div>
  )
}

// a green tick that draws itself the first time it is actually seen
const seenTicks = new Set()
export function Tick({ id, visible = true }) {
  const [fresh] = useState(() => !seenTicks.has(id))
  useEffect(() => { if (visible) seenTicks.add(id) }, [id, visible])
  return (
    <svg className={`tick${fresh ? ' new' : ''}`} width="20" height="20" viewBox="0 0 20 20" role="img" aria-label="Completed">
      <circle cx="10" cy="10" r="10" fill="#17693a" />
      <path d="M5.5 10.5l3 3 6-6.5" pathLength="1" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// the row a lesson was opened from, so the lesson page can grow out of it
export const grow = { from: null }

// a small burst the first time a finished week is seen
const BITS = [[-46, -30, '#fb923c'], [-20, -46, '#1f6f78'], [30, -38, '#17693a'], [44, 10, '#fb923c'], [-44, 24, '#1f6f78'], [14, 42, '#101728']]
export function Burst({ id }) {
  const key = `gi-week:${id}`
  const [fresh] = useState(() => { try { return !localStorage.getItem(key) } catch { return false } })
  useEffect(() => { try { localStorage.setItem(key, '1') } catch { /* private window */ } }, [key])
  if (!fresh) return null
  return <span className="burst" aria-hidden="true">{BITS.map(([x, y, c], i) => <i key={i} style={{ '--x': `${x}px`, '--y': `${y}px`, background: c }} />)}</span>
}

// thin orange line at the top of the screen showing how far the page's text has been read
export function ReadBar({ target }) {
  const bar = useRef(null)
  useEffect(() => {
    const draw = () => {
      const el = target.current, b = bar.current
      if (!el || !b) return
      const box = el.getBoundingClientRect()
      const start = box.top + window.scrollY - 90
      const end = box.bottom + window.scrollY - window.innerHeight
      // nothing to show when the whole text already fits on the screen
      b.parentElement.hidden = end - start < 120
      b.style.transform = `scaleX(${Math.min(1, Math.max(0, (window.scrollY - start) / (end - start)))})`
    }
    const watch = new ResizeObserver(draw)
    if (target.current) watch.observe(target.current)
    window.addEventListener('scroll', draw, { passive: true })
    window.addEventListener('resize', draw)
    draw()
    return () => { watch.disconnect(); window.removeEventListener('scroll', draw); window.removeEventListener('resize', draw) }
  }, [target])
  return <div className="readbar noprint" aria-hidden="true"><i ref={bar} /></div>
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