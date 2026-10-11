import { useMemo, useState, type MouseEvent } from 'react';
import { isoDate } from '../../shared/calendar';
import type { NotificationEntry } from '../../shared/data/notifications';
import { useDataQuery } from '../data/useDataQuery';
import { useNotifications } from '../data/useNotifications';
import { runCommand } from '../hooks/useCommands';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { useTokenPx } from '../hooks/useTokenPx';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { InboxGroupHeaderPresenter } from '../presenters/InboxGroupHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { NotificationRowPresenter } from '../presenters/NotificationRowPresenter';
import { NotificationsHeaderPresenter } from '../presenters/NotificationsHeaderPresenter';
import { VirtualListContainer } from './VirtualListContainer';

type Row =
  | { kind: 'day'; id: string; title: string; count: number }
  | {
      kind: 'entry';
      id: string;
      entry: NotificationEntry;
      /** First of its batch: shows the batch's time. */
      leads: boolean;
    };

const NO_PARAMS = {};

const timeLabel = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
});
const dateLabel = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const dateYearLabel = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function dayTitle(at: number, now: number) {
  const date = new Date(at);
  const today = new Date(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (isoDate(date) === isoDate(today)) return 'Today';
  if (isoDate(date) === isoDate(yesterday)) return 'Yesterday';
  return date.getFullYear() === today.getFullYear()
    ? dateLabel.format(date)
    : dateYearLabel.format(date);
}

/** Newest first, a header per day, batches kept together under one time. */
function toRows(entries: NotificationEntry[], now: number): Row[] {
  // A batch sorts by its newest entry, so its entries stay together.
  const batchAt = new Map<number, number>();
  for (const entry of entries) {
    batchAt.set(entry.batch, Math.max(batchAt.get(entry.batch) ?? 0, entry.at));
  }
  const sorted = [...entries].sort(
    (a, b) =>
      (batchAt.get(b.batch) ?? 0) - (batchAt.get(a.batch) ?? 0) ||
      b.batch - a.batch ||
      b.at - a.at ||
      b.id - a.id,
  );
  const rows: Row[] = [];
  let day: Extract<Row, { kind: 'day' }> | undefined;
  let batch: number | undefined;
  for (const entry of sorted) {
    const id = `day:${isoDate(new Date(entry.at))}`;
    if (day?.id !== id) {
      day = { kind: 'day', id, title: dayTitle(entry.at, now), count: 0 };
      rows.push(day);
      batch = undefined;
    }
    day.count++;
    rows.push({
      kind: 'entry',
      id: `n:${entry.id}`,
      entry,
      leads: entry.batch !== batch,
    });
    batch = entry.batch;
  }
  return rows;
}

/** Notification history: every desktop notification the rules showed. */
export function NotificationsPageContainer() {
  const notifications = useNotifications();
  // Rule names for each row. TODO: switch to useRules once it lands.
  const rules = useDataQuery('rules', NO_PARAMS);
  const now = useNow();
  const linkFor = useIssueLinks();
  const rowHeight = useTokenPx('--inbox-row-h');
  const headerHeight = useTokenPx('--group-header-h');
  const [selection, setSelection] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const entries = notifications.data ?? [];
  // Day titles only change at midnight; recompute with the entries.
  const today = isoDate(new Date(now));
  const rows = useMemo(() => toRows(entries, now), [entries, today]);
  const ruleNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const { rule } of rules.data?.rules ?? []) {
      names.set(rule.id, rule.name);
    }
    return names;
  }, [rules.data]);

  const open = (row: Row | undefined) => {
    const key = row?.kind === 'entry' ? row.entry.issueKey : undefined;
    if (key) void runCommand('issue.open', { key });
  };

  let body;
  if (notifications.status === 'loading') {
    body = <MessagePresenter title="Loading…" />;
  } else if (notifications.status === 'error' && !notifications.data) {
    body = (
      <MessagePresenter
        title="Couldn’t load notifications"
        detail={notifications.error}
        tone="error"
      />
    );
  } else if (entries.length === 0) {
    body = (
      <MessagePresenter
        title="No notifications yet"
        detail="Rules with Notify show here."
      />
    );
  } else {
    body = (
      <VirtualListContainer<Row>
        items={rows}
        getKey={(row) => row.id}
        estimateSize={(row) => (row.kind === 'day' ? headerHeight : rowHeight)}
        measure
        isSelectable={(row) => row.kind === 'entry'}
        skipUnselectable
        vimKeys
        multiple={false}
        getLabel={(row) => (row.kind === 'day' ? row.title : row.entry.title)}
        selection={selection}
        onSelectionChange={setSelection}
        onActivate={(keys) => open(rows.find((row) => row.id === keys[0]))}
        onItemMouseDown={(row, _index, event: MouseEvent) => {
          if (event.button === 0) open(row);
          return false;
        }}
        label="Notifications"
        renderItem={(row, state) => {
          if (row.kind === 'day') {
            return (
              <InboxGroupHeaderPresenter
                title={row.title}
                count={row.count}
                focused={state.focused}
              />
            );
          }
          const { entry } = row;
          return (
            <NotificationRowPresenter
              time={row.leads ? timeLabel.format(entry.at) : undefined}
              title={entry.title}
              body={entry.body}
              issueKey={entry.issueKey}
              keyLink={entry.issueKey ? linkFor(entry.issueKey) : undefined}
              ruleName={entry.ruleId ? ruleNames.get(entry.ruleId) : undefined}
              selected={state.selected}
              focused={state.focused}
            />
          );
        }}
      />
    );
  }

  return (
    <IssuesViewLayout
      header={<NotificationsHeaderPresenter count={entries.length} />}
      body={body}
    />
  );
}
