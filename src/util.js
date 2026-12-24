import { DOMAINS } from './data'
// the course a visitor picked before signing up, kept for a week
export const rememberNext = (path) => { try { localStorage.setItem('gi-next', JSON.stringify([path, Date.now()])) } catch { /* private window */ } }
export const nextPath = () => {
  try {
    const [path, at] = JSON.parse(localStorage.getItem('gi-next'))
    return path.startsWith('/enrol') && Date.now() - at < 7 * 86400000 ? path : null
  } catch { return null }
}
export const forgetNext = () => { try { localStorage.removeItem('gi-next') } catch { /* private window */ } }
export const showDate = (d) =>
  new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
export const addWeeks = (d, weeks) => {
  const x = new Date(d + 'T00:00:00Z')
  x.setUTCDate(x.getUTCDate() + weeks * 7)
  return x.toISOString().slice(0, 10)
}
export const domainName = (slug) => DOMAINS.find((d) => d.slug === slug)?.name ?? slug
export const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
export function downloadCSV(name, rows) {
  if (!rows.length) return
  const cell = (v) => {
    let s = String(v ?? '')
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s // stop Excel reading student input as a formula
    return `"${s.replace(/"/g, '""')}"`
  }
  const text = [Object.keys(rows[0]), ...rows.map(Object.values)].map((r) => r.map(cell).join(',')).join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

// whole days from today (India) until a date
export const daysUntil = (d) => Math.round((new Date(d + 'T00:00:00Z') - new Date(todayIST() + 'T00:00:00Z')) / 86400000)
export const dueText = (d) => {
  const n = daysUntil(d)
  return n > 1 ? `Due in ${n} days` : n === 1 ? 'Due tomorrow' : n === 0 ? 'Due today' : 'Past the due date'
}
export const addDays = (d, days) => {
  const x = new Date(d + 'T00:00:00Z')
  x.setUTCDate(x.getUTCDate() + days)
  return x.toISOString().slice(0, 10)
}
export const shortDate = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })