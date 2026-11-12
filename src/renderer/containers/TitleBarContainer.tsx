import { useRef, useState } from 'react';
import { overallSync } from '../../shared/data/sync';
import { useSyncFailures, useSyncStatus } from '../data/useSyncStatus';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useDismiss } from '../hooks/useDismiss';
import { useReviewQueue } from '../hooks/useReviewQueue';
import { useKnowledgeStatus } from '../hooks/useKnowledgeStatus';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useWindowControls } from '../hooks/useWindowControls';
import type { SidebarMode } from '../layouts/WindowFrameLayout';
import { TitleBarLayout } from '../layouts/TitleBarLayout';
import { AppMenuPresenter } from '../presenters/AppMenuPresenter';
import { CommandSearchPresenter } from '../presenters/CommandSearchPresenter';
import { ErrorsStatusPresenter } from '../presenters/ErrorsStatusPresenter';
import { HistoryNavPresenter } from '../presenters/HistoryNavPresenter';
import { ReviewStatusPresenter } from '../presenters/ReviewStatusPresenter';
import { PanelTogglePresenter } from '../presenters/PanelTogglePresenter';
import { SyncStatusPresenter } from '../presenters/SyncStatusPresenter';
import { OutboxPopoverPresenter } from '../presenters/OutboxPopoverPresenter';
import { fetchHeading, fetchProgress } from '../view-models/fetchEverything';
import { knowledgeSyncStep } from '../view-models/knowledge';
import { reviewStatusTitle } from '../view-models/review';
import {
  outboxHeading,
  outboxRows,
  SYNC_STATUS_LABELS,
  syncFailureRows,
  syncStatusView,
} from '../view-models/syncStatus';
import { WindowCaptionsContainer } from './WindowCaptionsContainer';

interface TitleBarContainerProps {
  sidebarMode: SidebarMode;
  inspectorOpen: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
}

