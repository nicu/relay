import { overallSync, syncingText } from '../../shared/data/sync';
import { useSyncFailures, useSyncStatus } from '../data/useSyncStatus';
import { runCommand } from '../hooks/useCommands';
import { useNow } from '../hooks/useNow';
import { useReviewQueue } from '../hooks/useReviewQueue';
import { useStore } from '../hooks/useStore';
import { useSyncPopover } from '../hooks/useSyncPopover';
import { SidebarStatusLayout } from '../layouts/SidebarStatusLayout';
import { ErrorsStatusPresenter } from '../presenters/ErrorsStatusPresenter';
import { OutboxPopoverPresenter } from '../presenters/OutboxPopoverPresenter';
import { ReviewStatusPresenter } from '../presenters/ReviewStatusPresenter';
import { SyncStatusPresenter } from '../presenters/SyncStatusPresenter';
import { fetchHeading, fetchProgress } from '../view-models/fetchEverything';
import { reviewStatusTitle } from '../view-models/review';
import {
  outboxHeading,
  outboxRows,
  sidebarSyncView,
  syncFailureRows,
} from '../view-models/syncStatus';

/**
 * The sidebar's footer (docs/ui-structure.md › Sidebar): the sync status,
 * quiet while all is in Jira, opening the changes not in Jira, what failed
 * and Fetch Everything's progress upward; then the errors and what waits
 * for review, each only when there are some. On the rail: one dot, the
 * badges stacked above it.
 */
export function SidebarStatusContainer({ compact }: { compact: boolean }) {
  const sync = useSyncStatus();
  const fetchAll = useStore('issues.fetchEverything');
  const outbox = useStore('outbox');
  const pausedUntil = useStore('jira.pausedUntil');
  const { timeFormat } = useStore('app.preferences');
  const failures = useSyncFailures();
  const errors = useStore('errors.unseen');
  const toReview = useReviewQueue().items;
  const now = useNow();
  const popover = useSyncPopover();
  const waiting = outbox.entries.length;

  const status = sidebarSyncView(
    overallSync(
      sync.state,
      fetchAll.running,
      outbox,
      failures.length,
      pausedUntil,
    ),
    {
      timeFormat,
      lastSyncedAt: sync.lastSyncedAt,
      now,
      fetching: fetchAll.running
        ? fetchProgress(fetchAll).toLowerCase()
        : undefined,
      syncing: syncingText(sync.syncing) || undefined,
    },
  );
  // Fetch Everything's, else the changes' and failures'.
  const heading = fetchAll.running
    ? fetchHeading(fetchAll)
    : outboxHeading(sync.state, outbox, failures.length, {
        until: pausedUntil,
        timeFormat,
      });
  const steps = fetchAll.running ? fetchHeading(fetchAll).steps : [];
  const stopFetching = () =>
    void runCommand('issues.cancelFetchEverything', undefined);

  return (
    <SidebarStatusLayout
      compact={compact}
      status={
        <SyncStatusPresenter
          shape={compact ? 'dot' : 'row'}
          status={status}
          labels={[status.label]}
          anchorRef={popover.anchorRef}
          popover={
            popover.shown && (
              <OutboxPopoverPresenter
                {...heading}
                steps={steps.length > 0 ? steps : undefined}
                anchor={
                  popover.anchor
                    ? { element: popover.anchor, align: 'start', up: true }
                    : { x: 0, y: 0 }
                }
                rows={outboxRows(outbox, timeFormat)}
                failures={syncFailureRows(failures, now, timeFormat)}
                popoverRef={popover.popoverRef}
                onOpen={(key) => {
                  popover.close();
                  void runCommand('issues.open', { key });
                }}
                onCopy={(text) => void runCommand('app.copyText', { text })}
                onDiscard={(id) => void runCommand('outbox.discard', { id })}
                onKeepMine={(id) => void runCommand('outbox.keepMine', { id })}
                onOpenFailure={(failure) => {
                  popover.close();
                  if (failure.issueKey)
                    void runCommand('issues.open', { key: failure.issueKey });
                  else if (failure.page)
                    void runCommand(failure.page, undefined);
                }}
                onRetryFailure={(topic) =>
                  void runCommand('sync.retry', { topic })
                }
                onDismissFailure={(topic) =>
                  void runCommand('sync.dismiss', { topic })
                }
                onDismissAll={() =>
                  void runCommand('sync.dismissAll', undefined)
                }
                onTryNow={() => {
                  if (waiting) void runCommand('outbox.retryAll', undefined);
                  if (failures.length)
                    void runCommand('sync.retryFailed', undefined);
                }}
                onStop={fetchAll.running ? stopFetching : undefined}
              />
            )
          }
          onOpen={
            popover.openable
              ? () => void runCommand('outbox.showChanges', undefined)
              : undefined
          }
          cancel={
            fetchAll.running
              ? { label: 'Stop fetching everything', onCancel: stopFetching }
              : undefined
          }
        />
      }
      badges={
        <>
          {/* Every error the app recorded since the Errors page showed. */}
          {errors > 0 && (
            <ErrorsStatusPresenter
              shape="badge"
              count={errors}
              onOpen={() => void runCommand('nav.errors', undefined)}
            />
          )}
          {/* What waits for review: change sets, MCP clients' and
              plugins' writes asking for approval, rules' Jira actions that
              ask first. Opens the oldest. */}
          {toReview.length > 0 && (
            <ReviewStatusPresenter
              shape="badge"
              count={toReview.length}
              title={reviewStatusTitle(toReview)}
              onOpen={() => void runCommand('changes.review', undefined)}
            />
          )}
        </>
      }
    />
  );
}
