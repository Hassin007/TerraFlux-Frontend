// ── TerraFlux AI Climate Assistant Analysis Engine (Native SSE Transport) ────

import { apiResponseError, authenticatedFetch } from './client';
import { AgentSSEEvent } from '../types';

export interface AnalyzePayload {
  prompt: string;
  request_id: string;
  retry_turn_id?: string;
  conversation_id?: string | null;
  region_name?: string;
  variable?: string;
  coordinates?: { lat: number; lon: number };
}

export async function streamAgentAnalysis(
  payload: AnalyzePayload,
  onEvent: (event: AgentSSEEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  // Format query with internal WebGIS context (only when a map region is actively selected)
  let formattedQuery = payload.prompt.trim();
  if (payload.region_name) {
    const contextParts: string[] = [];
    contextParts.push(`Selected Region="${payload.region_name}"`);
    if (payload.coordinates) {
      contextParts.push(
        `Coordinates=${payload.coordinates.lat.toFixed(4)},${payload.coordinates.lon.toFixed(4)}`
      );
    }
    if (payload.variable) {
      contextParts.push(`Active Variable="${payload.variable}"`);
    }
    formattedQuery = `[Context: ${contextParts.join(', ')}]\nUser Query: ${payload.prompt.trim()}`;
  }

  const response = await authenticatedFetch('/api/agent/analyze', {
    method: 'POST',
    headers: { Accept: 'text/event-stream' },
    body: JSON.stringify({
      query: formattedQuery,
      prompt: payload.prompt,
      request_id: payload.request_id,
      retry_turn_id: payload.retry_turn_id,
      conversation_id: payload.conversation_id || null,
    }),
    signal,
  });
  if (!response.ok) throw await apiResponseError(response);

  if (!response.body) {
    throw new Error('ReadableStream is not supported or response body is empty.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || ''; // Keep trailing unparsed fragment in buffer

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('data:')) {
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr) continue;

          let parsed: AgentSSEEvent;
          try {
            parsed = JSON.parse(jsonStr);
          } catch {
            throw new Error('TerraFlux returned an invalid chat event.');
          }
          onEvent(parsed);
        }
      }
    }

    // Flush any remaining buffer if complete
    if (buffer.trim().startsWith('data:')) {
      const jsonStr = buffer.trim().slice(5).trim();
      if (jsonStr) {
        try {
          const event: AgentSSEEvent = JSON.parse(jsonStr);
          onEvent(event);
        } catch {
          // ignore
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
