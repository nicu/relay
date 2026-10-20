import { useEffect, useMemo, useRef, useState } from 'react';
import {
  scopeOf,
  type ConversationFilter,
  type ConversationSummary,
  type ScopeKind,
} from '../../shared/conversations';
import { useConversations } from '../data/useConversations';
import { useMutation } from '../data/useMutation';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu, type MenuEntry } from '../hooks/useContextMenu';
import {
  selectConversation,
  useConversationCursor,
} from '../hooks/useConversationCursor';
import {
  issueMenu,
  useIssueEntries,
  useIssueLinks,
} from '../hooks/useIssueLinks';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { useTokenPx } from '../hooks/useTokenPx';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import {
  AssistantHeaderPresenter,
  type ConversationsFilter,
} from '../presenters/AssistantHeaderPresenter';
import { ConversationRowPresenter } from '../presenters/ConversationRowPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { NewConversationPresenter } from '../presenters/NewConversationPresenter';
import { Loader } from '../primitives';
import { conversationRow } from '../view/assistantShape';
import { VirtualListContainer } from './VirtualListContainer';

/**
 * The Assistant page (sidebar, ⌘5): every conversation, per issue and
 * general, newest first, searchable and filtered by kind; New conversation
 * starts a general one with a scope. The open one shows in the right panel
 * (`AssistantPanelContainer`).
 */
