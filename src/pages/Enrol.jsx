import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../supabase'
import { DOMAINS, FEES, FEE_NOTE } from '../data'
import { showDate } from '../util'
import { toast } from '../ui'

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
  const [form, setForm] = useState({ domain: DOMAINS.find((d) => d.slug === wanted)?.slug ?? DOMAINS[0].slug, batch: '', weeks: 4, name: profile.full_name, coupon: '', accepted: false })
  const [applied, setApplied] = useState('')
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
  const set = (key) => (e) => {
    setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
    if (['domain', 'batch', 'weeks', 'coupon'].includes(key)) { setApplied(''); setPrice(null) }
    setState((s) => ({ ...s, error: '' }))
  }
  const fee = FEES.find(([w]) => w === Number(form.weeks))[1]

  const applyCoupon = async () => {
    const { data, error } = await supabase.rpc('quote', {
      p_batch: chosen.batch_id, p_domain: form.domain, p_weeks: Number(form.weeks), p_coupon: form.coupon,
    })
    if (error) return setState((s) => ({ ...s, error: error.message }))
    setApplied(form.coupon); setPrice(data[0].amount)
  }

  const pay = async (e) => {
    e.preventDefault()
    setState({ busy: true, error: '', result: '' })
    try {
      await loadCheckout()
      const order = await call('create-order', {
        batch: chosen.batch_id, domain: form.domain, weeks: Number(form.weeks),
        name: form.name, coupon: applied, accepted: form.accepted,
      })
      new window.Razorpay({
        key: order.key, order_id: order.orderId, amount: order.amount, currency: 'INR',
        name: 'Gestalter Internships',
        prefill: { name: form.name, email: profile.email, contact: profile.phone },
        handler: async (response) => {
          try {
            const { status } = await call('verify-payment', response)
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
    return <div className="page narrow"><h1>Payment</h1><p>{text}</p><Link to="/dashboard" className="btn">Go to dashboard</Link></div>
  }
  if (!(profile.phone && profile.college)) {
    return <div className="page form"><h1>Enrol</h1><p>Complete your profile first.</p><Link to="/profile" state={{ from: `/enrol${wanted ? `?domain=${wanted}` : ''}` }} className="btn">Complete profile</Link></div>
  }
  return (
    <div className="page form">
      <h1>Enrol</h1>
      <form onSubmit={pay}>
        <label>Domain<select value={form.domain} onChange={set('domain')}>
          {DOMAINS.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}
        </select></label>
        <label>Batch<select value={chosen?.batch_id ?? ''} onChange={set('batch')} disabled={!chosen}>
          {!chosen && <option value="">{batches === null ? 'Loading…' : 'No open batch right now'}</option>}
          {open.map((b) => (
            <option key={b.batch_id} value={b.batch_id} disabled={b.seats_left === 0}>
              Starts {showDate(b.start_date)} · {b.seats_left === 0 ? 'full' : `${b.seats_left} seats left`}
            </option>
          ))}
        </select></label>
        {batches !== null && !chosen && (
          <p className="notice">No batch is open for this domain right now. Please choose another domain or check again later.</p>
        )}
        <label>Duration<select value={form.weeks} onChange={set('weeks')}>
          {FEES.map(([w, a]) => <option key={w} value={w}>{w} weeks · ₹{a}</option>)}
        </select></label>
        <label>Name on certificate<input value={form.name} onChange={set('name')} required minLength={2} /></label>
        <p className="preview">Your certificate will read: <b>{form.name.trim() || '—'}</b></p>
        <label>Coupon code (optional)
          <span className="inline">
            <input value={form.coupon} onChange={set('coupon')} autoCapitalize="characters" />
            <button type="button" className="btn outline" onClick={applyCoupon} disabled={!chosen || !form.coupon.trim()}>Apply</button>
          </span>
        </label>
        <p className="total">To pay: {price !== null && price < fee && <s>₹{fee}</s>} <strong>₹{price ?? fee}</strong></p>
        <p className="muted">{FEE_NOTE}</p>
        <label className="check"><input type="checkbox" checked={form.accepted} onChange={set('accepted')} required />
          I accept that the fee is non-refundable and that the certificate depends on completing my work.</label>
        {state.error && <p className="error" role="alert">{state.error}</p>}
        <button className="btn" disabled={state.busy || !chosen}>{state.busy ? 'Please wait…' : 'Pay and enrol'}</button>
      </form>
    </div>
  )
}