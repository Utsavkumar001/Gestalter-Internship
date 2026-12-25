import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { Linked, Loading, PageLoading } from '../ui'
import { supabase } from '../supabase'
import { addWeeks, daysUntil, domainName, dueText, showDate, todayIST } from '../util'
import { useKept } from '../kept'


// a ring that fills and a number that counts up to it
function Ring({ part, color, label, text, spoken }) {
  return (
    <div className="pring" role="img" aria-label={`${label}: ${spoken}`}>
      <div aria-hidden="true">
        <svg viewBox="0 0 36 36">
          <circle cx="18" cy="18" r="15.9155" />
          {part > 0 && <circle className="arc" cx="18" cy="18" r="15.9155" style={{ stroke: color, strokeDashoffset: 100 - part * 100 }} />}
        </svg>
        <span>{text}</span>
      </div>
      <p className="mu" aria-hidden="true">{label}</p>
    </div>
  )
}
const Num = ({ to }) => <span className="num" style={{ '--to': to }} />
const Count = ({ done, of }) => <><Num to={done} /><small>/{of}</small></>

// where the student is between joining and the certificate
function Journey({ started, tasksDone, finalDone, certified }) {
  const reached = [true, tasksDone, finalDone, certified]
  const now = started ? reached.indexOf(false) : -1
  const at = certified ? 3 : now > 0 ? now : 0
  return (
    <ol className="journey" style={{ '--at': at / 3 }}>
      {['Enrolled', 'Weekly tasks', 'Final project', 'Certificate'].map((label, i) => (
        <li key={label} className={reached[i] ? 'ok' : i === now ? 'now' : ''} aria-current={i === now ? 'step' : undefined}>
          <i />{label}<span className="sr">{reached[i] ? ', completed' : ''}</span>
        </li>
      ))}
    </ol>
  )
}

const FILE_ICON = <><path d="M5 2h7l4 4v12H5z" /><path d="M12 2v4h4M8 11h5M8 14h5" /></>
const LOCK_ICON = <><rect x="4" y="9" width="12" height="9" rx="2" /><path d="M6.5 9V6.5a3.5 3.5 0 017 0V9" /></>

function DocCard({ title, to, note, unlocked }) {
  const inside = (
    <>
      <svg viewBox="0 0 20 20" aria-hidden="true">{to ? FILE_ICON : LOCK_ICON}</svg>
      <b>{title}</b>
      <span>{to ? 'View and download' : note}</span>
    </>
  )
  return to ? <Link className={`dcard${unlocked ? ' unlock' : ''}`} to={to}>{inside}</Link> : <div className="dcard locked">{inside}</div>
}

const NEEDS = { lesson: '', assignment: 'Submit', mini: 'Submit', final: 'See the projects' }

