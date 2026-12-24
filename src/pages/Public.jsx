import { useEffect, useState, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { DOMAINS, FEES, FEE_NOTE } from '../data'
import { PLANS, isMini } from '../plans'
import { supabase } from '../supabase'
import { homeFor, useAuth } from '../auth'
import { rememberNext, showDate } from '../util'
import { useKept } from '../kept'

// fees come from the database when connected, so they match what students are charged
function useFees() {
  const [fees, setFees] = useKept('fees', FEES)
  useEffect(() => {
    supabase?.from('fees').select('weeks, amount_inr').order('weeks')
      .then(({ data }) => data?.length && setFees(data.map((f) => [f.weeks, f.amount_inr])))
  }, [])
  return fees
}

// the line fills as you scroll, and each week slides in when you reach it
function Timeline({ children }) {
  const list = useRef(null)
  useEffect(() => {
    const el = list.current
    const seen = new IntersectionObserver((found) => found.forEach((f) => {
      // weeks already scrolled past (a jump down the page) count as reached
      if (f.isIntersecting || f.boundingClientRect.top < 0) { f.target.classList.add('in'); seen.unobserve(f.target) }
    }), { rootMargin: '0px 0px -8% 0px' })
    for (const li of el.children) seen.observe(li)
    const fill = () => {
      const box = el.getBoundingClientRect()
      el.style.setProperty('--fill', Math.min(1, Math.max(0, (window.innerHeight * 0.7 - box.top) / box.height)))
    }
    window.addEventListener('scroll', fill, { passive: true })
    window.addEventListener('resize', fill)
    fill()
    return () => { seen.disconnect(); window.removeEventListener('scroll', fill); window.removeEventListener('resize', fill) }
  }, [])
  return <ol className="line grow" ref={list}>{children}</ol>
}

// the main button depends on who is looking
function useStart() {
  const { session, profile } = useAuth()
  return (query = '') => {
    if (!session) return { to: '/signup', label: 'Create your account', onClick: () => query && rememberNext(`/enrol${query}`) }
    if (profile?.role === 'student') return { to: `/enrol${query}`, label: 'Enrol now' }
    return { to: homeFor(profile?.role), label: 'Go to my account' }
  }
}

export function Unpaid() {
  const fees = useFees()
  const start = useStart()
  const main = start()
  const rise = { paddingTop: 88 }
  const split = { borderTop: '2px solid currentColor', paddingTop: 18 }
  return (
    <div className="wrap">
      <section style={{ display: 'flex', flexWrap: 'wrap', gap: 56, alignItems: 'center', padding: '80px 0 88px' }}>
        <div style={{ flex: '1 1 480px', minWidth: 0 }}>
          <h1 style={{ fontSize: 'clamp(42px,5.4vw,70px)', lineHeight: 1.04 }}>Learn by building, one week at a time.</h1>
          <p className="mu" style={{ fontSize: 18, marginTop: 22, maxWidth: '30em' }}>Follow weekly modules, submit real work and get it reviewed. Finish and earn a certificate anyone can verify.</p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 32 }}>
            <Link to={main.to} className="btn or">{main.label}</Link>
            <Link to="/faq" className="btn lt">Read the questions</Link>
          </div>
          <p className="mu" style={{ fontSize: 14, marginTop: 18 }}>Unpaid internship, no stipend.</p>
        </div>
        <div className="surf" style={{ flex: '1 1 360px', minWidth: 0, padding: '8px 28px' }}>
          {DOMAINS.map((d, i) => (
            <Link key={d.slug} className="press" to={`/unpaid/${d.slug}`}
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '26px 0', borderBottom: i < DOMAINS.length - 1 ? '1px solid #e7e4dc' : 0 }}>
              <span><h3>{d.name}</h3><span className="mu" style={{ display: 'block', fontSize: 14 }}>{d.line}</span></span>
              <span style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap' }}>See details</span>
            </Link>
          ))}
        </div>
      </section>

      <section style={{ borderTop: '1px solid #ddd9d0', paddingTop: 56 }}>
        <h2>How it works</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 36, marginTop: 28 }}>
          {[
            ['1. Enrol', 'Pick a domain, a batch and a duration.'],
            ['2. Build every week', 'Read the module, then submit your work as a GitHub link.'],
            ['3. Get reviewed', 'An admin marks it done or tells you what to redo.'],
            ['4. Earn your certificate', 'Finish your final project. Anyone can verify the document online.'],
          ].map(([title, text]) => <div key={title}><h3>{title}</h3><p className="mu" style={{ marginTop: 8 }}>{text}</p></div>)}
        </div>
      </section>

      <section style={rise}>
        <h2>Duration and fee</h2>
        <div className="surf" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 1, background: '#e7e4dc', overflow: 'hidden', marginTop: 24 }}>
          {fees.map(([weeks, amount]) => (
            <Link key={weeks} className="press tile" to={start(`?weeks=${weeks}`).to} onClick={start(`?weeks=${weeks}`).onClick} style={{ background: '#fdfcfa', padding: 24 }}>
              <span className="mu" style={{ display: 'block' }}>{weeks} weeks</span>
              <span className="disp" style={{ display: 'block', fontSize: 32 }}>₹{amount}</span>
            </Link>
          ))}
        </div>
        <p className="mu" style={{ fontSize: 14, marginTop: 14 }}>{FEE_NOTE}</p>
      </section>

      <section style={rise}>
        <h2>How you earn your documents</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 36, marginTop: 24 }}>
          <div style={split}><h3>Certificate</h3><p className="mu" style={{ marginTop: 6 }}>At least 75% of assignments and the final project.</p></div>
          <div style={split}><h3>Letter of Recommendation</h3><p className="mu" style={{ marginTop: 6 }}>All assignments and the final project.</p></div>
        </div>
        <p className="mu" style={{ fontSize: 14, marginTop: 18 }}>Both are issued only after your internship duration ends.</p>
      </section>

      <section className="surf" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 20, padding: '36px 40px', marginTop: 88 }}>
        <div><h2>Ready to build something?</h2><p className="mu" style={{ marginTop: 6 }}>Choose a batch and start with week one.</p></div>
        <Link to={main.to} className="btn or">{main.label}</Link>
      </section>
    </div>
  )
}

