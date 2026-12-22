import { useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { domainName, showDate } from '../util'
import { Loading, toast, useBusy } from '../ui'

// one quiz question per line: question | option | *correct option | option
const parseQuiz = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
  const [question, ...options] = line.split('|').map((x) => x.trim())
  const answer = options.findIndex((o) => o.startsWith('*')) + 1
  if (!question || options.length < 2 || !answer) throw new Error(`Check this quiz line: ${line}`)
  return { question, options: options.map((o) => o.replace(/^\*/, '')), answer }
})

function Content({ domain, batches }) {
  const [batch, setBatch] = useState('')
  const [items, setItems] = useState([])
  const [editing, setEditing] = useState(null)
  const [from, setFrom] = useState('')
  const [message, setMessage] = useState('')
  const current = Number(batch || batches[0]?.id || 0)
  const [busy, once] = useBusy()
  const formRef = useRef(null)
  useEffect(() => { if (editing) formRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [editing])
  const load = () => current && supabase.from('items').select('*, quiz_questions(question, options, answer)')
    .eq('batch_id', current).eq('domain_slug', domain).order('week').order('id').then(({ data }) => setItems(data ?? []))
  useEffect(() => { setEditing(null); setMessage(''); load() }, [current, domain])

  const save = (e) => {
    e.preventDefault()
    const form = e.target
    once(async () => {
    const v = Object.fromEntries(new FormData(form))
    let questions
    try { questions = parseQuiz(v.quiz) } catch (err) { return setMessage(err.message) }
    const row = { batch_id: current, domain_slug: domain, week: Number(v.week), kind: v.kind, title: v.title.trim(), body: v.body }
    const query = editing?.id ? supabase.from('items').update(row).eq('id', editing.id) : supabase.from('items').insert(row)
    const { data, error } = await query.select('id').single()
    if (error) return setMessage(error.code === '23505' ? 'That duration already has a final project.' : error.message)
    await supabase.from('quiz_questions').delete().eq('item_id', data.id)
    if (questions.length) {
      const res = await supabase.from('quiz_questions').insert(questions.map((q) => ({ ...q, item_id: data.id })))
      if (res.error) return setMessage(res.error.message)
    }
    form.reset(); setEditing(null); setMessage(''); toast('Saved.'); await load()
    })
  }
  const remove = async (item) => {
    if (!confirm(`Delete "${item.title}"?`)) return
    const { error } = await supabase.from('items').delete().eq('id', item.id)
    if (error) toast('Students have submitted work for this, so it cannot be deleted.', 'error')
    else toast('Deleted.')
    load()
  }
  const copy = () => once(async () => {
    const { data, error } = await supabase.rpc('copy_content', { p_from: Number(from), p_to: current, p_domain: domain })
    if (error) toast(error.message, 'error')
    else { toast(`${data} items copied.`); setFrom('') }
    await load()
  })
  if (!batches.length) return <p className="muted">Create a batch first.</p>
  const quizText = (editing?.quiz_questions ?? []).map((q) => [q.question, ...q.options.map((o, i) => (i + 1 === q.answer ? '*' : '') + o)].join(' | ')).join('\n')
  return (
    <section>
      <h2>Weekly content</h2>
      <label>Batch<select value={current} onChange={(e) => setBatch(e.target.value)}>
        {batches.map((b) => <option key={b.id} value={b.id}>Starts {showDate(b.start_date)}</option>)}
      </select></label>
      {items.map((i) => (
        <div className="row" key={i.id}>
          <b>{i.kind === 'final' ? `Final (${i.week} weeks)` : `Week ${i.week}`}</b><span>{i.title} · {i.kind}</span>
          <button className="link" onClick={() => setEditing(i)}>Edit</button>
          <button className="link" onClick={() => remove(i)}>Delete</button>
        </div>
      ))}
      {batches.length > 1 && (
        <p className="inline">
          <select value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Copy from batch">
            <option value="">Copy content from…</option>
            {batches.filter((b) => b.id !== current).map((b) => <option key={b.id} value={b.id}>Starts {showDate(b.start_date)}</option>)}
          </select>
          <button type="button" className="btn outline" disabled={!from || busy} onClick={copy}>Copy</button>
        </p>
      )}
      <form ref={formRef} key={editing?.id ?? 'new'} onSubmit={save} className="narrowform">
        <h3>{editing ? 'Edit item' : 'Add item'}</h3>
        <label>Type<select name="kind" defaultValue={editing?.kind ?? 'lesson'}>
          <option value="lesson">Lesson</option><option value="assignment">Assignment</option><option value="final">Final project</option>
        </select></label>
        <label>Week (for a final project: the duration in weeks)<input type="number" name="week" min="1" max="20" defaultValue={editing?.week ?? 1} required /></label>
        <label>Title<input name="title" defaultValue={editing?.title} required /></label>
        <label>Details<textarea name="body" rows={6} defaultValue={editing?.body} /></label>
        <label>Quiz (optional): question | option | *correct option<textarea name="quiz" rows={3} defaultValue={quizText} /></label>
        {message && <p className="error" role="alert">{message}</p>}
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        {editing && <button type="button" className="link" onClick={() => setEditing(null)}>Cancel</button>}
      </form>
    </section>
  )
}

function Reviews({ domain }) {
  const [list, setList] = useState(null)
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

  const mark = (ids, status, comment) => once(async () => {
    const { error } = await supabase.rpc('review', { p_ids: ids, p_status: status, p_comment: comment ?? null })
    setError(error?.message ?? ''); setPicked([])
    if (!error) toast({ done: 'Marked done.', redo: 'Sent back to redo.', under_review: 'Marked under review.' }[status])
    await load()
  })
  const remember = (text) => {
    if (!text?.trim() || saved.includes(text)) return
    const next = [text, ...saved].slice(0, 15)
    setSaved(next)
    try { localStorage.setItem('comments', JSON.stringify(next)) } catch { /* private window */ }
  }
  return (
    <section>
      <h2>Reviews</h2>
      <label className="check"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />Show done work</label>
      {error && <p className="error">{error}</p>}
      {list === null ? <Loading /> : rows.length === 0 && <p className="muted">Nothing to review.</p>}
      <datalist id="saved-comments">{saved.map((c) => <option key={c} value={c} />)}</datalist>
      {rows.map((r) => (
        <article className="card task" key={r.id}>
          <label className="check"><input type="checkbox" checked={picked.includes(r.id)}
            onChange={(e) => setPicked(e.target.checked ? [...picked, r.id] : picked.filter((x) => x !== r.id))} />
            <span><b>{r.student}</b> · {r.title} · <span className={`tag ${r.status}`}>{r.status.replace('_', ' ')}</span></span></label>
          <a href={r.github_url} target="_blank" rel="noreferrer">{r.github_url}</a>
          {r.same_link && <p className="error">Another student has submitted this same link.</p>}
          <label>Comment<input list="saved-comments" value={comments[r.id] ?? r.comment} onChange={(e) => setComments({ ...comments, [r.id]: e.target.value })} /></label>
          <p className="actions">
            {[['done', 'Mark done'], ['redo', 'Undone: ask to redo'], ['under_review', 'Under review']].map(([status, label]) => (
              <button key={status} className="btn outline" disabled={busy} onClick={() => { remember(comments[r.id]); mark([r.id], status, comments[r.id]) }}>{label}</button>
            ))}
          </p>
        </article>
      ))}
      {picked.length > 0 && <button className="btn" disabled={busy} onClick={() => mark(picked, 'done')}>Mark {picked.length} selected done</button>}
    </section>
  )
}

function Messages({ domain, batches, isMain }) {
  const [news, setNews] = useState([])
  const [doubts, setDoubts] = useState([])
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
    setError(error?.message ?? ''); if (!error) { form.reset(); toast('Announcement posted.') } load()
    })
  }
  const answer = (e, d) => {
    e.preventDefault()
    const text = new FormData(e.target).get('answer').trim()
    once(async () => {
      const { error } = await supabase.from('doubts').update({ answer: text }).eq('id', d.id)
      if (error) return toast(error.message, 'error')
      toast('Reply sent.'); load()
    })
  }
  const remove = async (n) => { if (confirm('Delete this announcement?')) { await supabase.from('announcements').delete().eq('id', n.id); toast('Announcement deleted.'); load() } }
  return (
    <section>
      <h2>Student doubts</h2>
      {doubts.length === 0 && <p className="muted">No open doubts.</p>}
      {doubts.map((d) => (
        <form className="card task" key={d.id} onSubmit={(e) => answer(e, d)}>
          <p><b>{d.enrolments.name_on_certificate}:</b> {d.message}</p>
          <label>Reply<textarea name="answer" required rows={2} /></label>
          <button className="btn outline" disabled={busy}>Send reply</button>
        </form>
      ))}
      <h2>Announcements</h2>
      {news.filter((n) => !n.domain_slug || n.domain_slug === domain).map((n) => (
        <div className="row" key={n.id}><span>{n.body} <span className="muted">({n.domain_slug ? domainName(n.domain_slug) : 'all domains'})</span></span>
          {(isMain || n.domain_slug) && <button className="link" onClick={() => remove(n)}>Delete</button>}</div>
      ))}
      <form onSubmit={post} className="narrowform">
        <label>New announcement<textarea name="body" required rows={2} /></label>
        <label>Batch<select name="batch"><option value="">All batches</option>{batches.map((b) => <option key={b.id} value={b.id}>Starts {showDate(b.start_date)}</option>)}</select></label>
        {isMain && <label className="check"><input type="checkbox" name="everyone" />Send to all domains</label>}
        {error && <p className="error">{error}</p>}
        <button className="btn outline" disabled={busy}>Post</button>
      </form>
    </section>
  )
}

export function Teach({ domain, isMain }) {
  const [batches, setBatches] = useState([])
  useEffect(() => {
    supabase.from('batches').select('id, start_date, batch_domains!inner(domain_slug)').eq('batch_domains.domain_slug', domain)
      .order('start_date', { ascending: false }).then(({ data }) => setBatches(data ?? []))
  }, [domain])
  return (
    <>
      <Reviews domain={domain} />
      <Content domain={domain} batches={batches} />
      <Messages domain={domain} batches={batches} isMain={isMain} />
    </>
  )
}