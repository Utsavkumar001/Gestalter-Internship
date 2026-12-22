import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { DOMAINS, FEES, FEE_NOTE } from '../data'
import { supabase } from '../supabase'
import { homeFor, useAuth } from '../auth'
import { showDate } from '../util'

// fees come from the database when connected, so they match what students are charged
function useFees() {
  const [fees, setFees] = useState(FEES)
  useEffect(() => {
    supabase?.from('fees').select('weeks, amount_inr').order('weeks')
      .then(({ data }) => data?.length && setFees(data.map((f) => [f.weeks, f.amount_inr])))
  }, [])
  return fees
}

// the main button depends on who is looking
function Start({ domain }) {
  const { session, profile } = useAuth()
  if (!session) return <Link to="/signup" className="btn big">Create your account</Link>
  if (profile?.role === 'student') return <Link to={`/enrol${domain ? `?domain=${domain}` : ''}`} className="btn big">Enrol now</Link>
  return <Link to={homeFor(profile?.role)} className="btn big">Go to my account</Link>
}

function FeeTable() {
  const fees = useFees()
  return (
    <section>
      <h2>Duration and fee</h2>
      <div className="fees">
        {fees.map(([weeks, amount]) => (
          <div key={weeks}><span>{weeks} weeks</span><strong>₹{amount}</strong></div>
        ))}
      </div>
      <p className="muted">{FEE_NOTE}</p>
    </section>
  )
}

export function Unpaid() {
  return (
    <div className="page">
      <section className="hero">
        <p className="tag">Unpaid Internship · no stipend</p>
        <h1>Learn by building, one week at a time.</h1>
        <p>Follow weekly modules, submit real work and get it reviewed. Finish and earn a certificate anyone can verify.</p>
        <Start />
      </section>
      <section>
        <h2>Choose your domain</h2>
        <div className="cards">
          {DOMAINS.map((d) => (
            <Link key={d.slug} to={`/unpaid/${d.slug}`} className="card">
              <h3>{d.name}</h3><p>{d.line}</p><span>See details →</span>
            </Link>
          ))}
        </div>
      </section>
      <FeeTable />
      <section>
        <h2>How you earn your documents</h2>
        <div className="cards">
          <div className="card"><h3>Certificate</h3><p>At least 75% of assignments and the final project.</p></div>
          <div className="card"><h3>Letter of Recommendation</h3><p>All assignments and the final project.</p></div>
        </div>
        <p className="muted">Both are issued only after your internship duration ends.</p>
      </section>
    </div>
  )
}

export function Domain() {
  const { slug } = useParams()
  const domain = DOMAINS.find((d) => d.slug === slug)
  const [next, setNext] = useState(null)
  useEffect(() => {
    setNext(null)
    if (!supabase) return
    supabase.rpc('open_batches').then(({ data }) =>
      setNext(data?.find((b) => b.domain_slug === slug && b.seats_left > 0) ?? null))
  }, [slug])
  if (!domain) return <Navigate to="/unpaid" replace />
  return (
    <div className="page">
      <section className="hero">
        <p className="tag">Unpaid Internship</p>
        <h1>{domain.name}</h1>
        <p>{domain.line}</p>
        <p className="batch">
          {next ? <>Next batch starts <b>{showDate(next.start_date)}</b>. Register by {showDate(next.registration_closes)}. {next.seats_left} seats left.</>
                : <>Next batch date: <b>to be announced</b>.</>}
        </p>
        <Start domain={slug} />
      </section>
      <section>
        <h2>What you will do</h2>
        <ul>
          <li>A module and tasks every week</li>
          <li>Assignments submitted as GitHub links and reviewed</li>
          <li>A final project at the end</li>
        </ul>
        <p className="muted">The detailed weekly syllabus will be published before the first batch opens.</p>
      </section>
      <FeeTable />
    </div>
  )
}

export function Paid() {
  return (
    <div className="page soon">
      <p className="tag">Paid Internship</p>
      <h1>Coming Soon</h1>
      <Link to="/unpaid">See the Unpaid Internship</Link>
    </div>
  )
}