const DURATIONS = [4, 6, 8, 12, 16, 20]
const FAQ = [
  ['Is there a stipend?', 'No. This is an unpaid internship.'],
  ['Then why is there a fee?', FEE_NOTE],
  ['Can I get a refund?', 'No. The fee is non-refundable. Double or failed-enrolment payments are returned.'],
  ['Will my college accept it?', 'Rules differ between colleges. Please check with your college before enrolling.'],
]

function Sample({ name, weeks, close }) {
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [])
  return createPortal(
    <div className="veil" role="dialog" aria-modal="true" aria-label="Sample certificate" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="big">
        <div className="mc">
          <b>Certificate of Completion</b>Sample<span className="nm">Your Name</span>
          <p>has successfully completed {Number(weeks) === 8 ? 'an' : 'a'} {weeks}-week<br />{name} internship<br />at Gestalter Studio, from (start date) to (end date).</p>
        </div>
        <button type="button" className="btn or" style={{ width: '100%' }} onClick={close} autoFocus>Close</button>
      </div>
    </div>, document.body)
}

// on phones the join button stays at the bottom of the screen
function JoinBar({ children }) {
  useEffect(() => {
    document.body.classList.add('has-joinbar')
    return () => document.body.classList.remove('has-joinbar')
  }, [])
  return createPortal(<div className="joinbar noprint">{children}</div>, document.body)
}

