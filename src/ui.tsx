import { VideoCruxes } from './marks'
import { chapterCues, cruxCount } from './crux'
import {
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { __iconData as BookOpen } from 'lucide-react/icons/book-open'
import { __iconData as Bookmark } from 'lucide-react/icons/bookmark'
import { __iconData as Star } from 'lucide-react/icons/star'
import { ratingName, type Climb } from './catalog'
import { american, european } from './grades'
import { Photo } from './Photo'
import { bothGrades, english } from './here'
import { icon } from './icons'

// Shared by every row and area card.
const gradeBook = icon(BookOpen, 13, { 'aria-hidden': 'true' })
const stars = [0, 1, 2].map((key) => icon(Star, 15, { key, fill: 'currentColor', strokeWidth: 1.5 }))
const save = icon(Bookmark, 19)
const unsave = icon(Bookmark, 19, { fill: 'currentColor' })

/** A saved photo, falling back to the smaller copy seen in the index. */
export function OfflinePoster({
  climb,
  alt,
}: {
  climb: Pick<Climb, 'videoId' | 'small' | 'crop'>
  alt: string
}) {
  return (
    <Photo
      key={climb.videoId}
      src={'./thumbs/' + climb.videoId + '.webp'}
      alt={alt}
      style={{ objectPosition: climb.crop }}
      fallback={climb.small}
    />
  )
}

/** The V grade that the filter lists a Fontainebleau one under, or a European one on request. */
const inOtherWords = (grade: string) => american(grade) || (bothGrades && european(grade)) || ''
export function GradeSources({ items }: { items: Climb[] }) {
  const graded = items.filter((c) => c.grade)
  const sources = [...new Set(graded.map((c) => c.gradeFrom).filter(Boolean))]
  if (!sources.length) return null
  return (
    <small className="grade-sources">
      {graded.some((c) => !c.gradeFrom) ? 'Additional grades from ' : 'Grades from '}
      {sources.join(', ')}
    </small>
  )
}
/** A book distinguishes a sourced grade even where only the badge fits. */
export function Grade({ grade, from }: { grade: string; from?: string }) {
  const other = inOtherWords(grade)
  return (
    <span className="grade" title={from && 'Grade from ' + from}>
      {grade}
      {other && <small> {other}</small>}
      {from && (
        <>
          {gradeBook}
          <span className="sr"> Grade from {from}</span>
        </>
      )}
    </span>
  )
}
/** Grade already names the source for screen readers. */
export function GradeCredit({ from }: { from?: string }) {
  return from ? (
    <span className="grade-credit" aria-hidden="true">
      {from}
    </span>
  ) : null
}
/** The same as plain text. */
export const gradeText = (grade: string) => [grade, inOtherWords(grade)].filter(Boolean).join(' · ')
/** For a grade drawn over a photo, which a screen reader should reach after the name. */
export function SpokenGrade({ climb }: { climb: Pick<Climb, 'grade' | 'gradeFrom'> }) {
  if (!climb.grade) return null
  return (
    <span className="sr">
      {' '}
      {gradeText(climb.grade)}
      {climb.gradeFrom && ', grade from ' + climb.gradeFrom}
    </span>
  )
}
export function Rating({ value }: { value: number | null }) {
  // Most climbs on some channels have none, and saying so on each would hide those that do.
  if (value === null) return null
  if (value === 4)
    return (
      <span className="classic">
        <span aria-hidden="true">🌟</span> Classic
      </span>
    )
  if (value === 0) return <span className="unrated">No stars</span>
  return (
    <span className="stars" role="img" aria-label={ratingName(value)}>
      {stars.slice(0, value)}
    </span>
  )
}
/**
 * Says a changing count politely once it has settled, rather than at every keystroke.
 * Nothing is said while focus is on `heard`, which reads the same thing out already.
 */
export function Settled({
  text,
  typed,
  heard,
}: {
  text: string
  /** What the visitor is typing, which holds the count back until they pause. */
  typed?: string
  heard?: RefObject<HTMLElement | null>
}) {
  const [said, say] = useState('')
  const last = useRef(text)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (text === last.current) return
      last.current = text
      say(heard?.current && heard.current === document.activeElement ? '' : text)
    }, 700)
    return () => clearTimeout(timer)
  }, [text, typed])
  return (
    <span className="sr" role="status">
      {said}
    </span>
  )
}
/** Near the bottom of the list, a menu would open out of sight. */
function reveal(menu: HTMLElement | null) {
  if (menu?.closest('.results')) menu.scrollIntoView({ block: 'nearest' })
}
/**
 * Closes a menu on a press outside it. Safari gives a pressed button no focus, so a menu can be open
 * without holding it, and losing it can be a press on the menu's own button.
 * @returns What tells when the keyboard moves on.
 */
