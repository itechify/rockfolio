import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, CloudSun, Footprints, Info, Sunset, X } from 'lucide-react'
import { channel, sandstone, type Climb } from './catalog'
import { amount, sky, soaked, type useForecast } from './forecast'
import { distanceLabel } from './geo'
import { celsius, metric } from './here'
import { Photo } from './Photo'
import { DepartureButton } from './DepartureButton'
import { nextDate, outingKey, saveDate, useOutingDate, dateLabel } from './outingDate'
import {
  clock,
  displayTime,
  quickPlan,
  returnTimes,
  type QuickPlan,
  climbMinutes,
  fitWalk,
  localDay,
  shortWalks,
  validTime,
  windowFor,
} from './sessionWindow'
import { land } from './season'
import { directions } from './share'
import { trailFinder } from './trails'
import { Grade, GradeCredit } from './ui'
import { useTrails } from './useTrails'
import './quickSession.css'

export type QuickOptions = {
  items: Climb[]
  start?: (items: Climb[], plan: QuickPlan) => boolean
  weather: ReturnType<typeof useForecast>
}
const key = 'rockfolio:quick-session'
function times() {
  try {
    const [arrive, back] = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (validTime(arrive) && validTime(back)) return [arrive, back]
  } catch {
    // Time controls also work in private browsing.
  }
  return ['17:30', '19:30']
}
function duration(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours && hours + ' h', (rest || !hours) && rest + ' min'].filter(Boolean).join(' ')
}
function readDraft(key: string, items: Climb[]): QuickPlan | undefined {
  try {
    const plan: QuickPlan = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (
      plan &&
      validTime(plan.arrive) &&
      validTime(plan.back) &&
      Array.isArray(plan.ids) &&
      plan.ids.length &&
      plan.ids.every((id) => items.some((c) => c.id === id)) &&
      Array.isArray(plan.lot.at) &&
      plan.lot.at.every(Number.isFinite) &&
      typeof plan.lot.name === 'string' &&
      Number.isFinite(plan.approach.meters) &&
      Number.isFinite(plan.budget) &&
      Number.isFinite(Date.parse(plan.date))
    )
      return plan
  } catch {
    // Ignore malformed or inaccessible drafts.
  }
}

function Climbs({ list }: { list: Climb[] }) {
  return (
    <>
      {list.map((c) => (
        <div className="quick-climb" key={c.id}>
          <Photo src={c.small} style={{ objectPosition: c.crop }} />
          <strong>{c.name || c.crag || 'Unnamed climb'}</strong>
          {c.grade && (
            <span>
              <Grade grade={c.grade} from={c.gradeFrom} />
              <GradeCredit from={c.gradeFrom} />
            </span>
          )}
          <span>{climbMinutes(c)} min</span>
        </div>
      ))}
    </>
  )
}

function Conditions({
  area,
  weather,
  day,
}: {
  area: string
  weather: QuickOptions['weather']
  day: NonNullable<ReturnType<typeof localDay>>
}) {
  const { forecast } = day
  const access = land[area]
  const fell = weather.fell[area]
  return (
    <div className="quick-conditions">
      <p>
        <CloudSun size={18} />
        <span>
          {forecast ? (
            <>
              <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" title="Open-Meteo">
                Daily forecast
              </a>
              {' · '}
              {sky(forecast.code)} · {forecast.low}–{forecast.high}°{celsius ? 'C' : 'F'} ·{' '}
              {forecast.rain == null
                ? 'Rain chance unknown'
                : forecast.rain + '% chance of rain or snow'}
              {weather.since > 0 && <> · Saved {new Date(weather.since).toLocaleDateString()}</>}.
            </>
          ) : weather.pending ? (
            'Checking daily forecast…'
          ) : (
            'Daily forecast unavailable. Check conditions before leaving.'
          )}
          {fell == null
            ? ' Recent rain unknown.'
            : soaked(fell) && (
                <b>
                  {' '}
                  {weather.partial?.has(area)
                    ? 'Rain or snow recorded in the last 3 days. Some readings missing.'
                    : amount(fell) + ' of rain or snow in the last 3 days.'}
                </b>
              )}
          {sandstone(area) && (
            <>
              {' '}
              <b>Wet sandstone breaks.</b> Wait at least 72 hours after rain, longer in cold or shade.
            </>
          )}
        </span>
      </p>
      <p>
        <Info size={18} />
        <span>
          {access?.page ? (
            <a href={access.page} target="_blank" rel="noreferrer">
              Check access
            </a>
          ) : (
            <b>Check access</b>
          )}
          {' · '}
          {access?.need ?? 'Confirm parking and closures before leaving.'}
        </span>
      </p>
    </div>
  )
}

