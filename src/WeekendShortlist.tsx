import { useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Check,
  Bookmark,
  CalendarDays,
  ChartColumn,
  ChevronRight,
  CloudSun,
  Droplets,
  Footprints,
  Hand,
  Play,
  Reply,
  Info,
  ListPlus,
  Share2,
  Sparkles,
  Star,
  X,
} from 'lucide-react'
import { climbs, rated, regions } from './catalog'
import { amount, rainAdvice, type useForecast } from './forecast'
import { distanceLabel } from './geo'
import { metric } from './here'
import type { Marks } from './marks'
import { months } from './season'
import { climbLink, directions, follow, pageLink, share, sharesNatively } from './share'
import { nextSaturday } from './replies'
import { DepartureButton } from './DepartureButton'
import { PartnerPlan } from './PartnerPlan'
import { ReplyForm, useReplies } from './Replies'
import { DryAlternative } from './DryAlternative'
import { mergeAreas, selectArea } from './areaSelection'
import { compareAreas } from './shortlist'
import { Shortlist, useLocalAreas } from './ShortlistTray'
import { Grade, GradeCredit, GradeSources } from './ui'
import { gradeLabel, writeView, type View } from './view'
import { address } from './address'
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
  guide,
}: {
  names: string[]
  view: View
  weather: ReturnType<typeof useForecast>
  marks: Marks
  month: number
  close: () => void
  remove: (area: string) => void
  guide: (next: View) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [votes, vote] = useLocalAreas('weekend-votes')
  const { incoming, local, save, clearReply } = useContext(Shortlist)
  const [choosing, choose] = useState(false)
  const [skipped, skip] = useState<string[]>([])
  const merged = mergeAreas(local, names, skipped)
  const trigger = useRef<HTMLButtonElement>(null)
  const [copied, setCopied] = useState('')
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  const { columns, best, verdict, title, filters, omitted } = compareAreas(
    names,
    climbs,
    view,
    marks,
    weather,
    month,
  )
  const [replying, reply] = useState(false)
  const plan: View = { ...filters, page: 'Areas', shortlist: names }
  const weekend =
    columns.find((c) => c.pair.length === 2)?.pair[0].date ??
    columns.find((c) => c.pair.length)?.pair[0].date ??
    nextSaturday()
  const { replies, invalid, dismiss, draft, editDraft } = useReplies(columns, plan, weekend, view.reply)
  const [compare, setCompare] = useState(false)
  const planning = !!replies.length && !compare
  const grades = [filters.grade, filters.q].filter(Boolean).map(gradeLabel).join(' & ')
  const [when, dates] = title.split(', ')
  const url = pageLink(writeView(plan, '').replace('?', '&'))
  const shortlistLabel = copied === url ? 'Shortlist link copied' : 'Share shortlist'
  async function send() {
    if (!(await share(url, 'Weekend shortlist on Rockfolio'))) prompt('Copy this link', url)
    else if (!sharesNatively()) setCopied(url)
  }
  const labels = [
    ['forecast', CloudSun, 'Forecast'],
    ['recent', Droplets, 'Last 3 days'],
    ['season', CalendarDays, months[month]],
    ['approach', Footprints, 'Approach'],
    ['climbs', ChartColumn, grades || 'All grades'],
    ['saved', Bookmark, 'Your saves'],
    ['classics', rated ? Star : Play, rated ? 'Top classics' : 'Featured'],
    ['access', Info, 'Access'],
  ] as const
  return (
    <dialog
      className="short-compare"
      ref={dialog}
      aria-labelledby="short-title"
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="short-top">
        <h1 id="short-title">Weekend shortlist</h1>
        {!planning && (
          <button className="primary short-share" onClick={send} aria-label={shortlistLabel}>
            {copied === url ? <Check size={17} /> : <Share2 size={17} />}
            <span>{shortlistLabel}</span>
          </button>
        )}
        <button className="short-close" onClick={close} aria-label="Close shortlist">
          <X size={22} />
        </button>
        <p className="short-verdict" role="status">
          {planning ? (
            <>
              <Reply size={17} />
              Your shared saves start the day plan.
            </>
          ) : (
            <>
              <Sparkles size={17} />
              {weather.pending ? 'Checking weekend forecasts…' : verdict}
            </>
          )}
        </p>
        <p className="short-date">{title}</p>
      </div>
      {replying && (
        <ReplyForm
          key={writeView(plan, '')}
          {...{ columns, plan, weekend }}
          onCopy={setCopied}
          close={() => {
            reply(false)
            requestAnimationFrame(() => trigger.current?.focus())
          }}
        />
      )}
      {invalid && <p className="short-omitted">This reply doesn’t match the comparison.</p>}
      {omitted && (
        <p className="short-omitted">Search text is left out of this comparison and its link.</p>
      )}
      {!!replies.length && (
        <div className="short-switch">
          <button aria-pressed={planning} onClick={() => setCompare(false)}>
            Partner picks · {replies.length}
          </button>
          <button aria-pressed={compare} onClick={() => setCompare(true)}>
            Compare areas
          </button>
        </div>
      )}
      {!!replies.length && (
        <PartnerPlan
          key={weekend + writeView(plan, '')}
          {...{ replies, marks, weekend, draft, editDraft, copied, setCopied }}
          hidden={!planning}
          dismiss={(pick) => {
            dismiss(pick)
            if (view.reply) clearReply()
          }}
        />
      )}
      {!planning && incoming && (
        <div className="short-save">
          <button
            aria-expanded={choosing}
            onClick={() => {
              skip([])
              choose(!choosing)
            }}
          >
            <ListPlus size={18} /> {choosing ? 'Cancel' : 'Save to my shortlist'}
          </button>
          {!choosing && (
            <button ref={trigger} className="reply-open" onClick={() => reply(true)}>
              <Reply size={17} />
              Reply with my pick
            </button>
          )}
          {choosing && (
            <>
              <fieldset className="short-merge">
                <legend>Choose areas to add</legend>
                {names.map((area) => (
                  <label key={area}>
                    <input
                      type="checkbox"
                      checked={merged.includes(area)}
                      disabled={local.includes(area)}
                      onChange={(e) => skip(selectArea(skipped, area, !e.target.checked))}
                    />
                    {area} {local.includes(area) && <small>Already saved</small>}
                  </label>
                ))}
                <p role="status">
                  {merged.length} of 4 areas{merged.length > 4 ? ' · Uncheck an area to fit' : ''}
                </p>
              </fieldset>
              <button
                disabled={merged.length > 4 || merged.length === local.length}
                onClick={() => save(merged)}
              >
                Merge <small>{merged.join(' · ')}</small>
              </button>
              <button onClick={() => save(names)}>
                Replace <small>{names.join(' · ')}</small>
              </button>
            </>
          )}
        </div>
      )}
      <div className="short-grid" hidden={planning}>
        {/* Each column's groups carry these names, so read them there and not as loose text. */}
        <div className="short-labels" aria-hidden="true">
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
            saved,
            items,
            classics,
            warning,
            washedOut,
            fell,
          } = column
          const chosen = votes.includes(area)
          const next: View = { ...filters, scope: { kind: 'area', label: area } }
          const link = {
            href: address(next),
            onClick: follow(() => guide(next)),
            'aria-label': 'Open ' + area + ' guide',
          }
          const lot = approach?.lot
          const featured = rated ? classics : items
          const cells: Record<(typeof labels)[number][0], ReactNode> = {
            forecast: <Forecast column={column} pending={weather.pending} />,
            recent: (
              <>
                {weather.partial?.has(area)
                  ? 'Rain or snow · Some readings missing'
                  : fell == null
                    ? 'No recent data'
                    : fell > 0
                      ? amount(fell) + ' of rain or snow'
                      : !warning && 'No rain or snow'}
                {warning && column.days && weather.timing?.[area] && (
                  <>
                    <small className="damp">
                      {rainAdvice(column.days, fell, weather.timing[area], true)}
                    </small>
                    <small>
                      Wait at least 72 hours after rain on sandstone, longer in cold or shade.
                    </small>
                  </>
                )}
                <DryAlternative area={area} />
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
            saved: saved + ' saved',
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
                <a {...link} tabIndex={-1} aria-hidden="true">
                  <img src={photo.small} alt="" style={{ objectPosition: photo.crop }} />
                </a>
                <button
                  disabled={choosing}
                  aria-label={'Remove ' + area + ' from shortlist'}
                  onClick={() => {
                    setCopied('')
                    remove(area)
                  }}
                >
                  <X size={17} />
                </button>
              </div>
              <div className="short-name">
                <div>
                  <h2>
                    <a {...link}>
                      {area}
                      <ChevronRight size={16} />
                    </a>
                  </h2>
                  <small>{regions[photo.region] || photo.region}</small>
                </div>
                <button
                  aria-pressed={chosen}
                  aria-label={'I’m in for ' + area}
                  title="Vote on this device"
                  onClick={() => vote((current) => selectArea(current, area, !chosen))}
                >
                  <Hand size={16} fill={chosen ? 'currentColor' : 'none'} /> I’m in
                </button>
              </div>
              {labels.map(([key, Icon, label]) => {
                const lead =
                  !(warning && (key === 'forecast' || key === 'recent')) &&
                  // The least rain of several washouts is nothing to aim for.
                  !(washedOut && key === 'forecast') &&
                  key !== 'access' &&
                  (key !== 'classics' || rated) &&
                  best[key].has(area)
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
                    <div>
                      {cells[key]}
                      {key === 'access' && <DepartureButton items={items} date={weekend} />}
                    </div>
                  </div>
                )
              })}
            </section>
          )
        })}
      </div>
      <div className="short-foot" hidden={planning}>
        {weather.forecasts ? (
          <Credit since={weather.since} />
        ) : (
          <span>{!weather.pending && 'Using typical monthly weather'}</span>
        )}
        <span role="status">{copied === url ? shortlistLabel : 'Votes stay on this device'}</span>
      </div>
    </dialog>
  )
}
