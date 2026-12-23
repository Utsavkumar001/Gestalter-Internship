import { Fragment } from 'react'
import { CONTACT_EMAIL, FEE_NOTE } from '../data'

const Page = ({ title, children }) => (
  <div className="wrap page w780">
    <h1 className="pg">{title}</h1>
    <div className="surf pad" style={{ marginTop: 24 }}>{children}</div>
  </div>
)
const Sections = ({ list }) => list.map(([heading, text], i) => (
  <Fragment key={heading}>
    <h3 style={{ marginTop: i ? 18 : 0 }}>{heading}</h3>
    <p className="mu" style={{ marginTop: 6 }}>{text}</p>
  </Fragment>
))

const QA = [
  ['Is there a stipend?', 'No. This is an unpaid internship.'],
  ['Then why is there a fee?', FEE_NOTE],
  ['Can I get a refund?', 'No. The fee is non-refundable. Double or failed-enrolment payments are returned.'],
  ['When do I get my certificate?', 'After your duration ends, if you have completed at least 75% of assignments and the final project.'],
  ['When do I get a Letter of Recommendation?', 'After your duration ends, if you have completed all assignments and the final project.'],
  ['Will my college accept it?', 'Rules differ between colleges. Please check with your college before enrolling.'],
  ['Can I change my batch?', 'Write to us. The admin can move you to another batch with a free seat.'],
]

export const Faq = () => (
  <Page title="Questions">
    {QA.map(([q, a], i) => (
      <details key={q} style={{ padding: '18px 0', borderBottom: i < QA.length - 1 ? '1px solid #e7e4dc' : 0 }}>
        <summary style={{ fontWeight: 600, cursor: 'pointer' }}>{q}</summary><p className="mu" style={{ marginTop: 8 }}>{a}</p>
      </details>
    ))}
  </Page>
)
export const Contact = () => (
  <Page title="Contact">
    <h3>Email us</h3>
    <p className="mu" style={{ marginTop: 6 }}><a className="lk" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
  </Page>
)
export const Terms = () => (
  <Page title="Terms">
    <Sections list={[
      ['The internship', 'This is an unpaid internship with no stipend and no promise of a job or placement.'],
      ['Fee', FEE_NOTE],
      ['Your work', 'Submit only your own work. Copied work may be rejected, and a certificate issued for it may be revoked.'],
      ['Deadlines', 'Work can be submitted until 14 days after its due date. After that, the task closes.'],
      ['Documents', 'Certificates need 75% of assignments and the final project. Letters of Recommendation need all assignments and the final project.'],
    ]} />
  </Page>
)
export const Privacy = () => (
  <Page title="Privacy">
    <Sections list={[
      ['What we collect', 'Your name, email, phone number, college, course, year and the work you submit.'],
      ['Why', 'To run your internship, send updates and let others verify your certificate.'],
      ['Who sees it', 'Our admins and the services that run this site (hosting, database, email and payments). We do not sell your data.'],
      ['Your choice', `Email ${CONTACT_EMAIL} to see, correct or delete your data.`],
    ]} />
  </Page>
)
export const Refund = () => (
  <Page title="Refunds">
    <p className="mu">The commitment fee is non-refundable.</p>
    <p className="mu" style={{ marginTop: 6 }}>If you were charged twice, or paid but were not enrolled, email {CONTACT_EMAIL} with your payment ID and the extra amount will be returned.</p>
  </Page>
)