import { confirm, env, reply, signatureOk } from '../_shared/common.ts'
declare const Deno: any

// called by Razorpay, so a payment is recorded even if the student closes the page
Deno.serve(async (req: Request) => {
  try {
    const raw = await req.text()
    const ok = await signatureOk(env('RAZORPAY_WEBHOOK_SECRET'), raw, req.headers.get('x-razorpay-signature') ?? '')
    if (!ok) return reply({ error: 'Bad signature' }, 401)
    const body = JSON.parse(raw)
    if (body.event !== 'order.paid') return reply({ ignored: true })
    const p = body.payload.payment.entity
    return reply({ status: await confirm(p.order_id, p.id, p.amount) })
  } catch (err) {
    console.error(err)
    return reply({ error: 'Try again' }, 500) // Razorpay retries
  }
})
