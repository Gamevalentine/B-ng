import type { ContextMessage } from '../../../types/chat'

import { ContextUpdateStrategy } from '@proj-airi/server-sdk'
import { nanoid } from 'nanoid'

const PERSONAL_MEMORY_CONTEXT_ID = 'system:airi-personal-memory'

export function createPersonalMemoryContext(memoryText: string): ContextMessage | undefined {
  // Replace stale memory context even after the user disables or deletes memory.

  return {
    id: nanoid(),
    contextId: PERSONAL_MEMORY_CONTEXT_ID,
    strategy: ContextUpdateStrategy.ReplaceSelf,
    metadata: {
      source: { id: PERSONAL_MEMORY_CONTEXT_ID },
    },
    text: memoryText || 'Không có ký ức cá nhân được cung cấp cho lượt này.',
    createdAt: Date.now(),
  }
}
