import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon, Lang, Photo, Action, useGuide } from './common'
import { OpeningHours } from './Hours'
import './map.css'

const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v))
const initial = { x: 0.5, y: 0.5, z: 1 }
function groupsFor(points, size, edit, selected) {
  const result = []
  for (const item of points) {
    const group =
      !edit &&
      size.z < 18 &&
      result.find(
        (g) =>
          g.id !== selected &&
          item.id !== selected &&
          Math.hypot((item.x - g.x) * size.w, (item.y - g.y) * size.h) < 44,
      )
    if (!group) result.push({ ...item, members: [item] })
    else {
      group.members.push(item)
      group.x += (item.x - group.x) / group.members.length
      group.y += (item.y - group.y) / group.members.length
    }
  }
  return result
}
function lineDistance(points) {
  const [a, b] = points
  return Math.hypot(b.x - a.x, b.y - a.y)
}
function midpoint(points) {
  const [a, b = a] = points
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}
export function MapBoard({ src, points, categories, t, u, selected, onPick, onMove, onAdd, adding = false }) {
  const ref = useRef(),
    drag = useRef(),
    active = useRef(new Map()),
    moved = useRef(false)
  const [box, setBox] = useState({ w: 1, h: 1 }),
    [aspect, ratio] = useState(0),
    [failed, fail] = useState(false)
  const [view, setView] = useState(initial),
    [moving, move] = useState(null)
  const prev = useRef(null)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }))
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    fail(false)
    if (!selected) setView(initial)
  }, [src])
  const margin = onMove ? 36 : 24
  const fit = Math.max(1, Math.min(box.w - margin, (box.h - margin) * (aspect || 1)))
  function size({ x, y, z }) {
    const w = fit * z,
      h = w / (aspect || 1)
    return { w, h, z, left: box.w / 2 - x * w, top: box.h / 2 - y * h }
  }
  const focus = points.find((p) => p.id === selected)
  useLayoutEffect(() => {
    if (selected && focus && !onMove) {
      // Opening the bottom sheet also reveals a previously hidden map in list mode.
      // Measure before paint so the pin is centered even on the first frame.
      const board = ref.current
      setBox({
        w: board.clientWidth,
        h: board.clientHeight - parseFloat(getComputedStyle(board).paddingBottom),
      })
      if (!prev.current) prev.current = view
      setView({ x: focus.x, y: focus.y, z: Math.max(view.z, 2.1) })
    } else if (!selected && prev.current) {
      setView(prev.current)
      prev.current = null
    }
  }, [selected, !!focus])
  const rect = size(view)
  const groups = groupsFor(points, rect, !!onMove, selected)
  // Labels stay in screen pixels and share data with the list. Suppress collisions.
  const labels = []
  function canLabel(g, x, y) {
    if (onMove || g.members.length > 1 || (!selected && view.z < 2 && points.length > 6)) return false
    if (x < 72 || x > box.w - 72 || y < 62 || y > box.h + 20) return false
    if (
      groups.some(
        (b) => g !== b && Math.abs((b.x - g.x) * rect.w) < 86 && Math.abs((b.y - g.y) * rect.h + 40) < 34,
      )
    )
      return false
    if (labels.some((b) => Math.abs(x - b.x) < 148 && Math.abs(y - b.y) < 33)) return false
    labels.push({ x, y })
    return true
  }
  function normalize(x, y, z) {
    return { x: clamp(x), y: clamp(y), z: clamp(z, 1, 20) }
  }
  function zoom(by, x = box.w / 2, y = box.h / 2) {
    const n = clamp(view.z * by, 1, 20)
    const k = 1 - view.z / n
    setView(normalize(view.x + ((x - box.w / 2) * k) / rect.w, view.y + ((y - box.h / 2) * k) / rect.h, n))
  }
  const offset = (e) => {
    const b = ref.current.getBoundingClientRect()
    return { x: e.clientX - b.left, y: e.clientY - b.top }
  }
  const rel = ({ x, y }) => ({ x: clamp((x - rect.left) / rect.w), y: clamp((y - rect.top) / rect.h) })
  const fingers = () => Array.from(active.current.values())
  function start(e) {
    if (e.button !== 0 || e.target.closest('.map-controls')) return
    const pin = e.target.closest('[data-pin]')?.dataset.pin
    moved.current = false
    active.current.set(e.pointerId, offset(e))
    const list = fingers()
    drag.current = {
      view,
      rect,
      origin: midpoint(list),
      distance: list.length > 1 ? lineDistance(list) : 0,
      pin: onMove && pin,
    }
    e.target.setPointerCapture(e.pointerId)
  }
  function update(e) {
    if (!active.current.has(e.pointerId)) return
    active.current.set(e.pointerId, offset(e))
    const d = drag.current,
      list = fingers(),
      m = midpoint(list)
    if (!moved.current && list.length === 1 && Math.hypot(m.x - d.origin.x, m.y - d.origin.y) < 4) return
    moved.current = true
    if (d.pin && list.length === 1) {
      move({ id: d.pin, ...rel(m) })
      return
    }
    const z = d.distance ? clamp((d.view.z * lineDistance(list)) / d.distance, 1, 20) : d.view.z
    setView(
      normalize(
        d.view.x + (d.origin.x - box.w / 2 - ((m.x - box.w / 2) * d.view.z) / z) / d.rect.w,
        d.view.y + (d.origin.y - box.h / 2 - ((m.y - box.h / 2) * d.view.z) / z) / d.rect.h,
        z,
      ),
    )
  }
  function end(e) {
    if (!active.current.delete(e.pointerId)) return
    if (moving && e.type !== 'pointercancel') onMove(moving)
    move(null)
    if (active.current.size) drag.current = { view, rect, origin: midpoint(fingers()), distance: 0 }
  }
  function keys(e) {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (delta) {
      e.preventDefault()
      setView(normalize(view.x + (delta[0] * 50) / rect.w, view.y + (delta[1] * 50) / rect.h, view.z))
    } else if (e.key === '+' || e.key === '=') zoom(1.5)
    else if (e.key === '-') zoom(1 / 1.5)
  }
  return (
    <div
      ref={ref}
      role="group"
      aria-label={u('map')}
      tabIndex={0}
      className={'map-board' + (adding ? ' adding' : '')}
      onPointerDown={start}
      onPointerMove={update}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={keys}
      onWheel={(e) => {
        if (e.ctrlKey || e.shiftKey) {
          const m = offset(e)
          zoom(e.deltaY > 0 ? 0.85 : 1.2, m.x, m.y)
        }
      }}
    >
      {src && !failed ? (
        <>
          <img
            className="map-art"
            style={{
              width: rect.w,
              height: rect.h,
              left: rect.left,
              top: rect.top,
              opacity: aspect ? 1 : 0,
            }}
            src={src}
            draggable={false}
            alt=""
            onLoad={(e) => ratio(e.target.naturalWidth / e.target.naturalHeight)}
            onError={() => fail(true)}
            onClick={(e) => {
              if (adding && !moved.current) onAdd(rel(offset(e)))
            }}
          />
          {aspect > 0 &&
            groups.map((g) => {
              const cat = categories.find((c) => c.id === g.category),
                group = g.members.length > 1
              const pin = moving?.id === g.id ? moving : g
              const label = group
                ? '+' +
                  g.members.length +
                  ' · ' +
                  u('expand') +
                  ' · ' +
                  g.members.map((p) => t(p.title)).join(', ')
                : [g.number, t(g.title)].filter(Boolean).join(' · ')
              return (
                <button
                  key={g.id}
                  type="button"
                  className={
                    'pin' +
                    (group ? ' cluster' : '') +
                    (selected === g.id ? ' chosen' : '') +
                    (g.hidden ? ' muted' : '')
                  }
                  data-pin={g.id}
                  aria-label={label}
                  title={label}
                  aria-pressed={selected === g.id}
                  style={{
                    left: rect.left + pin.x * rect.w,
                    top: rect.top + pin.y * rect.h,
                    '--pin': cat?.color,
                  }}
                  onFocus={(e) => {
                    if (e.target.matches(':focus-visible')) setView({ ...view, x: g.x, y: g.y })
                  }}
                  onClick={(e) => {
                    if (moved.current && e.detail) return
                    if (group) setView({ x: g.x, y: g.y, z: Math.min(20, view.z * 2.35) })
                    else onPick(g.id)
                  }}
                >
                  <span>
                    {group ? g.members.length : g.number || <Icon name={g.icon || cat?.icon} size={16} />}
                  </span>
                  {canLabel(g, rect.left + pin.x * rect.w, rect.top + pin.y * rect.h) && (
                    <small aria-hidden="true">{t(g.title)}</small>
                  )}
                </button>
              )
            })}
        </>
      ) : (
        <p>{u('unavailable')}</p>
      )}
      <div className="map-controls">
        {[
          ['Plus', 'zoomIn', () => zoom(1.55)],
          ['Minus', 'zoomOut', () => zoom(1 / 1.55)],
          ['Maximize2', 'reset', () => setView(initial)],
        ].map(([icon, label, fn]) => (
          <button type="button" aria-label={u(label)} title={u(label)} key={icon} onClick={fn}>
            <Icon name={icon} />
          </button>
        ))}
      </div>
    </div>
  )
}
function Detail({ point, close }) {
  const { t, u, c, photo, lang, setLang } = useGuide()
  const ref = useRef()
  const img = photo(point.photo)
  const cat = c.categories.find((i) => i.id === point.category)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="detail"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      aria-labelledby="poi-name"
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div>
        <div className="detail-tools">
          <Lang {...{ lang, setLang }} label={u('language')} />
          <button className="circle" aria-label={u('close')} onClick={close}>
            <Icon name="X" />
          </button>
        </div>
        <Photo image={img} alt={t(img?.title)} priority />
        <div className="detail-content">
          {t(img?.caption) && <small>{t(img.caption)}</small>}
          <span className="category">
            <Icon name={point.icon || cat?.icon} size={18} />
            {t(cat?.title)}
            {point.number && ' · ' + point.number}
          </span>
          <h2 id="poi-name">{t(point.title)}</h2>
          {lang === 'en' && point.title.fi !== point.title.en && <small lang="fi">{point.title.fi}</small>}
          {t(point.body) && <p>{t(point.body)}</p>}
          {t(point.hours) && <OpeningHours title={u('hours')} value={t(point.hours)} />}
          {['access', 'directions'].map(
            (k) =>
              t(point[k]) && (
                <p key={k}>
                  <strong>{u(k)}</strong>
                  <br />
                  {t(point[k])}
                </p>
              ),
          )}
          {point.gps && (
            <a
              className="primary"
              href={'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(point.gps)}
            >
              <Icon name="Navigation" />
              {u('directions')}
            </a>
          )}
          {point.items.map((i) => (
            <Action key={i.id} className="primary" target={i.target}>
              <Icon name={i.icon} />
              {t(i.title)}
            </Action>
          ))}
        </div>
      </div>
    </dialog>
  )
}
export default function CampusMap() {
  const { c, t, u, poi, category, go, lang } = useGuide()
  const [query, search] = useState(''),
    [filter, setFilter] = useState(category || ''),
    [list, showList] = useState(false),
    [legend, showLegend] = useState(false)
  const point = c.places.find((p) => p.id === poi)
  const prior = useRef(null)
  const filters = useRef(null)
  useLayoutEffect(() => {
    const rail = filters.current
    const active = rail.querySelector('[aria-pressed="true"]')
    if (!active) return
    const x = active.getBoundingClientRect().left - rail.getBoundingClientRect().left
    if (x < 0 || x + active.offsetWidth > rail.clientWidth)
      rail.scrollLeft += x - (rail.clientWidth - active.offsetWidth) / 2
  }, [lang, filter])
  useEffect(() => {
    if (!poi && category && !prior.current) setFilter(category)
    if (!poi) prior.current = null
  }, [category, poi])
  const matches = c.places.filter(
    (p) =>
      (!filter || p.category === filter) &&
      [p.title.fi, p.title.en, p.title.sv, p.number]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  function pick(id) {
    prior.current = id
    go('place:' + id)
  }
  const close = () => {
    if (prior.current === poi) history.back()
    else go('page:map', { replace: true })
  }
  const cats = c.categories
  return (
    <div className={'map-space' + (list && !point ? ' list-on' : '') + (point ? ' detail-on' : '')}>
      <div className="map-filters">
        <div className="map-search">
          <label className="search">
            <Icon name="Search" />
            <input
              type="search"
              value={query}
              placeholder={u('search')}
              aria-label={u('search')}
              onChange={(e) => {
                search(e.target.value)
                showList(true)
              }}
            />
          </label>
          <button className="view-mode" onClick={() => showList(!list)}>
            <Icon name={list ? 'Map' : 'List'} />
            {list ? u('map') : u('list')}
          </button>
        </div>
        <div className="filters" ref={filters}>
          {[{ id: '', title: { fi: u('all') }, icon: 'Layers' }, ...cats].map((i) => (
            <button key={i.id} aria-pressed={filter === i.id} onClick={() => setFilter(i.id)}>
              <Icon name={i.icon} size={17} />
              {t(i.title)}
            </button>
          ))}
        </div>
      </div>
      <div className="map-stage">
        <MapBoard
          src={c.map.src}
          points={point && !matches.includes(point) ? [...matches, point] : matches}
          categories={cats}
          t={t}
          u={u}
          selected={poi}
          onPick={pick}
        />
        <button className="legend-btn" aria-expanded={legend} onClick={() => showLegend(!legend)}>
          <Icon name="Layers" size={18} />
          {u('legend')}
          <Icon name={legend ? 'ChevronUp' : 'ChevronDown'} size={16} />
        </button>
        {legend && (
          <div className="legend">
            {cats.map((i) => (
              <span key={i.id}>
                <b style={{ background: i.color }}>
                  <Icon name={i.icon} size={17} />
                </b>
                {t(i.title)}
              </span>
            ))}
          </div>
        )}
      </div>
      <section className="directory-list">
        <h2>
          {u('places')} <small>{matches.length}</small>
        </h2>
        {!matches.length && (
          <div role="status">
            <p>{u('none')}</p>
            <button
              className="primary"
              onClick={() => {
                search('')
                setFilter('')
              }}
            >
              {u('clear')}
            </button>
          </div>
        )}
        {matches.map((i) => {
          const cat = cats.find((g) => g.id === i.category)
          return (
            <button key={i.id} onClick={() => pick(i.id)}>
              <span className="poi-icon" style={{ background: cat?.color }}>
                {i.number || <Icon name={i.icon || cat?.icon} size={19} />}
              </span>
              <span>
                {t(i.title)}
                <small>{t(cat?.title)}</small>
              </span>
              <Icon name="ChevronRight" size={18} />
            </button>
          )
        })}
      </section>
      {c.map.pdf && (
        <a className="pdf" href={c.map.pdf} target="_blank" rel="noopener noreferrer">
          <Icon name="ExternalLink" size={16} />
          {u('original')}
        </a>
      )}
      {poi && !point && <p role="status">{u('missing')}</p>}
      {point && <Detail point={point} key={point.id} close={close} />}
    </div>
  )
}
