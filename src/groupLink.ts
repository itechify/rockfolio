import { pageLink, share } from './share.ts'
import { blank, writeView } from './view.ts'
import type { Group } from './session'

export function groupLink(area: string, { type, bands }: Group, meet?: number) {
  const query = writeView(
    { ...blank, type, scope: { kind: 'area', label: area }, circuit: bands, meet },
    '',
  )
  return pageLink(query.replace('?', '&'))
}

// A plain circuit link starts at the first stop. A later meeting needs its own link.
export function meetingKey(url: string, date: string) {
  const meeting = new URL(url)
  if (meeting.searchParams.get('meet') === '1') meeting.searchParams.delete('meet')
  meeting.searchParams.sort()
  return 'rockfolio:meeting:' + date + ':' + meeting.href
}
const temporary = new Map<string, string>()
export function linkStatus(url: string, date: string) {
  const id = meetingKey(url, date)
  let value = temporary.get(id)
  try {
    value ??= localStorage.getItem(id) ?? undefined
  } catch {
    /* Use this tab only. */
  }
  return value === 'shared' || value === 'copied' ? value : undefined
}
export function shareGroup(url: string, title: string, date: string, text?: string) {
  return share(url, title, text, (how) => {
    const id = meetingKey(url, date)
    try {
      localStorage.setItem(id, how)
      temporary.delete(id)
    } catch {
      temporary.set(id, how)
    }
  })
}
