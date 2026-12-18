// Saves live in one browser. These move them to another or bring them in from Mountain Project, and say
// when this browser will not keep them.
import { useRef, useState, type ReactNode } from 'react'
import { useScout } from './scout'
import {
  Check,
  ChevronDown,
  ClipboardPaste,
  Download,
  FileUp,
  Import,
  Link2,
  MonitorSmartphone,
  Share2,
  X,
} from 'lucide-react'
import { channel, channels, climbs, loadAll, portfolios, type Climb } from './catalog'
import { gains, importPreview, joinMarks, shelfOf, takeBack, type Marks } from './marks'
import { sharesNatively } from './share'
import type { Message } from './Toast'
import { interval } from './Cruxes'
import { Dropdown } from './ui'

/** The part of a link that holds a list. Only this page ever opens it, whatever site it names. */
function listIn(text: string) {
  try {
    // Share sheets and messages put words around a link.
    const { search, hash } = new URL(text.match(/https?:\/\/\S+/i)![0])
    return /[?&#]list=/.test(search + hash) ? search + hash : ''
  } catch {
    return ''
  }
}
/**
 * Open a list that was copied elsewhere. An app on an iPhone's Home Screen needs this, since links
 * open in Safari, which keeps separate saves.
 */
export async function pasteLink(say: (text: string) => void) {
  let list = ''
  try {
    list = listIn(await navigator.clipboard.readText())
  } catch {
    /* The browser or the visitor said no, so ask for it by hand. */
  }
  if (!list) {
    const typed = prompt('Paste the link from your other device')
    if (typed === null) return
    list = listIn(typed)
  }
  if (list) location.assign(location.pathname + list)
  else say('That link has no saves. On the device that has them, choose Manage, then My other device.')
}

/**
 * Read the ticks or to-dos someone exported from Mountain Project. That covers everything they have
 * climbed, so it goes to every channel.
 */
export async function bringTicks(file: File, keep: (change: (marks: Marks) => Marks) => void) {
  const wrong: Message = { text: 'That isn’t a file of ticks or to-dos from Mountain Project.' }
  let reader: typeof import('./ticks')
  let text: string
  try {
    ;[reader, text] = await Promise.all([import('./ticks'), file.text(), loadAll()])
  } catch {
    return { toast: { text: 'That file couldn’t be opened. Try again.' } }
  }
  // An import must account for every channel before writing to any shelf.
  if (channels.some(({ key }) => !portfolios[key]))
    return { toast: { text: 'Some channels couldn’t load. Try importing again.' } }
  const ticks = reader.readExport(text)
  if (!ticks?.length) return { toast: wrong }
  const undo: (() => void)[] = []
  const unstored: string[] = []
  let here = ''
  keep((own) => {
    const next = joinMarks(own, reader.marksFrom(ticks, climbs, own))
    here = gains(own, next)
    if (here) undo.push(() => keep((now) => takeBack(now, own, next)))
    return next
  })
  const found = [here]
  for (const other of channels.filter((profile) => profile !== channel)) {
    const shelf = shelfOf(other)
    const own = shelf.read()
    const next = joinMarks(own, reader.marksFrom(ticks, portfolios[other.key], own))
    const gained = gains(own, next)
    if (!gained) continue
    try {
      shelf.write(next)
      undo.push(() => shelf.write(takeBack(shelf.read(), own, next)))
      found.push(other.name + ': ' + gained)
    } catch {
      // The list itself says so for this channel.
      unstored.push(other.name)
    }
  }
  const news = found.filter(Boolean).join('. ')
  const { total, missing } = reader.unfilmed(
    ticks,
    channels.map(({ key }) => portfolios[key]),
  )
  const full = unstored.length
    ? ' This browser couldn’t store the climbs on ' + unstored.join(' and ') + '.'
    : ''
  const rest = missing ? ' ' + missing + (missing === 1 ? ' has' : ' have') + ' no video here.' : ''
  const toast: Message = news
    ? { text: news + ((rest || full) && '.' + rest + full), undo: () => undo.forEach((back) => back()) }
    : {
        text:
          missing === total
            ? 'None of the climbs in that file have a video here.'
            : full
              ? full.trim() + rest
              : 'Nothing in that file is new here.' + rest,
      }
  return { toast, saved: !!here }
}

/** A link can carry more than the current search shows. Keep the scopes explicit. */
export function ImportActions({
  incoming,
  results,
  marks,
  keep,
  setToast,
  plan = false,
  cut,
}: {
  incoming: Marks
  results: Climb[]
  marks: Marks
  keep: (change: (marks: Marks) => Marks) => void
  setToast: (message: Message) => void
  /** A day plan's own list stays the focus, so importing it is secondary. */
  plan?: boolean
  /** Part of the link was lost on the way. */
  cut: boolean
}) {
  function save(brought: Marks) {
    const keyboard = document.activeElement?.matches(':focus-visible')
    keep((before) => {
      const after = joinMarks(before, brought)
      setToast({
        text: gains(before, after) || 'Already saved',
        keyboard,
        undo: () => keep((now) => takeBack(now, before, after)),
      })
      return after
    })
  }
  const scout = useScout()
  const all = importPreview(incoming)
  const visible = all.videos.filter(({ video }) => !scout.still.has(video))
  const warning = cut && (
    <p className="cut" role="alert">
      Part of this link is missing, so some climbs, notes or cruxes may not be here. Copy it again on
      your other device.
    </p>
  )
  const total = incoming.saved.length
  if (!gains(marks, joinMarks(marks, all.brought)))
    return (
      warning ||
      (total > 0 && !plan && (
        <p className="had" role="status">
          <Check size={16} /> {total === 1 ? 'Already saved' : 'All of these are already saved'}
        </p>
      ))
    )
  const count = results.length
  const matches =
    count < total &&
    importPreview(
      incoming,
      results.map((c) => c.id),
    )
  return (
    <>
      {warning}
      {visible.length > 0 && (
        <details className="incoming-cruxes">
          <summary>
            Review incoming cruxes <ChevronDown size={16} />
          </summary>
          {visible.map(({ video, names, intervals }) => (
            <section key={video}>
              <h2>{names.join(' · ')}</h2>
              {[...intervals]
                .sort((a, b) => a.start - b.start)
                .map((item) => (
                  <p key={item.id}>
                    <b>{interval(item)}</b>
                    <span>{item.cue.trim() || 'No cue'}</span>
                  </p>
                ))}
            </section>
          ))}
        </details>
      )}
      {matches && gains(marks, joinMarks(marks, matches.brought)) && (
        <button onClick={() => save(matches.brought)}>
          Save {count} {count === 1 ? 'match' : 'matches'}
        </button>
      )}
      <button
        className={(plan ? 'secondary' : 'primary') + (all.details ? ' detailed' : '')}
        onClick={() => save(all.brought)}
      >
        <Import size={16} />
        {all.details ? 'Import all ' + total + ' · ' + all.details : 'Save all ' + total}
      </button>
    </>
  )
}

export type Bring = { say: (text: string) => void; bring: (file: File) => void }

export function SavedTools({
  count,
  list,
  marks,
  children,
  ...imports
}: Bring & {
  count: number
  list: () => void
  marks: () => void
  children: ReactNode
}) {
  const Icon = sharesNatively() ? Share2 : Link2
  return (
    <div className="list-tools">
      <button
        onClick={list}
        title="A link for anyone"
        aria-label={'Share ' + count + (count === 1 ? ' climb' : ' climbs')}
      >
        <Icon size={16} />
        Share
      </button>
      <ImportMenu {...imports} transfer={marks}>
        {children}
      </ImportMenu>
    </div>
  )
}

/** Empty lists offer just Import. Once there are climbs, group transfers and files under Manage. */
export function ImportMenu({
  say,
  bring,
  transfer,
  children,
}: Bring & {
  transfer?: () => void
  children?: ReactNode
}) {
  const input = useRef<HTMLInputElement>(null)
  // A short sheet can fit the headings but not the file choices underneath them.
  function revealFiles({ currentTarget }: { currentTarget: HTMLDetailsElement }) {
    if (currentTarget.open) currentTarget.scrollIntoView({ block: 'nearest' })
  }
  const imports = (
    <>
      <button onClick={() => pasteLink(say)}>
        <ClipboardPaste size={16} />
        <span>
          Paste a link
          <small>From Manage on your other device</small>
        </span>
      </button>
      <button onClick={() => input.current?.click()}>
        <FileUp size={16} />
        <span>
          Mountain Project file
          <small>Your ticks or to-dos</small>
        </span>
      </button>
      <p>
        On Mountain Project, open your profile, view all your ticks or to-dos and choose Export CSV. The
        file is read on this device and goes nowhere else.
      </p>
    </>
  )
  return (
    <>
      {/* Outside the menu, which is gone by the time a file is chosen. */}
      <input
        ref={input}
        type="file"
        hidden
        accept=".csv,text/csv,text/comma-separated-values,application/vnd.ms-excel,text/plain"
        onChange={(e) => {
          const [file] = e.target.files!
          if (file) bring(file)
          // Choosing the same file again should read it again.
          e.target.value = ''
        }}
      />
      <Dropdown
        kind="moves"
        name={transfer ? 'Manage' : 'Import'}
        label={
          transfer ? (
            'Manage'
          ) : (
            <>
              <Import size={16} />
              Import
            </>
          )
        }
      >
        {transfer ? (
          <>
            <button onClick={transfer}>
              <MonitorSmartphone size={16} />
              <span>
                My other device
                <small>Private link with your {channel.name} saves, notes and cruxes.</small>
              </span>
            </button>
            <details name="files" onToggle={revealFiles}>
              <summary>
                <Import size={16} />
                Import
                <ChevronDown size={16} />
              </summary>
              {imports}
            </details>
            <details name="files" onToggle={revealFiles}>
              <summary>
                <Download size={16} />
                Export
                <ChevronDown size={16} />
              </summary>
              {children}
            </details>
          </>
        ) : (
          imports
        )}
      </Dropdown>
    </>
  )
}

/** Each channel's link is its own, so each has its own reminder. */
const key = 'rockfolio:reminded:' + channel.handle
/**
 * Safari, and every browser on an iPhone, deletes what a page stored after seven days without a tap
 * on it. Apps on the Home Screen are spared. See https://webkit.org/tracking-prevention/.
 */
function forgetful() {
  const { vendor, standalone } = navigator as Navigator & { standalone?: boolean }
  const installed = standalone || matchMedia('(display-mode: standalone)').matches
  return vendor.startsWith('Apple') && !installed
}
export function Reminder({ send }: { send: () => void }) {
  const [shown, show] = useState(() => {
    try {
      return forgetful() && !localStorage.getItem(key)
    } catch {
      return false
    }
  })
  if (!shown) return null
  const phone = sharesNatively()
  return (
    <div className="reminder">
      <p>
        This browser can delete your saves after a week without a visit.{' '}
        <button onClick={send}>
          {phone ? 'Send yourself' : 'Copy'} a backup link for {channel.name}
        </button>
        {phone ? ', or add Rockfolio to your Home Screen and paste the link there.' : ' to be safe.'}
      </p>
      <button
        aria-label="Dismiss"
        onClick={() => {
          localStorage.setItem(key, 'yes')
          show(false)
        }}
      >
        <X size={16} />
      </button>
    </div>
  )
}
