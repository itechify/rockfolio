import { ArrowRight, Bookmark, ChevronRight, CircleCheck, ListFilter, MapPin } from 'lucide-react'
import { channel, channels, type Channel, type Climb } from './catalog'
import { CatalogStatus, type Catalogs } from './CatalogStatus'
import { ImportMenu, type Bring } from './Transfer'
import { number } from './here'
import { Grade, GradeCredit, GradeSources } from './ui'
import { ranked, type Rescue } from './rescue'
import { savedFrom } from './marks'
import { isFiltered, type Page, type View } from './view'
import './empty.css'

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
export type Elsewhere = { profile: Channel; count: number; href: string; outside?: string }[]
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
  toResults,
  navigate,
  say,
  bring,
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
} & Bring) {
  const { page, show: part, list: shared } = view
  const tracked = page === 'Saved' && !shared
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
                            <button key={grade} onClick={() => apply({ grade, bucket: false })}>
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
                          .map(({ profile, count, href, outside }) => (
                            <OnChannel
                              key={profile.key}
                              {...{ profile, href }}
                              text={
                                (outside ? 'Outside ' + outside + ' · ' : '') +
                                (view.q.trim()
                                  ? number(count) + (count === 1 ? ' recording' : ' recordings')
                                  : countLabel(count))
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
                  {tracked && view.q
                    ? 'Try a climb name, note, correction or timed cue.'
                    : 'Try a different area, name or grade.'}
                </p>
              </>
            )
          )}
          <CatalogStatus status={status} />
        </>
      )}
    </div>
  )
}
