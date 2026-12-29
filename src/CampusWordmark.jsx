import React, { useState } from 'react'
import pajulahtiWhite from '../assets/brand/logos/pajulahti-white.png'
import pajulahtiDark from '../assets/brand/logos/pajulahti-dark.png'
import kisakallioWhite from '../assets/brand/logos/kisakallio-white.png'
import kisakallioDark from '../assets/brand/logos/kisakallio-dark.png'

const marks = new Map([
  ['Pajulahti', { white: pajulahtiWhite, dark: pajulahtiDark }],
  ['Kisakallio', { white: kisakallioWhite, dark: kisakallioDark }],
])

export default function CampusWordmark({ name, dark = false }) {
  const [failed, setFailed] = useState(null)
  const src = marks.get(name)?.[dark ? 'dark' : 'white']
  if (!src || src === failed) return <span>{name}</span>
  return <img className="campus-wordmark" src={src} alt={name} onError={() => setFailed(src)} />
}
