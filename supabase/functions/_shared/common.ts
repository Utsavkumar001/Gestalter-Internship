declare const Deno: any
export const env = (name: string): string => {
  const v = Deno.env.get(name)
  if (!v) throw new Error(`Missing setting: ${name}`)
  return v
}
// only our own site may call these from a browser
const SITE = (Deno.env.get('SITE_URL') || 'https://internships.gestalter.online').replace(/\/+$/, '')
const cors = () => ({
  'Access-Control-Allow-Origin': SITE,
  Vary: 'Origin',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
})
export const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(), 'Content-Type': 'application/json' } })
export const preflight = () => new Response('ok', { headers: cors() })

// messages meant for the user are passed on; anything about our setup stays in the function log
export function failure(err: unknown) {
  // our own and the database's messages are plain Errors; anything else is a fault in the code or network
  const message = (err as Error)?.constructor === Error ? (err as Error).message : ''
  console.error(err)
  return /^(Missing setting|Database error|JWT|JWS|permission denied|duplicate key|.*violates |Authentication failed)/i.test(message) || !message
    ? 'Something went wrong. Please try again.' : message
}

// compares two secrets without giving away how much of a guess was right
export function sameText(a: string, b: string) {
  let diff = a.length ^ b.length
  for (let i = 0; i < b.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// database call; `token` decides whose rights apply
export async function db(path: string, token: string | null, init: RequestInit = {}) {
  const key = env(token ? 'SUPABASE_ANON_KEY' : 'SUPABASE_SERVICE_ROLE_KEY')
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key, Authorization: `Bearer ${token ?? key}`,
      'Content-Type': 'application/json', Prefer: 'return=representation',
    },
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.message ?? 'Database error')
  return data
}

export async function razorpay(path: string, body?: unknown) {
  const res = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Basic ' + btoa(`${env('RAZORPAY_KEY_ID')}:${env('RAZORPAY_KEY_SECRET')}`),
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data?.error?.description ?? 'Payment service error')
  return data
}

export async function signatureOk(secret: string, message: string, signature: string) {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(message))
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('')
  if (hex.length !== signature.length) return false
  let diff = 0
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ signature.charCodeAt(i)
  return diff === 0
}

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

// a short note; the joining letter and receipt are downloaded from the dashboard
export async function sendJoiningEmail(orderId: string) {
  const filter = `enrolments?razorpay_order_id=eq.${encodeURIComponent(orderId)}&status=eq.paid`
  // claim first, so the checkout and the webhook cannot both send it
  const claimed = await db(`${filter}&email_sent_at=is.null`, null, {
    method: 'PATCH', body: JSON.stringify({ email_sent_at: new Date().toISOString() }),
  })
  if (!claimed?.length) return
  try {
    const [e] = await db(`${filter}&select=*,profiles(email),batch_domains(domains(name))`, null)
    const domain = e.batch_domains.domains.name
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env('BREVO_API_KEY'), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: { name: 'Gestalter Internships', email: env('MAIL_FROM') },
        to: [{ email: e.profiles.email, name: e.name_on_certificate }],
        subject: `You are enrolled: ${domain} internship`,
        htmlContent: `<p>Dear ${esc(e.name_on_certificate)},</p>
<p>You're enrolled, see your dashboard.</p>
<p><a href="https://internships.gestalter.online/dashboard">https://internships.gestalter.online/dashboard</a></p>
<p>Gestalter Studio</p>`,
      }),
    })
    if (!res.ok) throw new Error('Email service refused the message')
  } catch (err) {
    await db(filter, null, { method: 'PATCH', body: JSON.stringify({ email_sent_at: null }) })
    console.error(err)
  }
}

export async function confirm(orderId: string, paymentId: string, paise: number) {
  const status = await db('rpc/confirm_payment', null, {
    method: 'POST', body: JSON.stringify({ p_order: orderId, p_payment: paymentId, p_amount_paise: paise }),
  })
  if (status === 'paid') await sendJoiningEmail(orderId)
  return status as string
}