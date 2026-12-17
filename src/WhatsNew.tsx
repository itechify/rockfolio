import { useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Flag,
  ListPlus,
  Search,
  Timer,
  X,
} from 'lucide-react'
import { catalogInfo, channel, climbs, type Climb } from './catalog'
import type { Page, View } from './view'
import type { Feature, whatsNew } from './whatsNew'
import { Coach } from './Coach'
import './whatsNew.css'

const features = {
  tour: ['Map tour', 'Fly between crags and preview climbs.'],
  shortlist: ['Weekend shortlist', 'Compare grades and weather across crags.'],
  crux: ['Crux bookmarks', 'Save a tricky move and replay it at half speed.'],
  offline: ['Get ready offline', 'Keep maps and photos handy offline.'],
  session: ['Session mode', 'Track attempts and sends at the crag.'],
  search: ['Smarter search', 'Get a spelling hint when nothing matches.'],
  shortcuts: ['Keyboard shortcuts', 'Browse and save climbs without the mouse.'],
}
const { featured, top } = catalogInfo[channel.key]
const climb = climbs.find((c) => c.id === featured[0].id)!
const photos = {
  crux: [featured[0], Flag],
  shortlist: [featured[1], ListPlus],
  session: [featured[2], Timer],
} as const

function Illustration({ id }: { id: Feature }) {
  if (id === 'crux' || id === 'shortlist' || id === 'session') {
    const [photo, Icon] = photos[id]
    return (
      <>
        <img src={photo.small} style={{ objectPosition: photo.crop }} alt="" />
        <span>
          <Icon size={17} />
        </span>
      </>
    )
  }
  return (
    <svg viewBox="0 0 160 96" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
      <rect width="160" height="96" fill="#f3efdf" />
      <path fill="#a7c99a" d="M0 0H98C80 18 77 39 49 35S29 82 0 83ZM90 96C102 60 144 87 160 27V96Z" />
      <g fill="none" stroke="#686c66" strokeWidth="1" opacity=".24">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path
            key={i}
            transform={`translate(${i * 10} ${i * 9})`}
            d="M-54 62 C0 70 8 40 12 23 S55 34 62 7 Q69 -18 137 -48"
          />
        ))}
      </g>
      <path d="M12 108C69 65 83 109 114 43S155 22 175 9" fill="none" stroke="#a9d7e6" strokeWidth="10" />
      {id === 'tour' ? (
        <>
          <path
            d="M-8 26 Q10 20 30 58 C52 100 122 72 78 48 S97 9 128 30 Q151 50 166 49"
            stroke="#ed5122"
            strokeWidth="4"
            strokeDasharray="4 6"
            strokeLinecap="round"
            fill="none"
          />
          {[
            [30, 58],
            [128, 30],
          ].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="9" fill="#ed5122" stroke="white" strokeWidth="4" />
          ))}
          <circle cx="78" cy="48" r="22" fill="white" stroke="#ed5122" strokeWidth="3" />
          <clipPath id="tour-preview">
            <circle cx="78" cy="48" r="18" />
          </clipPath>
          <image
            href={featured[0].small}
            x="60"
            y="30"
            width="36"
            height="36"
            preserveAspectRatio="xMidYMid slice"
            clipPath="url(#tour-preview)"
          />
        </>
      ) : id === 'shortcuts' ? (
        <g transform="rotate(-9 80 48)">
          {['J', 'K', '?'].map((key, i) => (
            <g key={key} transform={`translate(${16 + i * 45} 26)`}>
              <rect y="5" width="39" height="40" rx="6" fill="#686c66" />
              <rect width="39" height="40" rx="6" fill={i === 2 ? '#21231f' : 'white'} />
              <text
                x="19.5"
                y="29"
                textAnchor="middle"
                fontWeight="750"
                fontSize="26"
                fill={i === 2 ? 'white' : '#21231f'}
              >
                {key}
              </text>
            </g>
          ))}
        </g>
      ) : (
        <>
          <circle cx="80" cy="48" r="33" fill="white" />
          {id === 'offline' ? (
            <Download x="59" y="27" size={42} color="#c73b14" />
          ) : (
            <Search x="59" y="27" size={42} color="#c73b14" />
          )}
        </>
      )}
    </svg>
  )
}

