'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  clearMessagesFor,
  deriveTitle,
  loadActiveId,
  loadConversations,
  makeConversationId,
  saveActiveId,
  saveConversations,
  type Conversation,
} from '@/lib/conversations'

interface UseConversationsResult {
  conversations: Conversation[]
  activeId: string | null
  /** Create a new (empty) conversation and switch to it. Returns the new id. */
  createNew: () => string
  /** Switch the active conversation; no-op if `id` is unknown. */
  switchTo: (id: string) => void
  /** Delete a conversation (and its message storage). If it was active, pick
   *  the next-most-recent or, if the list becomes empty, create a fresh one. */
  remove: (id: string) => void
  /** Auto-set the title from the first user message — only fires while the
   *  current title is empty (i.e. first send of a new conversation). */
  maybeAutoTitle: (id: string, firstUserMessage: string) => void
  /** Manual rename. Empty / whitespace-only input is rejected (no-op). */
  rename: (id: string, nextTitle: string) => void
  /** Touch `updatedAt` so the entry surfaces to the top of the list. */
  touch: (id: string) => void
}

/**
 * Manages the conversation list (metadata only — message bodies are persisted
 * separately by `useChat` keyed off each conversation's id).
 *
 * Mounts hydrate from localStorage. Subsequent mutations save back. If
 * storage is unavailable, the hook still works — state lives in memory and
 * vanishes on reload.
 */
export function useConversations(): UseConversationsResult {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [hydrated, setHydrated] = useState(false)

  // Initial hydrate.
  useEffect(() => {
    const list = loadConversations()
    let storedActive = loadActiveId()

    // Repair: ensure activeId references something in the list. Otherwise
    // either pick the most recently updated, or create a fresh one so the
    // app always has SOMETHING to send into.
    if (storedActive && !list.find((c) => c.id === storedActive)) {
      storedActive = null
    }
    if (!storedActive) {
      if (list.length > 0) {
        storedActive = list[0].id
      } else {
        const fresh = newConversation()
        list.push(fresh)
        storedActive = fresh.id
        saveConversations(list)
      }
      saveActiveId(storedActive)
    }

    setConversations(sortByUpdated(list))
    setActiveId(storedActive)
    setHydrated(true)
  }, [])

  // Persist conversation list on change (after hydration).
  useEffect(() => {
    if (!hydrated) return
    saveConversations(conversations)
  }, [conversations, hydrated])

  // Persist active id on change.
  useEffect(() => {
    if (!hydrated) return
    saveActiveId(activeId)
  }, [activeId, hydrated])

  const createNew = useCallback(() => {
    const fresh = newConversation()
    setConversations((prev) => sortByUpdated([fresh, ...prev]))
    setActiveId(fresh.id)
    return fresh.id
  }, [])

  const switchTo = useCallback(
    (id: string) => {
      setConversations((prev) => {
        if (!prev.find((c) => c.id === id)) return prev
        setActiveId(id)
        return prev
      })
    },
    [],
  )

  const remove = useCallback((id: string) => {
    clearMessagesFor(id)
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== id)
      // If we just deleted the active one, pick a successor.
      setActiveId((currentActive) => {
        if (currentActive !== id) return currentActive
        if (next.length > 0) return next[0].id
        const fresh = newConversation()
        next.unshift(fresh)
        return fresh.id
      })
      return sortByUpdated(next)
    })
  }, [])

  const maybeAutoTitle = useCallback((id: string, firstUserMessage: string) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === id && c.title.length === 0
          ? {
              ...c,
              title: deriveTitle(firstUserMessage),
              updatedAt: Date.now(),
            }
          : c,
      ),
    )
  }, [])

  const rename = useCallback((id: string, nextTitle: string) => {
    const trimmed = nextTitle.trim()
    if (trimmed.length === 0) return
    // Cap manual titles at the same width as auto-titles for layout consistency.
    const capped = trimmed.length > 80 ? trimmed.slice(0, 79) + '…' : trimmed
    setConversations((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, title: capped, updatedAt: Date.now() } : c,
      ),
    )
  }, [])

  const touch = useCallback((id: string) => {
    setConversations((prev) =>
      sortByUpdated(
        prev.map((c) => (c.id === id ? { ...c, updatedAt: Date.now() } : c)),
      ),
    )
  }, [])

  return {
    conversations,
    activeId,
    createNew,
    switchTo,
    remove,
    maybeAutoTitle,
    rename,
    touch,
  }
}

// ---------- internals ----------

function newConversation(): Conversation {
  const now = Date.now()
  return {
    id: makeConversationId(),
    title: '',
    createdAt: now,
    updatedAt: now,
  }
}

function sortByUpdated(list: Conversation[]): Conversation[] {
  return [...list].sort((a, b) => b.updatedAt - a.updatedAt)
}
