import { useState } from 'react'

// Remembers what a page last loaded, so going back shows it at once while it is fetched again.
// It lives in memory only and is emptied whenever a different person signs in or out.
let store = new Map()
let owner = null

export const keptFor = (userId) => {
  if (userId !== owner) { owner = userId; store = new Map() }
}

export const forgetKept = () => { store = new Map() }

export const peek = (key) => store.get(key)

export function useKept(key, initial) {
  const [, redraw] = useState(0)
  const mine = store // a late reply after logout goes into the old, discarded store
  const value = mine.has(key) ? mine.get(key) : initial
  const set = (next) => {
    mine.set(key, typeof next === 'function' ? next(mine.has(key) ? mine.get(key) : initial) : next)
    redraw((n) => n + 1)
  }
  return [value, set]
}