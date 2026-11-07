import { useMemo } from 'react';
import type { useAssistantPageChats } from '../hooks/useAssistantPageChats';
import { useChatRowMenu } from '../hooks/useChatRowMenu';
import { runCommand } from '../hooks/useCommands';
import {
  HISTORY_SEARCH_KEY,
  type useHistorySearch,
} from '../hooks/useHistorySearch';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useTokenPx } from '../hooks/useTokenPx';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { AssistantHeaderPresenter } from '../presenters/AssistantHeaderPresenter';
import { ConversationRowPresenter } from '../presenters/ConversationRowPresenter';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import type { HistoryNode } from '../../shared/conversations';
import {
  historyEmpty,
  historyNodeLabel,
  historyRow,
} from '../view-models/assistantHistory';
import { VirtualTreeContainer } from './VirtualTreeContainer';

/**
 * The Assistant page's history: `Assistant`, New and Search chats over one
 * searchable list grouped Issues · Epics · General · Scheduled (newest
 * first in each, the groups by their newest chat).
 */
export function AssistantHistoryContainer({
  chats,
  search,
}: {
  chats: ReturnType<typeof useAssistantPageChats>;
  search: ReturnType<typeof useHistorySearch>;
}) {
  const { conversations, roots, cursor, open } = chats;
  const { shortcutFor } = usePlatform();
  const now = useNow();
  // Turns in progress or waiting: each chat row's state.
  const turns = useStore('assistant.turns');
  const rowHeight = useTokenPx('--inbox-row-h');
  const headerHeight = useTokenPx('--group-header-h');
  const rowMenu = useChatRowMenu(open);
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
        getLabel={historyNodeLabel}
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
        empty={<MessagePresenter {...historyEmpty(chats.anyChats)} />}
        renderItem={(node, state) =>
          node.kind === 'group' ? (
            <GroupHeaderPresenter
              title={node.title}
              count={node.count}
              expanded={state.expanded}
              focused={state.focused}
            />
          ) : (
            <ConversationRowPresenter
              view={historyRow(node.summary, now, turns)}
              selected={state.selected}
              focused={state.focused}
            />
          )
        }
      />
    );
  }

  return (
    <IssuesViewLayout
      header={
        <AssistantHeaderPresenter
          query={search.query}
          onQueryChange={search.setQuery}
          searchRef={search.searchRef}
          searchKey={HISTORY_SEARCH_KEY}
          onSearchKeyDown={search.onSearchKeyDown}
          onNew={() => void runCommand('assistant.newConversation', undefined)}
          newShortcut={shortcutFor('assistant.newConversation')}
          onOpenSkills={() => void runCommand('nav.skills', undefined)}
        />
      }
      body={list}
    />
  );
}
