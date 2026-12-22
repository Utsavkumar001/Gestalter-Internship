import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { homeFor, useAuth } from '../auth'
import { Loading, toast, useBusy } from '../ui'
import { supabase } from '../supabase'
import { DOMAINS } from '../data'
import { addWeeks, showDate, todayIST } from '../util'
import { Teach } from './Teach'
import { Certificates, Log, Overview, StudentList } from './Students'
import { Batches, Coupons, Flagged } from './Manage'

export function Profile() {
  const { profile, reload } = useAuth()
  const [message, setMessage] = useState(null)
  const [busy, once] = useBusy()
  const navigate = useNavigate()
  const from = useLocation().state?.from
  const save = (e) => {
    e.preventDefault()
    const form = e.target
    once(async () => {
    const v = Object.fromEntries(new FormData(form))
    for (const k in v) v[k] = v[k].trim()
    if (Object.values(v).some((x) => !x)) return setMessage({ error: 'Please fill in every field.' })
    const { error } = await supabase.from('profiles').update(v).eq('id', profile.id)
    if (error) return setMessage({ error: error.message })
    await reload()
    toast('Profile saved.')
    navigate(from || homeFor(profile.role), { replace: true })
    })
  }
  const field = (name, label, props) => (
    <label>{label}<input name={name} defaultValue={profile[name]} required {...props} /></label>
  )
  return (
    <div className="page form">
      <h1>Your profile</h1>
      <p className="muted">{profile.email}</p>
      <form onSubmit={save}>
        {field('full_name', 'Full name (as it should appear on your certificate)')}
        {field('college', 'College')}
        {field('course', 'Course')}
        {field('year', 'Year')}
        {field('phone', 'Phone (10 digits)', { type: 'tel', pattern: '[0-9]{10}' })}
        {message?.error && <p className="error" role="alert">{message.error}</p>}
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save and continue'}</button>
      </form>
    </div>
  )
}

// progress, next deadline, days left and any issued documents for one internship
function Progress({ e, start }) {
  const [plan, setPlan] = useState([])
  const [docs, setDocs] = useState([])
  useEffect(() => {
    supabase.rpc('my_plan', { p_enrolment: e.id }).then(({ data }) => setPlan(data ?? []))
    supabase.from('documents').select('code, type, status').eq('enrolment_id', e.id).then(({ data }) => setDocs(data ?? []))
  }, [e.id])
  const tasks = plan.filter((i) => i.kind !== 'lesson')
  const done = tasks.filter((i) => i.status === 'done').length
  const next = tasks.filter((i) => i.status !== 'done' && i.due_on >= todayIST()).sort((x, y) => x.due_on.localeCompare(y.due_on))[0]
  const left = Math.ceil((new Date(addWeeks(start, e.weeks)) - new Date(todayIST())) / 86400000)
  return (
    <div className="noprint">
      <progress value={done} max={tasks.length || 1} />
      <p>{done} of {tasks.length} tasks done · {todayIST() < start ? `starts ${showDate(start)}` : left > 0 ? `${left} days left` : 'duration over'}
        {next && <> · next deadline: <b>{next.title}</b>, {showDate(next.due_on)}</>}</p>
      <p><Link to={`/learn/${e.id}`} className="btn outline">Open weekly plan</Link></p>
      {docs.map((d) => (
        <p key={d.code}>{d.type === 'lor' ? 'Letter of Recommendation' : 'Certificate'}: {d.status === 'valid'
          ? <Link to={`/document/${d.code}`}>download</Link> : <b>{d.status === 'hold' ? 'on hold' : 'revoked'}</b>}</p>
      ))}
    </div>
  )
}

