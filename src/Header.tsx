import {
  BarChart3,
  Bookmark,
  Check,
  Columns2,
  Compass,
  ExternalLink,
  EyeOff,
  Info,
  MapPinned,
  Ruler,
  Search,
  Shuffle,
  Sparkles,
} from 'lucide-react'
import { scoutDefault, useScout } from './scout'
import { address } from './address'
import { channel, channels, catalogInfo, type Channel } from './catalog'
import { bothGrades, number, otherUnits, switchGrades, switchUnits } from './here'
import { follow } from './share'
import type { Message } from './Toast'
import { Dropdown } from './ui'
import { blank, pages, type Page, type View } from './view'
import { preparePage, playback } from './features'
import './quickJump.css'

export const mac = /Mac|iPhone|iPad/.test(navigator.platform)
export const shortcut = mac ? '⌘ K' : 'Ctrl K'
export function Header({
  page,
  saved,
  empty,
  nearest,
  say,
  navigate,
  along,
  across,
  random,
  search,
  shortcuts,
  about,
  updates,
  unseen,
}: {
  page: Page
  /** How many climbs are saved. */
  saved: number
  /** Nothing is listed, so there is nothing to pick from. */
  empty: boolean
  /** The list is in order of distance. */
  nearest: boolean
  say: (message: Message) => void
  navigate: (to: Page, patch?: Partial<View>) => void
  /** Filters that a page passes on to another. */
  along: (to: Page) => Partial<View>
  /** The same place on another channel. */
  across: (profile: Channel) => string
  random: () => void
  search: () => void
  shortcuts: () => void
  about: () => void
  updates: () => void
  unseen: boolean
}) {
  const { defaultOnly } = useScout()
  return (
    <header>
      <button className="brand" onClick={() => navigate('Explore')}>
        <img src="./icon.svg" alt="" />
        Rockfolio
      </button>
      <nav>
        {pages.map((p, i) => {
          const Icon = [Compass, MapPinned, Columns2, Bookmark][i]
          return (
            <a
              key={p}
              onPointerEnter={() => preparePage(p)}
              onPointerDown={() => preparePage(p)}
              onFocus={() => preparePage(p)}
              href={address({ ...blank, page: p, ...along(p) })}
              onClick={follow(() => navigate(p, along(p)))}
              aria-current={page === p ? 'page' : undefined}
            >
              <Icon size={18} />
              {p}
              {p === 'Saved' && saved > 0 && <small>{saved}</small>}
            </a>
          )
        })}
      </nav>
      <div className="header-tools">
        <button
          className="shortcut-hint"
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
          aria-haspopup="dialog"
          aria-keyshortcuts="?"
          onClick={shortcuts}
        >
          <kbd>?</kbd>
        </button>
        <button
          className="quick-jump"
          aria-label={'Search All channels ' + shortcut}
          aria-haspopup="dialog"
          aria-keyshortcuts="Control+k Meta+k"
          title={'Search all channels (' + shortcut + ')'}
          onClick={search}
        >
          <Search size={18} />
          <span>All channels</span> <kbd>{shortcut}</kbd>
        </button>
        <button
          className="random"
          onPointerEnter={playback.preload}
          onPointerDown={playback.preload}
          onFocus={playback.preload}
          onClick={random}
          disabled={empty}
          title="Random climb"
          aria-label="Random climb"
        >
          <Shuffle size={18} />
          <span>Random climb</span>
        </button>
      </div>
      <Dropdown
        kind="profile"
        name={'Switch Rockfolio, current channel ' + channel.name}
        label={
          <>
            <img src={channel.avatar} alt="" />
            <strong>{channel.name}</strong>
          </>
        }
      >
        <div className="channels">
          <h3>Switch Rockfolio</h3>
          {channels.map((profile) => {
            const { count, areas } = catalogInfo[profile.key]
            return (
              <a
                key={profile.key}
                href={profile === channel ? '?channel=' + profile.key : across(profile)}
                aria-current={profile === channel ? 'page' : undefined}
              >
                <img src={profile.avatar} alt="" />
                <span>
                  <b>{profile.name}</b>
                  <small>
                    {number(count)} climbs · {Object.keys(areas).length} areas
                  </small>
                </span>
                {profile === channel && <Check size={17} />}
              </a>
            )
          })}
        </div>
        <button onClick={updates} aria-haspopup="dialog">
          <span>
            What’s new
            {unseen && (
              <span className="updates-dot">
                <span className="sr">, unseen updates</span>
              </span>
            )}
          </span>
          <Sparkles size={16} />
        </button>
        <button onClick={about} aria-haspopup="dialog">
          About Rockfolio <Info size={16} />
        </button>
        <a href={channel.url} target="_blank" rel="noreferrer">
          YouTube channel <ExternalLink size={16} />
        </a>
        <button
          aria-pressed={defaultOnly}
          onClick={() => {
            const undo = scoutDefault(!defaultOnly)
            say({
              text: defaultOnly ? 'Videos show right away' : 'Videos hide until you reveal them',
              undo,
            })
          }}
        >
          <span>
            Scout only by default
            <small>Hide videos until you reveal them</small>
          </span>{' '}
          {defaultOnly ? <Check size={16} /> : <EyeOff size={16} />}
        </button>
        <button onClick={() => switchUnits(nearest)}>
          Use {otherUnits} <Ruler size={16} />
        </button>
        <button onClick={() => switchGrades(nearest)}>
          {bothGrades ? 'Hide' : 'Show'} European grades <BarChart3 size={16} />
        </button>
      </Dropdown>
    </header>
  )
}
