import { apiClient } from './client';
import type { ChatMessage, ConversationThread, FigureItem, MapActionPayload, WeatherForecastData } from '../types';

export interface SavedChat {
  id: string;
  title: string;
  updated_at: string;
}

type SavedTurn = {
  request_id: string;
  prompt: string;
  answer?: string;
  status: 'pending' | 'interrupted' | 'complete';
  created_at: string;
  completed_at?: string;
  result?: {
    blocked?: boolean;
    figures?: FigureItem[];
    forecast?: WeatherForecastData;
    map_action?: MapActionPayload;
    warnings?: string[];
  };
};

export function fetchSavedChats(offset: number, signal: AbortSignal) {
  return apiClient<{ chats: SavedChat[]; has_more: boolean }>(
    `/api/agent/conversations?offset=${offset}`, { signal },
  );
}

export function deleteSavedChat(id: string, signal: AbortSignal) {
  return apiClient<void>(`/api/agent/conversations/${encodeURIComponent(id)}`, { method: 'DELETE', signal });
}

export function renameSavedChat(id: string, title: string, signal: AbortSignal) {
  return apiClient<SavedChat>(`/api/agent/conversations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ title }),
    signal,
  });
}

export async function fetchConversation(id: string, signal: AbortSignal): Promise<ConversationThread> {
  const messages: ChatMessage[] = [];
  let offset = 0;
  let hasMore = true;
  let updatedAt: string | undefined;
  while (hasMore) {
    const page = await apiClient<SavedChat & { turns: SavedTurn[]; has_more: boolean }>(
      `/api/agent/conversations/${encodeURIComponent(id)}?offset=${offset}`, { signal },
    );
    updatedAt = page.updated_at;
    for (const turn of page.turns) {
      messages.push({
        id: turn.request_id,
        role: 'user',
        content: turn.prompt,
        timestamp: turn.created_at,
        turnStatus: turn.status === 'complete' ? undefined : turn.status,
      });
      if (turn.status === 'complete') {
        messages.push({
          id: `${turn.request_id}-reply`,
          role: 'assistant',
          content: turn.answer || '',
          timestamp: turn.completed_at || turn.created_at,
          figures: turn.result?.figures,
          forecast: turn.result?.forecast,
          mapAction: turn.result?.map_action,
          warnings: turn.result?.warnings,
          isGuardrail: turn.result?.blocked,
          guardrailType: turn.result?.blocked ? 'blocked' : undefined,
        });
      }
    }
    offset += page.turns.length;
    hasMore = page.has_more;
  }
  return { conversationId: id, messages, tokensUsed: 0, tokenLimit: 200_000, lastActivityTimestamp: updatedAt };
}

export function fetchDailyUsage(signal: AbortSignal) {
  return apiClient<{ tokens_used: number; token_limit: number; reset_at: string }>('/api/agent/usage', { signal });
}