export function useOutside(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  const leave = useEffectEvent(close)
  useEffect(() => {
    if (!open) return
    const press = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) leave()
    }
    document.addEventListener('pointerdown', press, true)
    return () => document.removeEventListener('pointerdown', press, true)
  }, [open])
  return (e: FocusEvent) => {
    const to = e.relatedTarget
    // What holds the menu takes the focus from a pressed button, and nothing has been left.
    if (to && !e.currentTarget.contains(to) && !to.contains(e.currentTarget)) close()
  }
}
export function Dropdown({
  label,
  name,
  children,
  kind = '',
  active = false,
  stay = false,
}: {
  label: ReactNode
  name?: string
  children: ReactNode
  kind?: string
  active?: boolean
  /** Keep the menu open after a choice. */
  stay?: boolean
}) {
  const [open, set] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const ref = useRef<HTMLDivElement>(null)
  const left = useOutside(ref, open, () => set(false))
  return (
    <div
      ref={ref}
      className={'dropdown ' + kind}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation()
          set(false)
          btn.current?.focus()
        }
      }}
      onBlur={left}
    >
      <button
        ref={btn}
        aria-label={name || undefined}
        className={'toggle ' + (active ? 'applied' : '')}
        aria-expanded={open}
        onClick={(e) => {
          // Safari doesn't, and then Escape wouldn't reach the menu.
          e.currentTarget.focus()
          set(!open)
        }}
      >
        {label}
        <ChevronDown size={15} />
      </button>
      {open && (
        <div
          ref={reveal}
          className="popover"
          tabIndex={-1}
          onClick={(e) => {
            if (stay || !(e.target as Element).closest('button,a')) return
            set(false)
            btn.current?.focus()
          }}
        >
          {children}
        </div>
      )}
    </div>
  )
}
export function Options({
  values,
  selected,
  choose,
}: {
  values: string[]
  selected: string
  choose: (s: string) => void
}) {
  return values.map((label, i) => (
    <button
      key={label}
      aria-pressed={selected === label}
      onClick={() => choose(i === 0 && label.startsWith('All ') ? '' : label)}
    >
      {label}
      {selected === label && <Check size={16} />}
    </button>
  ))
}
/** "Dec 16", with the year unless it is this one. */
export function dateLabel(date: string) {
  const day = new Date(date + 'T12:00')
  const year = day.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
  return day.toLocaleDateString(english, { month: 'short', day: 'numeric', year })
}
export type SaveProps = { saved: boolean; toggle: () => void }
export function SaveButton({
  c,
  saved,
  toggle,
  large = false,
  tabIndex,
}: SaveProps & { c: Climb; large?: boolean; tabIndex?: number }) {
  return (
    <button
      className={'save ' + (saved ? 'marked' : '')}
      tabIndex={tabIndex}
      aria-label={large ? undefined : 'Save ' + c.name}
      title={saved ? 'Remove from saved' : 'Save climb'}
      aria-pressed={saved}
      onClick={toggle}
    >
      {saved ? unsave : save}
      {large && (saved ? 'Saved' : 'Save')}
    </button>
  )
}
export function CruxHint({ c }: { c: Climb }) {
  const count = chapterCues(c, useContext(VideoCruxes)).length
  return count ? <small className="crux-hint">{cruxCount(count)}</small> : null
}

/** A button that removes its own row or column takes the focus with it. Goes on to the next one, or to
 * the number of results after the last. */
export function focusNext(button: Element, selector: string) {
  const at = [...document.querySelectorAll(selector)].indexOf(button)
  let frames = 30
  requestAnimationFrame(function find() {
    if (button.isConnected && --frames) return void requestAnimationFrame(find)
    const left = document.querySelectorAll<HTMLElement>(selector)
    const next = left[Math.min(at, left.length - 1)] ?? document.querySelector('.summary h1')
    next?.focus({ preventScroll: true })
  })
}
