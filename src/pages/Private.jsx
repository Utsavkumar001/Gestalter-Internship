import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { homeFor, useAuth } from '../auth'
import { Btn, DraftForm, Loading, clearDraft, toast, useBusy } from '../ui'
import { supabase } from '../supabase'
import { DOMAINS } from '../data'
import { nextPath } from '../util'
import { Teach } from './Teach'
import { Certificates, Log, Overview, StudentList } from './Students'
import { Payments } from './Ledger'
import { Batches, Coupons, Flagged } from './Manage'
import { useKept } from '../kept'

export function Profile() {
  const { profile, reload } = useAuth()
  const [message, setMessage] = useState(null)
  const [busy, once] = useBusy()
  const navigate = useNavigate()
  const from = useLocation().state?.from
  const draft = `${profile.id}:profile`
  const save = (e) => {
    e.preventDefault()
    const form = e.target
    once(async () => {
      const v = Object.fromEntries(new FormData(form))
      for (const k in v) v[k] = v[k].trim()
      if (Object.values(v).some((x) => !x)) return setMessage({ error: 'Please fill in every field.' })
      const { error } = await supabase.from('profiles').update(v).eq('id', profile.id)
      if (error) return setMessage({ error: error.message })
      clearDraft(draft)
      await reload()
      toast('Profile saved.')
      navigate(from || (profile.role === 'student' && nextPath()) || homeFor(profile.role), { replace: true })
    })
  }
  const field = (name, label, props) => (
    <label className="fld">{label}<input name={name} defaultValue={profile[name]} required maxLength={name === 'full_name' ? 100 : name === 'college' ? 150 : name === 'course' ? 100 : 20} {...props} /></label>
  )
  return (
    <div className="wrap page w680">
      <h1 className="pg">Your profile</h1>
      <p className="mu break" style={{ marginTop: 8 }}>{profile.email}</p>
      <div className="surf pad" style={{ marginTop: 24 }}>
        <DraftForm draft={draft} onSubmit={save}>
          {field('full_name', 'Full name (as it should appear on your certificate)')}
          <div className="two" style={{ marginTop: 18 }}>
            {field('college', 'College')}
            {field('course', 'Course')}
            {field('year', 'Year')}
            {field('phone', 'Phone (10 digits)', { type: 'tel', pattern: '[0-9]{10}' })}
          </div>
          {message?.error && <p className="err" role="alert" style={{ marginTop: 14 }}>{message.error}</p>}
          <div style={{ marginTop: 22 }}><Btn type="submit" busy={busy}>Save and continue</Btn></div>
        </DraftForm>
      </div>
    </div>
  )
}

const DOMAIN_TABS = ['Reviews', 'Content', 'Messages']

// a left menu on computers, a compact one on phones
function Shell({ title, tabs, children }) {
  const [params, setParams] = useSearchParams()
  const tab = tabs.includes(params.get('tab')) ? params.get('tab') : tabs[0]
  const [open, setOpen] = useState(false)
  const go = (t) => { setOpen(false); if (t !== tab) setParams(t === tabs[0] ? {} : { tab: t }) }
  return (
    <div className="wrap flex page top-pad">
      <nav className={`side noprint${open ? ' drawer' : ''}`} aria-label={title}>
        <h3>{title}</h3>
        <button type="button" className="menu btn lt" aria-expanded={open} onClick={() => setOpen(!open)}>{tab}<span aria-hidden="true">{open ? 'Close' : 'Menu'}</span></button>
        {tabs.map((t) => (
          <a key={t} href={t === tabs[0] ? '?' : `?tab=${t}`} className={tab === t ? 'on' : ''} aria-current={tab === t ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); go(t) }}>{t}</a>
        ))}
      </nav>
      <div className="f1">
        <h1 className="pg noprint">{tab}</h1>
        <div style={{ marginTop: 22 }} key={tab} className="view">{children(tab)}</div>
      </div>
    </div>
  )
}

export function DomainAdmin() {
  const { profile } = useAuth()
  const domain = DOMAINS.find((d) => d.slug === profile.domain_slug)
  return (
    <Shell title={`${domain.name} admin`} tabs={DOMAIN_TABS}>
      {(tab) => <Teach domain={domain.slug} isMain={false} only={tab} />}
    </Shell>
  )
}

function Admins() {
  const [admins, setAdmins] = useKept('admins', [])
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
      <div className="surf pad">
        {DOMAINS.map((d) => {
          const admin = admins.find((a) => a.domain_slug === d.slug)
          return (
            <div className="row" key={d.slug}>
              <b style={{ minWidth: 160 }}>{d.name}</b><span className="mu break" style={{ flex: '1 1 200px' }}>{admin?.email ?? 'Not appointed'}</span>
              {admin && <button type="button" className="lk" onClick={() => confirm(`Remove ${admin.email} as ${d.name} admin?`)
                && run('remove_domain_admin', { p_domain: d.slug }, 'Removed.')}>Remove</button>}
            </div>
          )
        })}
      </div>
      <div className="surf pad gap">
        <h3>Appoint a domain admin</h3>
        <p className="mu" style={{ fontSize: 14, marginTop: 6 }}>The person must sign up first. This replaces the current admin of that domain.</p>
        <form onSubmit={appoint}>
          <div className="two" style={{ marginTop: 14 }}>
            <label className="fld">Email of a signed-up user<input name="email" type="email" required /></label>
            <label className="fld">Domain<select name="domain">{DOMAINS.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}</select></label>
          </div>
          {message?.error && <p className="err" role="alert" style={{ marginTop: 12 }}>{message.error}</p>}
          <div style={{ marginTop: 16 }}><Btn type="submit" busy={busy}>Appoint</Btn></div>
        </form>
      </div>
    </section>
  )
}

const TABS = ['Overview', 'Students', 'Records', 'Batches', 'Coupons', 'Certificates', 'Teaching', 'Admins', 'Log']

function MainTeaching() {
  const [domain, setDomain] = useState(null)
  // open on a domain that has work waiting, unless the admin has already picked one
  useEffect(() => {
    supabase.rpc('review_queue').then(({ data }) => {
      const waiting = (data ?? []).filter((r) => r.status === 'submitted' || r.status === 'under_review').map((r) => r.domain_slug)
      setDomain((now) => now ?? DOMAINS.find((d) => waiting.includes(d.slug))?.slug ?? DOMAINS[0].slug)
    })
  }, [])
  if (!domain) return <Loading />
  return (
    <>
      <label className="fld" style={{ maxWidth: 320, marginBottom: 18 }}>Domain<select value={domain} onChange={(e) => setDomain(e.target.value)}>{DOMAINS.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}</select></label>
      <Teach key={domain} domain={domain} isMain />
    </>
  )
}

export function Admin() {
  return (
    <Shell title="Main admin" tabs={TABS}>
      {(tab) => (
        <>
          {tab === 'Overview' && <><Flagged /><Overview /></>}
          {tab === 'Students' && <StudentList />}
          {tab === 'Records' && <Payments />}
          {tab === 'Batches' && <Batches />}
          {tab === 'Coupons' && <Coupons />}
          {tab === 'Certificates' && <Certificates />}
          {tab === 'Teaching' && <MainTeaching />}
          {tab === 'Admins' && <Admins />}
          {tab === 'Log' && <Log />}
        </>
      )}
    </Shell>
  )
}