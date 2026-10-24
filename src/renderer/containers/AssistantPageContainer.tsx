import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ConversationFilter,
  ConversationSummary,
} from '../../shared/conversations';
import { useConversations } from '../data/useConversations';
import { useMutation } from '../data/useMutation';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu, type MenuEntry } from '../hooks/useContextMenu';
import { useConversationCursor } from '../hooks/useConversationCursor';
import { issueMenu, useIssueEntries } from '../hooks/useIssueLinks';
import { isEditable } from '../hooks/useKeymap';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useTokenPx } from '../hooks/useTokenPx';
import { AssistantPageLayout } from '../layouts/AssistantPageLayout';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { AssistantHeaderPresenter } from '../presenters/AssistantHeaderPresenter';
import { ConversationRowPresenter } from '../presenters/ConversationRowPresenter';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import {
  historyRow,
  historyTree,
  type HistoryNode,
} from '../view/assistantPageShape';
import { AssistantChatContainer } from './AssistantChatContainer';
import { VirtualTreeContainer } from './VirtualTreeContainer';

/** The key that puts the cursor in the history's search, outside text fields. */
const SEARCH_KEY = '/';

/**
 * The Assistant page (sidebar, ⌘5): the history of chats, one searchable
 * list grouped Issues · Epics · General · Scheduled (newest first in each, the groups by their newest chat),
 * beside the chat column (`AssistantChatContainer`): the open chat, or a
 * new one (⌘N) when composing or when there is none. The history hides and shows with `assistant.toggleHistory`
 * (⇧⌘\, the chat header's sidebar button), kept per window. Its context
 * is the right panel (`AssistantPanelContainer`).
 * Issue chats are the ones the side panel shows on the issue.
 */
