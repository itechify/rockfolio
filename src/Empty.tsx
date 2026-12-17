import { Bookmark, ChevronRight, CircleCheck, ListFilter } from 'lucide-react'
import { channel, channels, type Channel } from './catalog'
import { CatalogStatus, type Catalogs } from './CatalogStatus'
import { ImportMenu, type Bring } from './Transfer'
import { number } from './here'
import { savedFrom } from './marks'
import { isFiltered, type Page, type View } from './view'

/** A line that leads to another channel. */
export function OnChannel({
  profile,
  href,
  text,
  preposition = 'by',
}: {
  profile: Channel
  href: string
  text: string
  preposition?: 'on' | 'by'
}) {
  return (
    <a className="elsewhere" href={href}>
      <img src={profile.avatar} alt="" />
      <span>
        {text} {preposition} {profile.name}
      </span>
      <ChevronRight size={16} />
    </a>
  )
}
/** What other channels have for the same search. */
export type Elsewhere = { profile: Channel; count: number; href: string }[]
/** Each channel has its own saved climbs, which are easily taken for lost on another. */
export function SavedThere() {
  return channels
    .filter((profile) => profile !== channel && savedFrom(profile) > 0)
    .map((profile) => {
      const count = savedFrom(profile)
      return (
        <OnChannel
          key={profile.key}
          profile={profile}
          href={'?channel=' + profile.key + '&page=saved'}
          text={number(count) + ' saved ' + (count === 1 ? 'climb' : 'climbs')}
        />
      )
    })
}
/** What to do when nothing is listed. */
export function Empty({
  view,
  none,
  update,
  reset,
  toResults,
  navigate,
  say,
  bring,
  correction,
  wider,
  elsewhere,
  status,
}: {
  view: View
  /** Nothing is saved at all. */
  none: boolean
  update: (patch: Partial<View>) => void
  reset: () => void
  toResults: () => void
  navigate: (to: Page) => void
  /** A search that would find something. */
  correction: string
  /** How many climbs match outside the open place. */
  wider: number
  elsewhere: Elsewhere
  status: Catalogs
} & Bring) {
  const { page, show: part, list: shared } = view
  const tracked = page === 'Saved' && !shared
  const here = view.scope ? ' here' : ''
  return (
    <div className="empty">
      {page === 'Saved' && none && !shared ? (
        <>
          <Bookmark />
          <h2>Save your next climb</h2>
          <p>
            Bookmark climbs to keep them here. Mark your first send to start a calendar and share your
            season.
          </p>
          <SavedThere />
          <button onClick={() => navigate('Explore')}>Explore climbs</button>
          <ImportMenu {...{ say, bring }} />
        </>
      ) : tracked && part !== 'all' && !isFiltered({ ...view, scope: null }) ? (
        <>
          <CircleCheck />
          <h2>
            {part === 'sent'
              ? view.day
                ? 'No sends on this day'
                : 'Nothing sent' + here + ' yet'
              : 'Every saved climb' + here + ' is sent'}
          </h2>
          <p>
            {part === 'sent'
              ? view.day
                ? 'Clear the day to see sends from other dates.'
                : 'Choose the check beside a saved climb once you’ve done it.'
              : 'Save another climb to plan what’s next.'}
          </p>
          <button
            onClick={() => {
              update({ show: 'all', day: '' })
              toResults()
            }}
          >
            Show all saved climbs{here}
          </button>
          {part === 'sent' && <ImportMenu {...{ say, bring }} />}
        </>
      ) : (
        <>
          {!status?.loading && <ListFilter />}
          {(!status?.loading || elsewhere.length > 0) && (
            <h2>
              {elsewhere.length || status?.missing.length
                ? 'No matches on ' + channel.name
                : 'No matching climbs'}
            </h2>
          )}
          {elsewhere.map(({ profile, count, href }) => (
            <OnChannel key={profile.key} {...{ profile, href }} text={number(count)} preposition="on" />
          ))}
          <CatalogStatus status={status} />
          {!status?.loading &&
            (correction ? (
              <p>
                Did you mean{' '}
                <button
                  onClick={() => {
                    update({ q: correction })
                    toResults()
                  }}
                >
                  {correction}
                </button>
                ?
              </p>
            ) : (
              !elsewhere.length && !status?.missing.length && <p>Try a different area, name or grade.</p>
            ))}
          {wider > 0 && (
            <button
              onClick={() => {
                update({ scope: null })
                toResults()
              }}
            >
              Search everywhere
            </button>
          )}
          <button onClick={reset}>Clear filters</button>
        </>
      )}
    </div>
  )
}
