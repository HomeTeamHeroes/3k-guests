import React, { createContext, useContext, useState, useRef, useEffect } from 'react'
import { Icon, Photo, icons, request, isStandardLogo, standardLogo } from './common'
const pilot = import.meta.env.MODE === 'pilot'
const MapBoard = !pilot && React.lazy(() => import('./Map').then((m) => ({ default: m.MapBoard })))
import QRCode from 'qrcode'
import { guestDate, onDate } from './guestDay'
import { storyPhotos } from './storyPhotos'
import { TranslationField } from './Translations'
import { translated } from '../guideTranslations'
export const EditorContext = createContext()
export const useEditor = () => useContext(EditorContext)
const key = () => crypto.randomUUID().slice(0, 12)
const empty = (fi = '', en = '') => ({ fi, en })
const item = () => ({ id: key(), title: empty(), icon: 'Info', hidden: false })
const button = () => ({ ...item(), body: empty(), photo: '', target: '' })
const section = () => ({ ...item(), body: empty(), layout: 'rows', items: [] })
const page = () => ({ ...item(), body: empty(), photo: '', sections: [] })
const replace = (a, i, value) => a.map((e, j) => (i === j ? value : e))
export function fieldProps(value, onChange) {
  return { value: value ?? '', onChange: (e) => onChange(e.target.value) }
}
export function Field({ label, value, onChange, options, type = 'text', ...rest }) {
  const props = fieldProps(value, onChange)
  return (
    <label className="field">
      {label}
      {options ? (
        <select {...props} {...rest}>
          {options.map(([id, text]) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </select>
      ) : (
        <input type={type} {...props} {...rest} />
      )}
    </label>
  )
}
function GuideCopy(props) {
  const { a, ai, scope, dictionary, translations } = useEditor()
  return <TranslationField {...{ a, ai, scope, dictionary, translations }} {...props} />
}
function ChooseIcon({ value, onChange }) {
  const { a } = useEditor()
  return (
    <div className="icon-select">
      <Icon name={value} />
      <Field
        label={a('Kuvake', 'Icon')}
        options={['', ...Object.keys(icons).filter((icon) => !pilot || icon !== 'Map')].map((n) => [
          n,
          n || a('Oletus', 'Default'),
        ])}
        value={value}
        onChange={onChange}
      />
    </div>
  )
}
function ImageField({ value, onChange, label, automatic = false, inherited }) {
  const { doc, a, t, lang } = useEditor()
  const image = doc.media.find((i) => i.id === value) || inherited
  const emptyLabel = automatic
    ? a('Automaattinen', 'Automatic') + (inherited ? ' · ' + t(inherited.title) : '')
    : a('Ei kuvaa', 'No image')
  return (
    <div className="image-select">
      <Photo image={image} alt={t(image?.title)} lang={lang} />
      <Field
        label={label || a('Kuva', 'Photo')}
        value={value}
        onChange={onChange}
        options={[['', emptyLabel], ...doc.media.map((m) => [m.id, t(m.title) || m.id])]}
      />
    </div>
  )
}
function Destination({ value, onChange }) {
  const { doc, a, t } = useEditor()
  let kind = value.split(':')[0]
  if (!['page', 'topic', 'category', 'place', 'mailto', 'tel', 'desk'].includes(kind))
    kind = value ? 'url' : ''
  const lists = {
    page: doc.pages,
    topic: doc.pages.find((page) => page.id === 'home')?.sections || [],
    category: doc.categories,
    place: doc.places,
    desk: [
      { id: 'phone', title: empty(doc.phone, doc.phone) },
      { id: 'email', title: empty(doc.email, doc.email) },
    ],
  }
  const edit = kind === 'url' ? value : value.slice(kind.length + 1)
  const set = (type, val) => onChange(type === 'url' ? val : type ? type + ':' + val : '')
  return (
    <div className="paired">
      <Field
        label={a('Linkkityyppi', 'Link type')}
        options={[
          ['', '—'],
          ['page', a('Sivu', 'Page')],
          ['topic', a('Etusivun osio', 'Home section')],
          ...(!pilot
            ? [
                ['place', a('Karttakohde', 'Map point')],
                ['category', a('Karttaryhmä', 'Map category')],
              ]
            : []),
          ['desk', a('Vastaanotto', 'Reception')],
          ['url', 'URL'],
          ['mailto', a('Sähköposti', 'Email')],
          ['tel', a('Puhelin', 'Phone')],
        ]}
        value={kind}
        onChange={(v) => set(v, lists[v]?.[0]?.id || (v === 'url' ? 'https://' : ''))}
      />
      {kind && (
        <Field
          label={a('Kohde', 'Destination')}
          options={lists[kind]?.map((i) => [i.id, t(i.title) || i.id])}
          value={edit}
          onChange={(v) => set(kind, v)}
        />
      )}
    </div>
  )
}
function referenceCount(doc, type, id) {
  let count = 0
  JSON.stringify(doc, (k, v) => {
    if (
      (type === 'media' && ['photo', 'hero'].includes(k) && v === id) ||
      (type === 'category' && k === 'category' && v === id) ||
      (k === 'target' && v === type + ':' + id)
    )
      count++
    return v
  })
  return count
}
export function Tool({ icon, label, onClick, ...props }) {
  return (
    <button type="button" className="tool" aria-label={label} title={label} onClick={onClick} {...props}>
      <Icon name={icon} size={18} />
    </button>
  )
}
function ItemTools({ values, i, onChange, type, select }) {
  const { doc, a, dictionary } = useEditor()
  const current = values[i]
  const move = (delta) => {
    const copy = [...values]
    copy.splice(i, 1)
    copy.splice(i + delta, 0, current)
    onChange(copy)
  }
  function remove() {
    const refs = referenceCount(doc, type, current.id)
    const message = refs
      ? a(
          'Kohdetta käytetään ' +
            refs +
            ' kohdassa. Poistaminen piilottaa siihen liittyvät linkit tai kuvat. Poistetaanko silti?',
          refs + ' references will lose their link or image. Delete anyway?',
        )
      : a('Poistetaanko kohde luonnoksesta?', 'Delete this item from the draft?')
    if (confirm(message)) {
      onChange(values.filter((v) => v !== current))
      select?.(values[i + 1]?.id || values[i - 1]?.id || '')
    }
  }
  function copy() {
    const { sv } = translated(current.title, dictionary)
    const dup = {
      ...structuredClone(current),
      id: key(),
      hidden: true,
      title: {
        ...empty(current.title.fi + ' (kopio)', current.title.en + ' (copy)'),
        sv: sv ? sv + ' (kopia)' : '',
        ...(current.title.needsReview && { needsReview: current.title.needsReview }),
      },
    }
    const rows = [...values]
    rows.splice(i + 1, 0, dup)
    onChange(rows)
    select?.(dup.id)
  }
  const fixed = type === 'page' && ['home', 'map'].includes(current.id)
  return (
    <div className="item-tools">
      <Tool icon="ArrowUp" disabled={!i} label={a('Siirrä ylös', 'Move up')} onClick={() => move(-1)} />
      <Tool
        icon="ArrowDown"
        disabled={i === values.length - 1}
        label={a('Siirrä alas', 'Move down')}
        onClick={() => move(1)}
      />
      {!fixed && (
        <Tool
          icon={current.hidden ? 'EyeOff' : 'Eye'}
          label={current.hidden ? a('Näytä', 'Show') : a('Piilota', 'Hide')}
          onClick={() => onChange(replace(values, i, { ...current, hidden: !current.hidden }))}
        />
      )}
      <Tool icon="Copy" label={a('Monista', 'Duplicate')} onClick={copy} />
      {!fixed && <Tool icon="Trash2" label={a('Poista', 'Delete')} onClick={remove} />}
    </div>
  )
}
function Group({ values, onChange, title, type, newItem, children }) {
  const { a, t, focusTask } = useEditor()
  const entry = {
    page: 'page',
    topic: 'block',
    section: 'block',
    card: 'card',
    nav: 'card',
  }[type]
  const [expanded, expand] = useState(focusTask?.[entry] || null)
  return (
    <div className="group">
      <div className="between">
        <h3>{title}</h3>
        <button
          className="secondary"
          onClick={() => {
            const val = newItem()
            onChange([...values, val])
            expand(val.id)
          }}
        >
          <Icon name="Plus" size={18} />
          {a('Lisää', 'Add')}
        </button>
      </div>
      {values.map((row, i) => (
        <div className={'editor-row' + (expanded === row.id ? ' expanded' : '')} key={row.id}>
          <div className="row-head">
            <button
              className="row-title"
              aria-expanded={expanded === row.id}
              onClick={() => expand(expanded === row.id ? null : row.id)}
            >
              <Icon name={expanded === row.id ? 'ChevronUp' : 'ChevronDown'} size={18} />
              {row.color ? (
                <b style={{ background: row.color }} />
              ) : (
                <Icon name={row.icon || 'Files'} size={18} />
              )}
              <span>
                {t(row.title) || row.layout || a('Nimetön', 'Untitled')}
                {row.hidden && <small> · {a('Piilotettu', 'Hidden')}</small>}
              </span>
            </button>
            <ItemTools {...{ values, i, onChange, type }} select={expand} />
          </div>
          {expanded === row.id && (
            <div className="row-content">
              {children(row, (patch) => onChange(replace(values, i, { ...row, ...patch })))}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
function Exceptions({ row, update }) {
  const { a } = useEditor()
  const [date, select] = useState('')
  const entries = row.exceptions || {}
  return (
    <div className="group">
      <strong>{a('Poikkeuspäivät', 'Date overrides')}</strong>
      {Object.entries(entries)
        .sort()
        .map(([day, v]) => (
          <div key={day} className="exception">
            <GuideCopy
              label={day}
              value={v}
              onChange={(next) => update({ exceptions: { ...entries, [day]: next } })}
            />
            <Tool
              icon="Trash2"
              label={a('Poista poikkeus ', 'Remove override ') + day}
              onClick={() => {
                const copy = { ...entries }
                delete copy[day]
                update({ exceptions: copy })
              }}
            />
          </div>
        ))}
      <div className="paired">
        <Field type="date" label={a('Päivä', 'Date')} value={date} onChange={select} />
        <button
          className="secondary"
          disabled={!date || !!entries[date]}
          onClick={() => {
            update({ exceptions: { ...entries, [date]: empty() } })
            select('')
          }}
        >
          {a('Lisää poikkeus', 'Add override')}
        </button>
      </div>
    </div>
  )
}
function CardFields({ row, update, layout, nav, inherited, eventCard, activityCard }) {
  const { a } = useEditor(),
    times = row.times || []
  return (
    <>
      <GuideCopy label={a('Otsikko', 'Title')} value={row.title} onChange={(title) => update({ title })} />
      {!nav && (
        <GuideCopy label={a('Teksti', 'Text')} value={row.body} onChange={(body) => update({ body })} long />
      )}
      <div className="paired">
        <ChooseIcon value={row.icon} onChange={(icon) => update({ icon })} />
        {!nav && (
          <ImageField
            value={row.photo}
            onChange={(photo) => update({ photo })}
            automatic={layout === 'carousel'}
            inherited={inherited}
          />
        )}
      </div>
      {eventCard ? (
        <Field
          label={a('Tapahtumasivun URL', 'Event page URL')}
          type="url"
          value={row.target}
          onChange={(target) => update({ target: target.trim() })}
        />
      ) : (
        <Destination value={row.target} onChange={(target) => update({ target })} />
      )}
      {['carousel', 'features'].includes(layout) && row.target && (
        <GuideCopy
          label={a('Painikkeen teksti', 'Button label')}
          value={row.cta}
          onChange={(cta) => update({ cta })}
        />
      )}
      {['stay', 'today'].includes(layout) && (
        <Field
          label={a('Esitystapa', 'Display as')}
          value={row.format || 'row'}
          onChange={(format) => update({ format })}
          options={[
            ['row', a('Tietorivi', 'Information row')],
            ...(layout === 'stay' ? [['time', a('Kellonaika', 'Time highlight')]] : []),
            ['button', a('Painike', 'Button')],
          ]}
        />
      )}
      {['stay', 'today', 'carousel', 'features'].includes(layout) && (
        <div className="paired">
          <Field
            type="date"
            label={a('Näkyy alkaen', 'Show from')}
            value={row.from}
            max={row.until || undefined}
            onChange={(from) => update({ from })}
          />
          <Field
            type="date"
            label={a('Näkyy asti', 'Show through')}
            value={row.until}
            min={row.from || undefined}
            onChange={(until) => update({ until })}
          />
        </div>
      )}
      {!nav && row.target.startsWith('desk:') && (
        <label>
          <input
            className="contact-check"
            type="checkbox"
            checked={!!row.showContact}
            onChange={(e) => update({ showContact: e.target.checked })}
          />
          {a('Näytä yhteystieto kortilla', 'Show contact details on card')}
        </label>
      )}
      {eventCard && (
        <Field
          type="date"
          label={a('Tapahtuma alkaa (Tänään)', 'Event starts (Today)')}
          value={row.eventStart}
          max={row.until || undefined}
          onChange={(eventStart) => update({ eventStart })}
        />
      )}
      {((layout === 'today' && row.format !== 'button') || activityCard) && (
        <>
          <Field
            label={
              activityCard
                ? a('Tänään ja hakutulokset', 'Today and search results')
                : a('Aikataulu', 'Schedule')
            }
            value={times.length}
            options={[
              [0, activityCard ? a('Ei päiväohjelmassa', 'Exclude from Today') : a('Tiedote', 'Notice')],
              [1, a('Joka päivä', 'Every day')],
              [7, a('Viikonpäivittäin', 'By weekday')],
            ]}
            onChange={(n) =>
              update({
                times: Array.from({ length: Number(n) }, (_, i) => times[i] || times[0] || empty()),
              })
            }
          />
          {times.map((val, i) => (
            <GuideCopy
              key={i}
              label={
                times.length === 1
                  ? a('Aika', 'Time')
                  : a(
                      ['Ma', 'Ti', 'Ke', 'To', 'Pe', 'La', 'Su'][i],
                      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i],
                    )
              }
              value={val}
              onChange={(v) => update({ times: replace(times, i, v) })}
            />
          ))}
          {times.length > 0 && <Exceptions row={row} update={update} />}
        </>
      )}
    </>
  )
}
function Cards({ row, update, modal = false }) {
  const { a, doc, scope } = useEditor()
  const images =
    row.layout === 'carousel'
      ? storyPhotos(
          scope,
          doc,
          row,
          onDate(
            row.items.filter((i) => !i.hidden),
            guestDate(),
          ),
        )
      : null
  return (
    <Group
      title={modal ? a('Painikkeet', 'Buttons') : a('Kortit ja linkit', 'Cards and links')}
      values={row.items}
      onChange={(items) => update({ items })}
      newItem={button}
      type="card"
    >
      {(i, patch) => (
        <CardFields
          row={i}
          update={patch}
          layout={row.layout}
          inherited={!i.photo && images?.get(i.id)}
          eventCard={!modal && row.id === 'events'}
          activityCard={!modal && row.id === 'activities'}
        />
      )}
    </Group>
  )
}
function Sections({ row, update }) {
  const { a } = useEditor()
  return (
    <Group
      title={a('Osiot', 'Sections')}
      type={row.id === 'home' ? 'topic' : 'section'}
      values={row.sections}
      newItem={section}
      onChange={(sections) => update({ sections })}
    >
      {(s, patch) => (
        <>
          <Field
            label={a('Asettelu', 'Layout')}
            value={s.layout}
            onChange={(layout) => patch({ layout })}
            options={[
              ['rows', a('Teksti ja rivit', 'Text and rows')],
              ['stay', a('Majoitusinfo', 'Stay information')],
              ['carousel', a('Selattavat kortit', 'Swipe cards')],
              ['features', a('Nostokortit', 'Feature cards')],
              ['quick', a('Pikavalinnat', 'Quick actions')],
              ['photos', a('Kuvakortit', 'Photo grid')],
              ['directory', a('Haku ja kortit', 'Search and cards')],
              ['today', a('Tänään', 'Today')],
              ['schedule', a('Etusivun aikataulu', 'Home schedule')],
              ...(!pilot ? [['map', a('Kampuskartta', 'Campus map')]] : []),
            ]}
          />
          {s.layout === 'stay' && (
            <ImageField
              label={a('Taustakuva', 'Background photo')}
              value={s.photo}
              onChange={(photo) => patch({ photo })}
            />
          )}
          {s.layout !== 'map' && (
            <>
              <GuideCopy
                label={a('Osion otsikko', 'Section heading')}
                value={s.title}
                onChange={(title) => patch({ title })}
              />
              <GuideCopy
                label={a('Kuvaus', 'Description')}
                value={s.body}
                onChange={(body) => patch({ body })}
                long
              />
              {s.layout !== 'schedule' && <Cards row={s} update={patch} />}
            </>
          )}
        </>
      )}
    </Group>
  )
}
export function Pages() {
  const { doc, change, a, scope } = useEditor()
  return (
    <Group
      title={a('Sivut', 'Pages')}
      type="page"
      values={doc.pages}
      newItem={page}
      onChange={(pages) => change({ pages })}
    >
      {(row, update) => (
        <>
          <a
            className="live-link"
            href={'/' + scope + (row.id === 'home' ? '' : '/' + row.id)}
            target="_blank"
            rel="noreferrer"
          >
            <Icon name="ExternalLink" size={16} />/{scope}/{row.id}
          </a>
          <GuideCopy
            label={a('Sivun otsikko', 'Page title')}
            value={row.title}
            onChange={(title) => update({ title })}
          />
          <GuideCopy
            label={a('Johdanto', 'Intro')}
            value={row.body}
            onChange={(body) => update({ body })}
            long
          />
          <ImageField value={row.photo} onChange={(photo) => update({ photo })} />
          <Sections row={row} update={update} />
        </>
      )}
    </Group>
  )
}
export function Navigation() {
  const { doc, change, a } = useEditor()
  return (
    <>
      <GuideCopy
        label={a('Kampuksen nimi', 'Campus name')}
        value={doc.name}
        onChange={(name) => change({ name })}
      />
      <GuideCopy label={a('Kaupunki', 'City')} value={doc.city} onChange={(city) => change({ city })} />
      <ImageField
        label={a('Kampuksen kansikuva', 'Campus cover photo')}
        value={doc.hero}
        onChange={(hero) => change({ hero })}
      />
      <div className="paired">
        <Field
          label={a('Vastaanoton puhelin', 'Reception phone')}
          type="tel"
          value={doc.phone}
          onChange={(phone) => change({ phone })}
        />
        <Field
          label={a('Vastaanoton sähköposti', 'Reception email')}
          type="email"
          value={doc.email}
          onChange={(email) => change({ email })}
        />
      </div>
      <Group
        title={a('Alavalikko', 'Bottom navigation')}
        type="nav"
        values={doc.menu}
        newItem={button}
        onChange={(menu) => change({ menu })}
      >
        {(row, update) => <CardFields row={row} update={update} nav />}
      </Group>
    </>
  )
}
export function Categories() {
  const { doc, change, a } = useEditor()
  return (
    <Group
      title={a('Karttamerkit', 'Map legend')}
      type="category"
      values={doc.categories}
      newItem={() => ({ ...item(), color: '#24457f' })}
      onChange={(categories) => change({ categories })}
    >
      {(row, update) => (
        <>
          <GuideCopy
            label={a('Selite', 'Legend label')}
            value={row.title}
            onChange={(title) => update({ title })}
          />
          <div className="paired">
            <ChooseIcon value={row.icon} onChange={(icon) => update({ icon })} />
            <Field
              label={a('Väri', 'Color')}
              type="color"
              value={row.color}
              onChange={(color) => update({ color })}
            />
          </div>
        </>
      )}
    </Group>
  )
}
function Upload({ label, done }) {
  const { a, report, directUploads } = useEditor()
  const [busy, setBusy] = useState(false)
  const ref = useRef()
  return (
    <>
      <button className="secondary" disabled={busy} onClick={() => ref.current.click()}>
        <Icon name="Upload" size={17} />
        {busy ? '…' : label}
      </button>
      <input
        ref={ref}
        aria-label={label}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif"
        hidden
        onChange={async (e) => {
          const file = e.target.files[0]
          e.target.value = ''
          if (!file) return
          setBusy(true)
          try {
            if (file.size > 16777216) throw Error('image')
            const { src } = directUploads
              ? await (await import('./directUpload.js')).uploadImage(file, request)
              : await request('upload', file)
            done(src, file.name)
          } catch {
            report(
              a(
                'Lataus epäonnistui. Käytä PNG-, JPG-, AVIF- tai WebP-kuvaa (enintään 16 Mt).',
                'Upload failed. Use PNG, JPEG, AVIF or WebP up to 16 MB.',
              ),
            )
          } finally {
            setBusy(false)
          }
        }}
      />
    </>
  )
}
export function Points() {
  const { doc, change, a, t, scope, focusTask } = useEditor()
  const [selected, select] = useState(focusTask?.place || doc.places[0]?.id),
    [adding, add] = useState(false)
  const i = doc.places.findIndex((p) => p.id === selected),
    p = doc.places[i]
  const save = (places) => change({ places })
  function update(patch) {
    save(replace(doc.places, i, { ...p, ...patch }))
  }
  function map(patch) {
    change({ map: { ...doc.map, ...patch } })
  }
  const words = {
    map: a('Kartta', 'Map'),
    reset: a('Sovita', 'Fit'),
    zoomIn: a('Lähennä', 'Zoom in'),
    zoomOut: a('Loitonna', 'Zoom out'),
    unavailable: a('Lataa karttakuva', 'Upload map image'),
  }
  return (
    <>
      <details className="map-options">
        <summary>{a('Karttakuva ja PDF', 'Map artwork and PDF')}</summary>
        <Field label="PDF URL" value={doc.map.pdf} onChange={(pdf) => map({ pdf })} />
        <Upload label={a('Vaihda karttakuva', 'Replace map artwork')} done={(src) => map({ src })} />
        <p>
          {a(
            'Tarkista jokaisen pisteen sijainti uudella kartalla ennen julkaisua.',
            'Check all pins against the replacement artwork before publishing.',
          )}
        </p>
      </details>
      <div className="map-editor">
        <div className="editor-stage">
          <div className="between">
            <h3>{a('Karttakohteet', 'Map points')}</h3>
            <button className="secondary" onClick={() => add(!adding)}>
              <Icon name={adding ? 'X' : 'Plus'} />
              {adding ? a('Peruuta', 'Cancel') : a('Lisää piste', 'Add point')}
            </button>
          </div>
          <p>
            {adding
              ? a('Valitse paikka kartalta.', 'Click the new location on the map.')
              : a('Valitse piste tai vedä se uuteen paikkaan.', 'Select a pin or drag it to move it.')}
          </p>
          <MapBoard
            src={doc.map.src}
            points={doc.places}
            categories={doc.categories}
            selected={selected}
            t={t}
            u={(k) => words[k]}
            adding={adding}
            onPick={select}
            onMove={(m) => {
              select(m.id)
              save(doc.places.map((row) => (row.id === m.id ? { ...row, ...m } : row)))
            }}
            onAdd={(pos) => {
              const val = {
                ...item(),
                ...pos,
                hidden: true,
                icon: '',
                number: '',
                category: doc.categories[0]?.id || '',
                photo: '',
                body: empty(),
                hours: empty(),
                access: empty(),
                directions: empty(),
                items: [],
              }
              save([...doc.places, val])
              add(false)
              select(val.id)
            }}
          />
        </div>
        <div className="edit-point">
          <Field
            label={a('Valittu kohde', 'Selected place')}
            value={selected || ''}
            options={doc.places.map((i) => [
              i.id,
              (i.number ? i.number + ' · ' : '') + (t(i.title) || i.id) + (i.hidden ? ' *' : ''),
            ])}
            onChange={select}
          />
          {p && (
            <>
              <ItemTools values={doc.places} type="place" i={i} select={select} onChange={save} />
              {p.hidden && (
                <p className="warn">
                  {a(
                    'Piilotettu. Näytä kohde silmäpainikkeella vahvistamisen jälkeen.',
                    'Hidden. Use the eye button to show after verifying.',
                  )}
                </p>
              )}
              <a className="live-link" href={'/' + scope + '/map/' + p.id} target="_blank" rel="noreferrer">
                <Icon name="ExternalLink" size={16} />/{scope}/map/{p.id}
              </a>
              <GuideCopy
                label={a('Nimi', 'Place name')}
                value={p.title}
                onChange={(title) => update({ title })}
              />
              <div className="paired">
                <Field
                  label={a('Numero', 'Number')}
                  value={p.number}
                  onChange={(number) => update({ number })}
                />
                <Field
                  label={a('Ryhmä', 'Category')}
                  value={p.category}
                  onChange={(category) => update({ category })}
                  options={doc.categories.map((c) => [c.id, t(c.title)])}
                />
              </div>
              <ChooseIcon value={p.icon} onChange={(icon) => update({ icon })} />
              <ImageField
                label={a('Kohteen kuva', 'Place photo')}
                value={p.photo}
                onChange={(photo) => update({ photo })}
              />
              {Object.entries({
                body: a('Kuvaus', 'Description'),
                hours: a('Aukioloajat', 'Opening hours'),
                access: a('Esteettömyys', 'Accessibility'),
                directions: a('Reittiohjeet', 'Directions'),
              }).map(([k, label]) => (
                <GuideCopy long key={k} label={label} value={p[k]} onChange={(v) => update({ [k]: v })} />
              ))}
              <Field
                label={a('Varmistettu GPS-sijainti (lat, lon)', 'Verified GPS (lat, lon)')}
                value={p.gps}
                onChange={(gps) => update({ gps })}
              />
              <Cards row={p} update={update} modal />
            </>
          )}
        </div>
      </div>
    </>
  )
}
export function Media() {
  const { doc, a, t, change } = useEditor()
  const [selected, select] = useState(doc.media[0]?.id)
  const i = doc.media.findIndex((m) => m.id === selected),
    image = doc.media[i]
  const save = (media) => change({ media })
  const patch = (record) => save(replace(doc.media, i, { ...image, ...record }))
  return (
    <>
      <div className="between">
        <h3>{a('Kuvakirjasto', 'Image library')}</h3>
        <Upload
          label={a('Lataa kuva', 'Upload image')}
          done={(src, name) => {
            const entry = {
              id: key(),
              src,
              title: empty(name, ''),
              x: 0.5,
              y: 0.5,
              zoom: 1,
              caption: empty(),
              source: '',
              credit: '',
            }
            save([entry, ...doc.media])
            select(entry.id)
          }}
        />
      </div>
      <div className="gallery">
        {doc.media.map((m) => (
          <button key={m.id} onClick={() => select(m.id)} aria-pressed={m.id === selected} title={t(m.title)}>
            <Photo image={m} alt={t(m.title) || m.id} />
          </button>
        ))}
      </div>
      {image && (
        <>
          <div className="between">
            <Upload
              label={a('Korvaa kuva', 'Replace photo')}
              done={(src) => patch({ src, source: '', credit: '', zoom: 1, x: 0.5, y: 0.5 })}
            />
            <ItemTools type="media" values={doc.media} i={i} select={select} onChange={save} />
          </div>
          <div className="photo-edit">
            <Photo image={image} alt={t(image.title)} />
            <div>
              {['x', 'y', 'zoom'].map((k) => (
                <Field
                  key={k}
                  label={
                    k === 'zoom' ? a('Rajaus', 'Crop') : a('Keskipiste ', 'Focal point ') + k.toUpperCase()
                  }
                  value={image[k]}
                  type="range"
                  min={k === 'zoom' ? 1 : 0}
                  max={k === 'zoom' ? 4 : 1}
                  step=".01"
                  onChange={(v) => patch({ [k]: Number(v) })}
                />
              ))}
            </div>
          </div>
          <GuideCopy
            label={a('Vaihtoehtoinen teksti', 'Alt text')}
            value={image.title}
            onChange={(title) => patch({ title })}
          />
          <GuideCopy
            label={a('Kuvateksti', 'Caption')}
            value={image.caption}
            onChange={(caption) => patch({ caption })}
          />
          <Field label={a('Lähde', 'Source')} value={image.source} onChange={(source) => patch({ source })} />
          <Field
            label={a('Kuvaaja', 'Credit')}
            value={image.credit}
            onChange={(credit) => patch({ credit })}
          />
        </>
      )}
    </>
  )
}
export function Codes() {
  const { scope, a, t } = useEditor()
  const [origin, base] = useState(location.origin)
  const [path, choose] = useState(''),
    [code, make] = useState(''),
    [live, setLive] = useState(null)
  useEffect(() => {
    request('guide').then((data) => setLive(data[scope]))
  }, [scope])
  const prefix = '/' + scope
  const url = origin.replace(/\/$/, '') + prefix + path
  let valid = false,
    local = false
  try {
    const originUrl = new URL(origin)
    valid =
      ['https:', 'http:'].includes(originUrl.protocol) &&
      !originUrl.username &&
      !originUrl.password &&
      originUrl.pathname === '/' &&
      !originUrl.search &&
      !originUrl.hash
    local = ['localhost', '127.0.0.1', '[::1]'].includes(originUrl.hostname)
  } catch {}
  useEffect(() => {
    let current = true
    make('')
    if (valid)
      QRCode.toDataURL(url, {
        width: 800,
        margin: 4,
        errorCorrectionLevel: 'M',
        color: { dark: '#1f2c56', light: '#ffffff' },
      })
        .then((src) => {
          if (current) make(src)
        })
        .catch(() => {})
    return () => {
      current = false
    }
  }, [url, valid])
  if (!live) return <p>…</p>
  const options = [
    ...live.pages.map((p) => [p.id === 'home' ? '' : '/' + p.id, t(p.title)]),
    ...(!pilot ? live.places.map((p) => ['/map/' + p.id, t(p.title)]) : []),
  ]
  return (
    <>
      <h2>{a('QR-koodit', 'QR codes')}</h2>
      <p>
        {pilot
          ? a(
              'Valitse julkaistu sivu. Tarkista julkinen osoite ennen tulostusta.',
              'Choose a published page. Check the public address before printing.',
            )
          : a(
              'Valitse julkaistu sivu tai karttakohde. Tarkista julkinen osoite ennen tulostusta.',
              'Choose a published page or map point. Check the public address before printing.',
            )}
      </p>
      <Field label={a('Julkinen osoite', 'Public origin')} type="url" value={origin} onChange={base} />
      <Field label={a('Kohde', 'Destination')} options={options} value={path} onChange={choose} />
      {!valid && <p role="alert">{a('Anna osoite ilman polkua.', 'Enter an address without a path.')}</p>}
      {local && (
        <p className="warn">
          {a(
            'Paikallinen osoite toimii vain tällä tietokoneella.',
            'This local address works only on this computer.',
          )}
        </p>
      )}
      {code && (
        <div className="qr">
          <img src={code} alt={'QR · ' + url} width="260" height="260" />
          <strong>{url}</strong>
          <a className="primary" href={code} download={scope + path.replaceAll('/', '-') + '.png'}>
            {a('Lataa QR-koodi', 'Download QR code')}
          </a>
        </div>
      )}
    </>
  )
}
export function Shared() {
  const { doc, change, a, t, lang, campus } = useEditor()
  const showStyleBar = doc.showStyleBar !== false
  return (
    <>
      <button
        className="style-bar-setting"
        type="button"
        role="switch"
        aria-checked={showStyleBar}
        aria-labelledby="style-bar-label"
        aria-describedby="style-bar-help"
        onClick={() => change({ showStyleBar: !showStyleBar })}
      >
        <span>
          <strong id="style-bar-label">{a('Näytä ulkoasupalkki', 'Show style bar')}</strong>
          <span id="style-bar-help">
            {campus
              ? a(
                  'Vieraat voivat valita Glass- tai Classic-ulkoasun etusivulla.',
                  'Guests can choose Glass or Classic on the home page.',
                )
              : a(
                  'Vieraat voivat valita Glass- tai Classic-ulkoasun kampusvalinnassa ja molempien kampusten etusivuilla.',
                  'Guests can choose Glass or Classic on the campus picker and both home pages.',
                )}
          </span>
        </span>
        <span className="switch-track" aria-hidden="true" />
      </button>
      <div className="logo-edit">
        <img src={isStandardLogo(doc.logo) ? standardLogo(lang) : doc.logo} width="160" alt={t(doc.brand)} />
        <Upload label={a('Vaihda logo', 'Replace logo')} done={(logo) => change({ logo })} />
      </div>
      <GuideCopy
        label={a('Logon vaihtoehtoinen teksti', 'Logo alt text')}
        value={doc.brand}
        onChange={(brand) => change({ brand })}
      />
      {Object.entries(doc.ui).map(([k, v]) => (
        <GuideCopy key={k} label={k} value={v} onChange={(val) => change({ ui: { ...doc.ui, [k]: val } })} />
      ))}
    </>
  )
}