export function AssistantPageContainer() {
  const { shortcutFor, acceleratorFor } = usePlatform();
  const entriesFor = useIssueEntries();
  const now = useNow();
  // Turns in progress or waiting: each chat row's state.
  const turns = useStore('assistant.turns');
  const openMenu = useContextMenu();
  const rowHeight = useTokenPx('--inbox-row-h');
  const headerHeight = useTokenPx('--group-header-h');
  const [cursor, setCursor] = useConversationCursor();

  // ── The list of chats (`assistant.toggleHistory`), per window ─────────
  const [historyOpen, setHistoryOpen] = usePersistentState(
    'relay.assistant.history',
    true,
  );
  useCommandHandler('assistant.toggleHistory', () =>
    setHistoryOpen((open) => !open),
  );

  // ── Search (`/`, ⌘F `assistant.find`) ───────────────────────────────
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  // Hidden, the list shows first; the search is there a frame later.
  const focusSearch = () => {
    setHistoryOpen(true);
    requestAnimationFrame(() => {
      searchRef.current?.focus();
      searchRef.current?.select();
    });
  };
  useCommandHandler('assistant.find', focusSearch);
  // `/` is the page's view key: anywhere on it but in a field or a menu
  // (before a list's type-to-find takes it).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== SEARCH_KEY || event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditable(event.target)) return;
      if ('floating' in document.documentElement.dataset) return;
      event.preventDefault();
      event.stopPropagation();
      setHistoryOpen(true);
      requestAnimationFrame(() => {
        searchRef.current?.focus();
        searchRef.current?.select();
      });
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [setHistoryOpen]);
  const text = query.trim();
  const params = useMemo<ConversationFilter | undefined>(
    () => (text ? { text } : undefined),
    [text],
  );
  const conversations = useConversations(params);
  const everything = useConversations();
  const all = useMemo(() => everything.data ?? [], [everything.data]);
  const shown = useMemo(() => conversations.data ?? [], [conversations.data]);
  const roots = useMemo(() => historyTree(shown), [shown]);
  // The list's order (by group), for moving on from a deleted chat.
  const ordered = useMemo(
    () =>
      roots.flatMap((root) =>
        (root.children ?? []).flatMap((node) =>
          node.item.kind === 'chat' ? [node.item.summary] : [],
        ),
      ),
    [roots],
  );
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    'relay.assistant.collapsed',
    [],
  );
  const expanded = useMemo(
    () =>
      new Set(
        roots.map((root) => root.key).filter((key) => !collapsed.includes(key)),
      ),
    [roots, collapsed],
  );

  const current = all.find((s) => s.conversation.id === cursor.current);
  const open = (id: string | null) =>
    setCursor({ current: id, composing: false });

  // A chat opened from elsewhere (Open in main area, an Inbox item) ends
  // the new chat.
  const shownId = useRef(cursor.current);
  useEffect(() => {
    if (shownId.current === cursor.current) return;
    shownId.current = cursor.current;
    if (cursor.current && cursor.composing) setCursor({ composing: false });
  }, [cursor.current, cursor.composing, setCursor]);

  // A chat just started here, until the list has it.
  const started = useRef<string | null>(null);
  const openStarted = (id: string) => {
    started.current = id;
    open(id);
  };
  // Reached: its chat mounts with the box focused, to type the next.
  const justStarted =
    !!started.current && current?.conversation.id === started.current;
  if (justStarted) started.current = null;

  // Start on the newest chat, and move on when the open one is gone
  // (deleted): not when the search hides it, nor while a chat just started
  // here hasn't reached the list yet.
  useEffect(() => {
    if (everything.status !== 'ready' || cursor.composing) return;
    if (cursor.current && cursor.current === started.current) return;
    if (!current) {
      const first = historyTree(all)[0]?.children?.[0]?.item;
      setCursor({
        current: first?.kind === 'chat' ? first.summary.conversation.id : null,
      });
    }
  }, [current, all, everything.status, cursor.composing, setCursor]);

  usePaletteContext(
    current?.conversation.issueKey
      ? {
          kinds: ['issue'],
          count: 1,
          key: current.conversation.issueKey,
          title: current.issueSummary ?? current.conversation.title,
          issueKeys: [current.conversation.issueKey],
        }
      : null,
  );

  // ── Delete (`assistant.deleteConversation`, ⌘⌫) ─────────────────────
  const remove = useMutation('conversationDelete');
  const deleteConversation = (summary: ConversationSummary | undefined) => {
    if (!summary) return;
    const index = ordered.indexOf(summary);
    const next = ordered[index + 1] ?? ordered[index - 1];
    void remove.run({
      ids: [summary.conversation.id],
      reopen: summary.conversation.id,
    });
    open(next && next !== summary ? next.conversation.id : null);
  };
  useCommandHandler(
    'assistant.deleteConversation',
    () => deleteConversation(current),
    !!current && !cursor.composing,
  );

  const rowMenu = (
    summary: ConversationSummary,
    at?: { x: number; y: number },
  ) => {
    open(summary.conversation.id);
    const key = summary.conversation.issueKey;
    const own: MenuEntry[] = [
      {
        label: 'Move to sidebar',
        accelerator: acceleratorFor('assistant.moveToSidebar'),
        // Opened above: the command moves the open one.
        run: () => void runCommand('assistant.moveToSidebar', undefined),
      },
      { separator: true },
      {
        label: 'Delete',
        accelerator: acceleratorFor('assistant.deleteConversation'),
        run: () => void runCommand('assistant.deleteConversation', undefined),
      },
    ];
    // An issue's chat: the issue's block first, as every row with a key
    // has it; then its own.
    const entries: MenuEntry[] = key
      ? issueMenu(key, entriesFor(key, { localKeys: false }), {
          trailing: own,
        })
      : [{ header: summary.conversation.title || 'Chat' }, ...own];
    void openMenu(entries, at);
  };

  // ── New chat (`assistant.newConversation`, ⌘N here) ─────────────────
  useCommandHandler('assistant.newConversation', () =>
    setCursor({ composing: true }),
  );

  const phase = useLoaderVisible(conversations.status === 'loading');
  let list;
  if (phase !== 'content') {
    list = phase === 'loader' && <Loader size="panel" label="Loading chats" />;
  } else if (conversations.status === 'error' && !conversations.data) {
    list = (
      <MessagePresenter
        title="Couldn’t load chats"
        detail={conversations.error}
        tone="error"
      />
    );
  } else {
    list = (
      <VirtualTreeContainer<HistoryNode>
        roots={roots}
        expanded={expanded}
        onExpandedChange={(next) =>
          setCollapsed(
            roots.filter((node) => !next.has(node.key)).map((node) => node.key),
          )
        }
        rowSize={(node) => (node.kind === 'group' ? headerHeight : rowHeight)}
        isSelectable={(node) => node.kind === 'chat'}
        skipUnselectable
        multiple={false}
        label="Chats"
        getLabel={(node) =>
          node.kind === 'group'
            ? node.title
            : (node.summary.issueSummary ?? node.summary.conversation.title)
        }
        stickyRoots
        selection={
          cursor.current && !cursor.composing
            ? new Set([cursor.current])
            : new Set<string>()
        }
        onSelectionChange={(next) => {
          const id = [...next][0];
          if (id) open(id);
        }}
        onItemContextMenu={(node, at) => {
          if (node.kind === 'chat') rowMenu(node.summary, at);
        }}
        empty={
          <MessagePresenter
            title={all.length === 0 ? 'No chats yet' : 'None here'}
            detail={
              all.length === 0
                ? 'Ask about an issue in its side panel, or start a chat here.'
                : 'Nothing matches the search.'
            }
          />
        }
        renderItem={(node, state) => {
          if (node.kind === 'group') {
            return (
              <GroupHeaderPresenter
                title={node.title}
                count={node.count}
                expanded={state.expanded}
                focused={state.focused}
              />
            );
          }
          const view = historyRow(node.summary, now, turns);
          return (
            <ConversationRowPresenter
              view={view}
              selected={state.selected}
              focused={state.focused}
            />
          );
        }}
      />
    );
  }

  const composing =
    cursor.composing || (everything.status === 'ready' && !current);
  return (
    <AssistantPageLayout
      history={
        historyOpen && (
          <IssuesViewLayout
            header={
              <AssistantHeaderPresenter
                query={query}
                onQueryChange={setQuery}
                searchRef={searchRef}
                searchKey={SEARCH_KEY}
                onSearchKeyDown={(event) => {
                  // Esc clears the search, then leaves it.
                  if (event.key !== 'Escape') return;
                  event.preventDefault();
                  if (query) setQuery('');
                  else event.currentTarget.blur();
                }}
                onNew={() =>
                  void runCommand('assistant.newConversation', undefined)
                }
                newShortcut={shortcutFor('assistant.newConversation')}
              />
            }
            body={list}
          />
        )
      }
      chat={
        (composing || current) && (
          <AssistantChatContainer
            key={composing ? 'new' : current?.conversation.id}
            summary={composing ? undefined : current}
            historyOpen={historyOpen}
            onStarted={openStarted}
            focusBox={justStarted}
          />
        )
      }
    />
  );
}
