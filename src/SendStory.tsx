import { useLayoutEffect, useRef, useState } from 'react'
import { useScout } from './scout'
import { CircleCheck, LockKeyhole, Share2 } from 'lucide-react'
import { type Climb } from './catalog'
import { interval } from './Cruxes'
import type { Marks } from './marks'
import { Reminder } from './NextMove'
import type { Session } from './session'
import { sendStory, storyDate, tries } from './story'
import { Grade, GradeCredit } from './ui'
import './story.css'

export function SendStory({
  c,
  marks,
  sessions,
  close,
}: {
  c: Climb
  marks: Marks
  sessions: Session[]
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  const [area, setArea] = useState(false)
  const [includeCues, setIncludeCues] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const scout = useScout()
  const { timeline, attempts, summary, move, cues, note } = sendStory(
    c,
    scout.still.has(c.videoId) ? { ...marks, practice: undefined, cruxes: undefined, notes: {} } : marks,
    sessions,
  )
  const thin = !attempts && timeline.length === 1 && !timeline[0].corrections.length
  const knownArea = c.area && c.area !== 'Area unknown' && c.area !== 'Multiple areas'
  const cue = move?.cue.trim()
  async function share() {
    setBusy(true)
    setFailed(false)
    try {
      const { shareStory } = await import('./seasonCard')
      const { name, grade, gradeFrom, thumb, small, crop } = c
      await shareStory({
        name,
        grade,
        gradeFrom,
        thumb,
        small,
        crop,
        summary,
        area: area ? c.area : '',
        cue: includeCues ? cue : undefined,
      })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      className="send-story"
      aria-label={'Send story for ' + c.name}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="story-scroll" tabIndex={0} role="region" aria-label="Climb history">
        <div className="story-hero">
          <img
            src={c.thumb}
            alt=""
            style={{ objectPosition: c.crop }}
            onError={(e) => {
              const img = e.currentTarget
              if (img.src.includes('/small/')) img.hidden = true
              else img.src = c.small
            }}
          />
          <span className="story-private">
            <LockKeyhole size={14} /> Private story
          </span>
          <h2>{c.name}</h2>
          <div className="story-place">
            {c.grade && (
              <>
                <Grade grade={c.grade} from={c.gradeFrom} />
                <GradeCredit from={c.gradeFrom} />
              </>
            )}
            {knownArea && <span>{c.area}</span>}
          </div>
        </div>
        <div className="story-content">
          <p className="story-summary">
            {thin && <CircleCheck size={22} />}
            {summary}
          </p>
          <Reminder move={move} correction={undefined} label="Starred move" />
          {!thin && (
            <ol>
              {timeline.map(({ day, attempts, milestone, corrections }, i) => (
                <li key={day} style={{ animationDelay: Math.min(i, 6) * 55 + 'ms' }}>
                  <div className="story-day">
                    {milestone ? <CircleCheck size={22} /> : <i />}
                    <div>
                      {milestone && <strong>{milestone}</strong>}
                      <time dateTime={day || undefined}>{storyDate(day)}</time>
                    </div>
                    {attempts > 0 && (
                      <span>
                        {attempts <= 8 && <b aria-hidden="true" style={{ width: attempts * 6 }} />}
                        {tries(attempts)}
                      </span>
                    )}
                  </div>
                  {corrections.map((text, index) => (
                    <p key={index}>
                      <small>Correction · </small>
                      {text}
                    </p>
                  ))}
                </li>
              ))}
            </ol>
          )}
          {note && <p className="story-note">{note}</p>}
          {cues.length > 0 && (
            <section className="story-cues" aria-label="Video cues">
              <h3>Video cues</h3>
              {cues.map((move) => (
                <p key={move.id}>
                  <span>{interval(move)}</span>
                  {move.cue || 'Crux'}
                </p>
              ))}
            </section>
          )}
        </div>
      </div>
      <div className="story-share">
        {(knownArea || cue) && (
          <div className="story-options">
            Include in image
            {knownArea && (
              <label>
                <input type="checkbox" checked={area} onChange={(e) => setArea(e.target.checked)} /> Area
              </label>
            )}
            {cue && (
              <label title="Only the starred move’s text">
                <input
                  type="checkbox"
                  checked={includeCues}
                  onChange={(e) => setIncludeCues(e.target.checked)}
                />{' '}
                Cues
              </label>
            )}
          </div>
        )}
        {failed && <p role="alert">Couldn’t make your image. Try again.</p>}
        <div>
          <button className="secondary" aria-label="Close story" onClick={close}>
            Close
          </button>
          <button className="primary" disabled={busy} onClick={share}>
            <Share2 size={17} /> {busy ? 'Making image…' : 'Share story'}
          </button>
        </div>
      </div>
    </dialog>
  )
}
