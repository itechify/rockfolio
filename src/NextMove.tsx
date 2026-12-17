import { useId, useEffect, useRef, useState } from 'react'
import { Check, LockKeyhole, Pencil, Play, Star } from 'lucide-react'
import type { Climb } from './catalog'
import { cueLimit, nextMove, type Crux } from './crux'
import { interval } from './Cruxes'
import { today, writePractice, type Marks, type useMarks } from './marks'
import { dateLabel } from './ui'

type Props = { c: Climb; marks: Marks; keep: ReturnType<typeof useMarks>['keep'] }
export type FocusProps = { starred?: string; star: (move: Crux) => void }
export function focusProps({ c, marks, keep }: Props): FocusProps {
  return {
    starred: nextMove(marks, c).move?.id,
    star: (item) =>
      keep((current) => {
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
  label = 'Next attempt',
}: ReturnType<typeof nextMove> & { replay?: () => void; label?: string }) {
  if (!move && !correction) return null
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
      {correction && (
        <p>
          <small>
            Last time, <time dateTime={correction.day}>{dateLabel(correction.day)}</time>
          </small>
          {correction.text}
        </p>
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

export function ViewerMove({ c, marks, keep }: Props) {
  const [prompt, show] = useState<Prompt>()
  const button = useRef<HTMLButtonElement>(null)
  const focus = nextMove(marks, c, prompt?.at)
  useEffect(() => {
    if (prompt && prompt.move !== focus.move?.id) show(undefined)
  }, [focus.move?.id])
  return (
    <div className="viewer-move">
      <Reminder {...focus} />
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
