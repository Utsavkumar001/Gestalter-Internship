import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../supabase'
import { dueText, showDate, todayIST } from '../util'
import { Rich } from '../rich'
import { Btn, Burst, Linked, PageLoading, Saved, Tick, grow, toast, useBusy, useDraft } from '../ui'
import { useKept } from '../kept'

const STATUS = { submitted: 'Submitted', under_review: 'Under review', done: 'Done', redo: 'Redo' }
const KIND = { lesson: 'lesson', assignment: 'assignment', mini: 'mini project', final: 'final project' }

export function Quiz({ enrolment, item, onDone }) {
  const [questions, setQuestions] = useState(null)
  const [answers, setAnswers] = useState({})
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const open = () => supabase.rpc('quiz', { p_enrolment: enrolment, p_item: item }).then(({ data }) => setQuestions(data ?? []))
  const check = async (e) => {
    e.preventDefault()
    const { data, error } = await supabase.rpc('check_quiz', { p_enrolment: enrolment, p_item: item, p_answers: answers })
    setError(error?.message ?? '')
    if (!error) { setResult(data[0]); onDone?.() }
  }
  const again = () => { setAnswers({}); setResult(null) }
  if (!questions) return <button type="button" className="lk" onClick={open}>Take the quiz</button>
  if (result) return (
    <div className="stack sm" style={{ margin: '14px 0' }} role="status">
      <p><b>You scored {result.score} out of {result.total}.</b></p>
      {questions.map((q) => (
        <div key={q.id} className="qres">
          <p><b>{q.question}</b></p>
          {q.options.map((o, i) => {
            const right = result.answers[q.id] === i + 1, mine = answers[q.id] === i + 1
            return (
              <div key={i} className={right ? (mine ? 'ok pop' : 'ok') : mine ? 'no shake' : ''}>
                <span>{o}</span>
                {(right || mine) && <b>{right ? (mine ? 'Your answer, correct' : 'Correct answer') : 'Your answer, wrong'}</b>}
              </div>
            )
          })}
        </div>
      ))}
      <div><button type="button" className="btn lt" onClick={again}>Try again</button></div>
    </div>
  )
  return (
    <form className="stack sm" style={{ margin: '14px 0' }} onSubmit={check}>
      {questions.map((q) => (
        <fieldset key={q.id} className="stack sm" style={{ border: '1px solid #ddd9d0', borderRadius: 12, padding: 14 }}>
          <legend>{q.question}</legend>
          {q.options.map((o, i) => (
            <label className="clickrow" key={i}>
              <input type="radio" name={`q${q.id}`} required onChange={() => setAnswers({ ...answers, [q.id]: i + 1 })} />{o}
            </label>
          ))}
        </fieldset>
      ))}
      <div><button type="submit" className="btn lt">Check answers</button></div>
      {error && <p className="err" role="alert">{error}</p>}
    </form>
  )
}

