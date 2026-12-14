// ── TerraFlux AI Climate Assistant Store ─────────────────────────────────────

import { create } from 'zustand';
import { renameSavedChat } from '../api/chatHistoryApi';
import { ApiError } from '../api/client';
import {
  ChatMessage,
  ConversationThread,
  FigureItem,
  GuardrailType,
  UILockState,
  ToolExecutionStep,
} from '../types';

type ChatTitleChange =
  | { status: 'saving' | 'saved'; title: string }
  | { status: 'failed'; title: string; retryTitle: string }
  | { status: 'missing' };

interface AgentState {
  isPopoverOpen: boolean;
  isExpanded: boolean;
  isMinimized: boolean;
  activeConversation: ConversationThread;
  uiLockState: UILockState;
  dailyTokensUsed: number;
  dailyTokenLimit: number;
  dailyTokenResetAt: string | null;
  progressTicker: { tool: string; message: string } | null;
  activeToolSteps: ToolExecutionStep[];
  activeThoughts: string[];
  streamingContent: string;
  streamingThoughts: string;
  lightboxFigure: FigureItem | null;
  chatTitleChanges: Partial<Record<string, ChatTitleChange>>;

  // Actions
  togglePopover: () => void;
  openPopover: () => void;
  closePopover: () => void;
  toggleExpand: () => void;
  toggleMinimize: () => void;
  setLightboxFigure: (fig: FigureItem | null) => void;
  renameChat: (id: string, previousTitle: string, title: string) => Promise<void>;
  clearChatTitleChange: (id: string) => void;

  setUiLockState: (state: UILockState) => void;
  setDailyTokens: (used: number, limit?: number, resetAt?: string | null) => void;
  setProgressTicker: (ticker: { tool: string; message: string } | null) => void;
  addToolStep: (tool: string, message: string) => void;
  completeToolSteps: () => void;
  clearToolSteps: () => void;
  addThought: (thought: string) => void;
  clearThoughts: () => void;
  appendContentDelta: (delta: string) => void;
  appendThoughtDelta: (delta: string) => void;
  clearStreaming: () => void;

  addUserMessage: (content: string, requestId: string) => void;
  markInterrupted: (requestId: string) => void;
  removeInterruptedMessage: (requestId: string) => void;
  setConversationId: (id: string) => void;
  loadConversation: (thread: ConversationThread) => void;
  appendAssistantMessage: (
    msg: Partial<ChatMessage>,
    newConversationId?: string,
    tokensUsed?: number,
    dailyTokensUsed?: number,
    dailyTokenLimit?: number
  ) => void;
  updateLastAssistantMessage: (content: string, figures?: FigureItem[]) => void;
  addGuardrailMessage: (type: GuardrailType, content: string) => void;

  startNewConversation: () => void;
}

const welcomeMessage: ChatMessage = {
  id: 'msg_welcome',
  role: 'assistant',
  content: `Hello! I am the **TerraFlux Agent**. I can help you analyze climate data, explore historical weather trends, compare regional anomalies, and generate scientific visualizations for any region on Earth.

**What I can do for you:**
- **Boundary Resolution**: Identify and map geographic regions and administrative divisions.
- **Climate Statistics**: Retrieve mean, peak extreme, and freeze records across custom date ranges.
- **Trend Slopes**: Compute statistically significant warming and drying rates across multiple provinces.
- **Scientific Figures**: Render publication-ready anomaly charts, precipitation bars, and climatology maps.`,
  timestamp: new Date().toISOString(),
};

const initialThread: ConversationThread = {
  conversationId: null,
  messages: [welcomeMessage],
  tokensUsed: 0,
  tokenLimit: 200000,
  lastActivityTimestamp: new Date().toISOString(),
};

