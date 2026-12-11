import { useRef } from 'react';
import { anyUnread } from '../../shared/inbox-items';
import { inboxPaletteSelection, itemsOf } from '../../shared/inbox-selection';
import { inboxEmptyDetail } from '../../shared/inbox-notes';
import { runCommand, useCommandOffered } from '../hooks/useCommands';
import { useToolbar } from '../hooks/useToolbar';
import { useInboxCursor } from '../hooks/useInboxCursor';
import { useInboxDisplayMenu } from '../hooks/useInboxDisplayMenu';
import { useInboxList } from '../hooks/useInboxList';
import { useInboxListKeys } from '../hooks/useInboxListKeys';
import { useInboxOpenItem } from '../hooks/useInboxOpenItem';
import { useInboxPicks } from '../hooks/useInboxPicks';
import { useInboxReveal } from '../hooks/useInboxReveal';
import { useInboxRowActions } from '../hooks/useInboxRowActions';
import { useInboxRowMenu } from '../hooks/useInboxRowMenu';
import { useInboxShortcuts } from '../hooks/useInboxShortcuts';
import { useInboxTriage } from '../hooks/useInboxTriage';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { ListPageLayout } from '../layouts/ListPageLayout';
import { BulkBarPresenter } from '../presenters/BulkBarPresenter';
import { InboxEmptyPresenter } from '../presenters/InboxEmptyPresenter';
import { usePanelToggle } from '../hooks/usePanelToggle';
import { ListPageHeaderPresenter } from '../presenters/ListPageHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import { clearedViews, INBOX_FILTERS } from '../view-models/inboxTree';
import { InboxClearedContainer } from './InboxClearedContainer';
import { InboxListContainer } from './InboxListContainer';

/**
 * Inbox: what other people did on your issues, and your checks, until you
 * deal with it. Deterministic: every row is a fixed sentence about an event.
 *
 * Selection works like Linear: the keyboard cursor, the open item (`current`,
 * which follows the cursor) and the ticked set (`picked`) are separate. A
 * click opens and never ticks; X, the row checkbox, Shift-click, Shift+arrows
 * and ⌘A tick; Esc clears the ticks and keeps the open item.
 */
export function InboxPageContainer() {
  const list = useInboxList();
  const { inbox, all, snoozed, order } = list;
  const now = useNow();
  const [cursor] = useInboxCursor();
  const displayMenu = useInboxDisplayMenu(list);
  const actions = useInboxRowActions(all, list.keepUnderUnread);
  const currentItem = useInboxOpenItem(list);
  const picks = useInboxPicks(order);
  const { picked, picking } = picks;
  // The palette acts on what inbox commands act on.
  usePaletteContext(
    inboxPaletteSelection(itemsOf(all, picking ? picked : [cursor.current])),
  );
  const triage = useInboxTriage({ all, order, currentItem, picks });
  const { runOn } = triage;
  useInboxReveal(all);
  const rowMenu = useInboxRowMenu({ all, picked, runOn, actions });
  const keys = useInboxListKeys({ order, picks, triage, actions });
  const shortcuts = useInboxShortcuts();
  const viewRef = useRef<HTMLDivElement>(null);
  const panelToggle = usePanelToggle();

  // Rules is a module (Settings › Features): its link only while it's on.
  const rulesShown = useCommandOffered('nav.rules');
  const toolbar = useToolbar('inbox');
  const header = (
    <ListPageHeaderPresenter
      title="Inbox"
      count={all.length}
      links={
        rulesShown
          ? [
              {
                id: 'rules',
                icon: 'flow',
                label: 'Rules',
                onClick: () => void runCommand('nav.rules', undefined),
              },
            ]
          : []
      }
      menuLabel="View"
      menuOpen={displayMenu.open}
      menuButtonRef={displayMenu.buttonRef}
      onOpenMenu={() => void runCommand('view.displayOptions', undefined)}
      filter={{
        label: 'Filter',
        options: INBOX_FILTERS,
        value: list.filter,
        onChange: list.setFilter,
      }}
      panelToggle={panelToggle}
      toolbar={toolbar}
    />
  );

  const cleared = clearedViews(inbox.data?.clearedToday ?? []);
  const phase = useLoaderVisible(inbox.status === 'loading');
  let body;
  if (phase !== 'content') {
    body = phase === 'loader' && (
      <Loader size="page" label="Loading Inbox…" detail="Fetching from Jira" />
    );
  } else if (inbox.status === 'error' && !inbox.data) {
    body = (
      <MessagePresenter
        title="Couldn’t load Inbox"
        detail={inbox.error}
        tone="error"
      />
    );
  } else if (all.length === 0 && !list.showSnoozed) {
    body = (
      <InboxEmptyPresenter
        detail={inboxEmptyDetail(snoozed.length)}
        cleared={
          cleared.length > 0 && (
            <InboxClearedContainer items={cleared} linkFor={actions.linkFor} />
          )
        }
        onOpenMyWork={() => void runCommand('nav.open', { page: 'my-work' })}
      />
    );
  } else {
    body = (
      <InboxListContainer
        list={list}
        picks={picks}
        open={cursor.current}
        ticked={cursor.picked}
        now={now}
        actions={actions}
        keys={keys}
        onRowMenu={rowMenu}
        bulkBar={
          picking && (
            <BulkBarPresenter
              count={picked.length}
              anyUnread={anyUnread(all, [...cursor.picked])}
              onToggleRead={() => runOn(picked, 'inbox.toggleReadSelected')}
              onSnooze={() => runOn(picked, 'inbox.snoozeSelected')}
              snoozeRef={triage.snoozeRef}
              snoozeOpen={triage.snoozeOpen}
              onDone={() => runOn(picked, 'inbox.doneSelected')}
              onDismiss={() => runOn(picked, 'inbox.dismissSelected')}
              onClear={triage.stopPicking}
              shortcuts={shortcuts}
            />
          )
        }
      />
    );
  }

  return (
    <ListPageLayout
      testId="inbox-page"
      viewRef={viewRef}
      header={header}
      body={body}
    />
  );
}
