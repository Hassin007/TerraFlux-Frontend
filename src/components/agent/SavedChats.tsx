import { useCallback, useEffect, useRef, useState } from 'react';
import { History, Pencil, Trash2 } from 'lucide-react';
import { deleteSavedChat, fetchConversation, fetchSavedChats, type SavedChat } from '../../api/chatHistoryApi';
import { useAgentStore } from '../../stores/useAgentStore';

type ChatTitleChanges = ReturnType<typeof useAgentStore.getState>['chatTitleChanges'];
type ListedChat = SavedChat & { titleChangeAtLoad?: ChatTitleChanges[string] };

function ChatTitleEditor({ title, onSave, onCancel }: {
  title: string;
  onSave: (title: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(title);
  const [error, setError] = useState('');

  return (
    <form
      className="space-y-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        const nextTitle = draft.trim();
        if (!nextTitle || [...nextTitle].length > 100 || /[\r\n\u2028\u2029]/u.test(nextTitle)) {
          setError('Enter a title of 1 to 100 characters on one line.');
          return;
        }
        onSave(nextTitle);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <div className="flex items-center gap-1.5">
        <input
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            if (error) setError('');
          }}
          aria-label="Chat title"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'saved-chat-title-error' : undefined}
          autoComplete="off"
          className="min-w-0 flex-1 rounded-md border border-[#DDE3DA] bg-white px-2 py-1.5 text-xs text-[#17211D] focus-visible:outline-2 focus-visible:outline-[#176B63]"
        />
        <button type="submit" className="shrink-0 rounded-md bg-[#176B63] px-2 py-1.5 font-semibold text-white hover:bg-[#00524B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176B63]">
          Save
        </button>
        <button type="button" onClick={onCancel} className="shrink-0 rounded-md px-2 py-1.5 text-[#65716B] hover:bg-[#DDE3DA] focus-visible:outline-2 focus-visible:outline-[#176B63]">
          Cancel
        </button>
      </div>
      {error && <p id="saved-chat-title-error" role="alert" className="text-red-700">{error}</p>}
    </form>
  );
}

