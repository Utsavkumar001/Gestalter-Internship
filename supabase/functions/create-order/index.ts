import { db, env, failure, preflight, razorpay, reply } from '../_shared/common.ts'
declare const Deno: any

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return preflight()
  try {
    const token = req.headers.get('Authorization')?.replace('Bearer ', '')
    if (!token) return reply({ error: 'Please log in' }, 401)
    const v = await req.json()
    if (v.accepted !== true) return reply({ error: 'Please accept the fee terms' }, 400)
    // the database works out the price; nothing sent by the browser is trusted for it
    const [row] = await db('rpc/start_enrolment', token, {
      method: 'POST',
      body: JSON.stringify({ p_batch: v.batch, p_domain: v.domain, p_weeks: v.weeks, p_name: v.name, p_coupon: v.coupon ?? '' }),
    })
    if (row.problem) return reply({ error: row.problem }, 400)
    const order = await razorpay('orders', {
      amount: row.amount * 100, currency: 'INR', receipt: `enrolment-${row.enrolment_id}`,
    })
    await db(`enrolments?id=eq.${row.enrolment_id}`, null, {
      method: 'PATCH', body: JSON.stringify({ razorpay_order_id: order.id }),
    })
    return reply({ key: env('RAZORPAY_KEY_ID'), orderId: order.id, amount: order.amount })
  } catch (err) {
    return reply({ error: failure(err) }, 400)
  }
})