type Props = {
  entries: readonly (typeof whatsNew)[number][]
  demo?: Feature
  tourBlocked?: string
  show: (id?: Feature) => void
  close: () => void
  play: (c: Climb) => void
  navigate: (page: Page, patch?: Partial<View>) => void
  shortcuts: () => void
}

export function WhatsNew({ entries, close, demo, show, navigate, play, shortcuts, tourBlocked }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const [missing, setMissing] = useState<Feature>()
  useLayoutEffect(() => {
    const el = dialog.current
    if (!el) return
    el.showModal()
    return () => {
      el.close()
      if (document.activeElement === document.body)
        document.querySelector<HTMLButtonElement>('.profile .toggle')?.focus({ preventScroll: true })
    }
  }, [demo])

  function unavailable(id: Feature) {
    setMissing(id)
    show(undefined)
  }
  if (demo) return <Coach feature={demo} dismiss={close} unavailable={() => unavailable(demo)} />

  async function launch(id: Feature, button: HTMLButtonElement) {
    if (id === 'tour') {
      // Keep the sheet and the current page if the tour chunk isn't available offline.
      try {
        await import('./Tour')
      } catch {
        return unavailable(id)
      }
      if (!button.isConnected || button.disabled) return
    }
    show(id)
    switch (id) {
      case 'tour':
        return navigate('Explore')
      case 'shortlist':
        return navigate('Areas')
      case 'crux':
        return play(climb)
      case 'offline':
      case 'session':
        return navigate('Explore', { scope: { kind: 'area', label: climb.area || top[0] } })
      case 'search':
        // A misspelled local area demonstrates the correction without touching saved climbs.
        return navigate('Explore', { q: top[0] + top[0].slice(-1) })
      case 'shortcuts':
        return shortcuts()
    }
  }
  function go(to: number) {
    const card = strip.current!.children[to]
    card?.scrollIntoView({
      block: 'nearest',
      inline: 'start',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }

  return (
    <dialog
      ref={dialog}
      className="whats-new"
      aria-labelledby="updates-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Tab') return
        const buttons = [
          ...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'),
        ].filter((b) => b.getClientRects().length)
        const last = buttons[buttons.length - 1]
        if (
          e.shiftKey
            ? e.target === buttons[0] || e.target instanceof HTMLHeadingElement
            : e.target === last
        ) {
          e.preventDefault()
          ;(e.shiftKey ? last : buttons[0]).focus()
        }
      }}
    >
      <div className="updates-body">
        <div className="updates-title">
          <img src="./icon.svg" alt="" />
          <h2 id="updates-title" tabIndex={-1}>
            What’s new
          </h2>
          <button aria-label="Close What’s new" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <div
          className="updates-strip"
          ref={strip}
          onScroll={(e) => {
            const el = e.currentTarget
            const travel = el.scrollWidth - el.clientWidth
            if (travel > 0) setIndex(Math.round((el.scrollLeft / travel) * (entries.length - 1)))
          }}
        >
          {entries.map(({ id }) => {
            const [title, benefit] = features[id]
            const blocked = id === 'tour' && tourBlocked
            const reason = blocked || (missing === id && 'Preview unavailable. Reload to try again.')
            return (
              <section key={id} className="update-card" aria-labelledby={'feature-' + id}>
                <div className="update-art" aria-hidden="true">
                  <Illustration id={id} />
                </div>
                <div>
                  <h3 id={'feature-' + id}>{title}</h3>
                  <p id={'feature-' + id + '-detail'} aria-live="polite">
                    {reason || benefit}
                  </p>
                </div>
                <button
                  disabled={!!reason}
                  aria-describedby={'feature-' + id + '-detail'}
                  onClick={(e) => launch(id, e.currentTarget)}
                >
                  Show me<span className="sr"> {title}</span>
                  <ArrowRight size={16} />
                </button>
              </section>
            )
          })}
        </div>
        {entries.length > 1 && (
          <div className="updates-pager">
            <button aria-label="Previous feature" disabled={!index} onClick={() => go(index - 1)}>
              <ChevronLeft size={20} />
            </button>
            <span className="sr" aria-live="polite">
              {index + 1} of {entries.length}
            </span>
            {entries.map(({ id }, i) => (
              <i key={id} data-current={i === index} />
            ))}
            <button
              aria-label="Next feature"
              disabled={index === entries.length - 1}
              onClick={() => go(index + 1)}
            >
              <ChevronRight size={20} />
            </button>
          </div>
        )}
      </div>
    </dialog>
  )
}
