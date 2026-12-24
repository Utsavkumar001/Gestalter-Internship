// joining letter and receipt: made from the enrolment, downloaded from the dashboard
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../supabase'
import { addDays, domainName, showDate } from '../util'
import { Logo, PageLoading } from '../ui'
import { useKept } from '../kept'

const paidDate = (at) => showDate(new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }))

function useEnrolment() {
  const id = Number(useParams().id)
  const { profile } = useAuth()
  const [e, setE] = useKept(`record:${id}`, undefined)
  useEffect(() => {
    supabase.from('enrolments')
      .select('id, weeks, domain_slug, fee_inr, amount_inr, razorpay_payment_id, razorpay_order_id, name_on_certificate, paid_at, batch_domains(batches(start_date))')
      .eq('id', id).eq('user_id', profile.id).eq('status', 'paid').maybeSingle()
      .then(({ data }) => setE(data))
  }, [id, profile.id])
  return { e, profile }
}

function Paper({ title, children, foot }) {
  return (
    <div className="wrap page" style={{ paddingBottom: 40 }}>
      <div className="noprint" style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'center' }}>
        <button type="button" className="btn" onClick={() => window.print()}>Download as PDF</button>
      </div>
      <p className="mu noprint" style={{ fontSize: 14, margin: '8px 0 18px' }}>In the print window choose “Save as PDF”.</p>
      <style>{'@page { size: A4 portrait; margin: 8mm; }'}</style>
      <article className="sheet paper">
        <div className="sheet-head"><Logo /><p>Gestalter Studio</p></div>
        <h1>{title}</h1>
        {children}
        {foot && <p className="paper-foot">{foot}</p>}
      </article>
    </div>
  )
}

export function JoiningLetter() {
  const { e, profile } = useEnrolment()
  const id = e?.id
  const [signer, setSigner] = useKept(`signer:${id}`, undefined)
  useEffect(() => {
    if (id) supabase.rpc('letter_signatory', { p_enrolment: id }).then(({ data }) => setSigner(data?.[0] ?? null))
  }, [id])
  if (e === undefined || (e && signer === undefined)) return <PageLoading />
  if (!e) return <p className="wrap page">Joining letter not found.</p>
  const start = e.batch_domains.batches.start_date
  return (
    <Paper title="Joining Letter" foot="hello@gestalter.online">
      <div className="paper-to">
        <p><b>{e.name_on_certificate}</b><br />{profile.college}</p>
        <p>Date: {paidDate(e.paid_at)}</p>
      </div>
      <p>Dear {e.name_on_certificate},</p>
      <p>You are enrolled in the <b>{domainName(e.domain_slug)}</b> unpaid internship at Gestalter Studio for <b>{e.weeks} weeks</b>, from {showDate(start)} to {showDate(addDays(start, e.weeks * 7 - 1))}.</p>
      <p>All lessons, assignments and projects open on your student dashboard on the day your batch starts. Plan for about 6 hours of work each week.</p>
      <p>A certificate is issued after the duration ends if you complete at least 75% of the assignments and the final project. A Letter of Recommendation needs all the assignments and the final project.</p>
      <p>We wish you a good internship.</p>
      {signer ? (
        <div className="sheet-sign paper-sign">
          {signer.image && <img src={signer.image} alt="" className="signature" />}
          <p><b>{signer.name}</b><br />{signer.title}</p>
        </div>
      ) : <p className="paper-sign"><b>Gestalter Studio</b></p>}
    </Paper>
  )
}

export function Receipt() {
  const { e: enrolment, profile } = useEnrolment()
  const id = useParams().id
  // the permanent record made when the money arrived: its number and details never change
  const [record, setRecord] = useKept(`receipt:${id}`, undefined)
  useEffect(() => { supabase.rpc('my_receipt', { p_enrolment: Number(id) }).then(({ data }) => setRecord(data?.[0] ?? null)) }, [id])
  if (enrolment === undefined || record === undefined) return <PageLoading />
  if (!enrolment) return <p className="wrap page">Receipt not found.</p>
  const e = record ? {
    ...enrolment, paid_at: record.paid_at, name_on_certificate: record.name, domain_slug: record.domain_slug, weeks: record.weeks,
    fee_inr: record.fee_inr, amount_inr: record.amount_inr, razorpay_payment_id: record.payment_id, razorpay_order_id: record.order_id,
    batch_domains: { batches: { start_date: record.batch_start } },
  } : enrolment
  const who = record ?? profile
  const discount = e.fee_inr - e.amount_inr
  return (
    <Paper title="Receipt" foot="Gestalter Studio, hello@gestalter.online">
      <table className="rc info"><tbody>
        {record && <tr><td>Receipt no.</td><td>{record.receipt_no}</td></tr>}
        <tr><td>Date of payment</td><td>{paidDate(e.paid_at)}</td></tr>
        <tr><td>Received from</td><td>{e.name_on_certificate}</td></tr>
        <tr><td>Email</td><td>{who.email}</td></tr>
        <tr><td>Phone</td><td>{who.phone}</td></tr>
        <tr><td>College</td><td>{who.college}</td></tr>
      </tbody></table>
      <h3>Payment</h3>
      <table className="rc"><tbody>
        <tr><td>Commitment fee: {domainName(e.domain_slug)} internship, {e.weeks} weeks<br /><span>Batch starting {showDate(e.batch_domains.batches.start_date)}</span></td><td>₹{e.fee_inr}</td></tr>
        {discount > 0 && <tr><td>Coupon discount</td><td>− ₹{discount}</td></tr>}
        <tr className="total"><td>Amount paid</td><td>₹{e.amount_inr}</td></tr>
      </tbody></table>
      <table className="rc info"><tbody>
        <tr><td>Payment ID</td><td>{e.razorpay_payment_id}</td></tr>
        {e.razorpay_order_id && <tr><td>Order ID</td><td>{e.razorpay_order_id}</td></tr>}
      </tbody></table>
      <p>The commitment fee is non-refundable.</p>
    </Paper>
  )
}