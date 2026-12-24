import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { Linked, PageLoading } from '../ui'
import { supabase } from '../supabase'
import { addWeeks, daysUntil, domainName, dueText, shortDate, showDate, todayIST } from '../util'

// one line per week: done, redo, waiting, open or still locked
function weeks(e, start, plan) {
  const list = []
  for (let n = 1; n <= e.weeks; n++) {
    const items = plan.filter((i) => (i.kind === 'final' ? n === e.weeks : i.week === n))
    const tasks = items.filter((i) => i.kind !== 'lesson')
    const opens = addWeeks(start, n - 1)
    const last = n === e.weeks
    const now = todayIST() >= opens && todayIST() < addWeeks(start, n)
    let state = '', label = 'Open'
    if (todayIST() < start) { state = 'lock'; label = `Opens ${shortDate(start)}` }
    else if (tasks.some((i) => i.status === 'redo')) { state = 'redo'; label = 'Redo' }
    else if (tasks.length && tasks.every((i) => i.status === 'done')) { state = 'done'; label = 'Done' }
    else if (tasks.length && tasks.every((i) => i.status)) label = 'Sent for review'
    else if (tasks.some((i) => !i.status && i.closed)) label = 'Closed'
    else if (tasks.some((i) => !i.status && i.due_on < todayIST())) label = 'Overdue'
    else if (!tasks.length) label = items.length ? 'Lesson' : ''
    const focus = tasks.find((i) => i.status === 'redo') ?? (now ? tasks[0] : null)
    list.push({ n, state, label, title: last && plan.some((i) => i.kind === 'final') ? `Week ${n} and final project` : `Week ${n}`, focus: state === 'lock' ? null : focus, now })
  }
  return list
}

function Internship({ e }) {
  const start = e.batch_domains.batches.start_date
  const domain = domainName(e.domain_slug)
  const [plan, setPlan] = useState(null)
  const [docs, setDocs] = useState([])
  useEffect(() => {
    supabase.rpc('my_plan', { p_enrolment: e.id }).then(({ data }) => setPlan(data ?? []))
    supabase.from('documents').select('code, type, status').eq('enrolment_id', e.id).then(({ data }) => setDocs(data ?? []))
  }, [e.id])
  const tasks = (plan ?? []).filter((i) => i.kind !== 'lesson')
  // counted the same way as the admin screens and the certificate rule: final project apart
  const assignments = tasks.filter((i) => i.kind !== 'final')
  const done = assignments.filter((i) => i.status === 'done').length
  const final = tasks.find((i) => i.kind === 'final')
  const finalState = final && ({ submitted: 'Sent for review', under_review: 'Under review', done: 'Done', redo: 'Redo' }[final.status]
    ?? (!final.unlocked ? `Opens ${shortDate(final.unlocks_on)}` : final.closed ? 'Closed' : 'Not submitted'))
  const next = tasks.filter((i) => (!i.status || i.status === 'redo') && i.due_on >= todayIST()).sort((x, y) => x.due_on.localeCompare(y.due_on))[0]
  const left = daysUntil(addWeeks(start, e.weeks))
  return (
    <>
      <div className="surf pad noprint">
        <div className="row" style={{ border: 0, padding: 0 }}>
          <h2>{domain}</h2>
          <span className="mu">{todayIST() < start ? `Starts ${showDate(start)}` : left > 0 ? `${left} days left` : 'Duration over'}</span>
        </div>
        <p style={{ margin: '18px 0 8px' }}>{done} of {assignments.length} assignments done</p>
        <div className="bartrack"><div style={{ width: `${assignments.length ? (done / assignments.length) * 100 : 0}%` }} /></div>
        {final && <p style={{ marginTop: 10 }}>Final project: <b>{finalState}</b></p>}
        {next && (
          <>
            <p className="mu" style={{ marginTop: 10, fontSize: 14 }}>Next deadline: <b>{next.title}</b>, {showDate(next.due_on)}</p>
            <span className="chip">{dueText(next.due_on)}</span>
          </>
        )}
        <div style={{ marginTop: 20 }}><Link to={`/learn/${e.id}`} className="btn">Open weekly plan</Link></div>
        {[['joining-letter', 'Joining letter'], ['receipt', 'Receipt']].map(([path, label]) => (
          <p key={path} style={{ marginTop: 14 }}>{label}: <Link className="lk" to={`/${path}/${e.id}`}>View and download</Link></p>
        ))}
        {docs.map((d) => (
          <p key={d.code} style={{ marginTop: 14 }}>{d.type === 'lor' ? 'Letter of Recommendation' : 'Certificate'}: {d.status === 'valid'
            ? <Link className="lk" to={`/document/${d.code}`}>View and download</Link> : <b>{d.status === 'hold' ? 'on hold' : 'revoked'}</b>}</p>
        ))}
      </div>

      {plan?.length > 0 && (
        <div className="surf pad noprint gap">
          <h3>Your weeks</h3>
          <ol className="tl">
            {weeks(e, start, plan).map((w) => (
              <li key={w.n} className={w.state}>
                <i>{w.n}</i>
                <span>{w.state === 'lock' ? w.title : <Link to={`/learn/${e.id}#week-${w.n}`}>{w.title}{w.focus ? `: ${w.focus.title}` : ''}</Link>}
                  {w.now && <><br /><small className="mu">This week</small></>}</span>
                <em>{w.label}</em>
              </li>
            ))}
          </ol>
        </div>
      )}

    </>
  )
}

