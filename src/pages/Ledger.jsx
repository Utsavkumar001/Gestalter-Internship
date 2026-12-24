import { Fragment, useEffect, useState } from 'react'
import { DOMAINS } from '../data'
import { supabase } from '../supabase'
import { useKept } from '../kept'
import { Loading } from '../ui'
import { domainName, downloadCSV, showDate } from '../util'

const STATE = { paid: 'Enrolled', flagged: 'Paid, not enrolled', removed: 'Removed' }
const dayOf = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const timeOf = (t) => new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })
const rupees = (n) => `₹${n.toLocaleString('en-IN')}`

// every column, in the order it appears on screen and in the Excel file
const full = (r) => ({
  'Receipt no.': r.receipt_no, 'Paid on': timeOf(r.paid_at), Name: r.name, Email: r.email, Phone: r.phone, College: r.college,
  Domain: domainName(r.domain_slug), Weeks: r.weeks, 'Batch start': showDate(r.batch_start),
  'Fee (₹)': r.fee_inr, Coupon: r.coupon, 'Discount (₹)': r.fee_inr - r.amount_inr, 'Amount paid (₹)': r.amount_inr,
  'Payment ID': r.payment_id, 'Order ID': r.order_id, Status: STATE[r.status] ?? r.status, Note: r.flag_reason,
  'Batch now': r.batch_now && r.batch_now !== r.batch_start ? showDate(r.batch_now) : '',
})

export function Payments() {
  const [list, setList] = useKept('payments', null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState('')
  const [f, setF] = useState({ text: '', from: '', to: '', domain: '', batch: '' })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  useEffect(() => {
    supabase.rpc('payment_records_list').then(({ data, error }) => { setError(error?.message ?? ''); setList(data ?? []) })
  }, [])
  if (list === null) return <div className="surf pad"><Loading /></div>
  if (error) return <p className="err">{error}</p>

  const batches = [...new Set(list.map((r) => r.batch_start))].sort().reverse()
  const shown = list.filter((r) =>
    (!f.from || dayOf(r.paid_at) >= f.from) && (!f.to || dayOf(r.paid_at) <= f.to)
    && (!f.domain || r.domain_slug === f.domain) && (!f.batch || r.batch_start === f.batch)
    && `${r.receipt_no} ${r.name} ${r.email} ${r.phone} ${r.payment_id} ${r.order_id}`.toLowerCase().includes(f.text.trim().toLowerCase()))
  const total = shown.reduce((n, r) => n + r.amount_inr, 0)
  const refundDue = shown.filter((r) => r.status === 'flagged').reduce((n, r) => n + r.amount_inr, 0)

  return (
    <section>
      <div className="two" style={{ gap: 10, alignItems: 'end' }}>
        <input placeholder="Search receipt no., name, email, phone, payment ID" aria-label="Search" value={f.text} onChange={set('text')} />
        <select value={f.domain} onChange={set('domain')} aria-label="Domain"><option value="">All domains</option>{DOMAINS.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}</select>
        <select value={f.batch} onChange={set('batch')} aria-label="Batch"><option value="">All batches</option>{batches.map((b) => <option key={b} value={b}>{showDate(b)}</option>)}</select>
        <label className="fld">Paid from<input type="date" value={f.from} onChange={set('from')} /></label>
        <label className="fld">Paid up to<input type="date" value={f.to} onChange={set('to')} /></label>
      </div>
      <div style={{ margin: '14px 0' }}>
        <button type="button" className="btn lt" disabled={!shown.length} onClick={() => downloadCSV('payment-records.csv', shown.map(full))}>Download for Excel (CSV)</button>
      </div>
      <p style={{ marginBottom: 10 }}><b>{rupees(total)}</b> collected <span className="mu">from {shown.length} {shown.length === 1 ? 'payment' : 'payments'}{refundDue > 0 && `, including ${rupees(refundDue)} paid but not enrolled`}</span></p>
      {shown.length > 0 && (
        <div className="surf tw" style={{ overflow: 'auto' }}>
          <table className="t cards">
            <thead><tr>{['Receipt no.', 'Date', 'Student', 'Course', 'Paid', 'Status'].map((h) => <th scope="col" key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {shown.map((r) => {
                const isOpen = open === r.receipt_no
                return (
                  <Fragment key={r.receipt_no}>
                    <tr style={{ cursor: 'pointer' }} onClick={() => setOpen(isOpen ? '' : r.receipt_no)}>
                      <td><button type="button" className="lk" style={{ whiteSpace: 'nowrap' }} aria-expanded={isOpen}>{r.receipt_no}</button></td>
                      <td data-l="Date" style={{ whiteSpace: 'nowrap' }}>{showDate(dayOf(r.paid_at))}</td>
                      <td data-l="Student" className="break">{r.name}</td>
                      <td data-l="Course">{domainName(r.domain_slug)}, {r.weeks} weeks</td>
                      <td data-l="Paid">{rupees(r.amount_inr)}</td>
                      <td data-l="Status">{STATE[r.status] ?? r.status}</td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan="6">
                          <dl className="two" style={{ gap: '8px 24px', margin: 0 }}>
                            {Object.entries(full(r)).filter(([, v]) => v !== '').map(([k, v]) => (
                              <div key={k}><dt className="mu" style={{ fontSize: 13 }}>{k}</dt><dd className="break" style={{ margin: 0 }}>{v}</dd></div>
                            ))}
                          </dl>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}