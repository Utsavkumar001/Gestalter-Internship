import { useSyncExternalStore } from 'react'

// Notices when a screen's data cannot be fetched, so we can say so instead of showing empty screens.
// Only reading is watched; a failed save shows its own message next to the button.
const READ_CALLS = /\/rest\/v1\/rpc\/(my_plan|open_batches|student_list|certificate_list|activity_list|payment_records_list|my_receipt|review_queue|letter_signatory|final_choices|done_lessons|quiz|verify)$/
const failed = new Set()
const listeners = new Set()
const tell = () => listeners.forEach((f) => f())

const isRead = (url, method) => method === 'GET' || method === 'HEAD'
  ? url.includes('/rest/v1/') && !/\/rest\/v1\/profiles\?.*[?&]id=eq\./.test(url) // your own account has its own message
  : READ_CALLS.test(url.split('?')[0])

export async function watchedFetch(input, init) {
  const url = String(input?.url ?? input)
  if (!isRead(url, (init?.method ?? 'GET').toUpperCase())) return fetch(input, init)
  const key = url + (init?.body ?? '')
  const mark = (bad) => { if (bad ? !failed.has(key) : failed.has(key)) { bad ? failed.add(key) : failed.delete(key); tell() } }
  try {
    const res = await fetch(input, init)
    mark(res.status >= 500 || res.status === 408 || res.status === 429)
    return res
  } catch (err) {
    if (err.name !== 'AbortError') mark(true)
    throw err
  }
}

export const clearFailed = () => { if (failed.size) { failed.clear(); tell() } }
export const useLoadFailed = () => useSyncExternalStore(
  (f) => { listeners.add(f); return () => listeners.delete(f) },
  () => failed.size > 0,
)