function Internship({ e, first }) {
  const start = e.batch_domains.batches.start_date
  const domain = domainName(e.domain_slug)
  const [plan, setPlan] = useKept(`plan:${e.id}`, null)
  const [docs, setDocs] = useKept(`docs:${e.id}`, [])
  const [read, setRead] = useKept(`done:${e.id}`, null)
  useEffect(() => {
    supabase.rpc('my_plan', { p_enrolment: e.id }).then(({ data }) => setPlan(data ?? []))
    supabase.from('documents').select('code, type, status').eq('enrolment_id', e.id).then(({ data }) => setDocs(data ?? []))
    supabase.rpc('done_lessons', { p_enrolment: e.id }).then(({ data }) => setRead(data ?? []))
  }, [e.id])
  const lessons = (plan ?? []).filter((i) => i.kind === 'lesson')
  const tasks = (plan ?? []).filter((i) => i.kind !== 'lesson')
  // counted the same way as the admin screens and the certificate rule: final project apart
  const assignments = tasks.filter((i) => i.kind !== 'final')
  const done = assignments.filter((i) => i.status === 'done').length
  const lessonsRead = read ? lessons.filter((i) => read.includes(i.item_id)).length : 0
  const final = tasks.find((i) => i.kind === 'final')
  const finalState = !final ? 'None' : ({ submitted: 'Sent', under_review: 'In review', done: 'Done', redo: 'Redo' }[final.status]
    ?? (!final.unlocked ? 'Locked' : final.closed ? 'Closed' : 'Open'))
  const finalPart = final?.status === 'done' ? 1 : final?.status === 'submitted' || final?.status === 'under_review' ? 0.5 : 0
  const today = todayIST()
  const waiting = tasks.filter((i) => !i.status || i.status === 'redo').sort((x, y) => x.due_on.localeCompare(y.due_on))
  // sent back first, then overdue work that is still accepted, then the next deadline
  const redo = waiting.filter((i) => i.status === 'redo' && !i.closed)
  const late = waiting.filter((i) => !i.status && i.unlocked && !i.closed && i.due_on < today).slice(0, 3)
  const next = waiting.find((i) => !i.status && i.due_on >= today)
  const attention = [...redo, ...late, ...(next ? [next] : [])]
  const lesson = read && lessons.find((i) => i.unlocked && !read.includes(i.item_id))
  const where = lesson && `${domain}, week ${lesson.week}, day ${lesson.day ?? 1}`
  const left = daysUntil(addWeeks(start, e.weeks))
  const doc = (type) => docs.find((d) => d.type === type)
  const earned = (d) => d && (d.status === 'valid'
    ? { to: `/document/${d.code}`, unlocked: true }
    : { note: d.status === 'hold' ? 'On hold' : 'Revoked' })
  if (plan === null) return <div className="surf pad"><h2>{domain}</h2><Loading /></div>
  return (
    <div className="intern noprint">
      {lesson && (
        <>
          <div className={`cont${first ? ' first' : ''}`}>
            <div><p>Continue where you left off</p><h2>{lesson.title}</h2><p>{where}</p></div>
            <Link to={`/docs/${e.id}/${lesson.item_id}`} className="btn or">Continue <i className="nudge" aria-hidden="true">→</i></Link>
          </div>
          {first && createPortal(
            <div className="contbar noprint">
              <p className="mu">Next: {lesson.title}</p>
              <Link to={`/docs/${e.id}/${lesson.item_id}`} className="btn or">Continue <i className="nudge" aria-hidden="true">→</i></Link>
            </div>, document.body)}
        </>
      )}
      {attention.length > 0 && (
        <div className="surf pad attn">
          <h3>Needs your attention</h3>
          {attention.map((i) => (
            <div className="row" key={i.item_id}>
              <span className={`dot${i === next ? '' : ' warn'}`} aria-hidden="true" />
              <div className="break">
                <p><b>{i.title}</b>{i.status === 'redo' && ', sent back to redo'}</p>
                <p className="mu">{i.due_on >= today ? `Due ${showDate(i.due_on)}. ${dueText(i.due_on)}` : `Was due ${showDate(i.due_on)}${i.accept_until ? `, accepted until ${showDate(i.accept_until)}` : ''}`}</p>
                {i.status === 'redo' && i.comment && <p className="mu">Comment: <Linked text={i.comment} /></p>}
              </div>
              {i.unlocked && <Link to={`/docs/${e.id}/${i.item_id}`} className="btn lt">{i.status === 'redo' ? 'Resubmit' : NEEDS[i.kind]}</Link>}
            </div>
          ))}
        </div>
      )}
      <div className="surf pad">
        <div className="row" style={{ border: 0, padding: 0 }}>
          <h2>{domain}</h2>
          <span className="mu">{today < start ? `Starts ${showDate(start)}` : left > 0 ? `${left} days left` : 'Duration over'}</span>
        </div>
        <h3 className="sub">Your progress</h3>
        <div className="prings">
          <Ring label="Lessons" color="var(--teal)" part={lessons.length ? lessonsRead / lessons.length : 0}
            text={<Count done={lessonsRead} of={lessons.length} />} spoken={`${lessonsRead} of ${lessons.length}`} />
          <Ring label="Assignments" color="#fb923c" part={assignments.length ? done / assignments.length : 0}
            text={<Count done={done} of={assignments.length} />} spoken={`${done} of ${assignments.length} done`} />
          <Ring label="Final project" color="#17693a" part={finalPart} text={<em>{finalState}</em>} spoken={finalState} />
        </div>
        <h3 className="sub">Your journey</h3>
        <Journey started={today >= start} tasksDone={assignments.length > 0 && done === assignments.length}
          finalDone={final?.status === 'done'} certified={doc('certificate')?.status === 'valid'} />
        <div style={{ marginTop: 24 }}><Link to={`/learn/${e.id}`} className="btn">Open weekly plan</Link></div>
      </div>
      <div className="surf pad">
        <h3 style={{ marginBottom: 14 }}>Your documents</h3>
        <div className="dcards">
          <DocCard title="Joining letter" to={`/joining-letter/${e.id}`} />
          <DocCard title="Receipt" to={`/receipt/${e.id}`} />
          <DocCard title="Certificate" note="75% of assignments and the final project, after your duration ends" {...earned(doc('certificate'))} />
          <DocCard title="Letter of Recommendation" note="All assignments and the final project, after your duration ends" {...earned(doc('lor'))} />
        </div>
      </div>
    </div>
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
  const [list, setList] = useKept('enrolments', null)
  const [news, setNews] = useKept('news', [])
  const [kept, setBatches] = useKept('open', null)
  const batches = kept ?? []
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
          {list.map((e, i) => <div key={e.id} className={i ? 'gap' : ''}><Internship e={e} first={i === 0} /></div>)}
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