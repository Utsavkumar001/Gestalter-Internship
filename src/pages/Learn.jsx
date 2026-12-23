import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../supabase'
import { dueText, showDate, todayIST } from '../util'
import { Btn, Linked, PageLoading, Saved, toast, useBusy, useDraft } from '../ui'

const STATUS = { submitted: 'Submitted', under_review: 'Under review', done: 'Done', redo: 'Redo' }
const KIND = { lesson: 'lesson', assignment: 'assignment', mini: 'mini project', final: 'final project' }

export function Quiz({ enrolment, item }) {
  const [questions, setQuestions] = useState(null)
  const [answers, setAnswers] = useState({})
  const [result, setResult] = useState('')
  const open = () => supabase.rpc('quiz', { p_enrolment: enrolment, p_item: item }).then(({ data }) => setQuestions(data ?? []))
  const check = async (e) => {
    e.preventDefault()
    const { data, error } = await supabase.rpc('check_quiz', { p_enrolment: enrolment, p_item: item, p_answers: answers })
    setResult(error ? error.message : `You scored ${data[0].score} out of ${data[0].total}.`)
  }
  if (!questions) return <button type="button" className="lk" onClick={open}>Take the quiz</button>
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
      {result && <p role="status"><b>{result}</b></p>}
    </form>
  )
}

export function Task({ enrolment, item, reload }) {
  const { profile } = useAuth()
  const [url, setUrl, clearUrl, saved] = useDraft(`${profile.id}:task:${item.item_id}`, item.github_url ?? '')
  const [error, setError] = useState('')
  const [busy, once] = useBusy()
  const send = (e) => {
    e.preventDefault()
    once(async () => {
      const { error } = await supabase.rpc('submit_work', { p_enrolment: enrolment, p_item: item.item_id, p_url: url.trim() })
      setError(error?.message ?? '')
      if (!error) { clearUrl(url.trim()); toast('Work submitted. You will see the review here.'); await reload() }
    })
  }
  const late = todayIST() > item.due_on
  return (
    <>
      <p style={{ fontSize: 14, marginTop: 8 }}>Due {showDate(item.due_on)}.{item.status && <> <b className={item.status === 'done' ? 'good' : item.status === 'redo' ? 'err' : ''}>{STATUS[item.status]}</b></>}</p>
      {item.status !== 'done' && !item.closed && item.accept_until && (
        <p style={{ margin: '0 0 12px' }}>
          {item.status !== 'redo' && <span className="chip">{dueText(item.due_on)}</span>}{' '}
          {late && item.status !== 'redo' && <span className="mu" style={{ fontSize: 13 }}>Accepted until {showDate(item.accept_until)}</span>}
        </p>
      )}
      {item.comment && <p className="break" style={{ margin: '8px 0 14px' }}><b>Comment:</b> <Linked text={item.comment} /></p>}
      {item.status === 'done' || item.closed ? (
        <>
          {item.github_url && <p><a className="lk break" href={item.github_url} target="_blank" rel="noreferrer">{item.github_url}</a></p>}
          {item.closed && item.status !== 'done' && <p className="mu" style={{ marginTop: 6 }}>Closed 14 days after its due date. It no longer accepts submissions.</p>}
        </>
      ) : (
        <form onSubmit={send}>
          <label className="fld">GitHub link<input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/name/project" required /></label>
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
  const [plan, setPlan] = useState(null)
  const [doubts, setDoubts] = useState([])
  const [message, setMessage, clearMessage, saved] = useDraft(`${profile.id}:doubt:${id}`)
  const [error, setError] = useState('')
  const [busy, once] = useBusy()
  const load = () => {
    supabase.from('doubts').select('*').eq('enrolment_id', id).order('created_at').then(({ data }) => setDoubts(data ?? []))
    return supabase.rpc('my_plan', { p_enrolment: id }).then(({ data, error }) => { setPlan(data ?? []); setError(error?.message ?? '') })
  }
  useEffect(() => { load() }, [id])
  // coming from a week on the dashboard: go to that week once the plan has loaded
  const { hash } = useLocation()
  const ready = Boolean(plan)
  useEffect(() => { if (ready && hash) document.getElementById(hash.slice(1))?.scrollIntoView() }, [ready, hash])

  const ask = (e) => {
    e.preventDefault()
    once(async () => {
      const { error } = await supabase.from('doubts').insert({ enrolment_id: id, message: message.trim() })
      if (error) return toast(error.message, 'error')
      toast('Your doubt is sent.'); clearMessage(); await load()
    })
  }
  if (!plan) return <PageLoading />
  return (
    <div className="wrap page">
      <h1 className="pg">Your weekly plan</h1>
      <div className="flex" style={{ marginTop: 22 }}>
        <div className="f1">
          {error && <p className="err">{error}</p>}
          {plan.length === 0 && <div className="surf pad"><p className="mu">Content has not been added yet.</p></div>}
          {plan.map((item, i) => (
            <article className={`surf pad${item.closed && item.status !== 'done' ? ' closed' : ''}${i ? ' gap' : ''}`} key={item.item_id}
              id={plan.findIndex((x) => x.week === item.week) === i ? `week-${item.week}` : undefined}>
              <p className="mu" style={{ fontSize: 14 }}>{item.kind === 'final' ? 'Final project' : <>Week {item.week}, {item.kind === 'lesson' ? `Day ${item.day ?? 1}` : KIND[item.kind]}</>}</p>
              <h3>{item.title}</h3>
              {!item.unlocked ? <p className="mu" style={{ marginTop: 6 }}>Opens on {showDate(item.unlocks_on)}{item.kind === 'final' && ' (your last week)'}</p> : (
                <>
                  <div style={{ marginTop: 10 }}><Link className="lk" to={`/docs/${id}/${item.item_id}`}>{item.kind === 'lesson' ? 'Read the lesson' : 'Read the brief'}</Link></div>
                  {item.kind !== 'lesson' && <Task enrolment={id} item={item} reload={load} />}
                </>
              )}
            </article>
          ))}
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
              <label className="fld" style={{ marginTop: 12 }}>Ask your doubt<textarea value={message} onChange={(e) => setMessage(e.target.value)} required minLength={3} maxLength={2000} rows={3} /></label>
              <div style={{ marginTop: 12 }}><Btn type="submit" className="lt" busy={busy}>Send</Btn></div>
              <Saved show={saved} />
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}