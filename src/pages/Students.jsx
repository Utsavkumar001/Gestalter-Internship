import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import { DOMAINS } from '../data'
import { domainName, downloadCSV, showDate, todayIST } from '../util'
import { Loading, toast, useBusy } from '../ui'

function useStudents() {
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [batches, setBatches] = useState([])
  const load = () => {
    supabase.rpc('student_list').then(({ data }) => { setStudents(data ?? []); setLoading(false) })
    supabase.from('batches').select('id, start_date, batch_domains(domain_slug, seats)').order('start_date', { ascending: false })
      .then(({ data }) => setBatches(data ?? []))
  }
  useEffect(() => { load() }, [])
  return { students, batches, load, loading }
}

export function Overview() {
  const { students, batches } = useStudents()
  const [pending, setPending] = useState(0)
  useEffect(() => { supabase.rpc('review_queue').then(({ data }) =>
    setPending((data ?? []).filter((r) => r.status === 'submitted' || r.status === 'under_review').length)) }, [])
  const paid = students.filter((s) => s.status === 'paid')
  const tiles = [['Enrolled', paid.length], ['Waiting for review', pending], ['Fees received', `₹${students.reduce((n, s) => n + s.amount_inr, 0)}`], ['Inactive', paid.filter((s) => s.inactive).length]]
  return (
    <section>
      <div className="cards">{tiles.map(([k, v]) => <div className="card" key={k}><p className="muted">{k}</p><h2>{v}</h2></div>)}</div>
      <h2>Seats in open and upcoming batches</h2>
      {batches.filter((b) => b.start_date >= todayIST()).map((b) => (
        <div className="row" key={b.id}><b>{showDate(b.start_date)}</b><span>{b.batch_domains.map((d) =>
          `${domainName(d.domain_slug)}: ${paid.filter((s) => s.batch_id === b.id && s.domain_slug === d.domain_slug).length}/${d.seats}`).join(' · ')}</span></div>
      ))}
    </section>
  )
}