export function QuickSession({
  area,
  items,
  weather,
  start,
  close,
}: QuickOptions & { area: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const draftKey = key + ':' + channel.key + ':' + area
  const [draft, setDraft] = useState(() => readDraft(draftKey, items))
  const [temporary, setTemporary] = useState(false)
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    const update = () => tick(Date.now())
    const timer = window.setInterval(update, 60000)
    window.addEventListener('focus', update)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', update)
    }
  }, [])
  const list = draft?.ids.map((id) => items.find((c) => c.id === id)!) ?? items
  const { date, first, selected } = useOutingDate(area, list, undefined, draft?.date)
  const [chosen, choose] = useState<string>()
  const [[arrive, back], setTimes] = useState(() => (draft ? [draft.arrive, draft.back] : times()))
  const trails = useTrails([area])
  const walks = useMemo(() => shortWalks(items, trailFinder(trails)), [items, trails])
  const expired = draft && selected && selected < first
  const planned = draft ? (expired ? selected : date) : (chosen ?? date)
  const day = localDay(area, now, weather.forecasts?.[area], planned)
  const slot = day && windowFor(day, arrive, back)
  const walk = slot && fitWalk(walks, slot.available)
  const fits = (available: number) =>
    draft && available >= draft.inbound + draft.between + draft.outbound + draft.budget
  function edit(date: string) {
    choose(date)
    setDraft(undefined)
    ref.current?.scrollTo(0, 0)
  }
  function save(plan: QuickPlan, climbs: Climb[]) {
    saveDate(outingKey(area, climbs), plan.date)
    try {
      localStorage.setItem(draftKey, JSON.stringify(plan))
    } catch {
      setTemporary(true)
    }
    setDraft(plan)
    ref.current?.focus()
    ref.current?.scrollTo(0, 0)
  }
  function begin() {
    const current = localDay(area, Date.now(), undefined, planned)
    const remaining = current && windowFor(current, arrive, back)
    tick(Date.now())
    if (
      !start ||
      !draft ||
      !current ||
      current.today !== planned ||
      !remaining ||
      !fits(remaining.available)
    )
      return
    if (
      !start(list, { ...draft, date: planned, end: remaining.end, turn: remaining.end - draft.outbound })
    )
      return
    try {
      localStorage.removeItem(draftKey)
    } catch {
      /* Private browsing. */
    }
    close()
  }
  function change(arrive: string, back: string) {
    setTimes([arrive, back])
    if (validTime(arrive) && validTime(back)) {
      try {
        localStorage.setItem(key, JSON.stringify([arrive, back]))
      } catch {
        /* Keep in memory. */
      }
    }
  }
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const approach = walk?.approach
  const gain =
    approach && approach.up > 0
      ? ', ' + Math.round(approach.up * (metric ? 1 : 3.28084)) + (metric ? ' m' : ' ft') + ' up'
      : ''
  const pace = metric ? '4 km/h plus 10 min per 100 m up' : '2.5 mph plus 10 min per 330 ft up'

  return createPortal(
    <dialog className="quick" aria-labelledby="quick-title" ref={ref} onCancel={close}>
      <div className="quick-top">
        <h2 id="quick-title">Quick session</h2>
        <button className="tertiary" aria-label="Close quick session" onClick={close}>
          <X size={21} />
        </button>
      </div>
      {!day ? (
        <p>Daylight times unavailable here.</p>
      ) : draft && slot ? (
        <>
          <p className="quick-place">
            {area} · {day.label} · Area time
          </p>
          <div className="quick-list">
            <h3>
              {temporary ? 'Planned in this tab' : 'Saved plan'} · {displayTime(arrive)}–
              {displayTime(back)}
            </h3>
            <p>{returnTimes({ ...draft, end: slot.end, turn: slot.end - draft.outbound })}</p>
            <p className="quick-walk">
              <Footprints size={18} />
              <span>
                <a href={directions(draft.lot.at)} target="_blank" rel="noreferrer">
                  {draft.lot.name || 'Mapped parking'}
                </a>
                {' · '}
                {distanceLabel(draft.approach.meters, metric)} · {draft.inbound} min in ·{' '}
                {draft.outbound} min back
              </span>
            </p>
            <Climbs list={list} />
          </div>
          {expired || !fits(slot.available) ? (
            <div role="status">
              <p>
                {expired || slot.passed
                  ? 'This window has passed.'
                  : 'There’s no longer time for this walk.'}
              </p>
              <button className="secondary" onClick={() => edit(nextDate(day.today))}>
                Plan for {dateLabel(nextDate(day.today))}
              </button>
            </div>
          ) : (
            <>
              <DepartureButton items={list} quick={draft} />
              {planned !== day.today ? (
                <p>Start on {day.label} at the crag.</p>
              ) : start ? (
                <button className="primary" onClick={begin}>
                  Start now
                </button>
              ) : (
                <p>Finish your current session to start another.</p>
              )}
            </>
          )}
          <button className="tertiary" onClick={() => edit(date)}>
            Edit plan
          </button>
        </>
      ) : (
        <>
          <p className="quick-place">
            {area} ·{' '}
            <select aria-label="Plan date" value={planned} onChange={(e) => choose(e.target.value)}>
              {Array.from({ length: 8 }, (_, i) => nextDate(first, i)).map((d) => (
                <option key={d} value={d}>
                  {dateLabel(d)}
                </option>
              ))}
            </select>{' '}
            · Area time
          </p>
          <div className="quick-inputs">
            <label>
              Arrive at parking
              <input type="time" value={arrive} onChange={(e) => change(e.target.value, back)} />
            </label>
            <label>
              Back at car{slot?.nextDay && ' (+1 day)'}
              <input type="time" value={back} onChange={(e) => change(arrive, e.target.value)} />
            </label>
          </div>
          <p className="quick-sun">
            <Sunset size={18} /> Sunset {clock(day.sunset)} · Civil dusk {clock(day.dusk)}
          </p>
          <div className="quick-budget" role="status">
            {!slot ? (
              'Enter both times to plan.'
            ) : slot.passed ? (
              <>
                <h3>This window has passed.</h3>
                <button className="secondary" onClick={() => choose(nextDate(day.today))}>
                  Plan for {dateLabel(nextDate(day.today))}
                </button>
              </>
            ) : !walk ? (
              <>
                <h3>{duration(slot.available)} before travel</h3>
                {area === 'Tramway'
                  ? 'The tram ride and wait are unknown. Check the last tram before planning your return.'
                  : 'No mapped walk from parking to these climbs. Approach and return times are unknown.'}
              </>
            ) : (
              <>
                <h3>{walk.rock ? '~' + duration(walk.rock) + ' on rock' : 'No time on rock'}</h3>
                {walk.fits ? (
                  <>
                    Head back by <b>{clock(slot.end - walk.outbound)}</b> · {slot.limit}{' '}
                    {clock(slot.end)}
                  </>
                ) : (
                  slot.reason ||
                  'Too short for a ' +
                    walk.budget +
                    ' min climb and the walk back. Try an earlier arrival.'
                )}
                {slot.early && <> · Walk starts at sunrise</>}
                {walk.rock > 0 && (
                  <div className="quick-bar" aria-hidden="true">
                    <i style={{ flex: walk.inbound }} />
                    {walk.list.map((c, i) => (
                      <Fragment key={c.id}>
                        {!!walk.moves[i - 1] && <i style={{ flex: walk.moves[i - 1] }} />}
                        <i
                          className="quick-rock"
                          style={{ flex: (walk.rock * climbMinutes(c)) / walk.budget }}
                        />
                      </Fragment>
                    ))}
                    <i style={{ flex: walk.outbound }} />
                  </div>
                )}
                <div className="quick-legs">
                  <span>{walk.inbound} min in</span>
                  {walk.between > 0 && <span>{walk.between} min between</span>}
                  <span>{walk.outbound} min back</span>
                </div>
              </>
            )}
          </div>
          {walk && !slot.passed && approach && (
            <p className="quick-walk">
              <Footprints size={18} />
              <span>
                <a href={directions(walk.lot.at)} target="_blank" rel="noreferrer">
                  {walk.lot.name || 'Mapped parking'}
                </a>
                {' · '}
                {distanceLabel(approach.meters, metric)}{' '}
                {approach.onTrail ? 'partly on trails' : 'in a straight line'}
                {gain}. Estimated at {pace} where known. Allow extra time off trail.
              </span>
            </p>
          )}
          <Conditions {...{ area, weather, day }} />
          {walk && !slot.passed && (
            <>
              <div className="quick-list">
                <h3>{walk.fits ? 'Time per climb' : 'Closest to parking'}</h3>
                <Climbs list={walk.list} />
              </div>
              {walk.fits &&
                (start ? (
                  <button
                    className="primary"
                    onClick={() => {
                      const current = localDay(area, Date.now(), undefined, planned)
                      const remaining = current && windowFor(current, arrive, back)
                      tick(Date.now())
                      if (remaining && remaining.available >= walk.walking + walk.budget)
                        save(quickPlan(walk, planned, arrive, back, slot.end), walk.list)
                    }}
                  >
                    Plan these climbs <ArrowRight size={18} />
                  </button>
                ) : (
                  <p>Finish your current session to start another.</p>
                ))}
            </>
          )}
        </>
      )}
    </dialog>,
    document.body,
  )
}
