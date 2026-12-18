import { useLayoutEffect, useRef } from 'react'
import { ArrowRight, ArrowUpDown, ChevronRight, Columns2, Flag, Search } from 'lucide-react'
import { catalogInfo, channel, channels, type Channel } from './catalog'
import { shortcut } from './Header'
import { number } from './here'
import { follow } from './share'
import { closeThen, useBack } from './useBack'
import './welcome.css'

/** From the directory built with the site, so the other channels needn't load first. */
function preview(profile: Channel) {
  const { count: climbs, areas, top, featured } = catalogInfo[profile.key]
  // As many as the channel's Areas page lists, with or without a place on the map.
  const count = Object.keys(areas).length
  return { profile, climbs, areas: count, highlights: top.join(' · '), photos: featured }
}
const cards = channels.map(preview)
const total = cards.reduce((sum, card) => sum + card.climbs, 0)

export function Welcome({
  close,
  across,
  again,
}: {
  close: () => void
  across: (profile: Channel) => string
  /** Opened from the menu, over a page that is already in use. */
  again: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useBack(close)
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
        </div>
        <p id="welcome-intro">
          Explore {number(total)} climbs on video, find areas on the map and save the ones you want to
          try.
        </p>
        <button className="welcome-start primary" onClick={close}>
          <span>{again ? 'Keep exploring' : 'Just explore'}</span>
          <small>
            {again ? 'You’re on' : 'Start with'} {channel.name} ·{' '}
            {number(catalogInfo[channel.key].count)} climbs
          </small>
          <ArrowRight size={18} />
        </button>
        <h3>Pick a channel</h3>
        <div className="welcome-grid">
          {cards.map(({ profile, climbs, areas, highlights, photos }) => (
            <a
              key={profile.key}
              href={profile === channel ? '?channel=' + profile.key : across(profile)}
              onClick={(e) => {
                const { href } = e.currentTarget
                const here = profile === channel && !location.search && !location.hash
                follow(() => (here ? close() : closeThen(close, () => location.assign(href))))(e)
              }}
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
                  <span className="welcome-count">{number(climbs)} climbs ·</span>{' '}
                  <span className="welcome-count">{number(areas)} areas</span>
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
            <span className="welcome-phone">Tap the search field for All channels</span>
          </li>
          <li>
            <Columns2 />
            Compare beta across channels
          </li>
          <li className="welcome-desktop">
            <Flag />
            Loop a crux at half speed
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
