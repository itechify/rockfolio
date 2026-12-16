// Saves live in one browser. These move them to another, and say when this one will not keep them.
import { useState } from 'react'
import { ClipboardPaste, Link2, MonitorSmartphone, Share2, X } from 'lucide-react'
import { sharesNatively } from './share'
import { Dropdown } from './ui'

/** The part of a link that holds a list. Only this page ever opens it, whatever site it names. */
function listIn(text: string) {
  try {
    const { search, hash } = new URL(text.trim())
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
  else say('There’s no list in that link. Choose Other device where your saves are.')
}

export function Devices({ send, say }: { send: () => void; say: (text: string) => void }) {
  return (
    <Dropdown
      kind="devices"
      name="Other device"
      label={
        <>
          <MonitorSmartphone size={16} />
          Other device
        </>
      }
    >
      <p>A link holds all your saved and sent climbs, dates and notes.</p>
      <button onClick={send}>
        {sharesNatively() ? <Share2 size={16} /> : <Link2 size={16} />}
        {sharesNatively() ? 'Share my link' : 'Copy my link'}
      </button>
      <button onClick={() => pasteLink(say)}>
        <ClipboardPaste size={16} />
        Paste a link
      </button>
    </Dropdown>
  )
}

const key = 'rockfolio:reminded'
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
        <button onClick={send}>{phone ? 'Send yourself' : 'Copy'} a backup link</button>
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