export function Dashboard() {
  const { profile } = useAuth()
  const [list, setList] = useState(null)
  const [news, setNews] = useState([])
  useEffect(() => {
    supabase.from('announcements').select('*').order('created_at', { ascending: false }).limit(5).then(({ data }) => setNews(data ?? []))
  }, [])
  useEffect(() => {
    supabase.from('enrolments')
      .select('id, weeks, domain_slug, amount_inr, razorpay_payment_id, name_on_certificate, paid_at, batch_domains(batches(start_date))')
      .eq('user_id', profile.id).eq('status', 'paid').order('paid_at', { ascending: false })
      .then(({ data }) => setList(data ?? []))
  }, [profile.id])
  return (
    <div className="page">
      <h1 className="noprint">Hello, {profile.full_name || 'student'}</h1>
      <p className="noprint"><Link to="/enrol" className="btn">Enrol in an internship</Link> <Link to="/profile">Edit profile</Link></p>
      {news.length > 0 && <div className="card noprint"><h3>Announcements</h3>{news.map((n) => <p key={n.id}>{n.body}</p>)}</div>}
      {list === null && <Loading />}
      {list?.length === 0 && <p className="muted noprint">You are not enrolled yet. If you just paid, refresh in a few minutes.</p>}
      {list?.map((e) => {
        const start = e.batch_domains.batches.start_date
        const domain = DOMAINS.find((d) => d.slug === e.domain_slug)?.name
        return (
          <article className="card letter" key={e.id}>
            <Progress e={e} start={start} />
            <h3>Joining letter and receipt</h3>
            <p>{e.name_on_certificate} is enrolled in the <b>{domain}</b> unpaid internship for {e.weeks} weeks,
              from {showDate(start)} to {showDate(addWeeks(start, e.weeks))}.</p>
            <p>Commitment fee paid: ₹{e.amount_inr}. Payment ID: {e.razorpay_payment_id}.</p>
            <p>Gestalter Studio</p>
            <button className="link noprint" onClick={(ev) => {
              const card = ev.currentTarget.closest('.letter')
              card.classList.add('printing'); window.print(); card.classList.remove('printing')
            }}>Print or save as PDF</button>
          </article>
        )
      })}
    </div>
  )
}

export function DomainAdmin() {
  const { profile } = useAuth()
  const domain = DOMAINS.find((d) => d.slug === profile.domain_slug)
  return (
    <div className="page narrow">
      <h1>{domain.name} admin</h1>
      <Teach domain={domain.slug} isMain={false} />
    </div>
  )
}

function Admins() {
  const [admins, setAdmins] = useState([])
  const [message, setMessage] = useState(null)
  const [busy, once] = useBusy()
  const load = () => supabase.from('profiles').select('email, domain_slug').eq('role', 'domain_admin')
    .then(({ data, error }) => error ? setMessage({ error: error.message }) : setAdmins(data))
  useEffect(() => { load() }, [])

  const run = (name, args, ok, form) => once(async () => {
    const { error } = await supabase.rpc(name, args)
    setMessage(error ? { error: error.message } : null)
    if (!error) { toast(ok); form?.reset() }
    await load()
  })
  const appoint = (e) => {
    e.preventDefault()
    const v = Object.fromEntries(new FormData(e.target))
    run('appoint_domain_admin', { p_email: v.email, p_domain: v.domain }, 'Domain admin appointed.', e.target)
  }
  return (
    <section>
      <h2>Domain admins</h2>
      {DOMAINS.map((d) => {
        const admin = admins.find((a) => a.domain_slug === d.slug)
        return (
          <div className="row" key={d.slug}>
            <b>{d.name}</b><span>{admin?.email ?? 'Not appointed'}</span>
            {admin && <button className="link" onClick={() => confirm(`Remove ${admin.email} as ${d.name} admin?`)
              && run('remove_domain_admin', { p_domain: d.slug }, 'Removed.')}>Remove</button>}
          </div>
        )
      })}
      <h2>Appoint</h2>
      <p className="muted">The person must sign up first. This replaces the current admin of that domain.</p>
      <form onSubmit={appoint} className="narrowform">
        <label>Their email<input name="email" type="email" required /></label>
        <label>Domain<select name="domain">{DOMAINS.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}</select></label>
        {message?.error && <p className="error" role="alert">{message.error}</p>}
        <button className="btn" disabled={busy}>Appoint</button>
      </form>
    </section>
  )
}

const TABS = ['Overview', 'Students', 'Batches', 'Coupons', 'Certificates', 'Teaching', 'Admins', 'Log']

export function Admin() {
  const [params, setParams] = useSearchParams()
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'Overview'
  const setTab = (t) => t !== tab && setParams(t === 'Overview' ? {} : { tab: t })
  const [domain, setDomain] = useState(DOMAINS[0].slug)
  return (
    <div className="page narrow">
      <h1 className="noprint">Main admin</h1>
      <nav className="tabs">{TABS.map((t) => <button key={t} aria-current={tab === t} onClick={() => setTab(t)}>{t}</button>)}</nav>
      {tab === 'Overview' && <><Flagged /><Overview /></>}
      {tab === 'Students' && <StudentList />}
      {tab === 'Batches' && <Batches />}
      {tab === 'Coupons' && <Coupons />}
      {tab === 'Certificates' && <Certificates />}
      {tab === 'Teaching' && <>
        <label>Domain<select value={domain} onChange={(e) => setDomain(e.target.value)}>{DOMAINS.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}</select></label>
        <Teach key={domain} domain={domain} isMain />
      </>}
      {tab === 'Admins' && <Admins />}
      {tab === 'Log' && <Log />}
    </div>
  )
}