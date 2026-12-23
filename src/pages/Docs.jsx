// Gestalter Studio Docs: one lesson a day, with the week's days at the side
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../supabase'
import { PageLoading } from '../ui'
import { shortDate, showDate } from '../util'
import { Rich } from '../rich'
import { Quiz, Task } from './Learn'

const dayName = (i) => (i.kind === 'lesson' ? `Day ${i.day ?? 1}` : i.kind === 'final' ? 'Final project' : 'Friday')
const workName = (i) => (i.kind === 'mini' ? 'Mini project' : 'Assignment')

export function Docs() {
  const { id, item } = useParams()
  const enrolment = Number(id)
  const { profile } = useAuth()
  const [plan, setPlan] = useState(null)
  const load = useCallback(() => supabase.rpc('my_plan', { p_enrolment: enrolment }).then(({ data }) => setPlan(data ?? [])), [enrolment])
  useEffect(() => { load() }, [load])
  if (!plan) return <PageLoading />
  const at = plan.findIndex((x) => x.item_id === Number(item))
  const now = plan[at]
  if (!now) return <p className="wrap page">This lesson was not found. <Link className="lk" to={`/learn/${enrolment}`}>Weekly plan</Link></p>
  const week = plan.filter((x) => x.week === now.week)
  const next = plan[at + 1]
  const nextLabel = next && (next.week !== now.week ? `Week ${next.week}` : next.kind === 'lesson' ? dayName(next) : next.kind === 'final' ? 'Final project' : workName(next))
  return (
    <div className="wrap page docs">
      <nav className="surf daylist" aria-label={`Week ${now.week}`}>
        <h3>Week {now.week}</h3>
        {week.map((x) => {
          const words = <><b>{dayName(x)}</b>{x.kind === 'lesson' || x.kind === 'final' ? x.title : `${workName(x)}: ${x.title}`}{!x.unlocked && <small>Opens {shortDate(x.unlocks_on)}</small>}</>
          return x.unlocked
            ? <Link key={x.item_id} to={`/docs/${enrolment}/${x.item_id}`} className={x.item_id === now.item_id ? 'on' : ''} aria-current={x.item_id === now.item_id ? 'page' : undefined}>{words}</Link>
            : <span key={x.item_id}>{words}</span>
        })}
        <Link className="lk" to={`/learn/${enrolment}`}>Weekly plan</Link>
      </nav>
      <article className="surf lesson" key={now.item_id}>
        <h1>{now.title}</h1>
        <p className="mu">Week {now.week}, {dayName(now)}</p>
        {!now.unlocked ? <p style={{ marginTop: 20 }}>This opens on {showDate(now.unlocks_on)}.</p> : (
          <>
            <Rich text={now.body} id={`${profile.id}:${now.item_id}`} />
            {now.has_quiz && <Quiz enrolment={enrolment} item={now.item_id} />}
            {now.kind !== 'lesson' && <div className="handin"><h2>Submit your work</h2><Task enrolment={enrolment} item={now} reload={load} /></div>}
          </>
        )}
        {next?.unlocked && <div className="docnext"><Link className="btn" to={`/docs/${enrolment}/${next.item_id}`}>Next: {nextLabel}</Link></div>}
      </article>
    </div>
  )
}