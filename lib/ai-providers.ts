export interface AIProvider {
  id: string
  name: string
  color: string
  secondaryColor?: string
  gradient?: boolean
  model: string
  initial: string
}

export const aiProviders: AIProvider[] = [
  {
    id: 'claude',
    name: 'Claude',
    color: '#D97757',
    model: 'Opus 4.7',
    initial: 'C',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    color: '#10A37F',
    model: 'GPT-5',
    initial: 'G',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    color: '#4285F4',
    secondaryColor: '#9B72F5',
    gradient: true,
    model: '2.5 Pro',
    initial: 'G',
  },
  {
    id: 'grok',
    name: 'Grok',
    color: '#E5E5EA',
    model: 'Grok 4',
    initial: 'X',
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    color: '#20B8CD',
    model: 'Sonar Pro',
    initial: 'P',
  },
]

export function getProvider(id: string): AIProvider | undefined {
  return aiProviders.find((p) => p.id === id)
}

/**
 * Provider IDs that the chat backend currently supports end-to-end.
 * Grok and Perplexity are visible in `aiProviders` for branding continuity
 * but are not yet wired into `app/api/chat/route.ts`.
 */
export const SUPPORTED_PROVIDER_IDS = ['claude', 'chatgpt', 'gemini'] as const
export type SupportedProviderId = (typeof SUPPORTED_PROVIDER_IDS)[number]

export function isSupportedProviderId(id: string): id is SupportedProviderId {
  return (SUPPORTED_PROVIDER_IDS as readonly string[]).includes(id)
}

export type Mode = 'solo' | 'parallel' | 'debate' | 'pipeline'

export interface Project {
  id: string
  name: string
  fileCount: number
  lastOpened: string
  active?: boolean
}

export const mockProjects: Project[] = [
  { id: '1', name: 'quantum-dashboard', fileCount: 142, lastOpened: '2m ago', active: true },
  { id: '2', name: 'nova-api', fileCount: 89, lastOpened: '1h ago' },
  { id: '3', name: 'helios-landing', fileCount: 34, lastOpened: 'Yesterday' },
  { id: '4', name: 'atlas-mobile', fileCount: 207, lastOpened: '3 days ago' },
]

export type MessageStatus = 'idle' | 'thinking' | 'responding' | 'complete'

export interface Message {
  id: string
  role: 'user' | 'ai'
  providerId?: string
  content: string
  timestamp: string
  status?: MessageStatus
  /**
   * Groups one parallel turn's AI responses together at render time.
   * Consecutive AI messages with the same `turnId` render as a multi-column
   * row instead of a stack of single bubbles.
   */
  turnId?: string
  /**
   * Token usage reported by the upstream provider on the `done` event.
   * Populated for AI messages once the stream completes.
   */
  usage?: {
    inputTokens: number
    outputTokens: number
  }
  /**
   * Set on Pipeline-mode AI messages. `current` is 1-indexed; `total` is the
   * number of steps in the chain. Used by the renderer to show "step 2/3".
   */
  pipelineStep?: {
    current: number
    total: number
  }
  codeBlock?: {
    language: string
    code: string
  }
  fileRefs?: string[]
  references?: string[] // IDs of messages this one references (for debate mode)
}

export const mockMessages: Message[] = [
  {
    id: 'm1',
    role: 'user',
    content:
      "I'm seeing a performance regression in the dashboard route after the auth refactor. Load time jumped from 400ms to 1.2s. Can you three take a look at `app/dashboard/page.tsx` and `lib/auth/session.ts`?",
    timestamp: '10:24 AM',
    fileRefs: ['app/dashboard/page.tsx', 'lib/auth/session.ts'],
  },
  {
    id: 'm2',
    role: 'ai',
    providerId: 'claude',
    content:
      "I traced through both files. The culprit is `getServerSession()` being called on every request without caching, and it's doing a synchronous DB lookup inside a server component. You're effectively paying for auth on the critical render path.",
    timestamp: '10:24 AM',
    status: 'complete',
    codeBlock: {
      language: 'ts',
      code: `// lib/auth/session.ts — add request-level cache
import { cache } from 'react'

export const getServerSession = cache(async () => {
  const token = cookies().get('session')?.value
  if (!token) return null
  return await db.session.findUnique({ where: { token } })
})`,
    },
  },
  {
    id: 'm3',
    role: 'ai',
    providerId: 'chatgpt',
    content:
      "Agreed with Claude on the caching fix, but there's a second issue: the dashboard page awaits session before streaming any UI. Wrap the auth-dependent parts in `<Suspense>` and stream the shell immediately. That gets TTFB back under 200ms.",
    timestamp: '10:25 AM',
    status: 'complete',
    references: ['m2'],
  },
  {
    id: 'm4',
    role: 'ai',
    providerId: 'gemini',
    content:
      "Both good takes. One more angle — I profiled your middleware and it's hitting the session check twice per navigation (once in middleware, once in the page). Move the check to middleware only and pass the user via headers.",
    timestamp: '10:25 AM',
    status: 'thinking',
    references: ['m2', 'm3'],
  },
]

export interface ActiveAI {
  providerId: string
  status: MessageStatus
  tokens: number
  maxTokens: number
  cost: number
}

export const mockActiveAIs: ActiveAI[] = [
  { providerId: 'claude', status: 'complete', tokens: 4280, maxTokens: 16000, cost: 0.42 },
  { providerId: 'chatgpt', status: 'complete', tokens: 2110, maxTokens: 16000, cost: 0.18 },
  { providerId: 'gemini', status: 'thinking', tokens: 1840, maxTokens: 16000, cost: 0.09 },
]

export interface RecentSession {
  id: string
  title: string
  project: string
  providerIds: string[]
  timestamp: string
}

export const mockRecentSessions: RecentSession[] = [
  {
    id: 's1',
    title: 'Auth refactor review',
    project: 'quantum-dashboard',
    providerIds: ['claude', 'chatgpt'],
    timestamp: '32m ago',
  },
  {
    id: 's2',
    title: 'Redis cache strategy',
    project: 'nova-api',
    providerIds: ['claude', 'gemini', 'chatgpt'],
    timestamp: '2h ago',
  },
  {
    id: 's3',
    title: 'Landing copy iteration',
    project: 'helios-landing',
    providerIds: ['claude'],
    timestamp: 'Yesterday',
  },
  {
    id: 's4',
    title: 'SQL migration plan',
    project: 'nova-api',
    providerIds: ['gemini', 'chatgpt'],
    timestamp: '2d ago',
  },
  {
    id: 's5',
    title: 'Mobile navigation UX',
    project: 'atlas-mobile',
    providerIds: ['claude', 'perplexity'],
    timestamp: '3d ago',
  },
]

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(amount)
}

export function formatTokens(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`
  return n.toString()
}
