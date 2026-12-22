import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { showDate } from '../util'
import { toast, useBusy } from '../ui'

const STATUS = { submitted: 'Submitted', under_review: 'Under review', done: 'Done', redo: 'Redo' }

function Quiz({ enrolment, item }) {
  const [questions, setQuestions] = useState(null)
  const [answers, setAnswers] = useState({})
  const [result, setResult] = useState('')
  const open = () => supabase.rpc('quiz', { p_enrolment: enrolment, p_item: item }).then(({ data }) => setQuestions(data ?? []))
  const check = async (e) => {
    e.preventDefault()
    const { data, error } = await supabase.rpc('check_quiz', { p_enrolment: enrolment, p_item: item, p_answers: answers })
    setResult(error ? error.message : `You scored ${data[0].score} out of ${data[0].total}.`)
  }
  if (!questions) return <button className="link" onClick={open}>Take the quiz</button>
  return (
    <form onSubmit={check}>
      {questions.map((q) => (
        <fieldset key={q.id}><legend>{q.question}</legend>
          {q.options.map((o, i) => (
            <label className="check" key={i}>
              <input type="radio" name={`q${q.id}`} required onChange={() => setAnswers({ ...answers, [q.id]: i + 1 })} />{o}
            </label>
          ))}
        </fieldset>
      ))}
      <button className="btn outline">Check answers</button>
      {result && <p role="status">{result}</p>}
    </form>
  )
}

function Task({ enrolment, item, reload }) {
  const [url, setUrl] = useState(item.github_url ?? '')
  const [error, setError] = useState('')
  const [busy, once] = useBusy()
  const send = (e) => {
    e.preventDefault()
    once(async () => {
      const { error } = await supabase.rpc('submit_work', { p_enrolment: enrolment, p_item: item.item_id, p_url: url.trim() })
      setError(error?.message ?? '')
      if (!error) { toast('Work submitted. You will see the review here.'); await reload() }
    })
  }
  return (
    <>
      <p className="muted">Due {showDate(item.due_on)}{item.status && <> · <b className={`tag ${item.status}`}>{STATUS[item.status]}</b></>}</p>
      {item.comment && <p><b>Comment:</b> {item.comment}</p>}
      {item.status === 'done'
        ? <a href={item.github_url} target="_blank" rel="noreferrer">{item.github_url}</a>
        : (
          <form onSubmit={send}>
            <label>GitHub link<input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/name/project" required /></label>
            {error && <p className="error">{error}</p>}
            <button className="btn outline" disabled={busy}>{busy ? 'Sending…' : item.status ? 'Resubmit' : 'Submit'}</button>
          </form>
        )}
    </>
  )
}

export function Learn() {
  const id = Number(useParams().id)
  const [plan, setPlan] = useState(null)
  const [doubts, setDoubts] = useState([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, once] = useBusy()
  const load = () => {
    supabase.rpc('my_plan', { p_enrolment: id }).then(({ data, error }) => { setPlan(data ?? []); setError(error?.message ?? '') })
    supabase.from('doubts').select('*').eq('enrolment_id', id).order('created_at').then(({ data }) => setDoubts(data ?? []))
  }
  useEffect(() => { load() }, [id])

  const ask = (e) => {
    e.preventDefault()
    once(async () => {
      const { error } = await supabase.from('doubts').insert({ enrolment_id: id, message: message.trim() })
      if (error) return toast(error.message, 'error')
      toast('Your doubt is sent.'); setMessage(''); load()
    })
  }
  if (!plan) return <p className="page">Loading…</p>
  return (
    <div className="page narrow">
      <h1>Your weekly plan</h1>
      {error && <p className="error">{error}</p>}
      {plan.length === 0 && <p className="muted">Content has not been added yet.</p>}
      {plan.map((item) => (
        <article className="card task" key={item.item_id}>
          <p className="muted">{item.kind === 'final' ? 'Final project' : `Week ${item.week} · ${item.kind}`}</p>
          <h3>{item.title}</h3>
          {!item.unlocked ? <p className="muted">Opens on {showDate(item.unlocks_on)}{item.kind === 'final' && ' (your last week)'}</p> : (
            <>
              <p className="body">{item.body}</p>
              {item.has_quiz && <Quiz enrolment={id} item={item.item_id} />}
              {item.kind !== 'lesson' && <Task enrolment={id} item={item} reload={load} />}
            </>
          )}
        </article>
      ))}
      <h2>Need help?</h2>
      {doubts.map((d) => (
        <div className="card task" key={d.id}><p>{d.message}</p><p className="muted">{d.answer ? `Reply: ${d.answer}` : 'Waiting for a reply'}</p></div>
      ))}
      <form onSubmit={ask}>
        <label>Ask your doubt<textarea value={message} onChange={(e) => setMessage(e.target.value)} required minLength={3} maxLength={2000} rows={3} /></label>
        <button className="btn outline" disabled={busy}>Send</button>
      </form>
    </div>
  )
}