export const useAgentStore = create<AgentState>()((set, get) => ({
  isPopoverOpen: false,
  isExpanded: false,
  isMinimized: false,
  activeConversation: initialThread,
  uiLockState: 'idle',
  dailyTokensUsed: 0,
  dailyTokenLimit: 200000,
  dailyTokenResetAt: null,
  progressTicker: null,
  activeToolSteps: [],
  activeThoughts: [],
  streamingContent: '',
  streamingThoughts: '',
  lightboxFigure: null,
  chatTitleChanges: {},

  togglePopover: () => set((s) => ({ isPopoverOpen: !s.isPopoverOpen, isMinimized: false })),
  openPopover: () => set({ isPopoverOpen: true, isMinimized: false }),
  closePopover: () => set({ isPopoverOpen: false }),
  toggleExpand: () => set((s) => ({ isExpanded: !s.isExpanded })),
  toggleMinimize: () => set((s) => ({ isMinimized: !s.isMinimized })),
  setLightboxFigure: (fig) => set({ lightboxFigure: fig }),

  renameChat: async (id, previousTitle, title) => {
    const current = get().chatTitleChanges[id];
    if (current?.status === 'saving' || current?.status === 'missing' || title === previousTitle) return;

    const pending = { status: 'saving', title } as const;
    set((state) => ({ chatTitleChanges: { ...state.chatTitleChanges, [id]: pending } }));

    function settle(change: ChatTitleChange) {
      set((state) => {
        // Account changes reset the store. An earlier request cannot restore its state.
        if (state.chatTitleChanges[id] !== pending) return state;
        return { chatTitleChanges: { ...state.chatTitleChanges, [id]: change } };
      });
    }

    try {
      const saved = await renameSavedChat(id, title, AbortSignal.timeout(15_000));
      settle({ status: 'saved', title: saved.title });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        settle({ status: 'missing' });
      } else {
        settle({ status: 'failed', title: previousTitle, retryTitle: title });
      }
    }
  },

  clearChatTitleChange: (id) => set((state) => {
    if (!state.chatTitleChanges[id]) return state;
    const chatTitleChanges = { ...state.chatTitleChanges };
    delete chatTitleChanges[id];
    return { chatTitleChanges };
  }),

  setUiLockState: (state) => set({ uiLockState: state }),
  setDailyTokens: (used, limit, resetAt) =>
    set((s) => ({
      dailyTokensUsed: used,
      dailyTokenLimit: limit !== undefined ? limit : s.dailyTokenLimit,
      dailyTokenResetAt: resetAt !== undefined ? resetAt : s.dailyTokenResetAt,
    })),
  setProgressTicker: (ticker) => set({ progressTicker: ticker }),
  addToolStep: (tool, message) => {
    const nowIso = new Date().toISOString();
    set((s) => {
      const updated = s.activeToolSteps.map((step) =>
        step.status === 'running' ? { ...step, status: 'completed' as const } : step
      );
      return {
        activeToolSteps: [
          ...updated,
          {
            id: `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            tool,
            message,
            status: 'running',
            timestamp: nowIso,
          },
        ],
        progressTicker: { tool, message },
      };
    });
  },
  completeToolSteps: () => {
    set((s) => ({
      activeToolSteps: s.activeToolSteps.map((step) => ({
        ...step,
        status: 'completed' as const,
      })),
    }));
  },
  clearToolSteps: () => {
    set({ activeToolSteps: [], progressTicker: null });
  },
  addThought: (thought) => {
    set((s) => ({
      activeThoughts: s.activeThoughts.includes(thought)
        ? s.activeThoughts
        : [...s.activeThoughts, thought],
    }));
  },
  clearThoughts: () => {
    set({ activeThoughts: [], streamingThoughts: '' });
  },
  appendContentDelta: (delta) =>
    set((s) => ({ streamingContent: s.streamingContent + delta })),
  appendThoughtDelta: (delta) =>
    set((s) => {
      const nextThoughts = s.streamingThoughts + delta;
      return {
        streamingThoughts: nextThoughts,
        activeThoughts: [nextThoughts],
      };
    }),
  clearStreaming: () => set({ streamingContent: '', streamingThoughts: '' }),

  addUserMessage: (content, requestId) => {
    const nowIso = new Date().toISOString();
    const newMsg: ChatMessage = {
      id: requestId,
      role: 'user',
      content,
      timestamp: nowIso,
    };
    set((s) => ({
      activeConversation: {
        ...s.activeConversation,
        lastActivityTimestamp: nowIso,
        messages: [...s.activeConversation.messages, newMsg],
      },
    }));
  },

  appendAssistantMessage: (msg, newConversationId, tokensUsed, dailyTokensUsed, dailyTokenLimit) => {
    const nowIso = new Date().toISOString();
    const newMsg: ChatMessage = {
      id: `ast_${Date.now()}`,
      role: 'assistant',
      content: msg.content || '',
      thoughts: msg.thoughts || [],
      figures: msg.figures || [],
      forecast: msg.forecast,
      mapAction: msg.mapAction,
      warnings: msg.warnings || [],
      toolSteps: msg.toolSteps || (get().activeToolSteps.length > 0 ? [...get().activeToolSteps] : undefined),
      isGuardrail: msg.isGuardrail || false,
      guardrailType: msg.guardrailType,
      timestamp: nowIso,
    };
    set((s) => ({
      streamingContent: '',
      streamingThoughts: '',
      dailyTokensUsed: dailyTokensUsed !== undefined ? dailyTokensUsed : s.dailyTokensUsed,
      dailyTokenLimit: dailyTokenLimit !== undefined ? dailyTokenLimit : s.dailyTokenLimit,
      activeConversation: {
        ...s.activeConversation,
        lastActivityTimestamp: nowIso,
        conversationId:
          newConversationId !== undefined
            ? newConversationId
            : s.activeConversation.conversationId,
        tokensUsed:
          tokensUsed !== undefined ? tokensUsed : s.activeConversation.tokensUsed,
        messages: [...s.activeConversation.messages, newMsg],
      },
    }));
  },

  updateLastAssistantMessage: (content, figures) => {
    const nowIso = new Date().toISOString();
    set((s) => {
      const msgs = [...s.activeConversation.messages];
      const lastIdx = msgs.length - 1;
      if (lastIdx >= 0 && msgs[lastIdx].role === 'assistant') {
        msgs[lastIdx] = {
          ...msgs[lastIdx],
          content,
          figures: figures !== undefined ? figures : msgs[lastIdx].figures,
        };
      }
      return {
        activeConversation: {
          ...s.activeConversation,
          lastActivityTimestamp: nowIso,
          messages: msgs,
        },
      };
    });
  },

  addGuardrailMessage: (type, content) => {
    const msgs = get().activeConversation.messages;
    const lastMsg = msgs[msgs.length - 1];

    // Guard against duplicate consecutive guardrail messages
    if (lastMsg && lastMsg.isGuardrail && lastMsg.guardrailType === type) {
      return;
    }

    const nowIso = new Date().toISOString();
    const guardrailMsg: ChatMessage = {
      id: `grd_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      role: 'system',
      content,
      isGuardrail: true,
      guardrailType: type,
      timestamp: nowIso,
    };
    set((s) => ({
      activeConversation: {
        ...s.activeConversation,
        messages: [...s.activeConversation.messages, guardrailMsg],
      },
    }));
  },


  markInterrupted: (requestId) => set((state) => ({
    activeConversation: {
      ...state.activeConversation,
      messages: state.activeConversation.messages.map((message) =>
        message.id === requestId ? { ...message, turnStatus: 'interrupted' } : message
      ),
    },
  })),
  removeInterruptedMessage: (requestId) => set((state) => ({
    activeConversation: {
      ...state.activeConversation,
      messages: state.activeConversation.messages.filter((message) => message.id !== requestId),
    },
  })),
  setConversationId: (id) => set((state) => ({
    activeConversation: { ...state.activeConversation, conversationId: id },
  })),
  loadConversation: (thread) => set({
    activeConversation: thread,
    progressTicker: null,
    activeToolSteps: [],
    activeThoughts: [],
    streamingContent: '',
    streamingThoughts: '',
  }),
  startNewConversation: () => get().loadConversation(initialThread),
}));
