// Types for `lucide-react/icons/<name>`, which also exports the data its component draws.
import type { LucideIcon } from 'lucide-react'

export type IconData = {
  name: string
  size?: number
  node: [tag: string, attributes: Record<string, string>][]
  aliases?: string[]
}
export declare const __iconData: IconData
declare const icon: LucideIcon
export default icon