export function Task({ enrolment, item, reload, showBrief }) {
  const { profile } = useAuth()
  const [url, setUrl, clearUrl, saved] = useDraft(`${profile.id}:task:${item.item_id}`, item.github_url ?? '')
  const [error, setError] = useState('')
  const [busy, once] = useBusy()
  // a final project is picked from a list before it can be submitted
  const isFinal = item.kind === 'final'
  const [choices, setChoices] = useState(isFinal ? null : [])
  const [choice, setChoice, clearChoice] = useDraft(`${profile.id}:choice:${item.item_id}`, item.option_id ? String(item.option_id) : '')
  useEffect(() => {
    if (isFinal) supabase.rpc('final_choices', { p_enrolment: enrolment }).then(({ data, error }) => { setChoices(data ?? []); setError(error?.message ?? '') })
  }, [enrolment, item.item_id])
  const picked = choices?.find((c) => String(c.id) === choice)
  const locked = item.status === 'done' || item.closed
  const send = (e) => {
    e.preventDefault()
    once(async () => {
      const { error } = await supabase.rpc('submit_work', { p_enrolment: enrolment, p_item: item.item_id, p_url: url.trim(), p_option: picked?.id ?? null })
      setError(error?.message ?? '')
      if (!error) { clearUrl(url.trim()); if (picked) clearChoice(String(picked.id)); toast('Work submitted. You will see the review here.'); await reload() }
    })
  }
  const late = todayIST() > item.due_on
  if (!choices) return <p className="mu" style={{ marginTop: 8 }}>Loading projects…</p>
  const needsChoice = isFinal && choices.length > 0 && !picked
  return (
    <>
      <p style={{ fontSize: 14, marginTop: 8 }}>Due {showDate(item.due_on)}.{item.status && <> <b className={item.status === 'done' ? 'good' : item.status === 'redo' ? 'err' : ''}>{STATUS[item.status]}</b></>}</p>
      {!item.status && !item.closed && item.accept_until && (
        <p style={{ margin: '0 0 12px' }}>
          <span className="chip">{dueText(item.due_on)}</span>{' '}
          {late && <span className="mu" style={{ fontSize: 13 }}>Accepted until {showDate(item.accept_until)}</span>}
        </p>
      )}
      {item.comment && <p className="break" style={{ margin: '8px 0 14px' }}><b>Comment:</b> <Linked text={item.comment} /></p>}
      {needsChoice && error && <p className="err" role="alert">{error}</p>}
      {choices.length > 0 && !locked && (
        <label className="fld" style={{ margin: '12px 0' }}>Your project
          <select value={picked ? choice : ''} onChange={(e) => setChoice(e.target.value)}>
            <option value="">Choose a project</option>
            {choices.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        </label>
      )}
      {picked && !showBrief && <p className="mu" style={{ margin: '0 0 12px' }}>{picked.summary}</p>}
      {showBrief && choices.length > 0 && (picked
        ? <div style={{ margin: '12px 0 18px' }}><h3>{picked.title}</h3><Rich text={picked.brief} id={`${profile.id}:option:${picked.id}`} /></div>
        : !locked && <div style={{ margin: '12px 0 18px' }}><Rich text={choices.map((c) => `- **${c.title}**: ${c.summary}`).join('\n')} id={`${profile.id}:options`} /></div>)}
      {locked ? (
        <>
          {item.github_url && <p><a className="lk break" href={item.github_url} target="_blank" rel="noreferrer">{item.github_url}</a></p>}
          {item.closed && item.status !== 'done' && <p className="mu" style={{ marginTop: 6 }}>Closed 14 days after its due date. It no longer accepts submissions.</p>}
        </>
      ) : (
        !needsChoice && <form onSubmit={send}>
          <label className="fld">GitHub link<input type="url" value={url} maxLength={300} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/name/project" required /></label>
          {error && <p className="err" role="alert" style={{ marginTop: 8 }}>{error}</p>}
          <div style={{ marginTop: 14 }}><Btn type="submit" className="lt" busy={busy}>{item.status ? 'Resubmit' : 'Submit'}</Btn></div>
          <Saved show={saved} />
        </form>
      )}
    </>
  )
}

export function Learn() {
  const id = Number(useParams().id)
  const { profile } = useAuth()
  const [plan, setPlan] = useKept(`plan:${id}`, null)
  const [doubts, setDoubts] = useKept(`doubts:${id}`, [])
  const [message, setMessage, clearMessage, saved] = useDraft(`${profile.id}:doubt:${id}`)
  const [error, setError] = useState('')
  const [busy, once] = useBusy()
  const load = () => {
    supabase.from('doubts').select('*').eq('enrolment_id', id).order('created_at').then(({ data }) => setDoubts(data ?? []))
    return supabase.rpc('my_plan', { p_enrolment: id }).then(({ data, error }) => { setPlan(data ?? []); setError(error?.message ?? '') })
  }
  useEffect(() => { load() }, [id])
  const [done, setDone] = useKept(`done:${id}`, [])
  // which weeks are open and how far down the page was, kept while you read a lesson
  const [place, setPlace] = useKept(`place:${id}`, { opened: {} })
  const opened = place.opened
  const setOpened = (next, more) => setPlace((p) => ({ ...p, ...more, opened: typeof next === 'function' ? next(p.opened) : next }))
  useEffect(() => { supabase.rpc('done_lessons', { p_enrolment: id }).then(({ data }) => setDone(data ?? [])) }, [id])
  // coming from a week on the dashboard: open that week and go to it once the plan has loaded
  const { hash } = useLocation()
  const ready = Boolean(plan)
  useEffect(() => {
    if (!ready || !hash) return
    setOpened((o) => ({ ...o, [hash.replace('#week-', '')]: true }))
    document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [ready, hash])
  useEffect(() => {
    if (!ready || hash || (place.y == null && !place.goto)) return
    // after the app has scrolled the new page to the top
    const timer = setTimeout(() => {
      if (place.y != null) window.scrollTo(0, place.y)
      else document.getElementById(`week-${place.goto}`)?.scrollIntoView()
    }, 30)
    return () => clearTimeout(timer)
  }, [ready])

  const ask = (e) => {
    e.preventDefault()
    once(async () => {
      const { error } = await supabase.from('doubts').insert({ enrolment_id: id, message: message.trim() })
      if (error) return toast('Could not send your doubt. Open your weekly plan from your dashboard and try again.', 'error')
      toast('Your doubt is sent.'); clearMessage(); await load()
    })
  }
  if (!plan) return <PageLoading />
  const weeks = [...new Set(plan.map((x) => x.week))].sort((a, b) => a - b)
  // the week whose Sunday has not passed yet, or the last one once the internship is over
  const thisWeek = plan.filter((x) => x.due_on >= todayIST()).reduce((w, x) => Math.min(w, x.week), weeks[weeks.length - 1] ?? 1)
  const noteFor = (items) => {
    const task = items.find((x) => x.kind !== 'lesson' && x.kind !== 'final') ?? items.find((x) => x.kind === 'final')
    const current = items[0].week === thisWeek
    if (!items.some((x) => x.unlocked)) return `Opens on ${showDate(items[0].unlocks_on)}`
    if (task?.status) return { done: 'Task done', redo: 'Task sent back to redo', submitted: 'Task submitted', under_review: 'Task under review' }[task.status]
    if (task?.closed) return 'Task closed'
    if (current && task && todayIST() <= task.due_on) return `This week, task due ${new Date(`${task.due_on}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long' })}`
    if (task && todayIST() > task.due_on) return 'Task past its due date'
    return current ? 'This week' : 'Open'
  }
  const running = plan.some((x) => x.week === thisWeek && x.unlocked && x.due_on >= todayIST())
  const today = running && plan.find((x) => x.week === thisWeek && x.kind === 'lesson' && x.unlocked && !done.includes(x.item_id))
  const picked = weeks.includes(place.sel) ? place.sel : thisWeek
  const jump = (w) => {
    setOpened({ ...opened, [w]: true }, { sel: w })
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setTimeout(() => document.getElementById(`week-${w}`)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }), 30)
  }
  const leave = (e) => {
    grow.from = e.currentTarget.closest('.wkrow').getBoundingClientRect()
    setPlace((p) => ({ ...p, y: window.scrollY }))
  }
  const action = (x) => (x.kind === 'lesson' ? 'Read the lesson' : x.status ? 'Open' : x.kind === 'final' ? 'See the projects' : x.closed ? 'Open' : 'Submit')
  return (
    <div className="wrap page">
      <h1 className="pg">Your weekly plan</h1>
      {weeks.length > 1 && (
        <nav className="wstrip" aria-label="Jump to a week">
          <div>
            <i style={{ transform: `translateX(${weeks.indexOf(picked) * 100}%)` }} />
            {weeks.map((w) => <button type="button" key={w} aria-label={`Week ${w}`} aria-current={w === picked ? 'true' : undefined} onClick={() => jump(w)}>{w}</button>)}
          </div>
        </nav>
      )}
      <div className="flex" style={{ marginTop: 22 }}>
        <div className="f1">
          {error && <p className="err">{error}</p>}
          {plan.length === 0 && <div className="surf pad"><p className="mu">Content has not been added yet.</p></div>}
          {weeks.map((w) => {
            const items = plan.filter((x) => x.week === w)
            const lessons = items.filter((x) => x.kind === 'lesson')
            const count = lessons.filter((x) => done.includes(x.item_id)).length
            const isOpen = opened[w] ?? w === thisWeek
            const full = lessons.length > 0 && count === lessons.length
            const note = noteFor(items)
            return (
              <article className={`surf pwk${isOpen ? ' on' : ''}${running && w === thisWeek ? ' glow' : ''}`} key={w} id={`week-${w}`}>
                <button type="button" className="wkhead" aria-expanded={isOpen} onClick={() => setOpened({ ...opened, [w]: !isOpen }, { sel: w })}>
                  <span><h3>Week {w}</h3> <span className="mu">{full && note === 'Open' ? 'All lessons done' : note}</span></span>
                  <span className="wkend">
                    <span className="chev" aria-hidden="true">▾</span>
                    {full && <Burst id={`${profile.id}:${id}:${w}`} />}
                    {lessons.length > 0 && <span className={`ring${count === lessons.length ? ' full' : count ? ' part' : ''}`} role="img" aria-label={`${count} of ${lessons.length} lessons completed`} style={{ '--turn': count / lessons.length }}>{count}/{lessons.length}</span>}
                  </span>
                </button>
                <div className={`fold${isOpen ? ' open' : ''}`}><div>
                {items.map((x, n) => (
                  <div className={`wkrow${x.closed && x.status !== 'done' ? ' closed' : ''}${x === today ? ' today' : ''}`} key={x.item_id} style={{ '--i': n }}>
                    <span className="break"><span className="mu">{x.kind === 'lesson' ? `Day ${x.day ?? 1}` : x.kind === 'final' ? 'Final project' : x.kind === 'mini' ? 'Mini project' : 'Assignment'}</span>{x === today && <b className="todaytag">Today</b>}<br />{x.title}</span>
                    <span className="wkend">
                      {x.unlocked ? <Link className="lk open" to={`/docs/${id}/${x.item_id}`} onClick={leave} aria-label={`${action(x)}: ${x.title}`}>{action(x)}</Link> : <span className="mu">Opens {showDate(x.unlocks_on)}</span>}
                      <span className="tickslot">{done.includes(x.item_id) && <Tick id={`${profile.id}:${x.item_id}`} visible={isOpen} />}</span>
                    </span>
                  </div>
                ))}
                </div></div>
              </article>
            )
          })}
        </div>
        <div className="f2">
          <div className="surf pad">
            <h3>Need help?</h3>
            {doubts.map((d) => (
              <div className="row" key={d.id}>
                <div className="break"><p>{d.message}</p><p className="mu" style={{ fontSize: 14 }}>{d.answer ? <>Reply: <Linked text={d.answer} /></> : 'Waiting for a reply'}</p></div>
              </div>
            ))}
            <form onSubmit={ask}>
              <label className="fld" style={{ marginTop: 12 }}>Ask your doubt<textarea value={message} onChange={(e) => setMessage(e.target.value)} required minLength={3}  maxLength={2000} rows={3} /></label>
              <div style={{ marginTop: 12 }}><Btn type="submit" className="lt" busy={busy}>Send</Btn></div>
              <Saved show={saved} />
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}