export function AssistantPageContainer() {
  const { shortcutFor, acceleratorFor } = usePlatform();
  const entriesFor = useIssueEntries();
  const now = useNow();
  const linkFor = useIssueLinks();
  const openMenu = useContextMenu();
  const rowHeight = useTokenPx('--inbox-row-h');
  const [cursor, setCursor] = useConversationCursor();
  const [filter, setFilter] = usePersistentState<ConversationsFilter>(
    'relay.assistant.filter',
    'all',
  );
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  useCommandHandler('assistant.find', () => {
    searchRef.current?.focus();
    searchRef.current?.select();
  });
  const text = query.trim();
  const params = useMemo<ConversationFilter>(
    () => ({
      ...(filter === 'all' ? {} : { kind: filter }),
      ...(text ? { text } : {}),
    }),
    [filter, text],
  );
  const conversations = useConversations(params);
  const total = useConversations().data?.length ?? 0;
  const shown = useMemo(() => conversations.data ?? [], [conversations.data]);
  const remove = useMutation('conversationDelete');
  const current = shown.find((s) => s.conversation.id === cursor.current);

  // Start on the first conversation, and move on when the open one is gone
  // (deleted, or filtered out).
  useEffect(() => {
    if (conversations.status !== 'ready') return;
    if (!current) selectConversation(shown[0]?.conversation.id ?? null);
  }, [current, shown, conversations.status]);

  usePaletteContext(
    current?.conversation.issueKey
      ? {
          kinds: ['issue'],
          count: 1,
          key: current.conversation.issueKey,
          title: current.conversation.title,
          issueKeys: [current.conversation.issueKey],
        }
      : null,
  );

  const deleteConversation = (summary: ConversationSummary | undefined) => {
    if (!summary) return;
    const index = shown.indexOf(summary);
    const next = shown[index + 1] ?? shown[index - 1];
    void remove.run({ ids: [summary.conversation.id] });
    selectConversation(next ? next.conversation.id : null);
  };
  useCommandHandler(
    'assistant.deleteConversation',
    () => deleteConversation(current),
    !!current,
  );

  const rowMenu = (
    summary: ConversationSummary,
    at?: { x: number; y: number },
  ) => {
    selectConversation(summary.conversation.id);
    const key = summary.conversation.issueKey;
    const own: MenuEntry[] = [
      {
        label: 'Delete',
        accelerator: acceleratorFor('assistant.deleteConversation'),
        // Selected above: the command deletes the open one.
        run: () => void runCommand('assistant.deleteConversation', undefined),
      },
    ];
    // An issue's conversation: the issue's block first, as every row
    // with a key has it; then its own.
    const entries: MenuEntry[] = key
      ? issueMenu(key, entriesFor(key, { localKeys: false }), {
          actions: [
            {
              label: 'Open on the issue',
              run: () => void runCommand('issue.openConversation', { key }),
            },
          ],
          trailing: own,
        })
      : [{ header: summary.conversation.title || 'Conversation' }, ...own];
    void openMenu(entries, at);
  };

  // ── New conversation (`assistant.newConversation`) ──────────────────
  // The page's own (⌘N here; useAssistantCommands' elsewhere).
  useCommandHandler('assistant.newConversation', () =>
    setCursor({ composing: true }),
  );
  const [kind, setKind] = useState<ScopeKind>('myWork');
  const [value, setValue] = useState('');
  const [question, setQuestion] = useState('');
  const scope = scopeOf(kind, value);
  const closeNew = () => {
    setCursor({ composing: false });
    setValue('');
    setQuestion('');
  };
  const startNew = async () => {
    if (!scope) return;
    const ask = question.trim();
    closeNew();
    // A filter that would hide it gives way.
    if (filter !== 'all' && filter !== 'general') setFilter('all');
    setQuery('');
    const started = await runCommand('assistant.startConversation', {
      scope,
      ...(ask ? { text: ask } : {}),
    });
    if (started) selectConversation(started.conversationId);
  };

  const phase = useLoaderVisible(conversations.status === 'loading');
  let body;
  if (phase !== 'content') {
    body = phase === 'loader' && (
      <Loader size="page" label="Loading conversations" />
    );
  } else if (conversations.status === 'error' && !conversations.data) {
    body = (
      <MessagePresenter
        title="Couldn’t load conversations"
        detail={conversations.error}
        tone="error"
      />
    );
  } else {
    body = (
      <VirtualListContainer<ConversationSummary>
        items={shown}
        getKey={(summary) => summary.conversation.id}
        estimateSize={() => rowHeight}
        vimKeys
        multiple={false}
        label="Conversations"
        getLabel={(summary) => summary.conversation.title}
        selection={
          cursor.current ? new Set([cursor.current]) : new Set<string>()
        }
        onSelectionChange={(next) => {
          const id = [...next][0];
          if (id) selectConversation(id);
        }}
        onItemContextMenu={(summary, at) => rowMenu(summary, at)}
        empty={
          <MessagePresenter
            title={total === 0 ? 'No conversations yet' : 'None here'}
            detail={
              total === 0
                ? 'Ask about an issue on its Assistant tab, or start a general conversation.'
                : text
                  ? 'Nothing matches the search.'
                  : 'Pick another filter to see the rest.'
            }
            action={
              total === 0
                ? {
                    label: 'New conversation',
                    onClick: () =>
                      void runCommand('assistant.newConversation', undefined),
                  }
                : undefined
            }
          />
        }
        renderItem={(summary, state) => {
          const key = summary.conversation.issueKey;
          return (
            <ConversationRowPresenter
              view={conversationRow(summary, now)}
              selected={state.selected}
              focused={state.focused}
              keyLink={key ? linkFor(key) : undefined}
            />
          );
        }}
      />
    );
  }

  return (
    <>
      <IssuesViewLayout
        header={
          <AssistantHeaderPresenter
            count={total}
            filter={filter}
            onFilterChange={setFilter}
            query={query}
            onQueryChange={setQuery}
            searchRef={searchRef}
            onSearchKeyDown={(event) => {
              // Esc clears the search, then leaves it.
              if (event.key !== 'Escape') return;
              event.preventDefault();
              if (query) setQuery('');
              else event.currentTarget.blur();
            }}
            shown={
              filter !== 'all' || text
                ? `${shown.length} of ${total}`
                : undefined
            }
            onNew={() =>
              void runCommand('assistant.newConversation', undefined)
            }
            newShortcut={shortcutFor('assistant.newConversation')}
            onRecipes={() => void runCommand('nav.recipes', undefined)}
          />
        }
        body={body}
      />
      {cursor.composing && (
        <NewConversationPresenter
          kind={kind}
          onKindChange={(next) => {
            setKind(next);
            setValue('');
          }}
          value={value}
          onValueChange={setValue}
          question={question}
          onQuestionChange={setQuestion}
          invalid={!scope}
          onStart={() => void startNew()}
          onCancel={closeNew}
        />
      )}
    </>
  );
}
