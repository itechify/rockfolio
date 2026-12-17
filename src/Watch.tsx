import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  CalendarCheck,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleParking,
  CirclePlay,
  Columns2,
  Link2,
  MapPin,
  MapPinned,
  MountainSnow,
  Mountain,
  Pencil,
  Share2,
  X,
} from 'lucide-react'
import {
  anglesOf,
  channel,
  chaptersOf,
  climbs,
  duration,
  guideName,
  locationName,
  photoAlt,
  positionLabel,
  type Climb,
  type Point,
} from './catalog'
import { useScout } from './scout'
import { Photo } from './Photo'
import { ViewerWarmup } from './Warmup'
import { ScoutTools } from './ScoutTools'
import { Autoplay } from './Autoplay'
import { awayLabel, distanceLabel, nearby, parkingNear } from './geo'
import { heightLabel, heightOf, warmth } from './heights'
import { metric, useOnline } from './here'
import { isDate, sendDays, sendId, siblingSend, today, type Marks, type useMarks } from './marks'
import { connect, controlled } from './players'
import { climbLink, directions, follow, share, sharesNatively, youtube } from './share'
import { CruxTimeline, type CruxProps } from './Cruxes'
import type { Session } from './session'
import { useAngles } from './useAngles'
import { Study } from './Study'
import { SwipeBar, SwipePhoto, useSwipe } from './Swipe'
import { Theater } from './Theater'
import { Grade, gradeText, OfflinePoster, Rating, SaveButton, SentButton, type SaveProps } from './ui'