// shown until the first enrolment
function FirstSteps({ profile }) {
  const complete = Boolean(profile.phone && profile.college)
  const Step = ({ mark, state, title, text, children }) => (
    <div className="row" style={{ justifyContent: 'flex-start', flexWrap: 'nowrap', alignItems: 'flex-start', padding: '22px 0' }}>
      <span className={`step-mark ${state}`}>{state === 'ok' ? '✓' : mark}</span>
      <div><h3>{title}</h3><p className="mu">{text}</p>{children}</div>
    </div>
  )
  return (
    <>
      <div className="surf pad" style={{ paddingTop: 4, paddingBottom: 4 }}>
        <Step mark="1" state={complete ? 'ok' : 'now'} title="Complete your profile" text="Your name, college and phone number.">
          {!complete && <Link className="lk" to="/profile">Complete profile</Link>}
        </Step>
        <Step mark="2" state={complete ? 'now' : ''} title="Enrol in a batch" text="Choose a domain and duration.">
          <Link className="lk" to="/enrol">Choose a batch</Link>
        </Step>
        <Step mark="3" state="" title="Start week one" text="Your weekly plan appears here." />
      </div>
      <p className="mu" style={{ fontSize: 14, marginTop: 14 }}>Just paid? Refresh in a few minutes.</p>
    </>
  )
}

export function Dashboard() {
  const { profile } = useAuth()
  const [list, setList] = useState(null)
  const [news, setNews] = useState([])
  const [batches, setBatches] = useState([])
  useEffect(() => {
    supabase.from('announcements').select('*').order('created_at', { ascending: false }).limit(5).then(({ data }) => setNews(data ?? []))
    supabase.rpc('open_batches').then(({ data }) => setBatches(data ?? []))
  }, [])
  useEffect(() => {
    supabase.from('enrolments')
      .select('id, weeks, domain_slug, amount_inr, razorpay_payment_id, name_on_certificate, paid_at, batch_domains(batches(start_date))')
      .eq('user_id', profile.id).eq('status', 'paid').order('paid_at', { ascending: false })
      .then(({ data }) => setList(data ?? []))
  }, [profile.id])
  if (list === null) return <PageLoading />
  // the next open batch in each domain
  const open = batches.filter((b, i) => b.seats_left > 0 && batches.findIndex((x) => x.domain_slug === b.domain_slug && x.seats_left > 0) === i)
  const first = (profile.full_name || 'student').split(' ')[0]
  return (
    <div className="wrap page">
      <div className="row greet noprint" style={{ borderBottom: '1px solid #ddd9d0', padding: '0 0 26px', margin: '14px 0 30px' }}>
        <div>
          <h1 className="pg">Hello, {first}</h1>
          <p className="mu" style={{ marginTop: 8 }}>{list.length ? 'Here is where your internship stands.' : 'Three short steps and you are building.'}</p>
        </div>
        <Link to="/enrol" className="btn or">Enrol in an internship</Link>
      </div>
      <div className="flex">
        <div className="f1">
          {list.length === 0 && <FirstSteps profile={profile} />}
          {list.map((e, i) => <div key={e.id} className={i ? 'gap' : ''}><Internship e={e} /></div>)}
        </div>
        <div className="f2 noprint">
          <div className="surf pad">
            <h3>Batches open now</h3>
            {open.length === 0 && <p className="mu" style={{ marginTop: 8 }}>No batch is open right now.</p>}
            {open.map((b) => <div className="row" style={{ flexWrap: 'nowrap', gap: 8 }} key={b.domain_slug}><b>{domainName(b.domain_slug)}</b><span className="mu" style={{ whiteSpace: 'nowrap' }}>Starts {showDate(b.start_date)}</span></div>)}
          </div>
          {news.length > 0 && (
            <div className="surf pad gap">
              <h3>Announcements</h3>
              {news.map((n) => <p key={n.id} className="mu body-text"><Linked text={n.body} /></p>)}
            </div>
          )}
          <div className="surf pad gap">
            <h3>Your profile</h3>
            <p className="mu break">{profile.email}<br />{profile.college}</p>
            <Link className="lk" to="/profile">Edit profile</Link>
          </div>
        </div>
      </div>
    </div>
  )
}