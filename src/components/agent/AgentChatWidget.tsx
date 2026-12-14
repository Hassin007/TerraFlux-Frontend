import React, { useEffect } from 'react';
import { fetchDailyUsage } from '../../api/chatHistoryApi';
import { useAgentStore } from '../../stores/useAgentStore';
import { AgentFab } from './AgentFab';
import { ChatHeader } from './ChatHeader';
import { ChatMessageList } from './ChatMessageList';
import { ChatInputForm } from './ChatInputForm';
import { SavedChats } from './SavedChats';
import { FigureLightbox } from './FigureLightbox';

export const AgentChatWidget: React.FC = () => {
  const { isPopoverOpen, isExpanded, dailyTokenResetAt, uiLockState } = useAgentStore();

  useEffect(() => {
    if (!isPopoverOpen) return;
    const request = new AbortController();
    void fetchDailyUsage(request.signal).then((usage) => {
      if (request.signal.aborted) return;
      const state = useAgentStore.getState();
      state.setDailyTokens(usage.tokens_used, usage.token_limit, usage.reset_at);
      if (state.uiLockState === 'idle' && usage.tokens_used >= usage.token_limit) {
        state.setUiLockState('daily_quota');
      }
    }).catch(() => {
      // The next reply or conversation request reports a backend error directly.
    });
    return () => request.abort();
  }, [isPopoverOpen]);

  useEffect(() => {
    if (uiLockState !== 'daily_quota' || !dailyTokenResetAt) return;
    const delay = Math.max(0, Date.parse(dailyTokenResetAt) - Date.now());
    const timer = window.setTimeout(() => {
      const state = useAgentStore.getState();
      state.setDailyTokens(0, undefined, null);
      state.setUiLockState('idle');
    }, delay);
    return () => window.clearTimeout(timer);
  }, [dailyTokenResetAt, uiLockState]);

  return (
    <>
      {/* Floating Action Button */}
      <AgentFab />

      {/* Floating Chat Popover Window */}
      {isPopoverOpen && (
        <div
          className={`fixed bottom-24 right-4 sm:right-6 z-50 bg-white/95 backdrop-blur-2xl border border-[#DDE3DA] rounded-2xl shadow-2xl overflow-hidden flex flex-col transition-all duration-200 animate-in fade-in zoom-in-95 ${
            isExpanded
              ? 'w-[95vw] sm:w-[680px] h-[85vh] sm:h-[740px]'
              : 'w-[92vw] sm:w-[420px] h-[75vh] sm:h-[600px]'
          }`}
          id="copilot-popover-window"
        >
          <ChatHeader />
          <SavedChats />
          <ChatMessageList />
          <ChatInputForm />
        </div>
      )}

      {/* Full-res Figure Lightbox */}
      <FigureLightbox />

    </>
  );
};
