import { confirm, env, preflight, razorpay, reply, signatureOk } from '../_shared/common.ts'
declare const Deno: any

// called by the browser right after checkout
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return preflight()
  try {
    const v = await req.json()
    const ok = await signatureOk(env('RAZORPAY_KEY_SECRET'),
      `${v.razorpay_order_id}|${v.razorpay_payment_id}`, String(v.razorpay_signature ?? ''))
    if (!ok) return reply({ error: 'Payment could not be verified' }, 400)
    const payment = await razorpay(`payments/${encodeURIComponent(v.razorpay_payment_id)}`)
    if (payment.order_id !== v.razorpay_order_id) return reply({ error: 'Payment does not match the order' }, 400)
    // not captured yet: the webhook will finish the enrolment
    if (payment.status !== 'captured') return reply({ status: 'processing' })
    return reply({ status: await confirm(v.razorpay_order_id, payment.id, payment.amount) })
  } catch (err) {
    return reply({ error: (err as Error).message }, 400)
  }
})
