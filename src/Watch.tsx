import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleParking,
  CirclePlay,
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
  channel,
  chaptersOf,
  climbs,
  duration,
  guideName,
  locationName,
  photoAlt,
  positionLabel,
  type Beta,
  type Climb,
  type Point,
} from './catalog'
import { useScout } from './scout'
import { Photo } from './Photo'
import { ScoutTools } from './ScoutTools'
import { Autoplay } from './Autoplay'
import { awayLabel, distanceLabel, nearby, parkingNear } from './geo'
import { heightLabel, heightOf, warmth } from './heights'
import { metric, useOnline } from './here'
import type { useMarks } from './marks'
import { connect, connected, controlled, pause } from './players'
import { climbLink, directions, follow, share, sharesNatively, youtube } from './share'
import { CruxTimeline, type CruxProps } from './Cruxes'
import type { Range } from './crux'
import { useAngles } from './useAngles'
import { pace } from './useTransport'
import { Study } from './Study'
import { SwipeBar, SwipePhoto, useSwipe } from './Swipe'
import { Theater } from './Theater'
import { Grade, gradeText, OfflinePoster, Rating, SaveButton, type SaveProps } from './ui'

/** Where a video was when its comparison opened, to go on from there. Known once a control was used. */
let left: { id: string; at: number; slow: boolean } | undefined

/** Says so when YouTube is slow. Until it answers, its frame lets taps through to this. */
function Late({ href }: { href: string }) {
  const [late, setLate] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 8000)
    return () => clearTimeout(timer)
  }, [])
  return (
    <p className="late" role="status">
      {late && (
        <>
          The video is taking a while.{' '}
          <a href={href} target="_blank" rel="noreferrer">
            Watch on YouTube
          </a>
        </>
      )}
    </p>
  )
}