export function Watch({
  c,
  saved,
  pinned,
  finished,
  pairWarmup,
  toggle,
  marks,
  toggleSent,
  writeDate,
  cruxes,
  writeCrux,
  keep,
  note,
  write,
  close,
  step,
  results,
  onWalk,
  total,
  position,
  previous,
  next,
  locate,
  comparePair,
  solo,
  watch,
  here,
  ready,
}: SendProps &
  CruxProps & {
    keep: ReturnType<typeof useMarks>['keep']
    note: string
    write: (text: string) => void
    close: () => void
    step: (by: number) => void
    results: Climb[]
    onWalk: boolean
    pinned: boolean
    finished: Session[]
    pairWarmup: (first: Climb, project: Climb) => void
    total: number
    position: number
    previous?: Climb
    next?: Climb
    locate: () => void
    comparePair: () => void
    solo: () => void
    watch: (c: Climb) => void
    here: Point | null
    /** The player has loaded. */
    ready: () => void
  }) {
  const { handlers, hint, dismiss, swiping } = useSwipe(c, position, total, step, close)
  const panel = useRef<HTMLDivElement>(null)
  const ref = useRef<HTMLDialogElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  /** Where a press began. Text selected past the edge should not close the video. */
  const pressed = useRef<EventTarget | null>(null)
  const online = useOnline()
  const scout = useScout()
  const hidden = scout.only(c)
  const sharedCover = scout.still.has(c.videoId)
  useEffect(() => {
    if (hidden) ready()
  }, [c, hidden])
  // A dropped connection should not interrupt a video that is already loaded.
  const loaded = useRef('')
  if (hidden) loaded.current = ''
  else if (online) loaded.current = c.id
  const playable = !hidden && loaded.current === c.id
  const mark = useRef<HTMLButtonElement>(null)
  const [looping, setLooping] = useState(false)
  const [auto, setAuto] = useState(false)
  // Autoplay goes on in the same frame, which keeps it full screen. Any other way to the next climb
  // gets a frame of its own.
  const opened = useRef({ c, key: 0 })
  const shown = useRef(c)
  const carry = useRef(false)
  if (shown.current !== c || (hidden && opened.current.c !== c)) {
    shown.current = c
    if (!carry.current || !playable) opened.current = { c, key: opened.current.key + 1 }
  }
  const [shared, setShared] = useState(false)
  const [manual, setManual] = useState(false)
  // A layout effect closes the dialog while it is still in the page, which returns focus to the row.
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  // Stop at a timed chapter boundary when the next climb may still be hidden.
  const end = sharedCover && c.chapter && c.timed ? c.start + c.length : undefined
  useEffect(() => {
    setShared(false)
    setManual(false)
    const el = ref.current!
    el.scrollTo(0, 0)
    panel.current!.scrollTo(0, 0)
    if (onWalk && marks.sent.includes(c.id) && !saved)
      panel.current!.querySelector('.actions .sent')?.scrollIntoView({ block: 'center' })
    // A swipe can leave focus in the previous climb’s note, or on a control that disappeared.
    if (!el.contains(document.activeElement) || panel.current!.contains(document.activeElement))
      el.querySelector<HTMLElement>('.next > :last-child')?.focus({ preventScroll: true })
    if (!carry.current) return
    carry.current = false
    if (!frame.current) return
    connect(frame.current).then((player) => {
      player.setPlaybackRate(1)
      player.loadVideoById({ videoId: c.videoId, startSeconds: c.start, endSeconds: end })
    })
  }, [c])
  const link = climbLink(c)
  async function copy() {
    if (await share(link, c.name + ' · ' + channel.name)) setShared(!sharesNatively())
    else setManual(true)
  }
  const others = scout.partners(c)
  const { angle, dialog } = useAngles(c, cruxes, keep, frame)
  const neighbors = nearby(c, climbs, swiping ? 3 : Infinity)
  const parking = parkingNear(c)
  const away = awayLabel(here, c, metric)
  const chapters = sharedCover ? [] : chaptersOf(c)
  const height = heightOf(c)
  const related = chapters.length > 0 || (swiping && neighbors.length > 0)
  const theater = !swiping && (total > 1 || neighbors.length > 0)
  return (
    <dialog
      aria-label={c.name + (hidden ? ' · Scout only' : ' beta video')}
      ref={ref}
      className={c.short ? 'video short' : 'video landscape'}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onMouseDown={(e) => {
        pressed.current = e.target
      }}
      onClick={(e) => {
        if (e.target === ref.current && pressed.current === ref.current) close()
      }}
      onKeyDown={(e) => {
        if ((e.target as Element).matches('input, textarea')) return
        if (e.altKey || e.ctrlKey || e.metaKey) return
        if (e.key === 'm') {
          e.preventDefault()
          if (!e.repeat) mark.current?.click()
          return
        }
        if (total < 2) return
        if ((e.target as Element).closest('.filmstrip') && ['ArrowLeft', 'ArrowRight'].includes(e.key))
          return
        if (e.key === 'ArrowRight' || e.key === 'j') step(1)
        if (e.key === 'ArrowLeft' || e.key === 'k') step(-1)
      }}
    >
      <div
        {...handlers}
        className={theater ? 'watch theater' : c.short || !related ? 'watch alone' : 'watch'}
      >
        {position > 1 && previous && <SwipePhoto c={previous} previous />}
        {total > 1 && next && <SwipePhoto c={next} />}
        <button
          className="close"
          onClick={close}
          aria-label="Close video"
          title={onWalk ? 'Return to current climb' : undefined}
        >
          <X />
        </button>
        <div className="stage">
          {/* Already on this device, so it fills the frame until the player draws its own. */}
          <div
            className="player"
            style={
              hidden ? undefined : { background: c.crop + ' / cover url("' + c.small + '") #0c0c0b' }
            }
          >
            {hidden && (
              <div className="scout-photo">
                <Photo key={c.id} src={c.thumb} fallback={c.small} alt={photoAlt(c)} />
                <p role="status">Photo unavailable. Reconnect to load it.</p>
              </div>
            )}
            {!hidden && !playable && (
              <div className="offline">
                <OfflinePoster climb={c} alt={photoAlt(c)} />
                <p role="status">You’re offline. The video plays when you reconnect.</p>
              </div>
            )}
            {playable && (
              <iframe
                key={opened.current.key}
                ref={frame}
                title={c.title}
                onLoad={(e) => {
                  e.currentTarget.classList.add('loaded')
                  ready()
                }}
                src={
                  'https://www.youtube-nocookie.com/embed/' +
                  opened.current.c.videoId +
                  '?autoplay=1&playsinline=1&rel=0' +
                  controlled() +
                  (opened.current.c.start ? '&start=' + opened.current.c.start : '') +
                  (end && opened.current.c === c ? '&end=' + end : '')
                }
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
              />
            )}
          </div>
          {!sharedCover && <CruxTimeline seconds={c.seconds} cruxes={cruxes} />}
        </div>
        <SwipeBar {...{ position, total, hint, dismiss }} />
        <div className="watch-scroll" ref={panel}>
          <div className="details">
            <a
              className="author"
              href={channel.url}
              target="_blank"
              rel="noreferrer"
              title="YouTube channel"
            >
              <img src={channel.avatar} alt="" />
              {channel.name}
            </a>
            <div className="viewer-title">
              <h1 aria-live="polite">{c.name}</h1>
            </div>
            {!hidden && !c.timed && (
              <p className="collection">
                In {c.title} · start unknown. Playback starts at the beginning.
              </p>
            )}
            <div className="meta">
              {c.grade && <Grade grade={c.grade} from={c.gradeFrom} />}
              <Rating value={c.rating} />
              <span className="discipline">
                {[c.type, c.first && 'First ascent'].filter(Boolean).join(' · ')}
                {c.gradeFrom && <span aria-hidden="true"> · Grade from {c.gradeFrom}</span>}
              </span>
            </div>
            <ScoutTools key={c.id} {...{ c, hidden, solo }} />
            {others.length > 0 && c.timed && (
              <button className="compare-link" onClick={comparePair}>
                <Columns2 size={18} />
                Compare with{' '}
                {others.length > 1 ? others.length + ' other channels' : others[0].channel.name}
                <ChevronRight size={16} />
              </button>
            )}
            {!sharedCover && (
              <Study
                key={'study-' + c.id}
                finished={finished}
                angle={angle}
                {...{ c, frame, playable, mark, cruxes, writeCrux, setLooping, marks, keep, watch }}
              />
            )}
            <button className="location" onClick={locate} disabled={!c.point}>
              <MapPin size={18} />
              <span>
                {locationName(c)}
                {away && <em>{away}</em>}
                <small>
                  {[
                    // A sector without boulders of its own lends them its name.
                    c.sector !== c.crag && c.sector,
                    c.crag,
                    positionLabel(c),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              {c.point && <ChevronRight size={16} />}
            </button>
            {height > 0 && (
              <p className="height">
                <MountainSnow size={17} />
                <span>
                  At {heightLabel(height)}, so usually {warmth(height, c.area)} than {c.area}’s forecast
                  {/* Where it lies through most winters in California. */}
                  {height > 2300 && '. Snow stays longer, too'}.
                </span>
              </p>
            )}
            <SendControls key={'sends-' + c.id} {...{ c, marks, saved, toggle, toggleSent, writeDate }}>
              <button
                className="copy"
                onClick={copy}
                aria-label={shared ? 'Link copied' : sharesNatively() ? 'Share' : 'Copy link'}
                title={shared ? 'Link copied' : sharesNatively() ? 'Share' : 'Copy link'}
              >
                {shared ? (
                  <Check size={17} />
                ) : sharesNatively() ? (
                  <Share2 size={17} />
                ) : (
                  <Link2 size={17} />
                )}
              </button>
            </SendControls>
            {manual && (
              <input aria-label="Climb link" readOnly value={link} onFocus={(e) => e.target.select()} />
            )}
            {!hidden && (
              <>
                <label className="note">
                  <Pencil size={16} />
                  <textarea
                    aria-label="Your note"
                    placeholder="Add a note"
                    title="Stays on this device unless you transfer your saves or include notes in an export"
                    // Browsers that can't fit the field to its text go by this.
                    rows={Math.min(6, Math.max(note.split('\n').length, Math.ceil(note.length / 32)))}
                    value={note}
                    onChange={(e) => write(e.target.value)}
                  />
                </label>
                {(saved || pinned) && (
                  <ViewerWarmup {...{ c, marks, keep, watch, online, pairWarmup }} />
                )}
                <a href={youtube(c)} target="_blank" rel="noreferrer">
                  <CirclePlay size={17} />
                  <span>
                    Watch on YouTube
                    <small className="by">Filmed by {channel.name}</small>
                  </span>
                  <ArrowUpRight size={15} />
                </a>
              </>
            )}
            {(c.guide || c.near) && (
              <a href={c.guide || c.near} target="_blank" rel="noreferrer">
                <Mountain size={17} />
                {guideName(c.guide || c.near)}
                {!c.guide &&
                  (c.crag && c.crag !== c.sector && !/ area$/i.test(c.crag)
                    ? ' · same boulder'
                    : ' · same area')}
                <ArrowUpRight size={15} />
              </a>
            )}
            {c.point && (
              <a
                href={'https://www.google.com/maps/search/?api=1&query=' + c.point[1] + ',' + c.point[0]}
                target="_blank"
                rel="noreferrer"
              >
                <MapPinned size={17} />
                {c.precise ? 'Google Maps' : 'Area in Google Maps'}
                <ArrowUpRight size={15} />
              </a>
            )}
            {parking && (
              <a
                className="parking"
                href={directions(parking.park ?? parking.at)}
                target="_blank"
                rel="noreferrer"
                title="Directions to the closest parking on the map. The walk can be longer."
              >
                <CircleParking size={17} />
                <span>
                  {parking.name || 'Closest mapped parking'}
                  <small>
                    Directions · {parking.park && 'the top is '}
                    {distanceLabel(parking.meters, metric)} from the climb
                  </small>
                </span>
                <ArrowUpRight size={15} />
              </a>
            )}
            {others.map(({ channel: profile, climb }) => (
              <a
                key={profile.key}
                className="other-beta"
                href={'?channel=' + profile.key + '#climb/' + climb.id}
              >
                <img src={profile.avatar} alt="" />
                <span>
                  Also filmed by <b>{profile.name}</b>
                </span>
                <ChevronRight size={15} />
              </a>
            ))}
          </div>
          {related && (
            <div className="related">
              {chapters.length > 0 && (
                <section className="chapters" aria-label="Climbs in this video">
                  <h2>In this video</h2>
                  {chapters.map((climb) => (
                    <a
                      key={climb.id}
                      href={climbLink(climb)}
                      aria-current={climb === c ? 'true' : undefined}
                      onClick={follow(() => climb !== c && watch(climb))}
                    >
                      {climb.timed && <time>{duration(climb.start)}</time>}
                      {!climb.timed && climb === c && <small>Selected</small>}
                      <b>{climb.name}</b>
                      {climb.grade && (
                        <small>
                          {gradeText(climb.grade)}
                          {climb.gradeFrom && ' from ' + climb.gradeFrom}
                        </small>
                      )}
                    </a>
                  ))}
                </section>
              )}
              {swiping && neighbors.length > 0 && (
                <section className="neighbors" aria-label="Nearby climbs">
                  <h2>Nearby climbs</h2>
                  {neighbors.map(({ climb, meters }) => (
                    <a key={climb.id} href={climbLink(climb)} onClick={follow(() => watch(climb))}>
                      <img src={climb.small} alt="" style={{ objectPosition: climb.crop }} />
                      <span>
                        <b>{climb.name}</b>
                        <small>
                          {[
                            gradeText(climb.grade),
                            climb.gradeFrom,
                            c.crag && climb.crag === c.crag ? climb.crag : distanceLabel(meters, metric),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </span>
                    </a>
                  ))}
                </section>
              )}
            </div>
          )}
        </div>
        {theater && <Theater {...{ c, results, position, total, next, neighbors, watch, step }} />}
        <div className="next">
          <button disabled={total < 2} onClick={() => step(-1)}>
            <ChevronLeft size={17} />
            Previous
          </button>
          {playable && total > 1 && (
            <Autoplay
              c={c}
              frame={frame}
              on={auto}
              looping={looping}
              set={setAuto}
              next={() => {
                carry.current = true
                step(1)
              }}
            />
          )}
          <button
            disabled={total < 2}
            onClick={() => step(1)}
            aria-label={onWalk ? 'Next on walk' : 'Next climb'}
          >
            {onWalk ? 'Next on walk' : 'Next'}
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      {dialog}
    </dialog>
  )
}

type SendProps = SaveProps & {
  c: Climb
  marks: Marks
  toggleSent: (owner?: string, mergeDay?: string, day?: string) => (() => void) | undefined
  writeDate: (owner: string, day: string) => void
}

function sendLabel(day: string) {
  return day
    ? new Date(day + 'T12:00').toLocaleDateString([], { dateStyle: 'medium' }) + ' send'
    : 'undated send'
}

// In a short details panel the action buttons may already sit at the bottom.
function revealSendAction(element: HTMLElement | null) {
  element?.scrollIntoView({ block: 'nearest' })
}

function SendControls({
  c,
  marks,
  saved,
  toggle,
  toggleSent,
  writeDate,
  children,
}: SendProps & { children: ReactNode }) {
  const owner = sendId(marks, c.id)
  const date = marks.dates[owner ?? c.id] ?? ''
  const hiddenSend = !owner && marks.sent.includes(c.id)
  const sends = (anglesOf(c.id) ?? [c.id]).flatMap((id) =>
    sendId(marks, id) === id ? sendDays(marks, id).map((day) => ({ id, day })) : [],
  )
  const [open, expand] = useState(false)
  const [removed, setRemoved] = useState<{ label: string; undo: () => void; merged?: boolean }>()
  const trigger = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const typing = useRef(false)
  const [collision, confirm] = useState<string>()
  useLayoutEffect(() => {
    if (field.current) field.current.value = date
    confirm(undefined)
  }, [owner, date])
  function commit(input: HTMLInputElement) {
    const day = input.value
    if (!owner || input.validity.badInput || (day && !isDate(day))) {
      input.value = date
      return
    }
    if (day === date) return
    if (siblingSend(marks, owner, day)) confirm(day)
    else writeDate(owner, day)
  }
  function change(id?: string, day = date) {
    const undo = toggleSent(id, undefined, day)
    setRemoved(id && undo ? { label: sendLabel(day), undo } : undefined)
    expand(false)
    trigger.current?.focus({ preventScroll: true })
  }
  return (
    <>
      <div className="actions">
        <SaveButton c={c} saved={saved} toggle={toggle} large />
        {/* Keep asking which send after a removal, even when just one remains. */}
        {owner && (sends.length > 1 || removed) ? (
          <button
            className="sent marked"
            ref={trigger}
            aria-expanded={open}
            onClick={() => expand(!open)}
          >
            <CircleCheck size={19} />
            {sends.length === 1 ? '1 send' : sends.length + ' sends'}
            <ChevronDown size={16} />
          </button>
        ) : (
          <SentButton
            c={c}
            sent={!!owner}
            restore={hiddenSend ? date : undefined}
            toggle={hiddenSend ? toggle : () => change(owner)}
            large
          />
        )}
        {children}
      </div>
      {open && (
        <div className="send-choices" ref={revealSendAction}>
          {sends.map(({ id, day }) => (
            <button key={id + day} onClick={() => change(id, day)}>
              Remove {sendLabel(day)}
            </button>
          ))}
        </div>
      )}
      <div role="status" className="send-undo">
        {removed && (
          <>
            {removed.merged ? 'Merged' : 'Removed'} your {removed.label}
            <button
              ref={revealSendAction}
              onClick={() => {
                removed.undo()
                if (removed.merged) field.current?.focus()
                else trigger.current?.focus({ preventScroll: true })
                setRemoved(undefined)
                expand(false)
              }}
            >
              Undo
            </button>
          </>
        )}
      </div>
      {owner && (
        <label className="note sent-on">
          <CalendarCheck size={16} />
          {/* Safari fills an empty field with today's date. */}
          {date ? 'Sent on' : 'Add the date'}
          <input
            className={date ? '' : 'blank'}
            aria-label="Sent on"
            type="date"
            max={today()}
            // Left to the browser, so that a date can be typed one part at a time.
            defaultValue={date}
            ref={field}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commit(e.currentTarget)
              } else typing.current = !e.altKey && e.key !== ' '
            }}
            onPointerDown={() => {
              typing.current = false
            }}
            onChange={(e) => {
              confirm(undefined)
              // Native pickers commit on change. A keyboard step fires change too.
              if (!typing.current) commit(e.currentTarget)
            }}
            onBlur={(e) => {
              typing.current = false
              if (collision === undefined) commit(e.currentTarget)
            }}
          />
        </label>
      )}
      {owner && collision !== undefined && (
        <div className="send-undo" role="alert" ref={revealSendAction}>
          Merge with the {sendLabel(collision)}?
          <button
            onClick={() => {
              field.current!.value = date
              confirm(undefined)
              field.current?.focus()
            }}
          >
            Cancel
          </button>
          <button
            onClick={() => {
              // Keep the send already on that day. Undo restores this exact owner.
              const undo = toggleSent(owner, collision)
              if (undo) setRemoved({ label: sendLabel(date), undo, merged: true })
              confirm(undefined)
              expand(false)
              field.current?.focus()
            }}
          >
            Merge
          </button>
        </div>
      )}
    </>
  )
}
