import { lazy, Suspense, type ReactNode, useId, useEffect, useRef, useState } from 'react'
import { Check, LockKeyhole, Pencil, Play, Star } from 'lucide-react'
import type { Climb } from './catalog'
import { overlaps, cueLimit, nextMove, type Crux } from './crux'
import { Editor, interval, time, type CueTools } from './Cruxes'
import { today, writePractice, type Marks, type useMarks } from './marks'
import type { Session } from './session'
import { lastAttempts } from './sessionStops'
import { dateLabel } from './ui'

type Props = { c: Climb; marks: Marks; keep: ReturnType<typeof useMarks>['keep'] }
export type VisitProps = Props & { finished: Session[] }
const Visits = lazy(() =>
  import('./Visits').catch(() => ({
    default: () => <p role="alert">Visits unavailable. Reload to try again.</p>,
  })),
)

export function focusProps({ c, marks, keep }: Props) {
  return {
    starred: nextMove(marks, c).move?.id,
    star: (item: Crux) =>
      keep((current) => {
        if (!overlaps(c, item)) return current
        const clear = nextMove(current, c).move?.id === item.id
        return writePractice(current, c.id, {
          kind: 'star',
          at: Date.now(),
          day: today(),
          move: clear ? '' : item.id,
          text: clear ? '' : item.cue,
        })
      }),
  }
}

export function Reminder({
  move,
  correction,
  replay,
  children,
  visits,
  label = 'Next attempt',
}: ReturnType<typeof nextMove> & {
  replay?: () => void
  label?: string
  children?: ReactNode
  visits?: VisitProps
}) {
  const tried = visits && lastAttempts(visits.finished, visits.c.id)
  if (!move && !correction && !tried) return null
  return (
    <section className="next-move" aria-label={label}>
      {move && (
        <div className="focus-move">
          <div>
            <b>
              <Star size={15} fill="currentColor" />
              The move <span>·</span> {interval(move)}
            </b>
            {move.cue.trim() && <strong>{move.cue}</strong>}
          </div>
          {replay && (
            <button
              className="tertiary"
              onClick={replay}
              aria-label={'Replay ' + interval(move) + ' at ½×'}
            >
              <Play size={15} fill="currentColor" />
              ½×
            </button>
          )}
        </div>
      )}
      {children}
      {correction && (
        <p role="status">
          <small>
            {correction.day === today() ? 'For today' : 'Last time'},{' '}
            <time dateTime={correction.day}>{dateLabel(correction.day)}</time>
          </small>
          {correction.text}
        </p>
      )}
      {tried && visits && (
        <Suspense fallback={null}>
          <Visits key={visits.c.id} {...visits} />
        </Suspense>
      )}
    </section>
  )
}

export type Prompt = { at: number; keyboard: boolean; move?: string }
export function Correction({
  c,
  keep,
  prompt,
  undo,
  close,
}: Pick<Props, 'c' | 'keep'> & { prompt: Prompt; undo?: () => void; close: () => void }) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  useEffect(() => {
    input.current?.closest('form')?.scrollIntoView({ block: 'nearest' })
  }, [])
  return (
    <form
      className="correction"
      onSubmit={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <label htmlFor={id}>
        Next try{' '}
        <small id={id + '-private'}>
          <LockKeyhole size={13} />
          Private
        </small>
      </label>
      <input
        id={id}
        ref={input}
        maxLength={cueLimit}
        autoFocus={prompt.keyboard}
        placeholder="Add a correction"
        autoComplete="off"
        aria-label="Next try"
        aria-describedby={id + '-private'}
        value={text}
        onChange={(e) => {
          const value = e.target.value
          setText(value)
          keep((current) =>
            writePractice(current, c.id, {
              kind: 'correction',
              at: prompt.at,
              day: today(new Date(prompt.at)),
              move: prompt.move ?? '',
              text: value,
            }),
          )
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            close()
          }
        }}
      />
      <button
        className={text.trim() ? 'primary' : 'tertiary'}
        aria-label={text.trim() ? 'Done with correction' : 'Not now, skip correction'}
      >
        {text.trim() ? (
          <>
            <Check size={16} />
            Done
          </>
        ) : (
          'Not now'
        )}
      </button>
      {undo && (
        <button type="button" className="tertiary undo-attempt" onClick={undo}>
          Undo attempt
        </button>
      )}
    </form>
  )
}

export function ViewerMove({
  c,
  marks,
  finished,
  keep,
  play,
  edit,
  editing,
  writeCrux,
  star,
  angle,
}: VisitProps & CueTools) {
  const pencil = useRef<HTMLButtonElement>(null)
  const [prompt, show] = useState<Prompt>()
  const button = useRef<HTMLButtonElement>(null)
  const focus = nextMove(marks, c, prompt?.at)
  const { move } = focus
  useEffect(() => {
    if (prompt && prompt.move !== focus.move?.id) show(undefined)
  }, [focus.move?.id])
  return (
    <div className="viewer-move">
      <Reminder
        {...focus}
        visits={{ c, marks, finished, keep }}
        replay={play && move ? () => play(move) : undefined}
      >
        {move && (
          <>
            <div className="move-tools">
              <button
                className="tertiary"
                ref={pencil}
                aria-expanded={editing === move.id}
                aria-label={'Edit crux at ' + time(move.start)}
                onClick={() => edit(editing === move.id ? '' : move.id)}
              >
                <Pencil size={15} /> Edit
              </button>
              <button
                className="tertiary"
                aria-label={'Unstar crux at ' + time(move.start)}
                onClick={() => star(move)}
              >
                <Star size={15} fill="currentColor" /> Unstar
              </button>
            </div>
            {angle(move)}
            {editing === move.id && (
              <div className="crux">
                <Editor
                  item={move}
                  c={c}
                  keyboard={false}
                  change={writeCrux}
                  close={() => {
                    pencil.current?.focus()
                    edit('')
                  }}
                />
              </div>
            )}
          </>
        )}
      </Reminder>
      {!prompt && (
        <button
          ref={button}
          className="tertiary"
          onClick={() => show({ at: Date.now(), keyboard: true, move: focus.move?.id })}
        >
          <Pencil size={15} />
          Add correction
        </button>
      )}
      {prompt && (
        <Correction
          {...{ c, keep, prompt }}
          close={() => {
            show(undefined)
            requestAnimationFrame(() => button.current?.focus())
          }}
        />
      )}
    </div>
  )
}
