import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../supabase'
import { DOMAINS, FEES, FEE_NOTE } from '../data'
import { forgetNext, showDate } from '../util'
import { Btn, PageLoading, Saved, shake, toast, useDraft } from '../ui'

const loadCheckout = () => new Promise((resolve, reject) => {
  if (window.Razorpay) return resolve()
  const s = document.createElement('script')
  s.src = 'https://checkout.razorpay.com/v1/checkout.js'
  s.onload = resolve
  s.onerror = () => { s.remove(); reject(new Error('Could not open the payment window. Check your connection.')) }
  document.body.appendChild(s)
})

// edge functions put their message in the response body
async function call(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    const detail = await error.context?.json?.().catch(() => null)
    throw new Error(detail?.error ?? error.message)
  }
  return data
}

export function Enrol() {
  const { profile } = useAuth()
  const [batches, setBatches] = useState(null)
  const navigate = useNavigate()
  const wanted = useSearchParams()[0].get('domain')
  const wantedWeeks = Number(useSearchParams()[0].get('weeks'))
  const [name, setName, clearName, nameSaved] = useDraft(`${profile.id}:enrol:name`, profile.full_name)
  const [coupon, setCoupon, clearCoupon, couponSaved] = useDraft(`${profile.id}:enrol:coupon`)
  const [form, setForm] = useState({ domain: DOMAINS.find((d) => d.slug === wanted)?.slug ?? DOMAINS[0].slug, batch: '', weeks: FEES.some(([w]) => w === wantedWeeks) ? wantedWeeks : 4, accepted: false })
  const [fees, setFees] = useState(FEES)
  useEffect(() => {
    supabase.from('fees').select('weeks, amount_inr').order('weeks')
      .then(({ data }) => data?.length && setFees(data.map((f) => [f.weeks, f.amount_inr])))
  }, [])
  const [applied, setApplied] = useState('')
  const [mine, setMine] = useState([])
  useEffect(() => {
    forgetNext()
    supabase.from('enrolments').select('batch_id, domain_slug').eq('user_id', profile.id).eq('status', 'paid')
      .then(({ data }) => setMine(data ?? []))
  }, [profile.id])
  const [price, setPrice] = useState(null)
  const [state, setState] = useState({ busy: false, error: '', result: '' })

  useEffect(() => {
    supabase.rpc('open_batches').then(({ data, error }) => {
      if (error) setState((s) => ({ ...s, error: error.message }))
      setBatches(data ?? [])
    })
  }, [])

  const open = (batches ?? []).filter((b) => b.domain_slug === form.domain)
  const chosen = open.find((b) => String(b.batch_id) === form.batch) ?? open.find((b) => b.seats_left > 0)
  const joined = chosen && mine.some((m) => m.batch_id === chosen.batch_id && m.domain_slug === form.domain)
  const set = (key) => (e) => {
    setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
    if (['domain', 'batch', 'weeks'].includes(key)) { setApplied(''); setPrice(null) }
    setState((s) => ({ ...s, error: '' }))
  }
  const fee = fees.find(([w]) => w === Number(form.weeks))?.[1] ?? 0

  const applyCoupon = async () => {
    const { data, error } = await supabase.rpc('quote', {
      p_batch: chosen.batch_id, p_domain: form.domain, p_weeks: Number(form.weeks), p_coupon: coupon,
    })
    if (error || data[0].problem) return setState((s) => ({ ...s, error: error?.message ?? data[0].problem }))
    setApplied(coupon); setPrice(data[0].amount); toast('Coupon applied.')
  }

  const pay = async (e) => {
    e.preventDefault()
    setState({ busy: true, error: '', result: '' })
    try {
      await loadCheckout()
      const order = await call('create-order', {
        batch: chosen.batch_id, domain: form.domain, weeks: Number(form.weeks),
        name, coupon: applied, accepted: form.accepted,
      })
      new window.Razorpay({
        key: order.key, order_id: order.orderId, amount: order.amount, currency: 'INR',
        name: 'Gestalter Internships',
        prefill: { name, email: profile.email, contact: /^\d{10}$/.test(profile.phone) ? '+91' + profile.phone : profile.phone },
        handler: async (response) => {
          try {
            const { status } = await call('verify-payment', response)
            clearName(name); clearCoupon()
            if (status === 'paid') {
              toast('Payment received. You are enrolled.')
              return navigate('/dashboard', { replace: true })
            }
            setState({ busy: false, error: '', result: status })
          } catch {
            setState({ busy: false, error: '', result: 'processing' })
          }
        },
        modal: { ondismiss: () => setState({ busy: false, error: '', result: '' }) },
      }).open()
    } catch (err) {
      setState({ busy: false, error: err.message, result: '' })
    }
  }

  if (state.result) {
    const text = {
      processing: 'Your payment is being confirmed. Check your dashboard in a few minutes. Do not pay again.',
      flagged: 'We received your payment but could not enrol you. We will refund it or move you. Do not pay again.',
    }[state.result] ?? 'Check your dashboard.'
    return (
      <div className="wrap page w500"><div className="surf pad" style={{ padding: 36 }}>
        <h1 className="pg">Payment</h1><p style={{ margin: '16px 0 22px' }}>{text}</p><Link to="/dashboard" className="btn">Go to dashboard</Link>
      </div></div>
    )
  }
  if (!(profile.phone && profile.college)) {
    return (
      <div className="wrap page w500"><div className="surf pad" style={{ padding: 36 }}>
        <h1 className="pg">Enrol</h1><p style={{ margin: '16px 0 22px' }}>Complete your profile first.</p>
        <Link to="/profile" state={{ from: `/enrol${wanted ? `?domain=${wanted}` : ''}` }} className="btn">Complete profile</Link>
      </div></div>
    )
  }
  if (batches === null) return <PageLoading />

  const pick = (key, value) => set(key)({ target: { type: 'radio', value } })
  const submit = (e) => {
    if (!form.accepted) {
      e.preventDefault()
      shake(e.currentTarget.querySelector('.accept'))
      return toast('Tick the box to continue.', 'error')
    }
    pay(e)
  }
  const domain = DOMAINS.find((d) => d.slug === form.domain).name
  const toPay = price ?? fee
  const Line = ({ label, children }) => <div className="row" style={{ padding: '10px 0' }}><span className="mu">{label}</span><b>{children}</b></div>
  return (
    <div className="wrap page">
      <h1 className="pg">Enrol</h1>
      <form className="flex" style={{ marginTop: 22 }} onSubmit={submit}>
        <div className="f1">
          <div className="surf pad">
            <p className="fld" id="domain-label">Domain</p>
            <div className="choices" role="radiogroup" aria-labelledby="domain-label">
              {DOMAINS.map((d) => (
                <label className="ch" key={d.slug}><input type="radio" name="domain" checked={form.domain === d.slug} onChange={() => pick('domain', d.slug)} /><span>{d.name}</span></label>
              ))}
            </div>
            <label className="fld" style={{ marginTop: 20 }}>Batch<select value={chosen?.batch_id ?? ''} onChange={set('batch')} disabled={!chosen}>
              {!chosen && <option value="">No open batch right now</option>}
              {open.map((b) => (
                <option key={b.batch_id} value={b.batch_id} disabled={b.seats_left === 0}>
                  Starts {showDate(b.start_date)}, {b.seats_left === 0 ? 'full' : `${b.seats_left} seats left`}
                </option>
              ))}
            </select></label>
            {!chosen && <p className="note" style={{ marginTop: 10 }}>No batch is open for this domain right now. Please choose another domain or check again later.</p>}
            {joined && <p className="note" style={{ marginTop: 10 }}>You are already enrolled in this course for this batch. <Link className="lk" to="/dashboard">Go to your dashboard</Link></p>}
            <p className="fld" id="weeks-label" style={{ marginTop: 20 }}>Duration</p>
            <div className="choices" role="radiogroup" aria-labelledby="weeks-label">
              {fees.map(([w, a]) => (
                <label className="ch" key={w}><input type="radio" name="weeks" checked={Number(form.weeks) === w} onChange={() => pick('weeks', w)} /><span><b>{w} weeks</b><br /><span className="mu">₹{a}</span></span></label>
              ))}
            </div>
            <label className="fld" style={{ marginTop: 20 }}>Name on certificate<input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={100} /></label>
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', marginTop: 20 }}>
              <label className="fld" style={{ flex: 1, minWidth: 0 }}>Coupon code (optional)
                <input value={coupon} maxLength={40} autoCapitalize="characters" onChange={(e) => { setCoupon(e.target.value); setApplied(''); setPrice(null); setState((s) => ({ ...s, error: '' })) }} />
              </label>
              <button type="button" className="btn lt" onClick={applyCoupon} disabled={!chosen || !coupon.trim()}>Apply</button>
            </div>
            <Saved show={nameSaved || couponSaved} />
          </div>
        </div>
        <div className="f2">
          <div className="surf pad">
            <h3>Your internship</h3>
            <Line label="Domain">{domain}</Line>
            <Line label="Starts">{chosen ? showDate(chosen.start_date) : '—'}</Line>
            <Line label="Duration">{form.weeks} weeks</Line>
            <Line label="Certificate name">{name.trim() || '—'}</Line>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', margin: '16px 0 8px' }}>
              <span>To pay</span>
              <span>{price !== null && price < fee && <s className="mu" style={{ marginRight: 10 }}>₹{fee}</s>}
                <span key={toPay} className="disp bump" style={{ fontSize: 36, display: 'inline-block' }}>₹{toPay}</span></span>
            </div>
            <p className="mu" style={{ fontSize: 14 }}>{FEE_NOTE}</p>
            <label className="clickrow accept" style={{ fontSize: 14, margin: '14px 0 18px' }}><input type="checkbox" checked={form.accepted} onChange={set('accepted')} />
              I accept that the fee is non-refundable and that the certificate depends on completing my work.</label>
            {state.error && <p className="err" role="alert" style={{ marginBottom: 12 }}>{state.error}</p>}
            <Btn type="submit" className="or" busy={state.busy} disabled={!chosen || joined} style={{ width: '100%' }}>Pay and enrol</Btn>
          </div>
        </div>
      </form>
    </div>
  )
}