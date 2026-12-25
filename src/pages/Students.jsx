import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { DOMAINS } from '../data'
import { addWeeks, domainName, downloadCSV, showDate, todayIST } from '../util'
import { Btn, DraftForm, Loading, clearDraft, party, toast, useBusy } from '../ui'
import { useKept } from '../kept'

function useStudents() {
  const [students, setStudents] = useKept('students', [])
  const [loading, setLoading] = useKept('students-loading', true)
  const [batches, setBatches] = useKept('student-batches', [])
  const load = () => {
    supabase.rpc('student_list').then(({ data }) => { setStudents(data ?? []); setLoading(false) })
    supabase.from('batches').select('id, start_date, batch_domains(domain_slug, seats)').order('start_date', { ascending: false })
      .then(({ data }) => setBatches(data ?? []))
  }
  useEffect(() => { load() }, [])
  return { students, batches, load, loading }
}

export function Overview() {
  const [, setParams] = useSearchParams()
  const { students, batches } = useStudents()
  const [pending, setPending] = useKept('pending', 0)
  useEffect(() => { supabase.rpc('review_queue').then(({ data }) =>
    setPending((data ?? []).filter((r) => r.status === 'submitted' || r.status === 'under_review').length)) }, [])
  const paid = students.filter((s) => s.status === 'paid')
  const received = students.filter((s) => s.status === 'paid' || s.status === 'removed').reduce((n, s) => n + s.amount_inr, 0)
  // each number opens its own list
  const tiles = [['Enrolled', paid.length, 'See students', { tab: 'Students', status: 'paid' }], ['Waiting for review', pending, 'Open reviews', { tab: 'Teaching' }],
    ['Fees received', received, 'See records', { tab: 'Records' }, '₹'], ['Inactive', paid.filter((s) => s.inactive).length, 'See students', { tab: 'Students', status: 'inactive' }]]
  // a batch stays here while its longest course (20 weeks) is still running
  const current = batches.filter((b) => addWeeks(b.start_date, 20) > todayIST())
  return (
    <section>
      <div className="tiles">
        {tiles.map(([label, value, action, to, unit]) => (
          <button type="button" key={label} className={`surf stile${label === 'Waiting for review' && value ? ' calls' : ''}`} onClick={() => setParams(to)}>
            <span className="mu">{label}</span>
            <span className="disp">{unit}<span className="num" style={{ '--to': value }} /><span className="sr">{value}</span></span>
            <span className="lk">{action}</span>
          </button>
        ))}
      </div>
      {current.length === 0 && <div className="surf pad gap"><p className="mu">No running or upcoming batch.</p></div>}
      {current.map((b) => (
        <div className="surf pad gap" key={b.id}>
          <h3>Seats in the batch starting {showDate(b.start_date)}</h3>
          {b.batch_domains.map((d) => {
            const n = paid.filter((s) => s.batch_id === b.id && s.domain_slug === d.domain_slug).length
            return (
              <div className="row" style={{ display: 'block' }} key={d.domain_slug}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}><b>{domainName(d.domain_slug)}</b><span className="mu">{n} of {d.seats}</span></div>
                <div className="bartrack"><div style={{ width: `${Math.min(100, (n / d.seats) * 100)}%` }} /></div>
              </div>
            )
          })}
        </div>
      ))}
    </section>
  )
}

