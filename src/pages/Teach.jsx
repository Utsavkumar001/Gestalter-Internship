import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { domainName, showDate, todayIST } from '../util'
import { FEES } from '../data'
import { Btn, DraftForm, Loading, clearDraft, party, toast, useBusy } from '../ui'
import { useKept } from '../kept'

// one quiz question per line: question | option | *correct option | option
const parseQuiz = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
  const [question, ...options] = line.split('|').map((x) => x.trim())
  const answer = options.findIndex((o) => o.startsWith('*')) + 1
  if (!question || options.length < 2 || !answer) throw new Error(`Check this quiz line: ${line}`)
  return { question, options: options.map((o) => o.replace(/^\*/, '')), answer }
})

function Content({ domain, batches }) {
  const [batch, setBatch] = useState('')
  const [editing, setEditing] = useState(null)
  const [from, setFrom] = useState('')
  const [message, setMessage] = useState('')
  // newest first, so the first one already started is the running batch
  const running = batches.find((b) => b.start_date <= todayIST()) ?? batches[batches.length - 1]
  const current = Number(batch || running?.id || 0)
  const [items, setItems] = useKept(`items:${current}:${domain}`, [])
  const [duration, setDuration] = useState(FEES[0][0])
  const { profile } = useAuth()
  const draft = `${profile.id}:item:${current}:${domain}:${duration}:${editing?.id ?? 'new'}`
  const [busy, once] = useBusy()
  const [scope, setScope] = useState({ one: true, all: false })
  const [deleting, setDeleting] = useState(null)
  const [openWeeks, setOpenWeeks] = useState({})
  const upcoming = batches.filter((b) => b.id !== current && b.start_date > todayIST())
  const all = scope.all && upcoming.length > 0
  const reset = () => { setScope({ one: true, all: false }); setDeleting(null) }
  useEffect(reset, [editing, current, domain])
  const formRef = useRef(null)
  useEffect(() => { if (editing) formRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [editing])
  const load = () => current && supabase.from('items').select('*, quiz_questions(question, options, answer)')
    .eq('batch_id', current).eq('domain_slug', domain).order('week').order('day').order('id').then(({ data }) => setItems(data ?? []))
  useEffect(() => { setEditing(null); setMessage(''); load() }, [current, domain])
  useEffect(() => { setEditing(null); setMessage('') }, [duration])
  // what students of the chosen duration see
  const shown = items.filter((i) => (i.kind === 'final' ? i.week === duration : i.week <= duration && (i.duration === null || i.duration === duration)))

  const save = (e) => {
    e.preventDefault()
    const form = e.target
    once(async () => {
    const v = Object.fromEntries(new FormData(form))
    let questions
    try { questions = parseQuiz(v.quiz) } catch (err) { return setMessage(err.message) }
    const week = v.kind === 'final' ? duration : Number(v.week)
    // an edited item keeps who it is for; content added before durations stays shared
    const forDuration = v.kind === 'final' ? week : editing?.id ? editing.duration : duration
    const { error } = await supabase.rpc('save_item', {
      p_id: editing?.id ?? null, p_batch: current, p_domain: domain, p_week: week, p_duration: forDuration, p_day: v.kind === 'lesson' ? Number(v.day) : null,
      p_kind: v.kind, p_title: v.title.trim(), p_body: v.body, p_quiz: questions, p_this: scope.one, p_upcoming: all,
    })
    if (error) return setMessage(error.code === '23505' ? 'That duration already has a final project.' : error.message)
    clearDraft(draft); form.reset(); setEditing(null); setMessage(''); toast('Saved.'); await load()
    })
  }
  const remove = () => once(async () => {
    const { data, error } = await supabase.rpc('delete_item', { p_id: deleting, p_this: scope.one, p_upcoming: all })
    if (error) return toast(error.message, 'error')
    const { deleted, kept } = data[0]
    if (kept) toast(`Deleted from ${deleted} batch(es). Kept in ${kept} where students have submitted work.`, 'error')
    else toast(`Deleted from ${deleted} batch(es).`)
    reset(); await load()
  })
  const boxes = (
    <fieldset className="sel">
      <legend style={{ fontWeight: 600, fontSize: 14 }}>Apply this change to</legend>
      <label className="clickrow"><input type="checkbox" checked={scope.one} onChange={(e) => setScope({ ...scope, one: e.target.checked })} />
        <span>This batch<small className="mu">Starts {showDate(batches.find((b) => b.id === current)?.start_date)}</small></span></label>
      <label className="clickrow"><input type="checkbox" checked={all} disabled={!upcoming.length} onChange={(e) => setScope({ ...scope, all: e.target.checked })} />
        <span>All upcoming batches<small className="mu">{upcoming.length ? upcoming.map((b) => `Starts ${showDate(b.start_date)}`).reverse().join(', ') : 'No other upcoming batch'}</small></span></label>
      {!scope.one && !all && <p className="err">Choose at least one.</p>}
    </fieldset>
  )
  const none = !scope.one && !all
  const copy = () => once(async () => {
    const { data, error } = await supabase.rpc('copy_content', { p_from: Number(from), p_to: current, p_domain: domain })
    if (error) toast(error.message, 'error')
    else { toast(`${data} items copied.`); setFrom('') }
    await load()
  })
  if (!batches.length) return <div className="surf pad"><p className="mu">Create a batch first.</p></div>
  const quizText = (editing?.quiz_questions ?? []).map((q) => [q.question, ...q.options.map((o, i) => (i + 1 === q.answer ? '*' : '') + o)].join(' | ')).join('\n')
  const KIND = { lesson: 'lesson', assignment: 'assignment' }
  return (
    <section>
      <h2 style={{ marginBottom: 14 }}>Weekly content</h2>
      <div className="flex">
        <div className="f1" style={{ flexBasis: 380 }}>
          <div className="surf pad">
            <div className="two" style={{ gap: 12 }}>
              <label className="fld">Batch<select value={current} onChange={(e) => setBatch(e.target.value)}>
                {batches.map((b) => <option key={b.id} value={b.id}>Starts {showDate(b.start_date)}</option>)}
              </select></label>
              <label className="fld">Duration<select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                {FEES.map(([w]) => <option key={w} value={w}>{w} weeks</option>)}
              </select></label>
            </div>
            {shown.length === 0 && <p className="mu" style={{ marginTop: 14 }}>Nothing added for {duration} weeks yet.</p>}
            {[...new Set(shown.map((i) => (i.kind === 'final' ? 'final' : i.week)))].sort((a, b) => (a === 'final') - (b === 'final') || a - b).map((w) => (
              <div className="wkadmin" key={w}>
                <button type="button" aria-expanded={Boolean(openWeeks[w])} onClick={() => setOpenWeeks({ ...openWeeks, [w]: !openWeeks[w] })}>
                  <b>{w === 'final' ? 'Final project' : `Week ${w}`}</b><span className="mu">{openWeeks[w] ? 'Close' : 'Open'}</span>
                </button>
                {openWeeks[w] && shown.filter((i) => (w === 'final' ? i.kind === 'final' : i.kind !== 'final' && i.week === w)).map((i) => (
                  <div key={i.id}>
                    <div className="row keep">
                      <span className="break">{i.title}{KIND[i.kind] && `, ${i.kind === 'lesson' && i.day ? `day ${i.day}` : KIND[i.kind]}`}{' '}
                        {i.kind === 'mini' && <span className="chip" style={{ margin: 0 }}>Mini project</span>}
                        {i.kind !== 'final' && i.duration === null && <span className="mu">(all durations)</span>}</span>
                      <span><button type="button" className="lk" onClick={() => setEditing(i)}>Edit</button> &nbsp; <button type="button" className="lk" onClick={() => { setEditing(null); setScope({ one: true, all: false }); setDeleting(i.id) }}>Delete</button></span>
                    </div>
                    {deleting === i.id && (
                      <div className="stack sm" style={{ margin: '0 0 14px' }}>
                        {boxes}
                        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                          <Btn className="lt" busy={busy} disabled={none} onClick={remove}>Delete</Btn>
                          <button type="button" className="lk" onClick={reset}>Cancel</button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
            {batches.length > 1 && (
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 16 }}>
                <label className="fld" style={{ flex: '1 1 200px' }}>Copy content from another batch
                  <select value={from} onChange={(e) => setFrom(e.target.value)}>
                    <option value="">Choose a batch</option>
                    {batches.filter((b) => b.id !== current).map((b) => <option key={b.id} value={b.id}>Starts {showDate(b.start_date)}</option>)}
                  </select>
                </label>
                <Btn className="lt" busy={busy} disabled={!from} onClick={copy}>Copy</Btn>
              </div>
            )}
          </div>
        </div>
        <div className="f2" ref={formRef}>
          <div className="surf pad">
            <h3>{editing ? 'Edit item' : 'Add item'}</h3>
            <DraftForm key={draft} draft={draft} onSubmit={save}>
              <div className="stack sm" style={{ marginTop: 12 }}>
                <label className="fld">Type<select name="kind" defaultValue={editing?.kind ?? 'lesson'}>
                  <option value="lesson">Lesson</option><option value="assignment">Assignment</option><option value="mini">Mini project</option><option value="final">Final project</option>
                </select></label>
                <label className="fld">Week (a final project uses week {duration})<input type="number" name="week" min="1" max={duration} defaultValue={editing?.week ?? 1} required /></label>
                <label className="fld">Day (lessons only, 1 to 5)<input type="number" name="day" min="1" max="5" defaultValue={editing?.day ?? 1} required /></label>
                <label className="fld">Title<input name="title" defaultValue={editing?.title} required maxLength={200} /></label>
                <label className="fld">Details (## heading, - list, ``` code box)<textarea name="body" rows={6} defaultValue={editing?.body} /></label>
                <label className="fld">Quiz (optional): question | option | *correct option<textarea name="quiz" rows={3} defaultValue={quizText} /></label>
                {deleting === null && boxes}
                {message && <p className="err" role="alert">{message}</p>}
                <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                  <Btn type="submit" busy={busy} disabled={none || deleting !== null}>{scope.one && all ? 'Save to this and upcoming' : all ? 'Save to upcoming only' : 'Save'}</Btn>
                  {editing && <button type="button" className="lk" onClick={() => { clearDraft(draft); setEditing(null) }}>Cancel</button>}
                </div>
              </div>
            </DraftForm>
          </div>
        </div>
      </div>
    </section>
  )
}

function Reviews({ domain }) {
  const [list, setList] = useKept('reviews', null)
  const [busy, once] = useBusy()
  const [comments, setComments] = useState({})
  const [picked, setPicked] = useState([])
  const [showDone, setShowDone] = useState(false)
  const [error, setError] = useState('')
  // comments you reuse are kept in this browser
  const [saved, setSaved] = useState(() => { try { return JSON.parse(localStorage.getItem('comments')) ?? [] } catch { return [] } })
  const load = () => supabase.rpc('review_queue').then(({ data, error }) => { setList(data ?? []); setError(error?.message ?? '') })
  useEffect(() => { load() }, [])
  const rows = (list ?? []).filter((r) => r.domain_slug === domain && (showDone || r.status !== 'done'))

  // "Mark done" waits a few seconds before it is saved, so that it can be undone
  const [held, setHeld] = useState(null)
  const waitingSave = useRef(null)
  const save = (ids, status, comment) => once(async () => {
    const { error } = await supabase.rpc('review', { p_ids: ids, p_status: status, p_comment: comment ?? null })
    setError(error?.message ?? ''); setPicked([])
    if (!error) { toast({ done: 'Marked done.', redo: 'Sent back to redo.', under_review: 'Marked under review.' }[status]); if (status === 'done') party() }
    await load()
  })
  const flush = () => {
    const h = waitingSave.current
    if (!h) return
    waitingSave.current = null
    clearTimeout(h.timer)
    setHeld(null)
    return h
  }
  // leaving the page saves what is waiting
  const sendNow = (h) => supabase.rpc('review', { p_ids: h.ids, p_status: 'done', p_comment: h.comment ?? null })
    .then(({ error }) => toast(error ? error.message : 'Marked done.', error ? 'error' : undefined))
  useEffect(() => () => { const h = flush(); if (h) sendNow(h) }, [])
  useEffect(() => {
    if (!held) return
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [held])
  const mark = (ids, status, comment) => {
    const before = flush()
    if (status !== 'done') {
      if (before && !before.ids.some((i) => ids.includes(i))) sendNow(before).then(load)
      return save(ids, status, comment)
    }
    if (before) sendNow(before).then(load)
    const next = { ids, comment, key: Date.now() }
    next.timer = setTimeout(() => { const h = flush(); if (h) { setPicked([]); save(h.ids, 'done', h.comment) } }, 6000)
    waitingSave.current = next
    setHeld(next); setPicked([])
  }
  const waited = (at) => {
    const hours = Math.floor((Date.now() - new Date(at).getTime()) / 3600000)
    if (hours < 1) return 'Waiting less than an hour'
    if (hours < 24) return `Waiting ${hours} ${hours === 1 ? 'hour' : 'hours'}`
    const days = Math.floor(hours / 24)
    return `Waiting ${days} ${days === 1 ? 'day' : 'days'}`
  }
  const remember = (text) => {
    if (!text?.trim() || saved.includes(text)) return
    const next = [text, ...saved].slice(0, 15)
    setSaved(next)
    try { localStorage.setItem('comments', JSON.stringify(next)) } catch { /* private window */ }
  }
  return (
    <section className="surf pad">
      <div className="row" style={{ border: 0, paddingTop: 0 }}>
        <h3>Reviews</h3>
        <label className="clickrow" style={{ fontSize: 14 }}><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />Show done work</label>
      </div>
      {error && <p className="err">{error}</p>}
      {list === null ? <Loading /> : rows.length === 0 && <p className="mu">Nothing to review.</p>}
      <datalist id="saved-comments">{saved.map((c) => <option key={c} value={c} />)}</datalist>
      {rows.map((r) => (
        <article key={r.id} className={held?.ids.includes(r.id) ? 'held' : ''} style={{ borderTop: '1px solid #e7e4dc', padding: '16px 0' }}>
          <label className="clickrow"><input type="checkbox" checked={picked.includes(r.id)}
            onChange={(e) => setPicked(e.target.checked ? [...picked, r.id] : picked.filter((x) => x !== r.id))} />
            <span><b>{r.student}</b>, {r.title}, <span className={r.status === 'done' ? 'good' : r.status === 'redo' ? 'err' : ''}>{r.status.replace('_', ' ')}</span></span></label>
          {(r.status === 'submitted' || r.status === 'under_review') && <p className={`waited${Date.now() - new Date(r.submitted_at) > 3 * 86400000 ? ' long' : ''}`}>{waited(r.submitted_at)}</p>}
          <a className="lk break" href={r.github_url} target="_blank" rel="noreferrer">{r.github_url}</a>
          {r.same_link && <p className="err">Another student has submitted this same link.</p>}
          <label className="fld" style={{ margin: '10px 0 14px' }}>Comment<input list="saved-comments" maxLength={2000} value={comments[r.id] ?? r.comment} onChange={(e) => setComments({ ...comments, [r.id]: e.target.value })} /></label>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {[['done', 'Mark done'], ['redo', 'Undone: ask to redo'], ['under_review', 'Under review']].map(([status, label]) => (
              <Btn key={status} className={status === 'done' ? '' : 'lt'} busy={busy} disabled={held?.ids.includes(r.id)} onClick={() => { remember(comments[r.id]); mark([r.id], status, comments[r.id]) }}>{label}</Btn>
            ))}
          </div>
        </article>
      ))}
      {picked.length > 0 && <Btn busy={busy} onClick={() => mark(picked, 'done')}>Mark {picked.length} selected done</Btn>}
      {held && createPortal(
        <div className="undo noprint" role="status" key={held.key}>
          <div><span>Marking {held.ids.length > 1 ? `${held.ids.length} submissions ` : ''}as done</span><button type="button" onClick={() => { flush() }}>Undo</button></div>
          <i />
        </div>, document.body)}
    </section>
  )
}

function Messages({ domain, batches, isMain }) {
  const [news, setNews] = useKept('teach-news', [])
  const [doubts, setDoubts] = useKept(`teach-doubts:${domain}`, [])
  const [busy, once] = useBusy()
  const [error, setError] = useState('')
  const load = () => {
    supabase.from('announcements').select('*').order('created_at', { ascending: false }).limit(20).then(({ data }) => setNews(data ?? []))
    supabase.from('doubts').select('*, enrolments!inner(name_on_certificate, domain_slug)').eq('enrolments.domain_slug', domain)
      .eq('answer', '').order('created_at').then(({ data }) => setDoubts(data ?? []))
  }
  useEffect(() => { load() }, [domain])
  const post = (e) => {
    e.preventDefault()
    const form = e.target
    once(async () => {
    const v = Object.fromEntries(new FormData(form))
    const { error } = await supabase.from('announcements').insert({
      body: v.body.trim(), batch_id: v.batch ? Number(v.batch) : null, domain_slug: v.everyone ? null : domain,
    })
    setError(error?.message ?? ''); if (!error) { form.reset(); clearDraft(`announce:${domain}`); toast('Announcement posted.') } load()
    })
  }
  const answer = (e, d) => {
    e.preventDefault()
    const text = new FormData(e.target).get('answer').trim()
    once(async () => {
      const { error } = await supabase.from('doubts').update({ answer: text }).eq('id', d.id)
      if (error) return toast(error.message, 'error')
      clearDraft(`reply:${d.id}`); toast('Reply sent.'); load()
    })
  }
  const remove = async (n) => { if (confirm('Delete this announcement?')) { await supabase.from('announcements').delete().eq('id', n.id); toast('Announcement deleted.'); load() } }
  return (
    <section className="flex">
      <div className="f1" style={{ flexBasis: 380 }}>
        <div className="surf pad">
          <h3>Student doubts</h3>
          {doubts.length === 0 && <p className="mu" style={{ marginTop: 8 }}>No open doubts.</p>}
          {doubts.map((d) => (
            <DraftForm draft={`reply:${d.id}`} key={d.id} onSubmit={(e) => answer(e, d)}>
              <p className="break" style={{ marginTop: 14 }}><b>{d.enrolments.name_on_certificate}:</b> {d.message}</p>
              <label className="fld" style={{ marginTop: 10 }}>Reply<textarea name="answer" required rows={2} maxLength={4000} /></label>
              <div style={{ marginTop: 12 }}><Btn type="submit" className="lt" busy={busy}>Send reply</Btn></div>
            </DraftForm>
          ))}
        </div>
      </div>
      <div className="f2">
        <div className="surf pad">
          <h3>Announcements</h3>
          {news.filter((n) => !n.domain_slug || n.domain_slug === domain).map((n) => (
            <div className="row keep" key={n.id}><span className="break">{n.body} <span className="mu">({n.domain_slug ? domainName(n.domain_slug) : 'all domains'})</span></span>
              {(isMain || n.domain_slug) && <button type="button" className="lk" onClick={() => remove(n)}>Delete</button>}</div>
          ))}
          <DraftForm draft={`announce:${domain}`} onSubmit={post}>
            <div className="stack sm" style={{ marginTop: 14 }}>
              <label className="fld">New announcement<textarea name="body" required rows={2} maxLength={2000} /></label>
              <label className="fld">Batch<select name="batch"><option value="">All batches</option>{batches.map((b) => <option key={b.id} value={b.id}>Starts {showDate(b.start_date)}</option>)}</select></label>
              {isMain && <label className="clickrow"><input type="checkbox" name="everyone" />Send to all domains</label>}
              {error && <p className="err">{error}</p>}
              <div><Btn type="submit" className="lt" busy={busy}>Post</Btn></div>
            </div>
          </DraftForm>
        </div>
      </div>
    </section>
  )
}

export function Teach({ domain, isMain, only }) {
  const [batches, setBatches] = useKept(`teach-batches:${domain}`, [])
  useEffect(() => {
    supabase.from('batches').select('id, start_date, batch_domains!inner(domain_slug)').eq('batch_domains.domain_slug', domain)
      .order('start_date', { ascending: false }).then(({ data }) => setBatches(data ?? []))
  }, [domain])
  // the main admin sees all three together; a domain admin has one per menu item
  return (
    <div className="stack" style={{ gap: 34 }}>
      {(!only || only === 'Reviews') && <Reviews domain={domain} />}
      {(!only || only === 'Content') && <Content domain={domain} batches={batches} />}
      {(!only || only === 'Messages') && <Messages domain={domain} batches={batches} isMain={isMain} />}
    </div>
  )
}