import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  ChartColumn,
  Check,
  CloudSun,
  Droplets,
  Footprints,
  Hand,
  Play,
  Info,
  Share2,
  Sparkles,
  Star,
  X,
} from 'lucide-react'
import { climbs, rated, regions } from './catalog'
import { amount, type useForecast } from './forecast'
import { distanceLabel } from './geo'
import { metric } from './here'
import type { Marks } from './marks'
import { months } from './season'
import { climbLink, directions, pageLink, share, sharesNatively } from './share'
import { compareAreas } from './shortlist'
import { useLocalAreas } from './ShortlistTray'
import { Grade, GradeCredit, GradeSources } from './ui'
import { blank, gradeLabel, writeView, type View } from './view'
import { Credit, SkyIcon } from './Weather'
import './weekendShortlist.css'

type Column = ReturnType<typeof compareAreas>['columns'][number]

function Histogram({ column: { items, buckets } }: { column: Column }) {
  // Keep V and route grades on their own scales, like the guide.
  const scales = [
    buckets.filter((b) => b.grade.startsWith('V')),
    buckets.filter((b) => b.grade.startsWith('5.')),
    buckets.filter((b) => b.grade === 'Ungraded'),
  ].filter((scale) => scale.length)
  return (
    <>
      <strong>
        {items.length} {items.length === 1 ? 'climb' : 'climbs'}
      </strong>
      {scales.map((scale) => {
        const tallest = Math.max(...scale.map((b) => b.count))
        return (
          <div
            key={scale[0].grade}
            className="short-bars"
            role="img"
            aria-label={scale.map((b) => b.grade + ': ' + b.count).join(', ')}
          >
            {scale.map((b) => (
              <i
                key={b.grade}
                title={b.grade + ' · ' + b.count}
                style={{ height: Math.max(3, (24 * b.count) / tallest) }}
              />
            ))}
            <small>
              {scale[0].grade}
              {scale.length > 1 && '–' + scale.at(-1)!.grade}
            </small>
          </div>
        )
      })}
      <GradeSources items={items} />
    </>
  )
}

function Forecast({ column: { pair, usual }, pending }: { column: Column; pending: boolean }) {
  if (!pair.length) return <>{pending ? 'Checking forecast…' : 'Forecast unavailable'}</>
  return (
    <>
      {pair.map((day, i) => (
        <div className="short-day" key={day.date}>
          <time dateTime={day.date}>{i ? 'Sun' : 'Sat'}</time>
          <SkyIcon code={day.code} size={17} />
          <strong>{day.high}°</strong>
          <span>{day.low}°</span>
          <span className={day.rain != null && day.rain >= 20 ? 'wet' : ''}>
            {day.rain == null ? '—' : day.rain + '%'}
          </span>
        </div>
      ))}
      {pair.length === 1 && <small>Sunday unavailable</small>}
      {pair.some((d) => d.rain == null) && usual != null && <small>Typically {usual}% wet days</small>}
    </>
  )
}

