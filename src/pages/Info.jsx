import { CONTACT_EMAIL, FEE_NOTE } from '../data'

const Page = ({ title, draft, children }) => (
  <div className="page narrow">
    <h1>{title}</h1>
    {draft && <p className="notice">Draft. To be reviewed before launch.</p>}
    {children}
  </div>
)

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
    {QA.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
  </Page>
)
export const Contact = () => (
  <Page title="Contact">
    <p>Email us at <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
  </Page>
)
export const Terms = () => (
  <Page title="Terms" draft>
    <h2>The internship</h2><p>This is an unpaid internship with no stipend and no promise of a job or placement.</p>
    <h2>Fee</h2><p>{FEE_NOTE}</p>
    <h2>Your work</h2><p>Submit only your own work. Copied work may be rejected, and a certificate issued for it may be revoked.</p>
    <h2>Documents</h2><p>Certificates need 75% of assignments and the final project. Letters of Recommendation need all assignments and the final project.</p>
  </Page>
)
export const Privacy = () => (
  <Page title="Privacy" draft>
    <h2>What we collect</h2><p>Your name, email, phone number, college, course, year and the work you submit.</p>
    <h2>Why</h2><p>To run your internship, send updates and let others verify your certificate.</p>
    <h2>Who sees it</h2><p>Our admins and the services that run this site (hosting, database, email and payments). We do not sell your data.</p>
    <h2>Your choice</h2><p>Email {CONTACT_EMAIL} to see, correct or delete your data.</p>
  </Page>
)
export const Refund = () => (
  <Page title="Refunds" draft>
    <p>The commitment fee is non-refundable.</p>
    <p>If you were charged twice, or paid but were not enrolled, email {CONTACT_EMAIL} with your payment ID and the extra amount will be returned.</p>
  </Page>
)
