// IDs are permanent, even when the wording or order changes.
export const whatsNew = [
  { id: 'tour', date: '2026-12-16' },
  { id: 'shortlist', date: '2026-12-16' },
  { id: 'crux', date: '2026-12-16' },
  { id: 'offline', date: '2026-12-16' },
  { id: 'session', date: '2026-12-16' },
  { id: 'search', date: '2026-12-16' },
  { id: 'shortcuts', date: '2026-12-16' },
] as const
export type Feature = (typeof whatsNew)[number]['id']
export const seenKey = 'rockfolio:whats-new'

export function returning(keys: string[]) {
  return keys.some(
    (key) => key === 'rockfolio:welcome' || key === 'rockfolio:channel' || key.startsWith('rockfolio:@'),
  )
}

export function unseen(seen: unknown) {
  return whatsNew.filter(({ id }) => !Array.isArray(seen) || !seen.includes(id))
}
