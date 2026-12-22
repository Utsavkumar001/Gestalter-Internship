import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { supabase } from '../supabase'
import { showDate } from '../util'

const verifyLink = (code) => `${window.location.origin}/verify/${code}`
const LABEL = { certificate: 'Certificate of Completion', lor: 'Letter of Recommendation' }
const STATE = { valid: 'Valid', hold: 'On hold', revoked: 'Revoked' }

export function Verify() {
  const { code } = useParams()
  const [typed, setTyped] = useState(code ?? '')
  const [doc, setDoc] = useState(undefined)
  const [error, setError] = useState('')
  const look = async (value) => {
    setError('')
    if (!supabase) return setError('Verification is not set up yet.')
    const { data, error } = await supabase.rpc('verify', { p_code: value })
    if (error) return setError('Could not check right now. Please try again.')
    setDoc(data[0] ?? null)
  }
  useEffect(() => { if (code) look(code) }, [code])
  return (
    <div className="page form">
      <h1>Verify a document</h1>
      <form onSubmit={(e) => { e.preventDefault(); look(typed) }}>
        <label>Document ID<input value={typed} onChange={(e) => setTyped(e.target.value)} required /></label>
        <button className="btn">Check</button>
      </form>
      {error && <p className="error">{error}</p>}
      {doc === null && <p className="error">No document has this ID.</p>}
      {doc && (
        <article className="card">
          <p className={`tag ${doc.status}`}><b>{STATE[doc.status]}</b></p>
          <h3>{LABEL[doc.type]}</h3>
          <p>{doc.name}</p>
          <p>{doc.domain_name}, {doc.weeks} weeks<br />{showDate(doc.start_date)} to {showDate(doc.end_date)}</p>
          <p className="muted">Issued on {showDate(doc.issued_on)} by Gestalter Studio</p>
        </article>
      )}
    </div>
  )
}

export function DocumentPage() {
  const { code } = useParams()
  const [doc, setDoc] = useState(undefined)
  const [qr, setQr] = useState('')
  useEffect(() => {
    supabase.from('documents').select('*').eq('code', code).maybeSingle().then(({ data }) => setDoc(data))
    QRCode.toDataURL(verifyLink(code), { margin: 0, width: 240 }).then(setQr)
  }, [code])
  if (doc === undefined) return <p className="page">Loading…</p>
  if (!doc) return <p className="page">Document not found.</p>
  if (doc.status !== 'valid') return <p className="page">This document is {STATE[doc.status].toLowerCase()} and cannot be downloaded.</p>
  const period = `${showDate(doc.start_date)} to ${showDate(doc.end_date)}`
  return (
    <div className="page">
      <p className="noprint">
        <button className="btn" onClick={() => window.print()}>Download as PDF</button>{' '}
        <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(verifyLink(code))}`} target="_blank" rel="noreferrer">Share on LinkedIn</a>
      </p>
      <p className="muted noprint">In the print window choose “Save as PDF”, landscape for a certificate.</p>
      {doc.type === 'certificate' && <style>{'@page { size: A4 landscape; margin: 10mm; }'}</style>}
      <article className={`sheet ${doc.type}`}>
        <p className="org">Gestalter Studio</p>
        <h1>{LABEL[doc.type]}</h1>
        {doc.type === 'certificate' ? (
          <>
            <p>This is to certify that</p>
            <h2>{doc.name}</h2>
            <p>has successfully completed the <b>{doc.weeks}-week {doc.domain_name}</b> unpaid internship at Gestalter Studio, from {period}.</p>
          </>
        ) : (
          <>
            <p>To whom it may concern,</p>
            <p><b>{doc.name}</b> completed a {doc.weeks}-week unpaid internship in <b>{doc.domain_name}</b> at Gestalter Studio from {period}.
              During this period, {doc.name} completed all the assigned work and the final project.</p>
            <p>I recommend {doc.name} for opportunities in this field and wish them success.</p>
          </>
        )}
        <div className="signrow">
          <div>
            {doc.signer_image && <img src={doc.signer_image} alt="" className="signature" />}
            <p><b>{doc.signer_name}</b><br />{doc.signer_title}</p>
          </div>
          <div className="qr">
            {qr && <img src={qr} alt="Verification QR code" />}
            <p>ID: {doc.code}<br />Issued {showDate(doc.issued_on)}</p>
          </div>
        </div>
      </article>
    </div>
  )
}
