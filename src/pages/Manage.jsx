import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { DOMAINS, FEES } from '../data'
import { showDate } from '../util'
import { Btn, DraftForm, Loading, clearDraft, toast, useBusy } from '../ui'
import { useKept } from '../kept'

const values = (e) => { e.preventDefault(); return new FormData(e.target) }
const Message = ({ m }) => m?.error && <p className="err" role="alert">{m.error}</p>

export function Batches() {
  const [list, setList] = useKept('batches', null)
  const [message, setMessage] = useState(null)
  const [busy, once] = useBusy()
  const [editing, setEditing] = useState(null)
  const [locked, setLocked] = useState(true)
  useEffect(() => {
    if (!editing) return
    setLocked(true)
    supabase.from('enrolments').select('id', { count: 'exact', head: true }).eq('batch_id', editing.id).eq('status', 'paid')
      .then(({ count }) => setLocked(count !== 0))
  }, [editing])
  const change = (e) => {
    const v = values(e)
    const seats = Number(v.get('seats'))
    once(async () => {
      const { error } = await supabase.rpc('edit_batch', {
        p_id: editing.id, p_start: v.get('start') ?? editing.start_date, p_closes: v.get('closes'),
        p_seats: seats === editing.batch_domains[0]?.seats ? null : seats,
      })
      setMessage(error ? { error: error.message } : null)
      if (!error) { toast('Batch updated.'); setEditing(null) }
      await load()
    })
  }
  const load = () => supabase.from('batches').select('id, start_date, registration_closes, batch_domains(domain_slug, seats)')
    .order('start_date', { ascending: false }).then(({ data }) => setList(data ?? []))
  useEffect(() => { load() }, [])

  const create = (e) => {
    const form = e.target
    const v = values(e)
    if (v.get('closes') > v.get('start')) return setMessage({ error: 'Registration must close on or before the start date.' })
    once(async () => {
    const { error } = await supabase.rpc('create_batch', {
      p_start: v.get('start'), p_closes: v.get('closes'), p_domains: v.getAll('domain'), p_seats: Number(v.get('seats')),
    })
    setMessage(error ? { error: error.message } : null)
    if (!error) { toast('Batch created.'); form.reset(); clearDraft('batch') }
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
    <section className="flex">
      <div className="f1" style={{ flexBasis: 380 }}>
        {list === null && <div className="surf pad"><Loading /></div>}
        {list?.length === 0 && <div className="surf pad"><p className="mu">No batches yet.</p></div>}
        {list?.length > 0 && (
          <div className="surf tw" style={{ overflow: 'auto' }}>
            <table className="t cards">
              <thead><tr><th scope="col" style={{ width: '20%' }}>Starts</th><th scope="col" style={{ width: '25%' }}>Registration closes</th><th scope="col" style={{ width: '40%' }}>Domains (seats)</th><th scope="col" style={{ width: '15%' }}>Actions</th></tr></thead>
              <tbody>
                {list.map((b) => (
                  <tr key={b.id}>
                    <td><b>{showDate(b.start_date)}</b></td><td data-l="Registration closes">{showDate(b.registration_closes)}</td>
                    <td data-l="Seats">{b.batch_domains.map((d) => `${DOMAINS.find((x) => x.slug === d.domain_slug)?.name} (${d.seats})`).join(', ')}</td>
                    <td className="nw"><button type="button" className="lk" onClick={() => { setMessage(null); setEditing(b) }}>Edit</button> &nbsp; <button type="button" className="lk" onClick={() => remove(b)}>Delete</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div className="f2">
        {editing && (
          <div className="surf pad" key={editing.id}>
            <h3>Edit batch, {showDate(editing.start_date)}</h3>
            <form onSubmit={change}>
              <div className="stack sm" style={{ marginTop: 14 }}>
                <div className="two" style={{ gap: 12 }}>
                  <label className="fld">Start date<input type="date" name="start" defaultValue={editing.start_date} disabled={locked} required /></label>
                  <label className="fld">Registration closes<input type="date" name="closes" defaultValue={editing.registration_closes} required /></label>
                </div>
                <label className="fld">Seats per domain<input type="number" name="seats" min="1" defaultValue={editing.batch_domains[0]?.seats} required /></label>
                <p className="mu" style={{ fontSize: 13 }}>Start date is locked once a student has enrolled. Seats cannot go below the number already taken.</p>
                <Message m={message} />
                <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}><Btn type="submit" busy={busy}>Save changes</Btn><button type="button" className="lk" onClick={() => { setEditing(null); setMessage(null) }}>Cancel</button></div>
              </div>
            </form>
          </div>
        )}
        <div className="surf pad" hidden={Boolean(editing)}>
          <h3>New batch</h3>
          <DraftForm draft="batch" onSubmit={create}>
            <div className="stack sm" style={{ marginTop: 14 }}>
              <div className="two" style={{ gap: 12 }}>
                <label className="fld">Start date<input type="date" name="start" required /></label>
                <label className="fld">Registration closes<input type="date" name="closes" required /></label>
              </div>
              <fieldset style={{ border: 0, padding: 0 }}>
                <legend className="fld">Domains</legend>
                {DOMAINS.map((d) => <label className="clickrow" style={{ padding: '3px 0' }} key={d.slug}><input type="checkbox" name="domain" value={d.slug} defaultChecked />{d.name}</label>)}
              </fieldset>
              <label className="fld">Seats per domain<input type="number" name="seats" min="1" defaultValue="60" required /></label>
              <Message m={message} />
              <div><Btn type="submit" busy={busy}>Create batch</Btn></div>
            </div>
          </DraftForm>
        </div>
      </div>
    </section>
  )
}

export function Coupons() {
  const [list, setList] = useKept('coupons', null)
  const [batches, setBatches] = useKept('coupon-batches', [])
  const [message, setMessage] = useState(null)
  const [busy, once] = useBusy()
  const load = () => {
    supabase.from('coupons').select('*').order('created_at', { ascending: false }).then(({ data }) => setList(data ?? []))
    supabase.from('batches').select('id, start_date').order('start_date').then(({ data }) => setBatches(data ?? []))
  }
  useEffect(() => { load() }, [])

  const [editing, setEditing] = useState(null)
  const change = (e) => {
    const v = Object.fromEntries(values(e))
    if (v.expires_on < v.starts_on) return setMessage({ error: 'The expiry date cannot be before the start date.' })
    once(async () => {
      const { error } = await supabase.from('coupons').update({
        percent: Number(v.percent), max_uses: Number(v.max_uses), starts_on: v.starts_on, expires_on: v.expires_on,
      }).eq('id', editing.id)
      setMessage(error ? { error: error.message } : null)
      if (!error) { toast(`${editing.code} updated.`); setEditing(null) }
      load()
    })
  }
  const create = (e) => {
    const form = e.target
    const v = Object.fromEntries(values(e))
    if (v.expires_on < v.starts_on) return setMessage({ error: 'The expiry date cannot be before the start date.' })
    once(async () => {
    const { error } = await supabase.from('coupons').insert({
      code: v.code.trim().toUpperCase(), percent: Number(v.percent), starts_on: v.starts_on, expires_on: v.expires_on,
      max_uses: Number(v.max_uses), domain_slug: v.domain_slug || null,
      weeks: v.weeks ? Number(v.weeks) : null, batch_id: v.batch_id ? Number(v.batch_id) : null,
    })
    setMessage(error ? { error: error.code === '23505' ? 'That code already exists.' : error.message } : null)
    if (!error) { toast('Coupon created.'); form.reset(); clearDraft('coupon') }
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
    <section className="flex">
      <div className="f1" style={{ flexBasis: 380 }}>
        {list === null && <div className="surf pad"><Loading /></div>}
        {list?.length === 0 && <div className="surf pad"><p className="mu">No coupons yet.</p></div>}
        {list?.length > 0 && (
          <div className="surf tw" style={{ overflow: 'auto' }}>
            <table className="t cards">
              <thead><tr><th scope="col" style={{ width: '22%' }}>Code</th><th scope="col" style={{ width: '12%' }}>Off</th><th scope="col" style={{ width: '32%' }}>Valid</th><th scope="col" style={{ width: '10%' }}>Uses</th><th scope="col" style={{ width: '24%' }}>Actions</th></tr></thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id}>
                    <td className="nw"><b>{c.code}</b></td><td data-l="Off">{c.percent}%</td>
                    <td data-l="Valid">{showDate(c.starts_on)} to {showDate(c.expires_on)}</td><td data-l="Uses">{c.max_uses}</td>
                    <td className="nw">{c.active ? 'On' : 'Off'} &nbsp; <button type="button" className="lk" onClick={() => { setMessage(null); setEditing(c) }}>Edit</button> &nbsp; <button type="button" className="lk" onClick={() => toggle(c)}>{c.active ? 'Switch off' : 'Switch on'}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div className="f2">
        {editing && (
          <div className="surf pad" key={editing.id}>
            <h3>Edit {editing.code}</h3>
            <form onSubmit={change}>
              <div className="stack sm" style={{ marginTop: 14 }}>
                <label className="fld">Discount % (1 to 98)<input type="number" name="percent" min="1" max="98" defaultValue={editing.percent} required /></label>
                <label className="fld">Total uses<input type="number" name="max_uses" min="1" defaultValue={editing.max_uses} required /></label>
                <div className="two" style={{ gap: 12 }}>
                  <label className="fld">Starts<input type="date" name="starts_on" defaultValue={editing.starts_on} required /></label>
                  <label className="fld">Expires<input type="date" name="expires_on" defaultValue={editing.expires_on} required /></label>
                </div>
                <p className="mu" style={{ fontSize: 13 }}>The code itself cannot be changed. Past payments stay as they were.</p>
                <Message m={message} />
                <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}><Btn type="submit" busy={busy}>Save changes</Btn><button type="button" className="lk" onClick={() => { setEditing(null); setMessage(null) }}>Cancel</button></div>
              </div>
            </form>
          </div>
        )}
        <div className="surf pad" hidden={Boolean(editing)}>
          <h3>New coupon</h3>
          <DraftForm draft="coupon" onSubmit={create}>
            <div className="stack sm" style={{ marginTop: 14 }}>
              <label className="fld">Code<input name="code" required minLength={3} maxLength={40} /></label>
              <label className="fld">Discount % (1 to 98)<input type="number" name="percent" min="1" max="98" required /></label>
              <div className="two" style={{ gap: 12 }}>
                <label className="fld">Starts<input type="date" name="starts_on" required /></label>
                <label className="fld">Expires<input type="date" name="expires_on" required /></label>
              </div>
              <label className="fld">Total uses<input type="number" name="max_uses" min="1" required /></label>
              <label className="fld">Domain<select name="domain_slug"><option value="">Any</option>{DOMAINS.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}</select></label>
              <label className="fld">Duration<select name="weeks"><option value="">Any</option>{FEES.map(([w]) => <option key={w} value={w}>{w} weeks</option>)}</select></label>
              <label className="fld">Batch<select name="batch_id"><option value="">Any</option>{batches.map((b) => <option key={b.id} value={b.id}>Starts {showDate(b.start_date)}</option>)}</select></label>
              <Message m={message} />
              <div><Btn type="submit" busy={busy}>Create coupon</Btn></div>
            </div>
          </DraftForm>
        </div>
      </div>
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
    <section className="surf pad" style={{ marginBottom: 18 }}>
      <h3>Paid but not enrolled</h3>
      {list.map((e) => (
        <div className="row" key={e.id}><b className="break">{e.profiles.email}</b><span className="mu break">₹{e.amount_inr}, {e.flag_reason}, {e.razorpay_payment_id}</span></div>
      ))}
      <p className="mu" style={{ fontSize: 14 }}>Refund these from your Razorpay dashboard.</p>
    </section>
  )
}