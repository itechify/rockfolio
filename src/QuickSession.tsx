import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, CloudSun, Footprints, Info, Sunset, X } from 'lucide-react'
import { sandstone, type Climb } from './catalog'
import { amount, sky, soaked, type useForecast } from './forecast'
import { distanceLabel } from './geo'
import { celsius, metric } from './here'
import { Photo } from './Photo'
import { climbMinutes, fitWalk, localDay, shortWalks, validTime, windowFor } from './sessionWindow'
import { land } from './season'
import { directions } from './share'
import { trailFinder } from './trails'
import { Grade, GradeCredit } from './ui'
import { useTrails } from './useTrails'
import './quickSession.css'

export type QuickOptions = {
  items: Climb[]
  start?: (items: Climb[]) => void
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
const clock = (minutes: number) =>
  new Date(minutes * 60000).toLocaleTimeString([], {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
  })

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
  const [[arrive, back], setTimes] = useState(times)
  const trails = useTrails([area])
  const walks = useMemo(() => shortWalks(items, trailFinder(trails)), [items, trails])
  const day = localDay(area, Date.now(), weather.forecasts?.[area])
  const slot = day && windowFor(day, arrive, back)
  const walk = slot && fitWalk(walks, slot.available)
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
      ) : (
        <>
          <p className="quick-place">
            {area} · {day.label} · Area time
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
          {walk && approach && (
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
          {walk && (
            <>
              <div className="quick-list">
                <h3>{walk.fits ? 'Time per climb' : 'Closest to parking'}</h3>
                {walk.list.map((c) => (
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
              </div>
              {walk.fits &&
                (start ? (
                  <button
                    className="primary"
                    onClick={() => {
                      close()
                      start(walk.list)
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
