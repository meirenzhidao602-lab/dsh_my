/**
 * Browser half: right-edge question indicator. One pill per user question in
 * the current conversation; the pill nearest the current scroll position is
 * highlighted. The whole strip stays hidden until the pointer enters the right
 * edge (hover-to-show); hovering a pill shows that question's text via the
 * native tooltip; clicking jumps the conversation scrollport to it.
 * Registered into the shell.overlay floating layer through the slot system.
 * @module @deepseek-ai/dsh-client-ui-question-rail/client
 */

import { createElement, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type {
  ClientContext, ConversationSnapshot, ISessions, SessionId, SessionListState,
} from '@deepseek-ai/dsh-client-runtime/client'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots'
// Type-only: pulls ui-layout's SlotMap merge (the shell.overlay seat).
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import styles from './Rail.module.css'

export const name = 'ui-question-rail'

/** Required services: slots (register) and sessions (read the current conversation). */
export const inject = ['slots', 'sessions']

/** The ui-conversation scrollport contract attribute. */
const SCROLL_SELECTOR = '[data-conversation-scroll]'

interface Question {
  seq: number
  text: string
}

/** Join the text blocks of a user-message node's content. */
function textOf(blocks: readonly { type: string; text?: unknown }[]): string {
  return blocks
    .filter(block => block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text as string)
    .join('')
    .trim()
}

/** Subscribe to the current session's conversation snapshot (null while none). */
function useConversation(sessions: ISessions, sessionId: SessionId | undefined): ConversationSnapshot | null {
  const subscribe = useCallback((onStoreChange: () => void) => {
    const binding = sessionId === undefined ? undefined : sessions.binding(sessionId)
    return binding === undefined ? () => {} : binding.session.subscribe(onStoreChange)
  }, [sessions, sessionId])
  const getSnapshot = useCallback((): ConversationSnapshot | null => {
    const binding = sessionId === undefined ? undefined : sessions.binding(sessionId)
    return binding === undefined ? null : binding.session.getSnapshot()
  }, [sessions, sessionId])
  return useSyncExternalStore(subscribe, getSnapshot)
}

interface RailProps {
  useSessions: SnapshotSelectorHook<SessionListState>
  sessions: ISessions
}

function Rail(props: RailProps): ReturnType<typeof createElement> | null {
  const list = props.useSessions(state => state)
  const sessionId = list.current
  const conversation = useConversation(props.sessions, sessionId)

  const questions = useMemo<Question[]>(() => {
    if (conversation === null) return []
    return conversation.nodes
      .filter(node => node.kind === 'user')
      .map(node => ({ seq: node.seq, text: textOf(node.content) }))
      .filter(question => question.text.length > 0)
  }, [conversation])

  const [active, setActive] = useState(0)

  useEffect(() => {
    const scroller = document.querySelector<HTMLElement>(SCROLL_SELECTOR)
    if (scroller === null) return
    const update = (): void => {
      const max = scroller.scrollHeight - scroller.clientHeight
      const frac = max <= 0 ? 1 : scroller.scrollTop / max
      setActive(Math.max(0, Math.min(questions.length - 1, Math.round(frac * (questions.length - 1)))))
    }
    update()
    scroller.addEventListener('scroll', update, { passive: true })
    return () => {
      scroller.removeEventListener('scroll', update)
    }
  }, [questions.length])

  if (sessionId === undefined || questions.length === 0) return null

  const jumpTo = (index: number): void => {
    const scroller = document.querySelector<HTMLElement>(SCROLL_SELECTOR)
    if (scroller === null) return
    const max = scroller.scrollHeight - scroller.clientHeight
    const frac = questions.length <= 1 ? 1 : index / (questions.length - 1)
    scroller.scrollTo({ top: frac * max, behavior: 'smooth' })
  }

  return createElement('div', { className: styles.zone },
    createElement('div', { className: styles.pills },
      questions.map((question, index) => createElement('button', {
        key: question.seq,
        className: index === active ? styles.pillActive : styles.pill,
        type: 'button',
        title: question.text,
        onClick: () => {
          jumpTo(index)
        },
      })),
    ),
    createElement('div', { className: styles.card },
      createElement('div', { className: styles.header }, '问题'),
      questions.map((question, index) => createElement('button', {
        key: question.seq,
        className: index === active ? `${styles.row} ${styles.rowActive}` : styles.row,
        type: 'button',
        title: question.text,
        onClick: () => {
          jumpTo(index)
        },
      },
      createElement('span', { className: styles.text }, question.text),
      )),
    ),
  )
}

export function apply(ctx: ClientContext): void {
  const sessions = ctx.sessions
  ctx.slots.register({
    name: 'shell.overlay',
    id: 'question-rail',
    order: 100,
    inject: () => ({ sessions }),
  }, Rail)
}
