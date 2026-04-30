'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { LeftSidebar } from '@/components/workspace/left-sidebar'
import { CenterPane } from '@/components/workspace/center-pane'
import { RightSidebar } from '@/components/workspace/right-sidebar'
import { SettingsDialog } from '@/components/workspace/settings-dialog'
import {
  Sheet,
  SheetContent,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  isSupportedProviderId,
  mockMessages,
  SUPPORTED_PROVIDER_IDS,
  type Message,
  type Mode,
  type SupportedProviderId,
} from '@/lib/ai-providers'
import { hasApiKey } from '@/lib/api-keys'
import { messagesKeyFor } from '@/lib/conversations'
import {
  conversationToMarkdown,
  downloadTextFile,
  safeFilenameSlug,
} from '@/lib/export'
import { useChat } from '@/hooks/use-chat'
import { useConversations } from '@/hooks/use-conversations'
import { useAuthState } from '@/hooks/use-auth-state'

export default function Page() {
  const [mode, setMode] = useState<Mode>('solo')
  const [activeProviderIds, setActiveProviderIds] = useState<string[]>([
    'claude',
    'chatgpt',
    'gemini',
  ])
  const [soloProviderId, setSoloProviderId] = useState<SupportedProviderId>('claude')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false)
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false)

  // Track whether any supported provider has an API key configured. We
  // recompute when the Settings dialog closes (the only path that mutates
  // localStorage in this UI). The initial state is `false` so SSR and the
  // first client paint match — useEffect fills it in once we have window.
  const [hasAnyKey, setHasAnyKey] = useState(false)
  useEffect(() => {
    if (settingsOpen) return // only re-check when the dialog has just closed
    setHasAnyKey(SUPPORTED_PROVIDER_IDS.some((p) => hasApiKey(p)))
  }, [settingsOpen])

  // Multi-conversation: useConversations owns metadata (id, title), useChat
  // owns the messages of the active one. The persistKey ties them together.
  const conversations = useConversations()
  const auth = useAuthState()
  const chat = useChat({
    persistKey: conversations.activeId
      ? messagesKeyFor(conversations.activeId)
      : null,
    onCreditsUpdate: auth.setCredits,
  })

  const isSolo = mode === 'solo'
  const isParallel = mode === 'parallel'
  const isDebate = mode === 'debate'
  const isPipeline = mode === 'pipeline'
  const isLive = isSolo || isParallel || isDebate || isPipeline

  const toggleMultiProvider = useCallback((id: string) => {
    setActiveProviderIds((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id],
    )
  }, [])

  // Solo Mode treats the chip row as single-select (radio).
  const handleChipClick = useCallback(
    (id: string) => {
      if (isSolo) {
        if (isSupportedProviderId(id)) setSoloProviderId(id)
        return
      }
      toggleMultiProvider(id)
    },
    [isSolo, toggleMultiProvider],
  )

  // What chips are highlighted as active.
  const visibleProviderIds = useMemo(
    () => (isSolo ? [soloProviderId] : activeProviderIds),
    [isSolo, soloProviderId, activeProviderIds],
  )

  // Recipients of the next send. In Solo, just the single selected provider.
  // In Parallel, all currently-active *and* supported providers.
  const recipientProviderIds = useMemo<SupportedProviderId[]>(() => {
    if (isSolo) return [soloProviderId]
    return activeProviderIds.filter(isSupportedProviderId)
  }, [isSolo, soloProviderId, activeProviderIds])

  const visibleMessages: Message[] = isLive ? chat.messages : mockMessages

  const chatMode = isDebate ? 'debate' : isPipeline ? 'pipeline' : 'parallel'

  const handleSend = useCallback(
    async (text: string) => {
      const id = conversations.activeId
      if (id) {
        // Title only takes the first non-empty user message; subsequent calls
        // are no-ops in the hook. `touch` keeps the entry at the top of the
        // recency-sorted list as the conversation grows.
        conversations.maybeAutoTitle(id, text)
        conversations.touch(id)
      }
      await chat.send(text, recipientProviderIds, chatMode)
    },
    [chat, conversations, recipientProviderIds, chatMode],
  )

  // Global Esc cancels an in-flight stream. We intentionally do nothing if
  // not streaming so Esc still propagates to dialogs / textarea blur, etc.
  useEffect(() => {
    if (!chat.isStreaming) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Don't preventDefault — let dialogs that own focus also see it.
        chat.cancel()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [chat.isStreaming, chat])

  // Cmd/Ctrl+, opens Settings (matches the OS convention used by browsers,
  // VS Code, etc.). We listen globally so it works whether or not the
  // composer textarea has focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault()
        setSettingsOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Reflect the active conversation in the browser tab title so users with
  // multiple Prism tabs can tell them apart at a glance.
  useEffect(() => {
    if (typeof document === 'undefined') return
    const active = conversations.conversations.find(
      (c) => c.id === conversations.activeId,
    )
    const base = 'Prism'
    document.title = active?.title ? `${active.title} · ${base}` : base
  }, [conversations.activeId, conversations.conversations])

  // Helper so the same `setMode` works from both the fixed sidebar and the
  // mobile drawer, and the drawer auto-closes after picking a mode.
  const handleModeChange = useCallback(
    (next: typeof mode) => {
      setMode(next)
      setLeftDrawerOpen(false)
    },
    [],
  )

  const handleOpenSettings = useCallback(() => {
    setLeftDrawerOpen(false)
    setSettingsOpen(true)
  }, [])

  const handleClearChat = useCallback(() => {
    setLeftDrawerOpen(false)
    chat.reset()
  }, [chat])

  const handleNewConversation = useCallback(() => {
    setLeftDrawerOpen(false)
    conversations.createNew()
  }, [conversations])

  const handleSwitchConversation = useCallback(
    (id: string) => {
      setLeftDrawerOpen(false)
      conversations.switchTo(id)
    },
    [conversations],
  )

  const handleRemoveConversation = useCallback(
    (id: string) => {
      conversations.remove(id)
    },
    [conversations],
  )

  const handleExportConversation = useCallback(() => {
    if (chat.messages.length === 0) return
    const active = conversations.conversations.find(
      (c) => c.id === conversations.activeId,
    )
    const title = active?.title || '제목 없음'
    const md = conversationToMarkdown({ title, messages: chat.messages })
    const slug = safeFilenameSlug(title)
    const date = new Date().toISOString().slice(0, 10)
    downloadTextFile(md, `prism_${slug}_${date}.md`)
  }, [chat.messages, conversations.activeId, conversations.conversations])

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      {/* Left sidebar — fixed at md+, drawer below md */}
      <div className="hidden md:flex">
        <LeftSidebar
          mode={mode}
          onModeChange={setMode}
          onOpenSettings={() => setSettingsOpen(true)}
          onClearChat={chat.reset}
          clearDisabled={chat.messages.length === 0 || chat.isStreaming}
          conversations={conversations.conversations}
          activeConversationId={conversations.activeId}
          onNewConversation={conversations.createNew}
          onSwitchConversation={conversations.switchTo}
          onRemoveConversation={handleRemoveConversation}
          onRenameConversation={conversations.rename}
          auth={{ available: auth.available, user: auth.user, plan: auth.plan }}
        />
      </div>

      <Sheet open={leftDrawerOpen} onOpenChange={setLeftDrawerOpen}>
        <SheetContent side="left" className="w-[280px] max-w-[85vw] p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <LeftSidebar
            mode={mode}
            onModeChange={handleModeChange}
            onOpenSettings={handleOpenSettings}
            onClearChat={handleClearChat}
            clearDisabled={chat.messages.length === 0 || chat.isStreaming}
            conversations={conversations.conversations}
            activeConversationId={conversations.activeId}
            onNewConversation={handleNewConversation}
            onSwitchConversation={handleSwitchConversation}
            onRemoveConversation={handleRemoveConversation}
            onRenameConversation={conversations.rename}
            auth={{ available: auth.available, user: auth.user, plan: auth.plan }}
          />
        </SheetContent>
      </Sheet>

      <CenterPane
        mode={mode}
        activeProviderIds={visibleProviderIds}
        onToggleProvider={handleChipClick}
        messages={visibleMessages}
        isLive={isLive}
        isStreaming={chat.isStreaming}
        error={chat.error}
        onSend={handleSend}
        onCancel={chat.cancel}
        onRetry={isLive ? chat.retry : undefined}
        onClearError={chat.clearError}
        recipientCount={recipientProviderIds.length}
        hasAnyKey={hasAnyKey}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenLeftDrawer={() => setLeftDrawerOpen(true)}
        onOpenRightDrawer={() => setRightDrawerOpen(true)}
        onExport={chat.messages.length > 0 ? handleExportConversation : undefined}
      />

      {/* Right sidebar — fixed at lg+, drawer below lg */}
      <div className="hidden lg:flex">
        <RightSidebar
          messages={chat.messages}
          isStreaming={chat.isStreaming}
          credits={
            auth.user
              ? {
                  plan: auth.plan,
                  credits: auth.credits,
                  monthlyGrant: auth.monthlyGrant,
                  resetsAt: auth.resetsAt,
                }
              : undefined
          }
        />
      </div>

      <Sheet open={rightDrawerOpen} onOpenChange={setRightDrawerOpen}>
        <SheetContent side="right" className="w-[320px] max-w-[90vw] p-0">
          <SheetTitle className="sr-only">Usage</SheetTitle>
          <RightSidebar
          messages={chat.messages}
          isStreaming={chat.isStreaming}
          credits={
            auth.user
              ? {
                  plan: auth.plan,
                  credits: auth.credits,
                  monthlyGrant: auth.monthlyGrant,
                  resetsAt: auth.resetsAt,
                }
              : undefined
          }
        />
        </SheetContent>
      </Sheet>

      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  )
}