export default function WeekendShortlist({
  names,
  view,
  weather,
  marks,
  month,
  close,
  remove,
}: {
  names: string[]
  view: View
  weather: ReturnType<typeof useForecast>
  marks: Marks
  month: number
  close: () => void
  remove: (area: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [votes, vote] = useLocalAreas('weekend-votes')
  const [copied, setCopied] = useState(false)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  const { columns, best, verdict, title } = compareAreas(names, climbs, view, marks, weather, month)
  const { grade, type, rating } = view
  const [when, dates] = title.split(', ')
  async function send() {
    const query = writeView({ ...blank, page: 'Areas', grade, type, rating, shortlist: names }, '')
    const url = pageLink(query.replace('?', '&'))
    if (!(await share(url, 'Weekend shortlist on Rockfolio'))) prompt('Copy this link', url)
    else if (!sharesNatively()) setCopied(true)
  }
  const labels = [
    ['forecast', CloudSun, 'Forecast'],
    ['recent', Droplets, 'Last 3 days'],
    ['season', CalendarDays, months[month]],
    ['approach', Footprints, 'Approach'],
    ['climbs', ChartColumn, gradeLabel(grade) || 'All grades'],
    ['todo', Bookmark, 'Your to-dos'],
    ['classics', rated ? Star : Play, rated ? 'Top classics' : 'Featured'],
    ['access', Info, 'Access'],
  ] as const
  return (
    <dialog
      className="short-compare"
      ref={dialog}
      aria-labelledby="short-title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="short-top">
        <h1 id="short-title">Weekend shortlist</h1>
        <button
          className="short-share"
          onClick={send}
          aria-label={copied ? 'Link copied' : 'Share shortlist'}
        >
          {copied ? <Check size={18} /> : <Share2 size={17} />}
          <span>{copied ? 'Link copied' : 'Share shortlist'}</span>
        </button>
        <button className="short-close" onClick={close} aria-label="Close shortlist">
          <X size={22} />
        </button>
        <p className="short-verdict" role="status">
          <Sparkles size={17} />
          {weather.pending ? 'Checking weekend forecasts…' : verdict}
        </p>
        <p className="short-date">{title}</p>
      </div>
      <div className="short-grid">
        <div className="short-labels">
          <div className="short-date">
            <CalendarDays size={23} />
            <span>{when}</span>
            {dates}
          </div>
          <div />
          {labels.map(([key, Icon, label]) => (
            <div key={key}>
              <Icon size={17} />
              {label}
            </div>
          ))}
        </div>
        {columns.map((column) => {
          const {
            area,
            photo,
            seasonal,
            season,
            approach,
            access,
            todo,
            items,
            classics,
            warning,
            fell,
          } = column
          const chosen = votes.includes(area)
          const lot = approach?.lot
          const featured = rated ? classics : items
          const cells: Record<(typeof labels)[number][0], ReactNode> = {
            forecast: <Forecast column={column} pending={weather.pending} />,
            recent: (
              <>
                {fell == null
                  ? 'No recent data'
                  : fell > 0
                    ? amount(fell) + ' of rain or snow'
                    : 'No rain or snow'}
                {warning && (
                  <small className="damp">
                    Wet sandstone breaks. Wait at least 72 hours, longer in cold or shade.
                  </small>
                )}
              </>
            ),
            season: (
              <>
                {seasonal == null ? 'Unknown' : seasonal ? 'In season' : 'Off season'}
                {season && <small>{season}</small>}
              </>
            ),
            approach: lot ? (
              <>
                <a href={directions(lot.park ?? lot.at)} target="_blank" rel="noreferrer">
                  {lot.name || 'Mapped parking'} <ArrowUpRight size={14} />
                </a>
                <small>
                  {distanceLabel(lot.meters, metric)} {lot.park ? 'from the top ' : ''}to{' '}
                  {approach.climb.name} in a straight line
                </small>
              </>
            ) : (
              'No mapped approach'
            ),
            climbs: <Histogram column={column} />,
            todo: todo + ' to do',
            classics: featured.length
              ? featured.slice(0, 2).map((c) => (
                  <a
                    key={c.id}
                    className="short-climb"
                    href={climbLink(c)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <img src={c.small} style={{ objectPosition: c.crop }} alt="" />
                    <span>
                      {c.name}
                      {c.gradeFrom && <GradeCredit from={c.gradeFrom} />}
                    </span>
                    {c.grade && <Grade grade={c.grade} from={c.gradeFrom} />}
                  </a>
                ))
              : rated
                ? 'No classics'
                : 'No matches',
            access: (
              <>
                {access?.need && <p>{access.need}</p>}
                {access?.page ? (
                  <a href={access.page} target="_blank" rel="noreferrer">
                    {access.manager}
                    <ArrowUpRight size={14} />
                  </a>
                ) : (
                  access?.manager || 'No access notes'
                )}
              </>
            ),
          }
          return (
            <section className="short-column" key={area} aria-label={area}>
              <div className="short-photo">
                <img src={photo.small} alt="" style={{ objectPosition: photo.crop }} />
                <button
                  aria-label={'Remove ' + area + ' from shortlist'}
                  onClick={() => {
                    setCopied(false)
                    remove(area)
                  }}
                >
                  <X size={17} />
                </button>
              </div>
              <div className="short-name">
                <div>
                  <h2>{area}</h2>
                  <small>{regions[photo.region] || photo.region}</small>
                </div>
                <button
                  aria-pressed={chosen}
                  title="Vote on this device"
                  onClick={() => vote(chosen ? votes.filter((a) => a !== area) : [...votes, area])}
                >
                  {chosen ? <Check size={16} /> : <Hand size={16} />} I’m in
                </button>
              </div>
              {labels.map(([key, Icon, label]) => {
                const lead = key !== 'access' && (key !== 'classics' || rated) && best[key].has(area)
                return (
                  <div
                    key={key}
                    role="group"
                    aria-label={label}
                    className={'short-cell short-' + key + (lead ? ' leading' : '')}
                  >
                    <span className="short-field">
                      <Icon size={15} />
                      {label}
                    </span>
                    <div>{cells[key]}</div>
                  </div>
                )
              })}
            </section>
          )
        })}
      </div>
      <div className="short-foot">
        {weather.forecasts ? (
          <Credit since={weather.since} />
        ) : (
          <span>{!weather.pending && 'Using typical monthly weather'}</span>
        )}
        <span role="status">{copied ? 'Link copied' : 'Votes stay on this device'}</span>
      </div>
    </dialog>
  )
}
