import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bookmark,
  Columns2,
  Compass,
  CornerDownLeft,
  MapPinned,
  Search,
  Shuffle,
  X,
} from 'lucide-react'
import {
  channel,
  channels,
  duration,
  groupBy,
  locationName,
  normalize,
  type Channel,
  type Climb,
} from './catalog'
import { useCatalogs } from './useCatalogs'
import { CatalogStatus } from './CatalogStatus'
import { correct, entryKey, lookup, highlights, uploadDates, type Entry } from './quickSearch'
import { number } from './here'
import { closeThen, useBack } from './useBack'
import { Grade, GradeCredit, Settled } from './ui'
import { blank, pages, type Page, type View } from './view'
import { SearchScope } from './Filters'
import './palette.css'

/** An option of the list, including the link that ends a channel's climbs. */
type Choice = { label: string; run: () => void; content: ReactNode }
type Group = { title: string; items: Choice[]; avatar?: string; first?: boolean }

function marked(label: string, words: string[]) {
  const parts: ReactNode[] = []
  let end = 0
  for (const [start, next] of highlights(label, words)) {
    parts.push(label.slice(end, start), <mark key={start}>{label.slice(start, next)}</mark>)
    end = next
  }
  return [...parts, label.slice(end)]
}

export function Palette({
  close,
  play,
  navigate,
  across,
  random,
  query,
  typed,
  localSearch,
  searchAll,
}: {
  close: () => void
  play: (climb: Climb) => void
  navigate: (page: Page, area?: string) => void
  across: (profile: Channel, query?: string, extra?: Partial<View>) => string
  random?: () => void
  query?: string
  /** The query was typed for this search, while it was still loading. */
  typed?: boolean
  localSearch: (text: string) => void
  /** Lists every climb on this channel that the search finds. */
  searchAll: (text: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useBack(close)
  const list = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const [text, setText] = useState(query ?? '')
  const [selected, select] = useState('')
  const status = useCatalogs()
  const { local, other, totals, found, places, words, areaFirst, actionFirst, namedElsewhere } = useMemo(
    () => lookup(text, status?.ready, selected),
    [text, status, selected],
  )
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    // What came along from the page goes with the next letter, if that starts something new.
    if (!typed && !matchMedia('(pointer: coarse)').matches) field.current!.select()
    const viewport = window.visualViewport
    const size = () => el.style.setProperty('--available', (viewport?.height ?? innerHeight) + 'px')
    size()
    viewport?.addEventListener('resize', size)
    return () => {
      viewport?.removeEventListener('resize', size)
      el.close()
    }
  }, [])

  const dates = useMemo(() => uploadDates([...local, ...other]), [local, other])
  const climb = ({ climb: c, channel: profile }: Entry): Choice => ({
    label: entryKey({ climb: c, channel: profile }),
    // Closing the video shows the same search there. Without one, the climb's area.
    run: () =>
      profile === channel
        ? play(c)
        : location.assign(
            across(profile, text, {
              ...blank,
              scope: text.trim() ? null : { kind: 'area', label: c.area },
            }) +
              '#climb/' +
              c.id,
          ),
    content: (
      <>
        <img className="jump-photo" src={c.small} alt="" style={{ objectPosition: c.crop }} />
        <span className="jump-text">
          <strong>{marked(c.name, words)}</strong>
          <small>
            {/* The heading above says so to those who see it. */}
            {profile !== channel && <span className="sr">{profile.name} · </span>}
            {marked(locationName(c), words)}
            {dates.has(entryKey({ climb: c, channel: profile })) &&
              ' · ' + dates.get(entryKey({ climb: c, channel: profile }))}
            {!c.chapter && ' · ' + duration(c.length)}
          </small>
          {c.chapter && (
            <small className="jump-collection">
              In {c.title} · {c.timed ? 'starts at ' + duration(c.start) : 'start unknown'}
            </small>
          )}
        </span>
        {c.grade && (
          <span className="jump-grade">
            <Grade grade={c.grade} from={c.gradeFrom} />
            <GradeCredit from={c.gradeFrom} />
          </span>
        )}
      </>
    ),
  })
  const actions = [
    ...pages.map((page, i) => {
      const Icon = [Compass, MapPinned, Columns2, Bookmark][i]
      return { label: 'Go to ' + page, run: () => navigate(page), icon: <Icon /> }
    }),
    ...(random ? [{ label: 'Random climb', run: random, icon: <Shuffle /> }] : []),
    ...channels
      .filter((p) => p !== channel)
      .map((profile) => ({
        label: 'Switch to ' + profile.name,
        run: () => location.assign(across(profile)),
        icon: <img src={profile.avatar} alt="" />,
      })),
  ]
    .filter(({ label }) => words.every((word) => normalize(label).includes(word)))
    .map(({ label, run, icon }) => ({
      label: 'action/' + label,
      run,
      content: (
        <>
          <span className="jump-icon">{icon}</span>
          <span className="jump-text">{marked(label, words)}</span>
        </>
      ),
    }))
  const areaChoices = places.map(({ label, count, detail, channel: profile }) => ({
    label: 'area/' + profile.key + '/' + label,
    run: () =>
      profile === channel
        ? navigate('Explore', label)
        : location.assign('?' + new URLSearchParams({ channel: profile.key, area: label })),
    content: (
      <>
        <span className="jump-icon">
          <MapPinned />
        </span>
        <span className="jump-text">
          <strong>{marked(label, words)}</strong>
          <small>
            {profile.name}
            {detail && <> · {marked(detail, words)}</>}
          </small>
        </span>
        <small>
          {count} {count === 1 ? 'climb' : 'climbs'}
        </small>
      </>
    ),
  }))
  /** A channel's climbs, ending with the way to all of them if some are left out. */
  const climbsOn = (profile: Channel, entries: Entry[]): Group => ({
    title: 'Climbs · ' + profile.name,
    avatar: profile.avatar,
    items: [
      ...entries.map(climb),
      ...(words.length && totals[profile.key] > entries.length
        ? [
            {
              label: 'all/' + profile.key,
              run: () =>
                profile === channel ? searchAll(text) : location.assign(across(profile, text, blank)),
              content: (
                <span className="jump-all">
                  All {number(totals[profile.key])} on {profile.name} <ArrowRight size={16} />
                </span>
              ),
            },
          ]
        : []),
    ],
  })
  const all: Group[] = [
    climbsOn(channel, local),
    { title: 'Areas', items: areaChoices, first: areaFirst },
    ...groupBy(other, (entry) => entry.channel.key).map(([key, entries]) => ({
      ...climbsOn(entries[0].channel, entries),
      first: namedElsewhere.has(key),
    })),
    { title: 'Actions', items: actions, first: actionFirst },
  ]
  const groups = all
    .filter((group) => group.items.length)
    .sort((a, b) => Number(b.first ?? false) - Number(a.first ?? false))
  /** Includes what the list leaves out. */
  const matches = found + actions.length
  const choices: Choice[] = groups.flatMap((group) => group.items)
  const index = Math.max(
    0,
    choices.findIndex((item) => item.label === selected),
  )
  const current = choices[index]
  useLayoutEffect(() => {
    if (!selected || !index) list.current!.scrollTop = 0
    else document.getElementById('jump-' + index)?.scrollIntoView({ block: 'nearest' })
  }, [index, selected, status])
  const none = !status?.loading && !status?.missing.length && !choices.length
  const correction = useMemo(() => (none ? correct(text) : ''), [none, text])
  const choose = (item: Choice) => {
    closeThen(close, item.run)
  }

  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label="Search all channels"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      onKeyDown={(e) => {
        if (e.key === '/') e.stopPropagation()
        if (e.key === 'Tab') {
          e.preventDefault()
          const controls = [...dialog.current!.querySelectorAll<HTMLElement>('input, button')]
          const i = controls.indexOf(e.target as HTMLElement)
          controls[(i + (e.shiftKey ? -1 : 1) + controls.length) % controls.length].focus()
        }
      }}
    >
      <div className="jump-field">
        <Search size={21} />
        <input
          ref={field}
          role="combobox"
          aria-label="Search all channels"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls="jump-results"
          aria-activedescendant={current ? 'jump-' + index : undefined}
          placeholder="Search all channels"
          spellCheck={false}
          autoComplete="off"
          enterKeyHint="go"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            select('')
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !choices.length) return
            if (e.key === 'Enter') {
              e.preventDefault()
              choose(current)
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length
              select(choices[next].label)
            }
          }}
        />
        <button onClick={close} aria-label="Esc, close search" aria-keyshortcuts="Escape">
          <kbd>Esc</kbd>
          <X size={20} />
        </button>
      </div>
      {query !== undefined && (
        <SearchScope
          global
          change={() => {
            closeThen(close, () => localSearch(text))
          }}
        />
      )}
      <div id="jump-results" ref={list} role="listbox" aria-label="Search results">
        {groups.map(({ title, avatar, items }) => (
          <div role="group" aria-label={title} key={title}>
            <h2 aria-hidden="true">
              {avatar && <img src={avatar} alt="" />}
              {title}
            </h2>
            {items.map((item) => {
              const i = choices.indexOf(item)
              return (
                <div
                  role="option"
                  aria-selected={i === index}
                  key={item.label}
                  id={'jump-' + i}
                  onMouseMove={() => select(item.label)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(item)}
                >
                  {item.content}
                  <CornerDownLeft size={16} />
                </div>
              )
            })}
          </div>
        ))}
      </div>
      <CatalogStatus status={status} />
      <Settled
        typed={text}
        text={
          !text.trim() || status?.loading
            ? ''
            : choices.length
              ? number(matches) + (matches === 1 ? ' match' : ' matches')
              : 'No matches across channels' + (correction && '. Did you mean ' + correction + '?')
        }
      />
      {none && (
        <div className="jump-empty">
          <strong>No matches across channels</strong>
          {correction ? (
            <p>
              Did you mean{' '}
              <button
                onClick={() => {
                  setText(correction)
                  field.current!.focus()
                }}
              >
                {correction}
              </button>
              ?
            </p>
          ) : (
            <p>Try a climb name, area or grade.</p>
          )}
        </div>
      )}
      <div className="jump-help">
        <kbd>
          <ArrowUp />
        </kbd>
        <kbd>
          <ArrowDown />
        </kbd>{' '}
        Move
        <kbd>
          <CornerDownLeft />
        </kbd>{' '}
        Open
        <span>All channels</span>
      </div>
    </dialog>
  )
}
