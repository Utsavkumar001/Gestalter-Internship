import { db, env, failure, preflight, reply, sameText } from '../_shared/common.ts'
declare const Deno: any

// Brevo's free plan allows 300 a day; some are left for joining letters and logins
const DAILY = 250

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return preflight()
  try {
    // the daily schedule sends a shared secret; the admin button sends the admin's login
    const secret = req.headers.get('x-cron-secret')
    let queued: number
    if (secret) {
      if (!sameText(secret, env('CRON_SECRET'))) return reply({ error: 'Not allowed' }, 401)
      queued = await db('rpc/queue_due_soon', null, { method: 'POST', body: '{}' })
      // the daily security check; if it fails, the reminders still go out
      await db('rpc/queue_security_alert', null, { method: 'POST', body: '{}' }).catch(console.error)
    } else {
      const token = req.headers.get('Authorization')?.replace('Bearer ', '')
      if (!token) return reply({ error: 'Please log in' }, 401)
      // runs with the caller's rights, so anyone but the main admin is refused here
      queued = await db('rpc/queue_reminders', token, { method: 'POST', body: '{}' })
    }
    const since = new Date(Date.now() - 86400000).toISOString()
    const already = await db(`email_queue?select=id&sent_at=gte.${since}`, null)
    const room = Math.max(DAILY - already.length, 0)
    const waiting = room ? await db(`email_queue?sent_at=is.null&order=id&limit=${room}`, null) : []
    let sent = 0
    for (const m of waiting) {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': env('BREVO_API_KEY'), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender: { name: 'Gestalter Internships', email: env('MAIL_FROM') },
          to: [{ email: m.to_email }], subject: m.subject, htmlContent: m.html,
        }),
      })
      if (!res.ok) break // the rest stay queued for next time
      await db(`email_queue?id=eq.${m.id}`, null, { method: 'PATCH', body: JSON.stringify({ sent_at: new Date().toISOString() }) })
      sent++
    }
    return reply({ queued, sent })
  } catch (err) {
    return reply({ error: failure(err) }, 400)
  }
})