export function StudentList() {
  const { students, batches, load, loading } = useStudents()
  const [busy, once] = useBusy()
  const [f, setF] = useState({ text: '', batch: '', domain: '', status: '' })
  const [message, setMessage] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const startOf = (id) => batches.find((b) => b.id === id)?.start_date
  const shown = students.filter((s) =>
    (!f.batch || s.batch_id === Number(f.batch)) && (!f.domain || s.domain_slug === f.domain)
    && (!f.status || (f.status === 'inactive' ? s.inactive : f.status === 'behind' ? s.behind > 0 : s.status === f.status))
    && `${s.student} ${s.email} ${s.phone} ${s.college}`.toLowerCase().includes(f.text.toLowerCase()))

  const run = (name, args, ok) => once(async () => {
    const { data, error } = await supabase.rpc(name, args)
    if (error) toast(error.message, 'error')
    else toast(ok(data))
    await load()
  })
  const shift = (s, batch) => {
    if (confirm(`Move ${s.student} to the batch starting ${showDate(startOf(batch))}?`))
      run('shift_batch', { p_enrolment: s.enrolment_id, p_batch: batch }, () => 'Student moved.')
  }
  const remove = (s) => { if (confirm(`Remove ${s.student} from this internship? The fee is not refunded.`)) run('remove_student', { p_enrolment: s.enrolment_id }, () => 'Student removed.') }
  const coupon = (s) => {
    const percent = Number(prompt('Discount % for their next internship (1 to 98)'))
    if (percent) run('personal_coupon', { p_enrolment: s.enrolment_id, p_percent: percent }, (code) => { setMessage(`Coupon ${code} created for ${s.student}. Send it to them.`); return 'Coupon created.' })
  }
  const remind = () => once(async () => {
    const { data, error } = await supabase.functions.invoke('send-emails', { body: {} })
    if (error) toast('Could not send. Check the email setup.', 'error')
    else toast(`${data.queued} reminders added, ${data.sent} emails sent.`)
  })
  const exportAll = () => downloadCSV('students.csv', shown.map((s) => ({
    Name: s.student, Email: s.email, Phone: s.phone, College: s.college, Domain: domainName(s.domain_slug),
    Batch: startOf(s.batch_id), Weeks: s.weeks, Status: s.status, Done: s.done, Total: s.total, Behind: s.behind,
    Paid: s.amount_inr, Coupon: s.coupon, PaymentID: s.payment_id, PaidOn: s.paid_on,
  })))
  const usage = Object.values(students.filter((s) => s.coupon).reduce((all, s) => {
    all[s.coupon] ??= { code: s.coupon, uses: 0, paid: 0 }
    all[s.coupon].uses++; all[s.coupon].paid += s.amount_inr
    return all
  }, {}))

  return (
    <section>
      <div className="filters">
        <input placeholder="Search name, email, phone, college" value={f.text} onChange={set('text')} />
        <select value={f.batch} onChange={set('batch')} aria-label="Batch"><option value="">All batches</option>{batches.map((b) => <option key={b.id} value={b.id}>{showDate(b.start_date)}</option>)}</select>
        <select value={f.domain} onChange={set('domain')} aria-label="Domain"><option value="">All domains</option>{DOMAINS.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}</select>
        <select value={f.status} onChange={set('status')} aria-label="Status"><option value="">All</option><option value="paid">Enrolled</option><option value="behind">Behind</option><option value="inactive">Inactive</option><option value="flagged">Paid, not enrolled</option><option value="removed">Removed</option></select>
      </div>
      <p className="actions">
        <button className="btn outline" onClick={exportAll}>Download for Excel (CSV)</button>
        <button className="btn outline" disabled={busy} onClick={remind}>Email students who are behind</button>
      </p>
      {message && <p role="status">{message}</p>}
      {loading ? <Loading /> : <p className="muted">{shown.length} students</p>}
      {shown.map((s) => (
        <article className="card task" key={s.enrolment_id}>
          <p><b>{s.student}</b> · {s.email} · {s.phone}<br />
            <span className="muted">{s.college} · {domainName(s.domain_slug)} · {s.weeks} weeks · {startOf(s.batch_id) && showDate(startOf(s.batch_id))} · {s.done}/{s.total} done{s.behind > 0 && ` · ${s.behind} overdue`}{s.inactive && ' · inactive'}{s.status !== 'paid' && ` · ${s.status}`}</span></p>
          {s.status !== 'removed' && (
            <p className="actions">
              <select value="" onChange={(e) => shift(s, Number(e.target.value))} aria-label="Move to batch">
                <option value="">Move to batch…</option>
                {batches.filter((b) => b.id !== s.batch_id && b.batch_domains.some((d) => d.domain_slug === s.domain_slug)).map((b) => <option key={b.id} value={b.id}>{showDate(b.start_date)}</option>)}
              </select>
              <button className="link" onClick={() => coupon(s)}>Give coupon</button>
              {s.status === 'paid' && <button className="link" onClick={() => remove(s)}>Remove</button>}
            </p>
          )}
        </article>
      ))}
      <h2>Coupon usage</h2>
      {usage.length === 0 && <p className="muted">No coupon has been used.</p>}
      {usage.map((u) => <div className="row" key={u.code}><b>{u.code}</b><span>{u.uses} uses · ₹{u.paid} received</span></div>)}
    </section>
  )
}