export function Domain() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const fees = useFees()
  const start = useStart()
  const [weeks, setWeeks] = useState(8)
  const [batches, setBatches] = useKept('open', null)
  const [open, setOpen] = useState(false)
  const [options, setOptions] = useKept(`options:${slug}:${weeks}`, null)
  useEffect(() => {
    let live = true
    supabase.from('final_options').select('id, title, summary').eq('domain_slug', slug).eq('duration', weeks).order('position')
      .then(({ data }) => { if (live) setOptions(data ?? []) })
    return () => { live = false }
  }, [slug, weeks])
  useEffect(() => { supabase?.rpc('open_batches').then(({ data }) => setBatches(data ?? [])) }, [])

  const index = DOMAINS.findIndex((d) => d.slug === slug)
  if (index < 0) return <Navigate to="/unpaid" replace />
  const d = PLANS[slug]
  const plan = d.plans[weeks]
  const next = batches?.find((b) => b.domain_slug === slug && b.seats_left > 0)
  const fee = `₹${fees.find(([w]) => w === weeks)?.[1] ?? ''}`
  const minis = plan.weeks.filter((_, i) => isMini(i + 1)).length
  const join = start(`?domain=${slug}&weeks=${weeks}`)

  return (
    <div className="wrap see">
      <div className="dsw" role="group" aria-label="Domain">
        <i className={`p${index}`} />
        {DOMAINS.map((x) => (
          <button type="button" key={x.slug} className={x.slug === slug ? 'on' : ''} aria-pressed={x.slug === slug}
            onClick={() => navigate(`/unpaid/${x.slug}`, { replace: true })}>{x.name}</button>
        ))}
      </div>

      <section className="hero">
        <div>
          <h1 className={d.name.length > 8 ? 'long' : ''}>{d.name}</h1><div className="under" key={slug} />
          <p style={{ fontSize: 22, marginTop: 22 }}>{d.line}</p>
          <p className="pill">Unpaid internship, no stipend</p>
        </div>
        <div className="surf pad">
          <h3>Before you join</h3><p className="mu" style={{ marginTop: 8 }}>{d.pre}</p>
          <p style={{ fontWeight: 600, marginTop: 20 }}>Tools you will use</p>
          <div className="keys">{d.tools.map((t) => <span className="key" key={t}>{t}</span>)}</div>
        </div>
      </section>

      <section>
        <h2>Choose your duration</h2>
        <div className="dp" role="group" aria-label="Duration">
          <i className={`p${DURATIONS.indexOf(weeks)}`} />
          {DURATIONS.map((w) => (
            <button type="button" key={w} className={w === weeks ? 'on' : ''} aria-pressed={w === weeks} onClick={() => setWeeks(w)}>
              <b>{w}</b><span>weeks</span>
            </button>
          ))}
        </div>

        <div className="plan">
          <div className="stick"><div className="surf pad">
            <p className="mu">Commitment fee</p>
            <p className="disp" style={{ fontSize: 58 }}>{fee}</p>
            <p className="mu" style={{ fontSize: 13, marginBottom: 8 }}>Non-refundable.</p>
            <div className="stat"><span className="mu">Weekly tasks</span><b>{weeks - minis}</b></div>
            <div className="stat"><span className="mu">Mini projects</span><b>{minis}</b></div>
            <div className="stat"><span className="mu">Final project</span><b>1</b></div>
            <p style={{ marginTop: 12, fontSize: 14 }}><strong>For the certificate:</strong> finish {Math.ceil(weeks * 0.75)} of the {weeks} weekly tasks, plus the final project.</p>
            <p className="mu" style={{ marginTop: 14, fontSize: 14 }}>{plan.outcome}</p>
          </div></div>

          <div>
            <h2>Week by week</h2>
            <p className="mu" style={{ margin: '8px 0 18px' }}>Each week has five daily lessons with quizzes, and one graded task. Orange weeks are mini projects.</p>
            <Timeline key={`${slug}-${weeks}`}>
              {plan.weeks.map(([lesson, task], i) => {
                const n = i + 1
                return (
                  <li key={n} className={`wk${isMini(n) ? ' mini' : ''}${n === weeks ? ' last' : ''}`}>
                    <span className="node">{n}</span>
                    <div className="card">
                      <div><small>Week {n} lessons</small><strong>{lesson}</strong></div>
                      <div><small>{isMini(n) ? 'Mini project' : 'Graded task'}</small><strong>{task}</strong></div>
                      {n === weeks && <p className="opens">Final project is due this week.</p>}
                    </div>
                  </li>
                )
              })}
            </Timeline>
          </div>
        </div>
      </section>

      <section className="fin">
        <p style={{ color: '#fda55c', fontWeight: 600 }}>Final project for {weeks} weeks</p>
        {supabase && options === null
          ? <div aria-busy="true" aria-label="Loading projects"><div className="sk" style={{ width: '70%', height: 44 }} /><div className="sk" style={{ width: '55%' }} /><div className="sk" style={{ width: '48%' }} /></div>
          : <h3>{options?.length ? `Choose one of ${options.length} projects` : plan.final}</h3>}
        {options?.length > 0 && (
          <ul style={{ color: '#c9cdd8', marginTop: 18, paddingLeft: 20, maxWidth: 640 }}>
            {options.map((o) => <li key={o.id} style={{ marginBottom: 8 }}><b style={{ color: '#fff' }}>{o.title}</b>: {o.summary}</li>)}
          </ul>
        )}
        <p style={{ color: '#c9cdd8', marginTop: 18, maxWidth: 560 }}>You build one final project to show what you learnt, and submit it as a GitHub repository link. It opens on the day your batch starts.</p>
      </section>

      <section className="sec">
        <h2>How reviews work</h2>
        <div className="trio">
          <div className="step"><span className="n">1</span><h3>Submit a link</h3><p className="mu">Push your work to GitHub and submit the repository link.</p></div>
          <div className="step"><span className="n">2</span><h3>It gets checked</h3><p className="mu">An admin reviews your work.</p></div>
          <div className="step"><span className="n">3</span><h3>Done, or redo</h3><p className="mu">It is marked done, or sent back for you to improve. Work closes 14 days after its due date.</p></div>
        </div>
        <h2 style={{ marginTop: 72 }}>Documents you get</h2>
        <div className="doclist">
          <article className="doc"><h3>Joining letter</h3><div className="ruled" /><p className="mu" style={{ marginTop: 'auto' }}>After you enrol.</p></article>
          <article className="doc">
            <h3>Certificate</h3>
            <div className="mc"><b>Certificate of Completion</b><span className="nm">Your Name</span><p>has successfully completed {Number(weeks) === 8 ? 'an' : 'a'} {weeks}-week<br />{d.name} internship<br />at Gestalter Studio</p></div>
            <button type="button" className="btn lt" style={{ marginBottom: 14 }} onClick={() => setOpen(true)}>View sample</button>
            <p className="mu" style={{ marginTop: 'auto' }}>After your duration ends, with at least 75% of tasks and the final project.</p>
          </article>
          <article className="doc"><h3>Letter of Recommendation</h3><div className="ruled" /><p className="mu" style={{ marginTop: 'auto' }}>After your duration ends, with all tasks and the final project.</p></article>
        </div>
      </section>

      <section className="sec">
        <h2>Next batch</h2>
        <div className="surf ticket" aria-busy={(supabase && !batches) || undefined}>
          {[['Starts', next ? showDate(next.start_date) : 'To be announced'], ['Register by', next ? showDate(next.registration_closes) : '—'], ['Seats left', next ? next.seats_left : '—']].map(([label, value]) => (
            <div key={label}><span className="mu">{label}</span>{supabase && !batches ? <div className="sk" style={{ width: '75%', height: 22 }} /> : <b>{value}</b>}</div>
          ))}
          <div><span className="mu">You chose</span><b>{weeks} weeks</b></div>
        </div>
      </section>

      <section className="sec end">
        <div>
          <h2 style={{ marginBottom: 8 }}>Questions</h2>
          {FAQ.map(([q, a]) => (
            <details key={q} style={{ padding: '18px 0', borderBottom: '1px solid #e7e4dc' }}>
              <summary style={{ fontWeight: 600, cursor: 'pointer' }}>{q}</summary><p className="mu" style={{ marginTop: 8 }}>{a}</p>
            </details>
          ))}
        </div>
        <div className="surf join">
          <h2>{d.name}, {weeks} weeks</h2><p className="mu" style={{ margin: '10px 0 22px' }}>Commitment fee {fee}</p>
          <Link to={join.to} onClick={join.onClick} className="btn or" style={{ width: '100%' }}>{join.label}</Link>
        </div>
      </section>

      {open && <Sample name={d.name} weeks={weeks} close={() => setOpen(false)} />}
      <JoinBar><div><b>{d.name}, {weeks} weeks</b>{fee}</div><Link to={join.to} onClick={join.onClick} className="btn or">{join.label}</Link></JoinBar>
    </div>
  )
}

export function Paid() {
  return (
    <div className="wrap" style={{ textAlign: 'center', paddingTop: 150, paddingBottom: 90 }}>
      <h1 style={{ fontSize: 56 }}>Coming Soon</h1>
      <p className="mu" style={{ margin: '14px 0 30px' }}>Paid internship</p>
      <Link to="/unpaid" className="btn">See the Unpaid Internship</Link>
    </div>
  )
}