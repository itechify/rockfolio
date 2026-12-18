import { memo, type RefObject } from 'react'
import { useScout } from './scout'
import { __iconData as Columns2 } from 'lucide-react/icons/columns-2'
import { __iconData as EyeOff } from 'lucide-react/icons/eye-off'
import { __iconData as MapPin } from 'lucide-react/icons/map-pin'
import { __iconData as Play } from 'lucide-react/icons/play'
import { duration, locationName, otherBeta, type Climb } from './catalog'
import { playback } from './features'
import { Photo } from './Photo'
import { Flipbook } from './Flipbook'
import { climbLink, compareLink, follow } from './share'
import { CruxHint, Grade, GradeCredit, Rating, SaveButton } from './ui'
import { icon } from './icons'

const scoutOnly = icon(EyeOff, 12)
const play = icon(Play, 10, { fill: 'white' })
const pin = icon(MapPin, 14)
const compare = icon(Columns2, 18)

export type RowActions = {
  play: (c: Climb, replace?: boolean, pair?: boolean) => void
  toggle: (c: Climb) => void
  focus: (c: Climb) => void
  hover: (id: string) => void
}
// New batches may arrive on scroll. Filtering a familiar climb out and back in should be instant.
const seen = new Set<string>()
function firstPaint(row: HTMLElement | null) {
  const id = row?.dataset.id
  if (!row || !id || seen.has(id)) return
  seen.add(id)
  row.dataset.arriving = ''
}

// Native lazy loading fetches over a dozen photographs on a small screen. Keep a few
// rows ahead of the scroll instead, leaving bandwidth for the map.
const observers = new WeakMap<Element, { observer: IntersectionObserver; images: number }>()
function watchPhoto(img: HTMLImageElement | null) {
  if (!img) return
  const root = img.closest('.results')!
  let group = observers.get(root)
  if (!group) {
    const observer = new IntersectionObserver(
      (entries, observer) => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting || !(target instanceof HTMLImageElement)) continue
          observer.unobserve(target)
          target.src = target.dataset.photo!
        }
      },
      { root, rootMargin: '300px 0px' },
    )
    group = { observer, images: 0 }
    observers.set(root, group)
  }
  group.images++
  group.observer.observe(img)
  return () => {
    group.observer.unobserve(img)
    if (--group.images === 0) {
      group.observer.disconnect()
      observers.delete(root)
    }
  }
}
function photo(c: Pick<Climb, 'crop' | 'small'>, priority: boolean) {
  const eager = priority || !window.IntersectionObserver
  // A failed priority image is hidden. When sorting defers it, observe a fresh, visible target.
  return (
    <Photo
      key={eager ? 'priority' : 'deferred'}
      decoding="async"
      style={{ objectPosition: c.crop }}
      {...(eager
        ? { src: c.small, fetchPriority: 'high' as const }
        : { 'data-photo': c.small, ref: watchPhoto })}
    />
  )
}

/** Memoized, since typing or moving between rows would otherwise draw every result again. */
export const Row = memo(function Row({
  c,
  priority,
  tabIndex,
  saved,
  over,
  paired,
  spot,
  away,
  note,
  actions,
}: {
  c: Climb
  priority: boolean
  tabIndex: number
  saved: boolean
  over: boolean
  paired: boolean
  /** Shown in place of the area when every row shares it. */
  spot: string
  /** Distance from the visitor, once known. */
  away: string
  /** What the visitor wrote about it. */
  note: string
  actions: RefObject<RowActions>
}) {
  const scout = useScout()
  const hidden = scout.only(c)
  const other = paired ? otherBeta(c) : c.timed && scout.partners(c)[0]
  return (
    <article
      ref={firstPaint}
      onPointerEnter={playback.preload}
      onPointerDown={playback.preload}
      data-id={c.id}
      className={over ? 'over' : ''}
      onFocus={(e) => {
        void playback.preload()
        actions.current.focus(c)
        if (e.target.matches(':focus-visible') && !document.documentElement.hasAttribute('data-pointer'))
          actions.current.hover(c.id)
      }}
      onBlur={() => actions.current.hover('')}
      // Scrolling with the keys can move a new row under a stationary pointer.
      onPointerMove={(e) => {
        if (!over && e.pointerType !== 'touch') actions.current.hover(c.id)
      }}
      onPointerLeave={() => {
        if (over) actions.current.hover('')
      }}
    >
      <a
        className="row"
        tabIndex={tabIndex}
        href={paired ? compareLink(c) : climbLink(c)}
        onClick={follow(() => actions.current.play(c))}
      >
        <span className={'thumbnail' + (paired ? ' split' : '')}>
          <Flipbook still={scout.still.has(c.videoId)} videoId={c.videoId}>
            {photo(c, priority)}
          </Flipbook>
          {paired && other && (
            <Flipbook
              still={hidden || scout.still.has(other.climb.videoId)}
              videoId={other.climb.videoId}
            >
              {photo(other.climb, priority)}
            </Flipbook>
          )}
          {(hidden || !paired || !other) && (
            <span className="duration" aria-hidden="true">
              {hidden ? (
                <>{scoutOnly} Beta hidden</>
              ) : (
                <>
                  {play}
                  {duration(c.length)}
                </>
              )}
            </span>
          )}
        </span>
        <span className="info">
          <strong>{c.name}</strong>{' '}
          <span className="place">
            {pin}
            {spot || locationName(c)}
            {away && ' · ' + away}
          </span>{' '}
          <span className="meta">
            {c.grade ? (
              <>
                <Grade grade={c.grade} from={c.gradeFrom} />
                <GradeCredit from={c.gradeFrom} />
              </>
            ) : (
              <span className="discipline">{c.type}</span>
            )}{' '}
            <Rating value={c.rating} /> {!scout.still.has(c.videoId) && <CruxHint c={c} />}
          </span>{' '}
          {!hidden && note && <span className="noted">{note}</span>}
        </span>
      </a>
      <SaveButton tabIndex={tabIndex} c={c} saved={saved} toggle={() => actions.current.toggle(c)} />
      {!paired && other && (
        <button
          className="compare-row"
          tabIndex={tabIndex}
          title="Compare both videos"
          aria-label={'Compare beta for ' + c.name}
          onClick={() => actions.current.play(c, false, true)}
        >
          {compare}
        </button>
      )}
    </article>
  )
})
