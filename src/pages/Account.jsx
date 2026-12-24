import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { googleEnabled, supabase } from '../supabase'
import { Btn, Password, toast } from '../ui'
import { homeFor, useAuth } from '../auth'
import { nextPath } from '../util'

function useSubmit(action) {
  const [state, setState] = useState({ busy: false, error: '', done: '' })
  const submit = async (e) => {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.target))
    setState({ busy: true, error: '', done: '' })
    const { error, done = '' } = await action(values)
    setState({ busy: false, error: error?.message ?? '', done: error ? '' : done })
  }
  return { ...state, submit }
}

const Box = ({ title, children }) => (
  <div className="wrap page w500">
    <div className="surf pad" style={{ padding: 36 }}>
      <h1 className="pg">{title}</h1>
      <div className="stack" style={{ marginTop: 24 }}>
        {supabase ? children : <p className="note">Accounts are not connected yet. Add the Supabase values to .env.</p>}
      </div>
    </div>
  </div>
)

const Field = ({ label, ...props }) => <label className="fld">{label}<input required {...props} /></label>
const Messages = ({ error, done }) => (
  <>{error && <p className="err" role="alert">{error}</p>}{done && <p className="good" role="status">{done}</p>}</>
)
const google = () => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/login` } })

// shown only when Google sign-in is switched on in Supabase
function Google() {
  const [on, setOn] = useState(false)
  useEffect(() => { googleEnabled().then(setOn) }, [])
  return on && <button type="button" className="btn lt" onClick={google}>Continue with Google</button>
}

// replaces a form once its email has gone out
const CheckEmail = ({ email, text, again }) => (
  <Box title="Check your email">
    <p className="break">{text} <b>{email}</b>.</p>
    <p className="mu" style={{ fontSize: 14 }}>It can take a minute. Look in your spam folder too.</p>
    <Link to="/login" className="btn">Go to log in</Link>
    <p><button type="button" className="lk" onClick={again}>Use a different email</button></p>
  </Box>
)

// sends a signed-in visitor to the right screen
function useRedirect() {
  const { session, profile } = useAuth()
  const from = useLocation().state?.from
  if (!session || !profile) return null
  const incomplete = profile.role === 'student' && !(profile.phone && profile.college)
  if (incomplete) return <Navigate to="/profile" state={{ from }} replace />
  return <Navigate to={from || (profile.role === 'student' && nextPath()) || homeFor(profile.role)} replace />
}

export function Login() {
  const redirect = useRedirect()
  const f = useSubmit((v) => supabase.auth.signInWithPassword(v))
  return redirect || (
    <Box title="Log in">
      <Google />
      <form className="stack" onSubmit={f.submit}>
        <Field label="Email" name="email" type="email" autoComplete="email" />
        <Password label="Password" name="password" autoComplete="current-password" />
        <Messages {...f} />
        <Btn type="submit" busy={f.busy}>Log in</Btn>
      </form>
      <div className="row" style={{ padding: 0, border: 0 }}><Link className="lk" to="/forgot-password">Forgot password?</Link><Link className="lk" to="/signup">Create an account</Link></div>
    </Box>
  )
}

export function Signup() {
  const redirect = useRedirect()
  const [sentTo, setSentTo] = useState('')
  const f = useSubmit(async ({ full_name, email, password }) => {
    const { error } = await supabase.auth.signUp({
      email, password, options: { data: { full_name }, emailRedirectTo: `${location.origin}/login` },
    })
    if (!error) setSentTo(email)
    return { error }
  })
  if (redirect) return redirect
  if (sentTo) return <CheckEmail email={sentTo} text="We sent a confirmation link to" again={() => setSentTo('')} />
  return (
    <Box title="Sign up">
      <Google />
      <form className="stack" onSubmit={f.submit}>
        <Field label="Full name (as it should appear on your certificate)" name="full_name" maxLength={100} autoComplete="name" />
        <Field label="Email" name="email" type="email" autoComplete="email" />
        <Password label="Password (at least 8 characters)" name="password" minLength={8} autoComplete="new-password" />
        <Messages {...f} />
        <Btn type="submit" busy={f.busy}>Sign up</Btn>
      </form>
      <p style={{ fontSize: 14 }}>Already registered? <Link className="lk" to="/login">Log in</Link></p>
    </Box>
  )
}

export function Forgot() {
  const [sentTo, setSentTo] = useState('')
  const f = useSubmit(async ({ email }) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/reset-password` })
    if (!error) setSentTo(email)
    return { error }
  })
  if (sentTo) return <CheckEmail email={sentTo} text="If an account exists, a reset link is on its way to" again={() => setSentTo('')} />
  return (
    <Box title="Reset password">
      <form className="stack" onSubmit={f.submit}>
        <Field label="Email" name="email" type="email" />
        <Messages {...f} />
        <Btn type="submit" busy={f.busy}>Send reset link</Btn>
      </form>
    </Box>
  )
}

export function Reset() {
  const { session, profile } = useAuth()
  const navigate = useNavigate()
  const f = useSubmit(async ({ password }) => {
    const { error } = await supabase.auth.updateUser({ password })
    if (!error) { toast('Password changed.'); navigate(homeFor(profile?.role), { replace: true }) }
    return { error }
  })
  return (
    <Box title="Set a new password">
      {session ? (
        <form className="stack" onSubmit={f.submit}>
          <Password label="New password" name="password" minLength={8} autoComplete="new-password" />
          <Messages {...f} />
          <Btn type="submit" busy={f.busy}>Save</Btn>
        </form>
      ) : <p>Open this page from the link in your email. <Link className="lk" to="/forgot-password">Send a new link</Link></p>}
    </Box>
  )
}