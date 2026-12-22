import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { DOMAINS, FEES } from '../data'
import { showDate } from '../util'
import { Loading, toast, useBusy } from '../ui'

const values = (e) => { e.preventDefault(); return new FormData(e.target) }
const Message = ({ m }) => m?.error && <p className="error" role="alert">{m.error}</p>

export function Batches() {
  const [list, setList] = useState(null)
  const [message, setMessage] = useState(null)
  const [busy, once] = useBusy()
  const load = () => supabase.from('batches').select('id, start_date, registration_closes, batch_domains(domain_slug, seats)')
    .order('start_date', { ascending: false }).then(({ data }) => setList(data ?? []))
  useEffect(() => { load() }, [])

  const create = (e) => {
    const form = e.target
    const v = values(e)
    once(async () => {
    const { error } = await supabase.rpc('create_batch', {
      p_start: v.get('start'), p_closes: v.get('closes'), p_domains: v.getAll('domain'), p_seats: Number(v.get('seats')),
    })
    setMessage(error ? { error: error.message } : null)
    if (!error) { toast('Batch created.'); form.reset() }
    await load()
    })
  }
  const remove = async (b) => {
    if (!confirm(`Delete the batch starting ${showDate(b.start_date)}?`)) return
    const { error } = await supabase.from('batches').delete().eq('id', b.id)
    if (error) toast('This batch has enrolments, so it cannot be deleted.', 'error')
    else toast('Batch deleted.')
    load()
  }
  return (
    <section>
      <h2>Batches</h2>
      {list === null && <Loading />}
      {list?.length === 0 && <p className="muted">No batches yet.</p>}
      {list?.map((b) => (
        <div className="row" key={b.id}>
          <b>{showDate(b.start_date)}</b>
          <span>Closes {showDate(b.registration_closes)} · {b.batch_domains.map((d) =>
            `${DOMAINS.find((x) => x.slug === d.domain_slug)?.name} (${d.seats})`).join(', ')}</span>
          <button className="link" onClick={() => remove(b)}>Delete</button>
        </div>
      ))}
      <form onSubmit={create} className="narrowform">
        <label>Start date<input type="date" name="start" required /></label>
        <label>Registration closes<input type="date" name="closes" required /></label>
        <fieldset><legend>Domains</legend>
          {DOMAINS.map((d) => <label className="check" key={d.slug}><input type="checkbox" name="domain" value={d.slug} defaultChecked />{d.name}</label>)}
        </fieldset>
        <label>Seats per domain<input type="number" name="seats" min="1" defaultValue="60" required /></label>
        <Message m={message} />
        <button className="btn" disabled={busy}>{busy ? 'Creating…' : 'Create batch'}</button>
      </form>
    </section>
  )
}

export function Coupons() {
  const [list, setList] = useState(null)
  const [batches, setBatches] = useState([])
  const [message, setMessage] = useState(null)
  const [busy, once] = useBusy()
  const load = () => {
    supabase.from('coupons').select('*').order('created_at', { ascending: false }).then(({ data }) => setList(data ?? []))
    supabase.from('batches').select('id, start_date').order('start_date').then(({ data }) => setBatches(data ?? []))
  }
  useEffect(() => { load() }, [])

  const create = (e) => {
    const form = e.target
    const v = Object.fromEntries(values(e))
    once(async () => {
    const { error } = await supabase.from('coupons').insert({
      code: v.code.trim().toUpperCase(), percent: Number(v.percent), starts_on: v.starts_on, expires_on: v.expires_on,
      max_uses: Number(v.max_uses), domain_slug: v.domain_slug || null,
      weeks: v.weeks ? Number(v.weeks) : null, batch_id: v.batch_id ? Number(v.batch_id) : null,
    })
    setMessage(error ? { error: error.code === '23505' ? 'That code already exists.' : error.message } : null)
    if (!error) { toast('Coupon created.'); form.reset() }
    load()
    })
  }
  const toggle = async (c) => {
    const { error } = await supabase.from('coupons').update({ active: !c.active }).eq('id', c.id)
    if (error) toast(error.message, 'error')
    else toast(`${c.code} switched ${c.active ? 'off' : 'on'}.`)
    load()
  }
  return (
    <section>
      <h2>Coupons</h2>
      {list === null && <Loading />}
      {list?.map((c) => (
        <div className="row" key={c.id}>
          <b>{c.code}</b>
          <span>{c.percent}% off · {showDate(c.starts_on)} to {showDate(c.expires_on)} · {c.max_uses} uses · {c.active ? 'on' : 'off'}</span>
          <button className="link" onClick={() => toggle(c)}>{c.active ? 'Switch off' : 'Switch on'}</button>
        </div>
      ))}
      <form onSubmit={create} className="narrowform">
        <label>Code<input name="code" required minLength={3} /></label>
        <label>Discount % (1 to 98)<input type="number" name="percent" min="1" max="98" required /></label>
        <label>Starts<input type="date" name="starts_on" required /></label>
        <label>Expires<input type="date" name="expires_on" required /></label>
        <label>Total uses<input type="number" name="max_uses" min="1" required /></label>
        <label>Domain<select name="domain_slug"><option value="">Any</option>{DOMAINS.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}</select></label>
        <label>Duration<select name="weeks"><option value="">Any</option>{FEES.map(([w]) => <option key={w} value={w}>{w} weeks</option>)}</select></label>
        <label>Batch<select name="batch_id"><option value="">Any</option>{batches.map((b) => <option key={b.id} value={b.id}>Starts {showDate(b.start_date)}</option>)}</select></label>
        <Message m={message} />
        <button className="btn" disabled={busy}>{busy ? 'Creating…' : 'Create coupon'}</button>
      </form>
    </section>
  )
}

export function Flagged() {
  const [list, setList] = useState([])
  useEffect(() => {
    supabase.from('enrolments').select('id, amount_inr, flag_reason, razorpay_payment_id, profiles(email)')
      .eq('status', 'flagged').then(({ data }) => setList(data ?? []))
  }, [])
  if (!list.length) return null
  return (
    <section>
      <h2>Paid but not enrolled</h2>
      {list.map((e) => (
        <div className="row" key={e.id}><b>{e.profiles.email}</b><span>₹{e.amount_inr} · {e.flag_reason} · {e.razorpay_payment_id}</span></div>
      ))}
      <p className="muted">Refund these from your Razorpay dashboard.</p>
    </section>
  )
}