export function StudentList() {
  const { students, batches, load, loading } = useStudents()
  const [busy, once] = useBusy()
  const [params] = useSearchParams()
  const [f, setF] = useState({ text: '', batch: '', domain: '', status: params.get('status') ?? '' })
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
    if (!percent) return
    if (!Number.isInteger(percent) || percent < 1 || percent > 98) return toast('Enter a whole number from 1 to 98.', 'error')
    run('personal_coupon', { p_enrolment: s.enrolment_id, p_percent: percent }, (code) => { setMessage(`Coupon ${code} created for ${s.student}. Send it to them.`); return 'Coupon created.' })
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

  const STATE = { paid: 'Enrolled', flagged: 'Paid, not enrolled', removed: 'Removed' }
  return (
    <section>
      <div className="two" style={{ gap: 10 }}>
        <input placeholder="Search name, email, phone, college" aria-label="Search" value={f.text} onChange={set('text')} />
        <select value={f.batch} onChange={set('batch')} aria-label="Batch"><option value="">All batches</option>{batches.map((b) => <option key={b.id} value={b.id}>{showDate(b.start_date)}</option>)}</select>
        <select value={f.domain} onChange={set('domain')} aria-label="Domain"><option value="">All domains</option>{DOMAINS.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}</select>
        <select value={f.status} onChange={set('status')} aria-label="Status"><option value="">All</option><option value="paid">Enrolled</option><option value="behind">Behind</option><option value="inactive">Inactive</option><option value="flagged">Paid, not enrolled</option><option value="removed">Removed</option></select>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, margin: '14px 0' }}>
        <button type="button" className="btn lt" onClick={exportAll}>Download for Excel (CSV)</button>
        <Btn className="lt" busy={busy} onClick={remind}>Email students who are behind</Btn>
      </div>
      {message && <p className="note break" role="status" style={{ marginBottom: 14 }}>{message}</p>}
      {loading ? <div className="surf pad"><Loading /></div> : <p className="mu" style={{ marginBottom: 10 }}>{shown.length} students</p>}
      {shown.length > 0 && (
        <div className="surf tw" style={{ overflow: 'auto' }}>
          <table className="t cards">
            <thead><tr><th scope="col" style={{ width: '30%' }}>Student</th><th scope="col" style={{ width: '18%' }}>Domain</th><th scope="col" style={{ width: '13%' }}>Progress</th><th scope="col" style={{ width: '12%' }}>Status</th><th scope="col" style={{ width: '27%' }}>Actions</th></tr></thead>
            <tbody>
              {shown.map((s) => (
                <tr key={s.enrolment_id}>
                  <td className="break"><b>{s.student}</b><br /><span className="mu">{s.email}<br />{s.phone}, {s.college}</span></td>
                  <td>{domainName(s.domain_slug)}, {s.weeks} weeks<br /><span className="mu">{startOf(s.batch_id) && showDate(startOf(s.batch_id))}</span></td>
                  <td>{s.done} of {s.total}{s.behind > 0 && <><br /><span className="err">{s.behind} overdue</span></>}</td>
                  <td>{s.inactive ? 'Inactive' : STATE[s.status] ?? s.status}</td>
                  <td>{s.status !== 'removed' && (
                    <span className="acts">
                      <select value="" onChange={(e) => shift(s, Number(e.target.value))} aria-label={`Move ${s.student} to another batch`}>
                        <option value="">Move to batch…</option>
                        {batches.filter((b) => b.id !== s.batch_id && b.batch_domains.some((d) => d.domain_slug === s.domain_slug)).map((b) => <option key={b.id} value={b.id}>{showDate(b.start_date)}</option>)}
                      </select>
                      <button type="button" className="lk" onClick={() => coupon(s)}>Give coupon</button>
                      {s.status === 'paid' && <button type="button" className="lk" onClick={() => remove(s)}>Remove</button>}
                    </span>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3 style={{ margin: '30px 0 12px' }}>Coupon usage</h3>
      {usage.length === 0 ? <p className="mu">No coupon has been used.</p> : (
        <div className="surf tw" style={{ overflow: 'auto' }}>
          <table className="t cards">
            <thead><tr><th scope="col" style={{ width: '40%' }}>Code</th><th scope="col" style={{ width: '30%' }}>Uses</th><th scope="col" style={{ width: '30%' }}>Fees received</th></tr></thead>
            <tbody>{usage.map((u) => <tr key={u.code}><td><b>{u.code}</b></td><td data-l="Uses">{u.uses}</td><td data-l="Fees received">₹{u.paid}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export function Certificates() {
  const [list, setList] = useKept('certificates', null)
  const [busy, once] = useBusy()
  const [signers, setSigners] = useKept('signers', [])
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
    else { toast(`${data} issued.`); if (data) party() }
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
  const [signer, setSigner] = useState(null)
  const readImage = (file) => new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsDataURL(file) })
  const saveSigner = (e) => {
    e.preventDefault()
    const v = new FormData(e.target)
    once(async () => {
      const file = v.get('image')
      if (file.size > 200000) return setMessage('Signature image must be under 200 KB.')
      const row = { name: v.get('name'), title: v.get('title') }
      if (file.size) row.image = await readImage(file)
      const { error } = await supabase.from('signatories').update(row).eq('id', signer.id)
      setMessage(error ? error.message : ''); if (!error) { toast('Signatory updated.'); setSigner(null) } load()
    })
  }
  const removeSigner = async (s) => {
    if (!confirm(`Remove ${s.name}?`)) return
    const { error } = await supabase.from('signatories').delete().eq('id', s.id).eq('chosen', false)
    toast(error ? error.message : 'Signatory removed.', error ? 'error' : 'ok')
    if (signer?.id === s.id) setSigner(null)
    load()
  }
  const addSigner = (e) => {
    e.preventDefault()
    const form = e.target
    once(async () => {
    const v = new FormData(form)
    const file = v.get('image')
    if (file.size > 200000) return setMessage('Signature image must be under 200 KB.')
    const image = file.size ? await readImage(file) : ''
    const { error } = await supabase.from('signatories').insert({ name: v.get('name'), title: v.get('title'), image, chosen: signers.length === 0 })
    setMessage(error ? error.message : ''); if (!error) { form.reset(); clearDraft('signatory'); toast('Signatory added.') } load()
    })
  }
  const cell = (row, type, label) => {
    const code = row[`${type}_code`], state = row[`${type}_status`]
    const name = label[0].toUpperCase() + label.slice(1)
    if (!code) return row[type] ? <Btn className="lt sm" busy={busy} onClick={() => issue(type, [row.enrolment_id])}>Issue {label}</Btn> : <span className="mu">{name}: not eligible</span>
    return <span>{name}: <Link className="lk" to={`/document/${code}`}>{code}</Link>, <b className={state === 'valid' ? 'good' : 'err'}>{state}</b>{' '}
      {state !== 'valid' && <button type="button" className="lk" onClick={() => status(code, 'valid')}>Restore</button>}{' '}
      {state !== 'revoked' && <button type="button" className="lk" onClick={() => status(code, 'revoked')}>Revoke</button>}</span>
  }
  return (
    <section className="flex">
      <div className="f1" style={{ flexBasis: 380 }}>
        <div className="surf pad">
          <h3>Eligible and issued</h3>
          {message && <p className="err" role="status">{message}</p>}
          {list === null && <Loading />}
          {list?.length === 0 && <p className="mu" style={{ marginTop: 8 }}>No student is eligible yet. Students appear after their duration ends.</p>}
          {list?.map((r) => (
            <div className="row" key={r.enrolment_id}>
              <label className="clickrow"><input type="checkbox" checked={picked.includes(r.enrolment_id)}
                onChange={(e) => setPicked(e.target.checked ? [...picked, r.enrolment_id] : picked.filter((x) => x !== r.enrolment_id))} />
                <span><b>{r.student}</b><br /><span className="mu">{domainName(r.domain_slug)}, {r.done} of {r.total} assignments</span></span></label>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>{cell(r, 'certificate', 'certificate')} {cell(r, 'lor', 'LoR')}</div>
            </div>
          ))}
          {picked.length > 0 && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>
            <Btn busy={busy} onClick={() => issue('certificate', picked)}>Issue certificates</Btn>
            <Btn busy={busy} onClick={() => issue('lor', picked)}>Issue LoRs</Btn></div>}
        </div>
      </div>
      <div className="f2">
        <div className="surf pad">
          <h3>Signature on new documents</h3>
          {signers.map((s) => (
            <div className="row keep" key={s.id}>
              <label className="clickrow"><input type="radio" name="signer" checked={s.chosen} onChange={() => choose(s.id)} /><span className="break">{s.name}, {s.title}</span></label>
              <span>{s.chosen && <span className="mu">In use &nbsp; </span>}<button type="button" className="lk" onClick={() => setSigner(s)}>Edit</button>
                {!s.chosen && <> &nbsp; <button type="button" className="lk" onClick={() => removeSigner(s)}>Remove</button></>}</span>
            </div>
          ))}
          {signer && (
            <form key={signer.id} onSubmit={saveSigner}>
              <div className="stack sm" style={{ marginTop: 12 }}>
                <h3>Edit signatory</h3>
                <label className="fld">Name<input name="name" defaultValue={signer.name} required maxLength={100} /></label>
                <label className="fld">Title<input name="title" defaultValue={signer.title} required maxLength={150} /></label>
                <label className="fld">New signature image (leave empty to keep the current one)<input type="file" name="image" accept="image/png,image/jpeg" /></label>
                <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}><Btn type="submit" busy={busy}>Save changes</Btn><button type="button" className="lk" onClick={() => setSigner(null)}>Cancel</button></div>
              </div>
            </form>
          )}
          {!signer && <DraftForm draft="signatory" onSubmit={addSigner}>
            <div className="stack sm" style={{ marginTop: 12 }}>
              <label className="fld">Name<input name="name" required maxLength={100} /></label>
              <label className="fld">Title<input name="title" placeholder="Founder, Gestalter Studio" required maxLength={150} /></label>
              <label className="fld">Signature image (PNG or JPG, under 200 KB)<input type="file" name="image" accept="image/png,image/jpeg" /></label>
              <div><Btn type="submit" className="lt" busy={busy}>Add signatory</Btn></div>
            </div>
          </DraftForm>}
        </div>
      </div>
    </section>
  )
}

export function Log() {
  const [list, setList] = useKept('log', null)
  useEffect(() => { supabase.rpc('activity_list').then(({ data }) => setList(data ?? [])) }, [])
  if (list === null) return <div className="surf pad"><Loading /></div>
  if (!list.length) return <div className="surf pad"><p className="mu">No admin action yet.</p></div>
  const when = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  return (
    <section className="surf tw" style={{ overflow: 'auto' }}>
      <table className="t cards">
        <thead><tr><th scope="col" style={{ width: '22%' }}>When</th><th scope="col" style={{ width: '18%' }}>Who</th><th scope="col" style={{ width: '60%' }}>What happened</th></tr></thead>
        <tbody>{list.map((a) => <tr key={a.id}><td>{when(a.created_at)}</td><td data-l="By">{a.who}</td><td className="break">{a.what}</td></tr>)}</tbody>
      </table>
    </section>
  )
}