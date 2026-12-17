import { pageLink, share } from './share'
import { blank, writeView } from './view'
import { today } from './marks'
import type { Group } from './session'

export function groupLink(area: string, { type, bands }: Group, meet?: number) {
  const query = writeView(
    { ...blank, type, scope: { kind: 'area', label: area }, circuit: bands, meet },
    '',
  )
  return pageLink(query.replace('?', '&'))
}

// A plain circuit link starts at the first stop. A later meeting needs its own link.
const key = (url: string) => 'rockfolio:meeting:' + url.replace(/&meet=1(?=&|$)/, '')
const temporary = new Map<string, string>()
export function linkStatus(url: string, date: string) {
  const id = key(url)
  let value = temporary.get(id)
  try {
    value ??= localStorage.getItem(id) ?? undefined
  } catch {
    /* Use this tab only. */
  }
  return value === date + ' shared' ? 'shared' : value === date + ' copied' ? 'copied' : undefined
}
export function shareGroup(url: string, title: string, text?: string, date = today()) {
  return share(url, title, text, (how) => {
    const id = key(url)
    const value = date + ' ' + how
    try {
      localStorage.setItem(id, value)
      temporary.delete(id)
    } catch {
      temporary.set(id, value)
    }
  })
}