export function Certificates() {
  const [list, setList] = useState(null)
  const [busy, once] = useBusy()
  const [signers, setSigners] = useState([])
  const [picked, setPicked] = useState([])
  const [message, setMessage] = useState('')
  const load = () => {
    supabase.rpc('certificate_list').then(({ data }) => setList(data ?? []))
    supabase.from('signatories').select('*').order('id').then(({ data }) => setSigners(data ?? []))
  }
  useEffect(() => { load() }, [])

  const issue = (type, ids) => once(async () => {
    const { data, error } = await supabase.rpc('issue', { p_enrolments: ids, p_type: type })
    if (error) toast(error.message, 'error')
    else toast(`${data} issued.`)
    setPicked([]); await load()
  })
  const status = async (code, value) => {
    if (value === 'revoked' && !confirm('Revoke this document?')) return
    const { error } = await supabase.rpc('set_document_status', { p_code: code, p_status: value })
    if (error) toast(error.message, 'error')
    else toast('Updated.')
    load()
  }
  const choose = async (id) => {
    await supabase.from('signatories').update({ chosen: false }).neq('id', id)
    const { error } = await supabase.from('signatories').update({ chosen: true }).eq('id', id)
    toast(error ? error.message : 'Signature changed.', error ? 'error' : 'ok')
    load()
  }
  const addSigner = (e) => {
    e.preventDefault()
    const form = e.target
    once(async () => {
    const v = new FormData(form)
    const file = v.get('image')
    if (file.size > 200000) return setMessage('Signature image must be under 200 KB.')
    const image = file.size ? await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsDataURL(file) }) : ''
    const { error } = await supabase.from('signatories').insert({ name: v.get('name'), title: v.get('title'), image, chosen: signers.length === 0 })
    setMessage(error ? error.message : ''); if (!error) { form.reset(); toast('Signatory added.') } load()
    })
  }
  const cell = (row, type, label) => {
    const code = row[`${type}_code`], state = row[`${type}_status`]
    if (!code) return row[type] ? <button className="btn outline" disabled={busy} onClick={() => issue(type, [row.enrolment_id])}>Issue {label}</button> : <span className="muted">{label}: not eligible</span>
    return <span>{label}: <Link to={`/document/${code}`}>{code}</Link> <b className={`tag ${state}`}>{state}</b>{' '}
      {state !== 'valid' && <button className="link" onClick={() => status(code, 'valid')}>Restore</button>}{' '}
      {state !== 'revoked' && <button className="link" onClick={() => status(code, 'revoked')}>Revoke</button>}</span>
  }
  return (
    <section>
      <h2>Eligible and issued</h2>
      {message && <p role="status">{message}</p>}
      {list === null && <Loading />}
      {list?.length === 0 && <p className="muted">No student is eligible yet. Students appear after their duration ends.</p>}
      {list?.map((r) => (
        <article className="card task" key={r.enrolment_id}>
          <label className="check"><input type="checkbox" checked={picked.includes(r.enrolment_id)}
            onChange={(e) => setPicked(e.target.checked ? [...picked, r.enrolment_id] : picked.filter((x) => x !== r.enrolment_id))} />
            <span><b>{r.student}</b> · {domainName(r.domain_slug)} · {r.done}/{r.total} assignments</span></label>
          <p className="actions">{cell(r, 'certificate', 'Certificate')} {cell(r, 'lor', 'LoR')}</p>
        </article>
      ))}
      {picked.length > 0 && <p className="actions">
        <button className="btn" disabled={busy} onClick={() => issue('certificate', picked)}>Issue certificates</button>
        <button className="btn" disabled={busy} onClick={() => issue('lor', picked)}>Issue LoRs</button></p>}
      <h2>Signature on new documents</h2>
      {signers.map((s) => (
        <label className="check" key={s.id}><input type="radio" name="signer" checked={s.chosen} onChange={() => choose(s.id)} />{s.name}, {s.title}</label>
      ))}
      <form onSubmit={addSigner} className="narrowform">
        <label>Name<input name="name" required /></label>
        <label>Title<input name="title" placeholder="Founder, Gestalter Studio" required /></label>
        <label>Signature image (PNG or JPG, under 200 KB)<input type="file" name="image" accept="image/png,image/jpeg" /></label>
        <button className="btn outline" disabled={busy}>Add signatory</button>
      </form>
    </section>
  )
}

export function Log() {
  const [list, setList] = useState([])
  useEffect(() => { supabase.from('activity_log').select('*').order('id', { ascending: false }).limit(200).then(({ data }) => setList(data ?? [])) }, [])
  return (
    <section>
      <h2>Recent admin actions</h2>
      {list.map((a) => <div className="row" key={a.id}><span className="muted">{new Date(a.created_at).toLocaleString('en-IN')}</span><span>{a.action.replace(/_/g, ' ')}: {a.target}</span></div>)}
    </section>
  )
}