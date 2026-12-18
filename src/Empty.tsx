import { ArrowRight, Bookmark, ChevronRight, ListFilter, MapPin } from 'lucide-react'
import { channel, channels, type Channel, type Climb } from './catalog'
import { CatalogStatus, type Catalogs } from './CatalogStatus'
import type { ReactNode } from 'react'
import { number } from './here'
import { Grade, GradeCredit, GradeSources } from './ui'
import { ranked, type Rescue } from './rescue'
import { savedFrom } from './marks'
import type { Page, View } from './view'
import './empty.css'

/** A line that leads to another channel. */
function OnChannel({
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
export type Elsewhere = {
  profile: Channel
  count: number
  href: string
  outside?: string
  within?: string
}[]
/** Each channel has its own saved climbs, which are easily taken for lost on another. */
function SavedThere() {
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
          preposition="on"
        />
      )
    })
}
/** How many climbs are saved on each of the other channels that have any. */
export const savedElsewhere = () =>
  channels
    .filter((profile) => profile !== channel)
    .map((profile) => ({ profile, count: savedFrom(profile) }))
    .filter(({ count }) => count > 0)
/**
 * Whose saved climbs the count is about, and how many wait on other channels. One line below the
 * count, beside the sort menu, so that the first climb stays where it is.
 */
export function SavedHere({ others }: { others: ReturnType<typeof savedElsewhere> }) {
  const several = others.length > 1
  return (
    <>
      {/* The counts of several channels take the whole line, so the name goes beside the title. */}
      {several && <span className="saved-on">on {channel.name}</span>}
      <p className="saved-here">
        {!several && <span>On {channel.name}</span>}
        {others.map(({ profile, count }) => (
          <a
            key={profile.key}
            href={'?channel=' + profile.key + '&page=saved'}
            title={number(count) + ' saved on ' + profile.name}
          >
            <img src={profile.avatar} alt="" />
            {/* The same mark as on a saved climb says what is counted, as long as there is room for it. */}
            {several && others.length < 4 && <Bookmark size={12} fill="currentColor" />}
            <span>
              {number(count)}
              <span className="sr"> saved {count === 1 ? 'climb' : 'climbs'}</span>
              {others.length === 1 ? (
                ' on ' + profile.name
              ) : (
                <span className="sr"> on {profile.name}</span>
              )}
            </span>
          </a>
        ))}
      </p>
    </>
  )
}
/** More climbs in the open area, after the last one on this channel. */
export function MoreHere({ elsewhere, status }: { elsewhere: Elsewhere; status: Catalogs }) {
  return (
    <>
      <CatalogStatus status={status} />
      {elsewhere.map(({ profile, count, href }) => (
        <OnChannel
          key={profile.key}
          {...{ profile, href }}
          text={number(count) + ' more ' + (count === 1 ? 'climb' : 'climbs') + ' here'}
        />
      ))}
    </>
  )
}
/** What to do when nothing is listed. */
export function Empty({
  view,
  none,
  update,
  toResults,
  navigate,
  imports,
  suggestions,
  onMap,
  elsewhere,
  status,
}: {
  view: View
  /** Nothing is saved at all. */
  none: boolean
  update: (patch: Partial<View>) => void
  toResults: () => void
  navigate: (to: Page) => void
  suggestions: Rescue
  onMap: (climb: Climb) => void
  elsewhere: Elsewhere
  status: Catalogs
  imports: ReactNode
}) {
  const { page, list: shared } = view
  const here = view.scope ? ' here' : ''
  const kinds = ranked(suggestions, view, elsewhere.length)
  const { correction, grades, relax, nearby } = suggestions
  function apply(patch: Partial<View>) {
    update(patch)
    toResults()
  }
  const countLabel = (n: number) => number(n) + (n === 1 ? ' climb' : ' climbs')
  return (
    <div className="empty">
      {page === 'Saved' && none && !shared ? (
        <>
          <Bookmark />
          <h2>Save your next climb</h2>
          <p>Tap the bookmark on a climb to keep it here.</p>
          <SavedThere />
          <button onClick={() => navigate('Explore')}>Explore climbs</button>
          {imports}
        </>
      ) : (
        <>
          {kinds.length ? (
            <div className="rescue">
              {kinds.map((kind) => {
                switch (kind) {
                  case 'spelling':
                    return (
                      <p key={kind}>
                        Did you mean{' '}
                        <button onClick={() => apply({ q: correction })}>{correction}</button>?
                      </p>
                    )
                  case 'grades':
                    return (
                      <section key={kind}>
                        <h2>Closest grades{here}</h2>
                        <div className="rescue-grades">
                          {grades.map(({ grade, items }) => (
                            <button key={grade} onClick={() => apply({ grade })}>
                              <strong>{grade}</strong> · {countLabel(items.length)}
                            </button>
                          ))}
                        </div>
                        <GradeSources items={grades.flatMap((g) => g.items)} />
                      </section>
                    )
                  case 'relax':
                    return (
                      <button className="relax" key={kind} onClick={() => apply(relax.patch)}>
                        {relax.label} <ArrowRight size={16} /> {countLabel(relax.count)}
                      </button>
                    )
                  case 'outside':
                    return (
                      <section key={kind}>
                        <div className="rescue-heading">
                          {!!nearby.length && <h2>Nearest matches</h2>}
                          <button onClick={() => apply({ scope: null })}>Search everywhere</button>
                        </div>
                        {nearby.map(({ c, distance }) => (
                          <button className="rescue-climb" key={c.id} onClick={() => onMap(c)}>
                            <img src={c.small} alt="" style={{ objectPosition: c.crop }} />
                            <span>
                              <span className="rescue-name">
                                <strong>{c.name}</strong>
                                <span className="rescue-grade">
                                  {c.grade ? <Grade grade={c.grade} from={c.gradeFrom} /> : 'Ungraded'}
                                  <GradeCredit from={c.gradeFrom} />
                                </span>
                              </span>
                              <span>
                                {distance &&
                                  (distance.startsWith('Within') ? distance : distance + ' away') +
                                    ' · '}
                                {c.area}
                                {!c.precise && ' · Approximate'}
                              </span>
                              <span className="rescue-map">
                                <MapPin size={15} /> Show on map
                              </span>
                            </span>
                          </button>
                        ))}
                      </section>
                    )
                  case 'channels':
                    return (
                      <section key={kind}>
                        <h2>{view.scope ? 'On other channels' : 'No matches on ' + channel.name}</h2>
                        {elsewhere
                          .slice()
                          .sort((a, b) => Number(!!a.outside) - Number(!!b.outside) || b.count - a.count)
                          .map(({ profile, count, href, outside, within }) => (
                            <OnChannel
                              key={profile.key}
                              {...{ profile, href }}
                              text={
                                (outside
                                  ? 'Outside ' + outside + ' · '
                                  : within
                                    ? 'In ' + within + ' · '
                                    : '') + countLabel(count)
                              }
                              preposition="on"
                            />
                          ))}
                      </section>
                    )
                }
              })}
            </div>
          ) : (
            !status?.loading && (
              <>
                <ListFilter />
                <h2>
                  {status?.missing.length ? 'No matches on ' + channel.name : 'No matching climbs'}
                </h2>
                <p>
                  {page === 'Saved' && !shared && view.q
                    ? 'Try a climb name, note or timed cue.'
                    : 'Try a different area, name or grade.'}
                </p>
              </>
            )
          )}
          <CatalogStatus status={status} />
          {/* Only the number of saves there. The search may hold a private note, so it stays here. */}
          {page === 'Saved' && !shared && view.q && <SavedThere />}
        </>
      )}
    </div>
  )
}