export function SavedChats() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ListedChat[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string>();
  const [editingId, setEditingId] = useState<string>();
  const [focusAfterEdit, setFocusAfterEdit] = useState<string>();
  const request = useRef<AbortController | undefined>(undefined);
  const missingChatsRefreshed = useRef(new Set<string>());
  const activeId = useAgentStore((state) => state.activeConversation.conversationId);
  const streaming = useAgentStore((state) => state.uiLockState === 'streaming');
  const titleChanges = useAgentStore((state) => state.chatTitleChanges);
  const renameChat = useAgentStore((state) => state.renameChat);
  const visibleItems = items.filter((item) => titleChanges[item.id]?.status !== 'missing');
  const hasMissingChat = Object.values(titleChanges).some((change) => change?.status === 'missing');

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (!focusAfterEdit || editingId) return;
    const rename = document.getElementById(`rename-chat-${focusAfterEdit}`);
    if (rename instanceof HTMLButtonElement && !rename.disabled) {
      rename.focus();
    } else {
      document.getElementById(`open-chat-${focusAfterEdit}`)?.focus();
    }
    setFocusAfterEdit(undefined);
  }, [focusAfterEdit, editingId]);

  const perform = useCallback(async (action: (signal: AbortSignal) => Promise<void>) => {
    request.current?.abort();
    const next = new AbortController();
    request.current = next;
    setBusy(true);
    setError('');
    try {
      await action(next.signal);
    } catch (failure) {
      if (!next.signal.aborted) setError((failure as Error).message || 'Could not load saved chats.');
    } finally {
      if (!next.signal.aborted) setBusy(false);
    }
  }, []);

  const loadPage = useCallback(async (offset: number, signal: AbortSignal) => {
    const titleChangesAtLoad = useAgentStore.getState().chatTitleChanges;
    if (offset === 0) {
      for (const [id, change] of Object.entries(titleChangesAtLoad)) {
        if (change?.status === 'missing') missingChatsRefreshed.current.add(id);
      }
    }
    const page = await fetchSavedChats(offset, signal);
    if (signal.aborted) return;

    const chats = page.chats.map((chat) => ({ ...chat, titleChangeAtLoad: titleChangesAtLoad[chat.id] }));
    setItems((current) => offset ? [...current, ...chats] : chats);
    setHasMore(page.has_more);
  }, []);

  const loadList = useCallback((offset: number) => {
    void perform((signal) => loadPage(offset, signal));
  }, [loadPage, perform]);

  useEffect(() => {
    if (!open || busy) return;
    const foundMissingChat = Object.entries(titleChanges).some(([id, change]) =>
      change?.status === 'missing' && !missingChatsRefreshed.current.has(id),
    );
    if (foundMissingChat) loadList(0);
  }, [busy, loadList, open, titleChanges]);

  function finishEditing(id: string) {
    setEditingId(undefined);
    setFocusAfterEdit(id);
  }

  function openChat(id: string) {
    void perform(async (signal) => {
      const chat = await fetchConversation(id, signal);
      if (signal.aborted || useAgentStore.getState().uiLockState === 'streaming') return;
      useAgentStore.getState().loadConversation(chat);
      setOpen(false);
    });
  }

  function deleteChat(id: string) {
    void perform(async (signal) => {
      await deleteSavedChat(id, signal);
      if (signal.aborted) return;
      if (useAgentStore.getState().activeConversation.conversationId === id) {
        useAgentStore.getState().startNewConversation();
      }
      useAgentStore.getState().clearChatTitleChange(id);
      setConfirmDelete(undefined);
      await loadPage(0, signal);
    });
  }

  return (
    <div className="shrink-0 border-b border-[#DDE3DA] bg-white px-4 py-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          if (!open) loadList(0);
          else setEditingId(undefined);
        }}
        className="flex items-center gap-2 text-xs font-semibold text-[#176B63]"
      >
        <History className="h-4 w-4" /> Saved chats
      </button>
      {open && (
        <div className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs">
          {error && <p role="alert" className="py-1 text-red-700">{error}</p>}
          {hasMissingChat && <p role="status" className="py-1 text-[#65716B]">A saved chat is no longer available.</p>}
          {busy && <p className="py-1 text-[#65716B]">Loading…</p>}
          {!visibleItems.length && !busy && !error && <p className="py-1 text-[#65716B]">No saved chats yet.</p>}
          {visibleItems.map((item) => {
            const change = titleChanges[item.id];
            const saving = change?.status === 'saving';
            // A request started before the rename settled can still return the old title.
            const useLocalTitle = change && 'title' in change && (saving || item.titleChangeAtLoad !== change);
            const title = useLocalTitle ? change.title : item.title;
            const failed = change?.status === 'failed' && change.retryTitle !== title;

            return (
              <div key={item.id} className="rounded-md bg-[#F5F6F2] px-2 py-1.5">
                {editingId === item.id ? (
                  <ChatTitleEditor
                    title={title}
                    onCancel={() => finishEditing(item.id)}
                    onSave={(newTitle) => {
                      finishEditing(item.id);
                      void renameChat(item.id, title, newTitle);
                    }}
                  />
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <button
                        id={`open-chat-${item.id}`}
                        onClick={() => openChat(item.id)}
                        disabled={busy || streaming}
                        className="min-w-0 flex-1 truncate rounded text-left focus-visible:outline-2 focus-visible:outline-[#176B63] disabled:opacity-50"
                        title={title}
                        aria-current={activeId === item.id ? 'true' : undefined}
                      >
                        {title}
                      </button>
                      {saving && <span role="status" className="shrink-0 text-[11px] text-[#65716B]">Saving…</span>}
                      {confirmDelete === item.id ? (
                        <>
                          <button onClick={() => deleteChat(item.id)} disabled={busy || streaming || saving} className="text-red-700">Delete chat</button>
                          <button onClick={() => setConfirmDelete(undefined)}>Cancel</button>
                        </>
                      ) : (
                        <>
                          <button
                            id={`rename-chat-${item.id}`}
                            onClick={() => {
                              setConfirmDelete(undefined);
                              setEditingId(item.id);
                            }}
                            disabled={busy || saving}
                            aria-label={`Rename chat: ${title}`}
                            title="Rename chat"
                            className="rounded p-1 text-[#65716B] hover:text-[#176B63] focus-visible:outline-2 focus-visible:outline-[#176B63] disabled:opacity-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button onClick={() => setConfirmDelete(item.id)} disabled={busy || streaming || saving}
                            aria-label={`Delete chat: ${title}`} className="p-1 text-[#65716B] disabled:opacity-50">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                    {failed && (
                      <div className="flex items-center gap-2 pt-1 text-red-700">
                        <span role="alert">Could not save the title.</span>
                        <button
                          type="button"
                          onClick={() => void renameChat(item.id, title, change.retryTitle)}
                          disabled={busy || confirmDelete === item.id}
                          className="rounded font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176B63] disabled:opacity-50"
                        >
                          Retry
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
          {hasMore && <button onClick={() => loadList(items.length)} disabled={busy} className="py-1 text-[#176B63]">Load more chats</button>}
        </div>
      )}
    </div>
  );
}
