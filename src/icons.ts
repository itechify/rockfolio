import { createElement, type Attributes, type ReactElement, type SVGProps } from 'react'
import type { IconData } from './lucideIcon'

/**
 * A lucide icon made once, for lists that draw hundreds. Lucide's component does more work on
 * every mount than the row around it, while a shared element costs nothing to render again.
 * The markup is what lucide-react draws without a LucideProvider, from the same icon data.
 * scripts/icons.test.mjs compares the two.
 * @param data `__iconData` from `lucide-react/icons/<name>`.
 */
export function icon(
  { name, size: box = 24, node, aliases = [] }: IconData,
  size: number,
  { strokeWidth = 2, ...attributes }: SVGProps<SVGSVGElement> & Attributes = {},
): ReactElement {
  // Lucide hides an icon from screen readers unless it is given a role, name or title.
  const named = Object.keys(attributes).some(
    (key) => key.startsWith('aria-') || key === 'role' || key === 'title',
  )
  return createElement(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      width: size,
      height: size,
      viewBox: `0 0 ${box} ${box}`,
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: ['lucide', ...[name, ...aliases].map((alias) => 'lucide-' + alias)].join(' '),
      ...(!named && { 'aria-hidden': 'true' }),
      ...attributes,
    },
    node.map(([tag, attributes]) => createElement(tag, attributes)),
  )
}