export function Watch({
  c,
  saved,
  toggle,
  cruxes,
  keep,
  temporary,
  note,
  write,
  close,
  step,
  onward,
  results,
  total,
  position,
  previous,
  next,
  locate,
  comparePair,
  solo,
  watch,
  here,
  filmedBy,
  ready,
}: SaveProps &
  Pick<CruxProps, 'cruxes'> & {
    c: Climb
    keep: ReturnType<typeof useMarks>['keep']
    /** The browser doesn't store what is written here. */
    temporary: boolean
    note: string
    write: (text: string) => void
    close: () => void
    step: (by: number) => void
    /** To the next video that Autoplay has not just played. */
    onward?: () => void
    results: Climb[]
    total: number
    position: number
    previous?: Climb
    next?: Climb
    locate: () => void
    comparePair: () => void
    solo: () => void
    watch: (c: Climb, crux?: Range) => void
    here: Point | null
    /** A link to another channel's video of this climb. */
    filmedBy: (other: Beta) => string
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
  // Stop at a timed chapter boundary when the next climb may still be hidden.
  const end = sharedCover && c.chapter && c.timed ? c.start + c.length : undefined
  // Autoplay goes on in the same frame, which keeps it full screen. Any other way to the next climb
  // gets a frame of its own.
  const opened = useRef({ c, key: 0, end })
  const framed = useRef(false)
  /** The last frame whose player has loaded. */
  const [arrived, arrive] = useState(-1)
  const shown = useRef(c)
  const carry = useRef(false)
  if (shown.current !== c || (hidden && opened.current.c !== c)) {
    shown.current = c
    if (!carry.current || !playable) opened.current = { c, key: opened.current.key + 1, end }
  }
  // The address of a frame stays as it was, since any change to it starts that video over.
  if (!framed.current) opened.current.end = end
  framed.current = playable
  const [resumed] = useState(() => (left?.id === c.id ? left : undefined))
  useEffect(() => {
    left = undefined
  }, [])
  const resume = opened.current.key === 0 ? resumed : undefined
  function compare(slow: boolean) {
    pace.last = slow ? 0.5 : 1
    const at = frame.current && connected(frame.current)?.getCurrentTime()
    if (at && at < c.seconds - 1) left = { id: c.id, at: Math.floor(at), slow }
    comparePair()
  }
  const [shared, setShared] = useState(false)
  const [manual, setManual] = useState(false)
  // A layout effect closes the dialog while it is still in the page, which returns focus to the row.
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    // Otherwise the first button has it, which closes the video when Space is meant to pause it.
    el.focus()
    return () => el.close()
  }, [])
  useEffect(() => {
    setShared(false)
    setManual(false)
    const el = ref.current!
    el.scrollTo(0, 0)
    panel.current!.scrollTo(0, 0)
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
  const from = resume?.at ?? opened.current.c.start
  const link = climbLink(c)
  async function copy() {
    if (await share(link, c.name + ' · ' + channel.name)) setShared(!sharesNatively())
    else setManual(true)
  }
  const others = scout.partners(c)
  const { angle, dialog, change: writeCrux, deleteFailed } = useAngles(c, cruxes, saved, keep, frame)
  const neighbors = nearby(c, climbs, swiping ? 3 : Infinity)
  const parking = parkingNear(c)
  const away = awayLabel(here, c, metric)
  const chapters = sharedCover ? [] : chaptersOf(c)
  const height = heightOf(c)
  const related = chapters.length > 0 || (swiping && neighbors.length > 0)
  const theater = !swiping && (total > 1 || neighbors.length > 0)
  return (
    <dialog
      aria-label={c.name + (hidden ? ' · Beta hidden' : ' beta video')}
      ref={ref}
      // Safari gives a pressed button no focus, so the window takes it and the keys go on working.
      tabIndex={-1}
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
        if (e.key === 's') {
          e.preventDefault()
          if (!e.repeat) toggle()
          return
        }
        if (e.key === ' ' && e.target === ref.current) {
          e.preventDefault()
          if (!e.repeat && frame.current) pause(frame.current)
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
        <button className="close" onClick={close} aria-label="Close video">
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
            {playable && arrived !== opened.current.key && (
              <Late key={'late-' + opened.current.key} href={youtube(c)} />
            )}
            {playable && (
              <iframe
                key={opened.current.key}
                ref={frame}
                title={c.title}
                onLoad={(e) => {
                  e.currentTarget.classList.add('loaded')
                  arrive(opened.current.key)
                  ready()
                }}
                src={
                  'https://www.youtube-nocookie.com/embed/' +
                  opened.current.c.videoId +
                  '?autoplay=1&playsinline=1&rel=0' +
                  controlled() +
                  (from ? '&start=' + from : '') +
                  (opened.current.end ? '&end=' + opened.current.end : '')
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
            <div className="meta">
              {c.grade && <Grade grade={c.grade} from={c.gradeFrom} />}
              <Rating value={c.rating} />
              <span className="discipline">
                {[c.type, c.first && 'First ascent'].filter(Boolean).join(' · ')}
                {c.gradeFrom && <span aria-hidden="true"> · Grade from {c.gradeFrom}</span>}
              </span>
            </div>
            <div className="place-save">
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
              <SaveButton c={c} saved={saved} toggle={toggle} large />
            </div>
            {others.length > 0 && (
              <div className="also" role="group" aria-label="Also filmed by">
                <span aria-hidden="true">Also filmed by</span>
                {others.map(({ channel: profile, climb }) => (
                  <a
                    key={profile.key}
                    className="other-beta"
                    href={filmedBy({ channel: profile, climb })}
                  >
                    <img src={profile.avatar} alt="" />
                    {profile.name}
                  </a>
                ))}
              </div>
            )}
            {!hidden && (!c.timed || c.later) && (
              <p className="collection">
                One of several climbs in this video. We don’t know when it starts, so the video plays
                from the beginning.
              </p>
            )}
            <div className="beta-tools">
              {!sharedCover && (
                <Study
                  key={'study-' + c.id}
                  angle={angle}
                  compare={others.length && c.timed ? compare : undefined}
                  // Autoplay goes on at normal speed.
                  resumed={resume?.id === c.id ? resume : undefined}
                  {...{ c, frame, playable, mark, cruxes, writeCrux, setLooping, watch }}
                />
              )}
              {sharedCover && !hidden && (
                <p className="covered">
                  Study tools are hidden because the beta for another climb in this video is hidden.
                </p>
              )}
              {!sharedCover && deleteFailed && (
                <p role="alert">Couldn’t delete this cue. Check storage and try again.</p>
              )}
              <ScoutTools key={c.id} {...{ c, hidden, solo }}>
                <button className="copy quiet" onClick={copy}>
                  {shared ? (
                    <Check size={17} />
                  ) : sharesNatively() ? (
                    <Share2 size={17} />
                  ) : (
                    <Link2 size={17} />
                  )}
                  {shared ? 'Copied' : sharesNatively() ? 'Share' : 'Copy link'}
                </button>
              </ScoutTools>
            </div>
            {manual && (
              <input aria-label="Climb link" readOnly value={link} onFocus={(e) => e.target.select()} />
            )}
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
                {temporary && (
                  <p className="unstored" role="alert">
                    This browser can’t store your changes. They last only while this tab is open.
                  </p>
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
              next={
                onward &&
                (() => {
                  carry.current = true
                  onward()
                })
              }
            />
          )}
          <button disabled={total < 2} onClick={() => step(1)} aria-label="Next climb">
            Next
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      {dialog}
    </dialog>
  )
}
