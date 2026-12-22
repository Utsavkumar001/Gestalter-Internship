import { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { supabase } from '../supabase'
import { homeFor, useAuth } from '../auth'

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
  <div className="page form">
    <h1>{title}</h1>
    {supabase ? children : <p className="notice">Accounts are not connected yet. Add the Supabase values to .env.</p>}
  </div>
)

const Field = ({ label, ...props }) => <label>{label}<input required {...props} /></label>
const Messages = ({ error, done }) => (
  <>{error && <p className="error" role="alert">{error}</p>}{done && <p className="ok" role="status">{done}</p>}</>
)
const google = () => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/login` } })

// sends a signed-in visitor to the right screen
function useRedirect() {
  const { session, profile } = useAuth()
  const from = useLocation().state?.from
  if (!session || !profile) return null
  const incomplete = profile.role === 'student' && !(profile.phone && profile.college)
  return <Navigate to={incomplete ? '/profile' : from || homeFor(profile.role)} replace />
}

export function Login() {
  const redirect = useRedirect()
  const f = useSubmit((v) => supabase.auth.signInWithPassword(v))
  return redirect || (
    <Box title="Log in">
      <button type="button" className="btn outline" onClick={google}>Continue with Google</button>
      <form onSubmit={f.submit}>
        <Field label="Email" name="email" type="email" autoComplete="email" />
        <Field label="Password" name="password" type="password" autoComplete="current-password" />
        <Messages {...f} />
        <button className="btn" disabled={f.busy}>Log in</button>
      </form>
      <p><Link to="/forgot-password">Forgot password?</Link> · <Link to="/signup">Create an account</Link></p>
    </Box>
  )
}

export function Signup() {
  const redirect = useRedirect()
  const f = useSubmit(async ({ full_name, email, password }) => {
    const { error } = await supabase.auth.signUp({
      email, password, options: { data: { full_name }, emailRedirectTo: `${location.origin}/login` },
    })
    return { error, done: 'Check your email to confirm your account.' }
  })
  return redirect || (
    <Box title="Sign up">
      <button type="button" className="btn outline" onClick={google}>Continue with Google</button>
      <form onSubmit={f.submit}>
        <Field label="Full name (as it should appear on your certificate)" name="full_name" autoComplete="name" />
        <Field label="Email" name="email" type="email" autoComplete="email" />
        <Field label="Password (at least 8 characters)" name="password" type="password" minLength={8} autoComplete="new-password" />
        <Messages {...f} />
        <button className="btn" disabled={f.busy}>Sign up</button>
      </form>
      <p>Already registered? <Link to="/login">Log in</Link></p>
    </Box>
  )
}

export function Forgot() {
  const f = useSubmit(async ({ email }) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/reset-password` })
    return { error, done: 'If that email is registered, a reset link is on its way.' }
  })
  return (
    <Box title="Reset password">
      <form onSubmit={f.submit}>
        <Field label="Email" name="email" type="email" />
        <Messages {...f} />
        <button className="btn" disabled={f.busy}>Send reset link</button>
      </form>
    </Box>
  )
}

export function Reset() {
  const { session } = useAuth()
  const f = useSubmit(async ({ password }) => {
    const { error } = await supabase.auth.updateUser({ password })
    return { error, done: 'Password changed.' }
  })
  return (
    <Box title="Set a new password">
      {session ? (
        <form onSubmit={f.submit}>
          <Field label="New password" name="password" type="password" minLength={8} autoComplete="new-password" />
          <Messages {...f} />
          <button className="btn" disabled={f.busy}>Save</button>
        </form>
      ) : <p>Open this page from the link in your email. <Link to="/forgot-password">Send a new link</Link></p>}
    </Box>
  )
}
