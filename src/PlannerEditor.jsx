import React, { useEffect, useState } from 'react'
import { Icon, request, Photo } from './common'
import { Field } from './Editors'
import { minutes } from '../activityPlan.js'

const empty = { fi: '', en: '', sv: '' }
const blank = { enabled: false, activities: [] }
export function invalidPlanner(plan) {
  return (
    plan &&
    ((plan.enabled && !plan.activities.length) ||
      plan.activities.some(
        (a) =>
          !(
            (a.title.fi.trim() || a.title.en.trim()) &&
            a.duration > 0 &&
            a.time &&
            minutes(a.time) + Number(a.duration) <= 1440
          ),
      ))
  )
}

export default function PlannerEditor({ a, scope, value = blank, onChange }) {
  const { enabled, activities } = value
  const [campus, setCampus] = useState()
  const [editing, select] = useState('')
  const [preset, pick] = useState('')
  const t = (obj) => a(obj?.fi, obj?.en) || obj?.fi || obj?.en || ''
  useEffect(() => {
    if (!enabled) return
    let current = true
    const guide =
      import.meta.env.MODE === 'phone' ? fetch('/guide.json').then((r) => r.json()) : request('guide')
    guide
      .then((data) => {
        if (current) setCampus(data[scope])
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [scope, enabled])
  const suggestions =
    campus?.pages.find((p) => p.id === 'home')?.sections.find((s) => s.id === 'activities')?.items || []
  const setActivities = (next) => onChange({ ...value, activities: next })
  function add() {
    const source = suggestions.find((s) => s.id === preset)
    const item = {
      id: crypto.randomUUID(),
      title: { ...empty, ...source?.title },
      detail: empty,
      date: '',
      time: '10:00',
      duration: 60,
      flexible: !!source,
      photo: source?.photo || '',
      url: source?.target?.startsWith('https://') ? source.target : '',
    }
    setActivities([...activities, item])
    select(item.id)
    pick('')
  }
  return (
    <section className="planner-editor">
      <label className="planner-toggle">
        <input
          type="checkbox"
          role="switch"
          checked={enabled}
          onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
        />
        {a('Aktiviteettivalitsin', 'Activity selector')}
      </label>
      <p>
        {a(
          'Osallistujat voivat suunnitella vierailunsa itse. Valinnat eivät ole varauksia.',
          'Participants can plan their stay. Selections do not reserve places.',
        )}
      </p>
      {enabled && (
        <>
          <p>
            {a(
              'Käytä Suomen aikaa. Jätä päivä tyhjäksi, jos aktiviteetti toistuu päivittäin.',
              'Use Helsinki time. Leave the date blank for a daily activity.',
            )}
          </p>
          {activities.map((item) => {
            const update = (patch) =>
              setActivities(activities.map((row) => (row === item ? { ...row, ...patch } : row)))
            const image = campus?.media.find((m) => m.id === item.photo)
            const open = editing === item.id
            const title = t(item.title) || a('Uusi aktiviteetti', 'New activity')
            return (
              <div key={item.id} className="activity-editor">
                <button type="button" aria-expanded={open} onClick={() => select(open ? '' : item.id)}>
                  {image ? <Photo image={image} alt="" /> : <Icon name="CalendarDays" />}
                  <span>
                    {title}
                    <small>
                      {item.date || a('Päivittäin', 'Daily')} · {item.time} · {item.duration} min
                    </small>
                  </span>
                  <Icon name={open ? 'ChevronUp' : 'ChevronDown'} />
                </button>
                {open && (
                  <div>
                    <p>
                      {a(
                        'Anna nimi ainakin suomeksi tai englanniksi.',
                        'Enter a name in Finnish or English.',
                      )}
                    </p>
                    <div className="survey-fields">
                      {['fi', 'en', 'sv'].map((lang) => (
                        <Field
                          key={lang}
                          value={item.title[lang]}
                          maxLength={100}
                          label={a('Aktiviteetti', 'Activity') + ' ' + lang.toUpperCase()}
                          onChange={(v) => update({ title: { ...item.title, [lang]: v } })}
                        />
                      ))}
                    </div>
                    <div className="survey-fields">
                      <Field
                        type="date"
                        label={a('Päivä (valinnainen)', 'Date (optional)')}
                        value={item.date}
                        onChange={(date) => update({ date })}
                      />
                      <Field
                        type="time"
                        required
                        label={a('Aloitusaika', 'Start time')}
                        value={item.time}
                        onChange={(time) => update({ time })}
                      />
                      <Field
                        type="number"
                        min={1}
                        max={1440}
                        required
                        label={a('Kesto (min)', 'Duration (min)')}
                        value={item.duration}
                        onChange={(duration) => update({ duration: duration === '' ? '' : Number(duration) })}
                      />
                    </div>
                    <label>
                      <input
                        type="checkbox"
                        className="contact-check"
                        checked={item.flexible}
                        onChange={(e) => update({ flexible: e.target.checked })}
                      />
                      {a('Osallistuja voi muuttaa aloitusaikaa', 'Let participants change the start time')}
                    </label>
                    <div className="survey-fields">
                      {['fi', 'en', 'sv'].map((lang) => (
                        <Field
                          key={lang}
                          value={item.detail[lang]}
                          maxLength={1000}
                          label={a('Paikka ja ohjeet', 'Location and details') + ' ' + lang.toUpperCase()}
                          onChange={(v) => update({ detail: { ...item.detail, [lang]: v } })}
                        />
                      ))}
                    </div>
                    <Field
                      label={a('Kuva', 'Photo')}
                      value={item.photo}
                      options={[
                        ['', a('Ei kuvaa', 'No photo')],
                        ...(campus?.media || []).map((m) => [m.id, t(m.title) || m.id]),
                      ]}
                      onChange={(photo) => update({ photo })}
                    />
                    <Field
                      type="url"
                      pattern="https://.+"
                      label={a('Lisätiedot (linkki)', 'Details link')}
                      value={item.url}
                      placeholder="https://"
                      onChange={(url) => update({ url })}
                    />
                    <div className="between">
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            !t(item.title) ||
                            confirm(
                              a(
                                'Poistetaanko aktiviteetti myös osallistujien suunnitelmista?',
                                'Remove this activity from participants’ plans too?',
                              ),
                            )
                          ) {
                            setActivities(activities.filter((row) => row !== item))
                            select('')
                          }
                        }}
                      >
                        <Icon name="Trash2" size={17} />
                        {a('Poista', 'Remove')}
                      </button>
                      <button className="secondary" type="button" onClick={() => select('')}>
                        {a('Sulje', 'Collapse')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
          <div className="planner-add">
            <Field
              label={a('Lisää ohjelmaan', 'Add to programme')}
              value={preset}
              onChange={pick}
              options={[
                ['', a('Oma aktiviteetti', 'Custom activity')],
                ...suggestions.map((i) => [i.id, t(i.title)]),
              ]}
            />
            <button type="button" className="secondary" disabled={activities.length >= 100} onClick={add}>
              <Icon name="Plus" size={17} />
              {a('Lisää aktiviteetti', 'Add activity')}
            </button>
          </div>
        </>
      )}
      {invalidPlanner(value) && (
        <p role="status">
          {activities.length
            ? a(
                'Tarkista aktiviteettien nimet ja ajat. Ohjelman on päätyttävä viimeistään keskiyöllä.',
                'Check activity names and times. Activities must end by midnight.',
              )
            : a('Lisää vähintään yksi aktiviteetti.', 'Add at least one activity.')}
        </p>
      )}
    </section>
  )
}
