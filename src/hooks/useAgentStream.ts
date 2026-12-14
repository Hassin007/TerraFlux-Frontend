import { useCallback } from 'react';
import { ApiError } from '../api/client';
import { streamAgentAnalysis } from '../api/agentApi';
import { useAgentStore } from '../stores/useAgentStore';
import { useMapStore } from '../stores/useMapStore';
import { useClimateStore } from '../stores/useClimateStore';
import { openAgentMap } from '../utils/openAgentMap';

let activeRequest: AbortController | undefined;

export function cancelAgentStream() {
  const controller = activeRequest;
  activeRequest = undefined;
  controller?.abort();
}

export function useAgentStream() {
  const uiLockState = useAgentStore((state) => state.uiLockState);

  const submitQuery = useCallback(async (
    promptText: string,
    customRegionName?: string,
    customVariable?: string,
    retryTurnId?: string,
  ) => {
    const state = useAgentStore.getState();
    const prompt = promptText.trim();
    if (!prompt || state.uiLockState !== 'idle' || activeRequest) return;
    const controller = new AbortController();
    activeRequest = controller;
    const requestId = crypto.randomUUID();
    state.setUiLockState('streaming');
    state.clearToolSteps();
    state.clearThoughts();
    state.clearStreaming();
    if (retryTurnId) state.removeInterruptedMessage(retryTurnId);
    state.addUserMessage(prompt, requestId);

    const region = useMapStore.getState().activeRegion;
    const regionName = customRegionName || (region?.short_name || region?.display_name);
    const variable = customVariable || (region ? useClimateStore.getState().selectedVariable : undefined);
    let stored = false;
    let terminal = false;
    try {
      await streamAgentAnalysis({
        prompt,
        request_id: requestId,
        retry_turn_id: retryTurnId,
        conversation_id: state.activeConversation.conversationId,
        region_name: regionName,
        variable,
        coordinates: region ? { lat: region.lat, lon: region.lon } : undefined,
      }, (event) => {
        if (controller.signal.aborted) return;
        switch (event.type) {
          case 'conversation_started':
            stored = true;
            state.setConversationId(event.conversation_id);
            break;
          case 'status':
            state.addToolStep(event.tool, event.message);
            break;
          case 'thought_delta':
            state.appendThoughtDelta(event.delta);
            break;
          case 'thought':
            state.addThought(event.thought);
            break;
          case 'content_delta':
            state.appendContentDelta(event.delta);
            break;
          case 'blocked':
            terminal = true;
            state.addGuardrailMessage('blocked', event.message);
            break;
          case 'error':
            terminal = true;
            state.markInterrupted(requestId);
            state.addGuardrailMessage('error', event.message);
            break;
          case 'result':
            terminal = true;
            state.completeToolSteps();
            if (event.daily_tokens_used !== undefined) {
              state.setDailyTokens(event.daily_tokens_used, event.daily_token_limit);
            }
            state.appendAssistantMessage({
              content: event.answer,
              thoughts: event.thoughts,
              figures: event.figures,
              forecast: event.forecast || undefined,
              warnings: event.warnings,
              mapAction: event.map_action || undefined,
            }, event.conversation_id);
            if (event.map_action?.action === 'render_interactive_map') openAgentMap(event.map_action);
            break;
        }
      }, controller.signal);
      if (!terminal) throw new Error('The connection ended before the reply finished.');
    } catch (error) {
      if (controller.signal.aborted) return;
      if (stored) state.markInterrupted(requestId);
      else {
        state.removeInterruptedMessage(requestId);
        if (retryTurnId) {
          state.addUserMessage(prompt, retryTurnId);
          state.markInterrupted(retryTurnId);
        }
      }
      if (error instanceof ApiError && error.status === 429) {
        state.setDailyTokens(error.data?.tokens_used ?? 0, error.data?.token_limit, error.data?.retry_after);
        state.setUiLockState('daily_quota');
      }
      state.addGuardrailMessage('error', error instanceof Error ? error.message : 'The reply was interrupted.');
    } finally {
      if (activeRequest === controller) {
        activeRequest = undefined;
        state.clearToolSteps();
        state.clearStreaming();
        if (useAgentStore.getState().uiLockState === 'streaming') state.setUiLockState('idle');
      }
    }
  }, []);

  return { submitQuery, uiLockState };
}
