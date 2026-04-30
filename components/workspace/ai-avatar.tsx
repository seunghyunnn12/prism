import type { AIProvider } from '@/lib/ai-providers'
import { cn } from '@/lib/utils'
import { getProviderIcon } from './ai-icons'

interface AIAvatarProps {
  provider: AIProvider
  size?: 'sm' | 'md' | 'lg'
  thinking?: boolean
  className?: string
}

const sizeMap = {
  sm: { wrapper: 'h-5 w-5', icon: 12 },
  md: { wrapper: 'h-8 w-8', icon: 16 },
  lg: { wrapper: 'h-10 w-10', icon: 20 },
}

/**
 * Provider mark — flat tile, hairline border, brand color reserved for the
 * glyph (not the fill). This reads as a "tag" rather than a glossy avatar
 * and stays out of the way of the content.
 */
export function AIAvatar({ provider, size = 'md', thinking, className }: AIAvatarProps) {
  const Icon = getProviderIcon(provider.id)
  const { wrapper, icon } = sizeMap[size]

  return (
    <div
      className={cn(
        'relative flex shrink-0 items-center justify-center rounded-[2px] border',
        wrapper,
        thinking && 'thinking-glow',
        className,
      )}
      style={{
        borderColor: `${provider.color}55`,
        background: `${provider.color}14`,
        color: provider.color,
      }}
    >
      {Icon ? (
        <Icon size={icon} />
      ) : (
        <span className="font-mono text-[10px] font-medium">{provider.initial}</span>
      )}
    </div>
  )
}
