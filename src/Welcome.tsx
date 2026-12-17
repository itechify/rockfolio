import { useLayoutEffect, useRef } from 'react'
import { ArrowUpDown, ChevronRight, Columns2, Film, Search, X } from 'lucide-react'
import { channel, channels, groupBy, portfolios, type Channel } from './catalog'
import { shortcut } from './Header'
import { number } from './here'
import { follow } from './share'
import { sorts } from './view'
import './welcome.css'

function preview(profile: Channel) {
  const entries = portfolios[profile.key]
  const places = groupBy(
    entries.filter((c) => c.point),
    (c) => c.area,
  ).sort((a, b) => b[1].length - a[1].length)
  return {
    profile,
    count: entries.length,
    places: places.length,
    highlights: places
      .slice(0, 3)
      .map(([area]) => area)
      .join(' · '),
    photos: [...entries].sort(sorts.Featured).slice(0, 3),
  }
}
const cards = channels.map(preview)
const total = cards.reduce((sum, card) => sum + card.count, 0)

export function Welcome({ close, across }: { close: () => void; across: (profile: Channel) => string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => {
      el.close()
      if (document.activeElement === document.body)
        document.querySelector<HTMLButtonElement>('.profile .toggle')?.focus({ preventScroll: true })
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      className="welcome"
      aria-labelledby="welcome-title"
      aria-describedby="welcome-intro"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      onKeyDown={(e) => {
        if (e.key === '/') e.stopPropagation()
        if (e.key !== 'Tab') return
        const items = e.currentTarget.querySelectorAll<HTMLElement>('a, button')
        const first = items[0]
        const last = items[items.length - 1]
        if (
          e.shiftKey ? e.target === first || e.target instanceof HTMLHeadingElement : e.target === last
        ) {
          e.preventDefault()
          ;(e.shiftKey ? last : first).focus()
        }
      }}
    >
      <div className="welcome-body">
        <div className="welcome-heading">
          <h2 id="welcome-title" tabIndex={-1}>
            <img src="./icon.svg" alt="" />
            Rockfolio
          </h2>
          <button onClick={close}>
            Just explore <X size={17} />
          </button>
        </div>
        <p id="welcome-intro">
          Explore {number(total)} climbs on video, find crags on the map and log your sends.
        </p>
        <h3>Pick a channel</h3>
        <div className="welcome-grid">
          {cards.map(({ profile, count, places, highlights, photos }) => (
            <a
              key={profile.key}
              href={profile === channel ? '?channel=' + profile.key : across(profile)}
              onClick={
                profile === channel && !location.search && !location.hash ? follow(close) : undefined
              }
            >
              <span className="welcome-photos">
                {photos.map((c) => (
                  <img key={c.id} src={c.small} alt="" style={{ objectPosition: c.crop }} />
                ))}
              </span>
              <span className="welcome-profile">
                <img src={profile.avatar} alt="" />
                <span>
                  <strong>{profile.name}</strong>
                  {number(count)} climbs · {number(places)} places
                </span>
                <ChevronRight size={18} />
              </span>
              <span className="welcome-places">{highlights}</span>
            </a>
          ))}
        </div>
        <ul className="welcome-tips">
          <li>
            <Search />
            <span className="welcome-desktop">
              <b>{shortcut}</b> searches all channels
            </span>
            <span className="welcome-phone">Tap Search to jump to any climb</span>
          </li>
          <li>
            <Columns2 />
            Compare beta across channels
          </li>
          <li className="welcome-desktop">
            <Film />
            Pick a video from Up next
          </li>
          <li className="welcome-phone">
            <ArrowUpDown />
            Swipe up for the next video
          </li>
        </ul>
      </div>
    </dialog>
  )
}
