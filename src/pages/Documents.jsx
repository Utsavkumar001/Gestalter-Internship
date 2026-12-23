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
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { supabase } from '../supabase'
import { showDate } from '../util'
import { Btn, Logo, PageLoading, party } from '../ui'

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
    <div className="wrap page w640">
      <h1 className="pg">Verify a document</h1>
      <form className="surf pad" style={{ marginTop: 24 }} onSubmit={(e) => { e.preventDefault(); look(typed) }}>
        <label className="fld">Document ID<input value={typed} onChange={(e) => setTyped(e.target.value)} required /></label>
        <div style={{ marginTop: 16 }}><Btn type="submit">Check</Btn></div>
      </form>
      {error && <p className="err gap">{error}</p>}
      {doc === null && <p className="err gap">No document has this ID.</p>}
      {doc && (
        <article className="surf pad gap view">
          <p className={doc.status === 'valid' ? 'good' : 'err'} style={{ fontWeight: 600, fontSize: 16 }}>{STATE[doc.status]}</p>
          <h3 style={{ marginTop: 6 }}>{LABEL[doc.type]}</h3>
          <p>{doc.name}</p>
          <p className="mu">{doc.domain_name}, {doc.weeks} weeks<br />{showDate(doc.start_date)} to {showDate(doc.end_date)}</p>
          <p className="mu" style={{ fontSize: 14, marginTop: 8 }}>Issued on {showDate(doc.issued_on)} by Gestalter Studio</p>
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
    supabase.from('documents').select('*').eq('code', code).maybeSingle().then(({ data }) => {
      setDoc(data)
      if (data?.status === 'valid' && data.type === 'certificate') party()
    })
    QRCode.toDataURL(verifyLink(code), { margin: 0, width: 240 }).then(setQr)
  }, [code])
  if (doc === undefined) return <PageLoading />
  if (!doc) return <p className="wrap page">Document not found.</p>
  if (doc.status !== 'valid') return <p className="wrap page">This document is {STATE[doc.status].toLowerCase()} and cannot be downloaded.</p>
  const period = `${showDate(doc.start_date)} to ${showDate(doc.end_date)}`
  const link = encodeURIComponent(verifyLink(code))
  const message = encodeURIComponent(`I completed my ${doc.domain_name} internship at Gestalter Studio. Verify my certificate: ${verifyLink(code)}`)
  return (
    <div className="wrap page" style={{ paddingBottom: 40 }}>
      <div className="noprint" style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'center' }}>
        <button type="button" className="btn" onClick={() => window.print()}>Download as PDF</button>
        <a className="lk" href={`https://www.linkedin.com/sharing/share-offsite/?url=${link}`} target="_blank" rel="noreferrer">Share on LinkedIn</a>
        {doc.type === 'certificate' && <a className="lk" href={`https://wa.me/?text=${message}`} target="_blank" rel="noreferrer">Share on WhatsApp</a>}
      </div>
      <p className="mu noprint" style={{ fontSize: 14, margin: '8px 0 18px' }}>In the print window choose “Save as PDF”{doc.type === 'certificate' ? ', in landscape' : ''}.</p>
      {doc.type === 'certificate' && <style>{'@page { size: A4 landscape; margin: 8mm; }'}</style>}
      <article className={`sheet ${doc.type === 'certificate' ? 'cert' : 'lor'}`}>
        <div className="sheet-head"><Logo /><p>Gestalter Studio</p></div>
        <div className="sheet-body">
          <h1>{LABEL[doc.type]}</h1>
          {doc.type === 'certificate' ? (
            <div style={{ textAlign: 'center' }}>
              <p style={{ marginTop: 22 }}>This is to certify that</p>
              <h2 className="break">{doc.name}</h2>
              <p style={{ fontSize: 19, lineHeight: 2 }}>has successfully completed a <b style={{ whiteSpace: 'nowrap' }}>{doc.weeks}-week</b><br /><b>{doc.domain_name}</b> internship<br />at Gestalter Studio, from {period}.</p>
            </div>
          ) : (
            <div style={{ maxWidth: 640, margin: '26px auto 0' }}>
              <p>To whom it may concern,</p>
              <p style={{ marginTop: 14 }}><b>{doc.name}</b> completed a {doc.weeks}-week internship in <b>{doc.domain_name}</b> at Gestalter Studio from {period}. During this period, {doc.name} completed all the assigned work and the final project.</p>
              <p style={{ marginTop: 14 }}>I recommend {doc.name} for opportunities in this field and wish them success.</p>
            </div>
          )}
        </div>
        <div className="sheet-foot">
          <div className="sheet-sign">
            {doc.signer_image && <img src={doc.signer_image} alt="" className="signature" />}
            <p><b>{doc.signer_name}</b><br />{doc.signer_title}</p>
          </div>
          <div className="sheet-qr">
            {qr && <img src={qr} alt="Verification QR code" />}
            <p style={{ marginTop: 8 }}>ID: {doc.code}<br />Issued {showDate(doc.issued_on)}</p>
          </div>
        </div>
      </article>
    </div>
  )
}