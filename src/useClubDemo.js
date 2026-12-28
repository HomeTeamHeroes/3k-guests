import { useLayoutEffect, useState } from 'react'

const sessionKey = 'guestbook.oma-klubi.demo.v1'
const receiptKey = 'guestbook.oma-klubi.receipts.v1'

function read(key) {
  try {
    const store = key === sessionKey ? sessionStorage : localStorage
    return JSON.parse(store.getItem(key))
  } catch {
    return null
  }
}

function receipts(value) {
  // Early versions kept only an array of coupon keys. Never invent a date for those uses.
  const entries = Array.isArray(value) ? value.map((key) => [key, null]) : Object.entries(value ?? {})
  return Object.fromEntries(
    entries.filter(
      ([key, time]) =>
        typeof key === 'string' &&
        /^(pajulahti|kisakallio)\/[a-z]+$/.test(key) &&
        (time === null || (Number.isSafeInteger(time) && time > 0 && time <= 8640000000000000)),
    ),
  )
}

function readDemo() {
  const tab = read(sessionKey)
  const legacy = receipts(tab?.used)
  const used = receipts(read(receiptKey))
  for (const [key, time] of Object.entries(legacy)) used[key] ??= time
  return { signedIn: tab?.signedIn !== false, used, temporary: Object.keys(legacy).length > 0 }
}

function saveTab({ signedIn, used, temporary }) {
  try {
    sessionStorage.setItem(sessionKey, JSON.stringify({ signedIn, used: temporary ? used : undefined }))
  } catch {
    // The demo can still run in memory when the browser blocks both stores.
  }
}

function saveReceipts(signedIn, used) {
  let temporary = false
  try {
    if (Object.keys(used).length) localStorage.setItem(receiptKey, JSON.stringify(used))
    else localStorage.removeItem(receiptKey)
  } catch {
    temporary = true
  }
  const next = { signedIn, used, temporary }
  saveTab(next)
  return next
}

export function useClubDemo() {
  const [demo, setDemo] = useState(readDemo)
  useLayoutEffect(() => {
    // Move receipts still available in a pre-update tab into this browser's history.
    const current = readDemo()
    if (current.temporary) setDemo(saveReceipts(current.signedIn, current.used))

    function refresh(event) {
      if (event.type === 'storage' && event.key !== receiptKey && event.key !== null) return
      const used = receipts(read(receiptKey))
      setDemo((previous) => (previous.temporary ? previous : { ...previous, used }))
    }
    window.addEventListener('storage', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])

  function signIn(signedIn) {
    const next = { ...demo, signedIn }
    saveTab(next)
    setDemo(next)
  }

  function redeem(key) {
    // A second tab may have redeemed this coupon while the confirmation sheet was open.
    const used = { ...demo.used, ...receipts(read(receiptKey)) }
    const alreadyUsed = Object.hasOwn(used, key)
    if (!alreadyUsed) used[key] = Date.now()
    setDemo(saveReceipts(demo.signedIn, used))
    return { alreadyUsed }
  }

  function reset() {
    setDemo(saveReceipts(true, {}))
  }

  return { demo, signIn, redeem, reset }
}