export function TitleBarContainer({
  sidebarMode,
  inspectorOpen,
  canGoBack,
  canGoForward,
}: TitleBarContainerProps) {
  const { platform, shortcutFor } = usePlatform();
  const controls = useWindowControls();
  const syncState = useSyncStatus().state;
  // Fetch Everything reads as syncing, and can stop from here.
  const fetchAll = useStore('issues.fetchEverything');
  const outbox = useStore('outbox');
  const { timeFormat } = useStore('app.preferences');
  const failures = useSyncFailures();
  const errors = useStore('errors.unseen');
  const toReview = useReviewQueue().items;
  const status = syncStatusView(
    overallSync(syncState, fetchAll.running, outbox, failures.length),
  );
  const waiting = outbox.entries.length;
  const listed = waiting + failures.length;
  // Product knowledge's indexing is one more row of the same list.
  const knowledgeStep = knowledgeSyncStep(useKnowledgeStatus());
  // Fetch Everything's progress opens from the status too, on every page.
  const openable = listed > 0 || fetchAll.running || !!knowledgeStep;

  // The changes not in Jira and what failed to sync, and Fetch Everything's
  // progress, under the status; it closes once they're all done.
  const [open, setOpen] = useState(false);
  const shown = open && openable;
  const popoverRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);
  const [statusAt, setStatusAt] = useState<HTMLSpanElement | null>(null);
  useDismiss(shown, [popoverRef, statusRef], () => setOpen(false));
  useCommandHandler(
    'outbox.showChanges',
    () => {
      setStatusAt(statusRef.current);
      setOpen((was) => !was);
    },
    openable,
  );
  const heading = fetchAll.running
    ? fetchHeading(fetchAll)
    : outboxHeading(syncState, outbox, failures.length);
  const steps = [
    ...(fetchAll.running ? fetchHeading(fetchAll).steps : []),
    ...(knowledgeStep ? [knowledgeStep] : []),
  ];

  // macOS: traffic lights sit over the sidebar column (hidden in fullscreen).
  // Windows / GNOME: app mark + ≡ menu on the left, window buttons on the right.
  const lead =
    platform === 'macos' ? (
      <WindowCaptionsContainer side="lead" />
    ) : (
      <AppMenuPresenter
        menuLabel={platform === 'windows' ? 'Menu' : 'Main menu'}
        onOpenMenu={controls.showMenu}
      />
    );

  return (
    <TitleBarLayout
      platform={platform}
      sidebarMode={sidebarMode}
      lead={lead}
      leadAction={
        <PanelTogglePresenter
          side="left"
          label={sidebarMode === 'rail' ? 'Show sidebar' : 'Hide sidebar'}
          open={sidebarMode === 'full'}
          shortcut={shortcutFor('view.toggleSidebar')}
          onToggle={() => runCommand('view.toggleSidebar', undefined)}
        />
      }
      history={
        <HistoryNavPresenter
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          onBack={() => runCommand('nav.back', undefined)}
          onForward={() => runCommand('nav.forward', undefined)}
          shortcuts={{
            back: shortcutFor('nav.back'),
            forward: shortcutFor('nav.forward'),
          }}
        />
      }
      search={
        <CommandSearchPresenter
          shortcut={shortcutFor('view.focusSearch') ?? ''}
          onOpen={() => void runCommand('view.focusSearch', undefined)}
        />
      }
      status={
        <>
          {/* What waits for review: change sets (MCP's, a skill's run in
              another window) and MCP clients' writes asking for approval.
              Opens the oldest. */}
          {toReview.length > 0 && (
            <ReviewStatusPresenter
              count={toReview.length}
              title={reviewStatusTitle(toReview)}
              onOpen={() => void runCommand('changes.review', undefined)}
            />
          )}
          {/* Every error the app recorded since the Errors page showed, beside
              the sync status: what's wrong reads in one place. */}
          {errors > 0 && (
            <ErrorsStatusPresenter
              count={errors}
              onOpen={() => void runCommand('nav.errors', undefined)}
            />
          )}
          <SyncStatusPresenter
            status={
              fetchAll.running
                ? {
                    ...status,
                    detail: `Fetching everything · ${fetchProgress(fetchAll).toLowerCase()}`,
                  }
                : status
            }
            labels={SYNC_STATUS_LABELS}
            anchorRef={statusRef}
            popover={
              shown && (
                <OutboxPopoverPresenter
                  {...heading}
                  steps={steps.length > 0 ? steps : undefined}
                  anchor={
                    statusAt
                      ? { element: statusAt, align: 'end' }
                      : { x: 0, y: 0 }
                  }
                  rows={outboxRows(outbox, timeFormat)}
                  failures={syncFailureRows(failures, Date.now(), timeFormat)}
                  popoverRef={popoverRef}
                  onOpen={(key) => {
                    setOpen(false);
                    void runCommand('issue.open', { key });
                  }}
                  onCopy={(text) => void runCommand('app.copyText', { text })}
                  onDiscard={(id) => void runCommand('outbox.discard', { id })}
                  onKeepMine={(id) =>
                    void runCommand('outbox.keepMine', { id })
                  }
                  onOpenFailure={(failure) => {
                    setOpen(false);
                    if (failure.issueKey)
                      void runCommand('issue.open', { key: failure.issueKey });
                    else if (failure.page)
                      void runCommand(failure.page, undefined);
                  }}
                  onRetryFailure={(topic) =>
                    void runCommand('sync.retry', { topic })
                  }
                  onDismissFailure={(topic) =>
                    void runCommand('sync.dismiss', { topic })
                  }
                  onTryNow={() => {
                    if (waiting) void runCommand('outbox.retryAll', undefined);
                    if (failures.length)
                      void runCommand('sync.retryFailed', undefined);
                  }}
                  onStop={
                    fetchAll.running
                      ? () =>
                          void runCommand(
                            'issues.cancelFetchEverything',
                            undefined,
                          )
                      : undefined
                  }
                />
              )
            }
            onOpen={
              openable
                ? () => void runCommand('outbox.showChanges', undefined)
                : undefined
            }
            cancel={
              fetchAll.running
                ? {
                    label: 'Stop fetching everything',
                    onCancel: () =>
                      void runCommand(
                        'issues.cancelFetchEverything',
                        undefined,
                      ),
                  }
                : undefined
            }
          />
          <PanelTogglePresenter
            side="right"
            label="Toggle right panel"
            open={inspectorOpen}
            shortcut={shortcutFor('view.toggleInspector')}
            onToggle={() => runCommand('view.toggleInspector', undefined)}
          />
        </>
      }
      captions={<WindowCaptionsContainer side="trailing" />}
    />
  );
}
