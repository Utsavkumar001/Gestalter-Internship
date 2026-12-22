declare const Deno: any
export const env = (name: string): string => {
  const v = Deno.env.get(name)
  if (!v) throw new Error(`Missing setting: ${name}`)
  return v
}
const cors = () => ({
  'Access-Control-Allow-Origin': Deno.env.get('SITE_URL') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
})
export const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(), 'Content-Type': 'application/json' } })
export const preflight = () => new Response('ok', { headers: cors() })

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

// one email with both the receipt and the joining letter
export async function sendJoiningEmail(orderId: string) {
  const filter = `enrolments?razorpay_order_id=eq.${encodeURIComponent(orderId)}&status=eq.paid`
  // claim first, so the checkout and the webhook cannot both send it
  const claimed = await db(`${filter}&email_sent_at=is.null`, null, {
    method: 'PATCH', body: JSON.stringify({ email_sent_at: new Date().toISOString() }),
  })
  if (!claimed?.length) return
  try {
    const [e] = await db(`${filter}&select=*,profiles(email),batch_domains(batches(start_date),domains(name))`, null)
    const start = e.batch_domains.batches.start_date
    const domain = e.batch_domains.domains.name
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env('BREVO_API_KEY'), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: { name: 'Gestalter Internships', email: env('MAIL_FROM') },
        to: [{ email: e.profiles.email, name: e.name_on_certificate }],
        subject: `You are enrolled: ${domain} internship`,
        htmlContent: `<h2>Joining letter</h2>
<p>Dear ${esc(e.name_on_certificate)},</p>
<p>You are enrolled in the <b>${esc(domain)}</b> unpaid internship for <b>${e.weeks} weeks</b>, starting on <b>${esc(start)}</b>.</p>
<h2>Receipt</h2>
<p>Commitment fee paid: ₹${e.amount_inr} (non-refundable)<br>Payment ID: ${esc(e.razorpay_payment_id)}</p>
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
