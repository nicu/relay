import {
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  InboxActor,
  InboxItem,
  SnoozeCondition,
} from '../../shared/data/inbox';
import { formatAge, formatClock } from '../../shared/format';
import { bindingLabel } from '../../shared/keymap';
import {
  CHECK_RULES,
  eventActor,
  eventText,
  snoozeText,
} from '../../shared/inbox-text';
import { ruleSentence } from '../../shared/rules/text';
import { epicTone, statusKind } from '../../shared/workflow';
import { useInbox } from '../data/useInbox';
import { useMutation } from '../data/useMutation';
import { runCommand } from '../hooks/useCommands';
import {
  menuAnchor,
  menuTriggers,
  useContextMenu,
} from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useInboxCursor } from '../hooks/useInboxCursor';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import {
  InboxDetailBodyPresenter,
  type DetailAction,
} from '../presenters/InboxDetailBodyPresenter';
import { InboxDetailHeaderPresenter } from '../presenters/InboxDetailHeaderPresenter';
import { InboxEventPresenter } from '../presenters/InboxEventPresenter';
import { McpRequestPresenter } from '../presenters/McpRequestPresenter';
import { IssueDetailsContainer } from './IssueDetailsContainer';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { FoldButton, NewDivider } from '../primitives';
import { SnoozedListPresenter } from '../presenters/SnoozedListPresenter';
import {
  eventRuns,
  itemKind,
  itemRow,
  replacedLabel,
  requestRules,
  requestText,
  type EventRun,
} from './inboxShape';
import { useStore } from '../hooks/useStore';
import {
  snoozeMenu,
  snoozeTimes,
  type SnoozeOption,
  type SnoozePrefs,
} from './snoozeTimes';

/** Fixed actions per kind of item. Jira writes open the issue in Jira for now. */
function actionsFor(
  item: InboxItem,
  request: { approve: (id: string) => void; deny: (id: string) => void },
): DetailAction[] {
  const key = item.issue?.key;
  const openInJira = () =>
    key && void runCommand('issue.openInBrowser', { key });
  if (item.request) {
    const { id } = item.request;
    return [
      { label: 'Approve', onClick: () => request.approve(id) },
      { label: 'Deny', onClick: () => request.deny(id) },
    ];
  }
  if (item.ask) {
    return [
      { label: 'Approve in Jira', onClick: openInJira },
      {
        label: 'Done',
        shortcut: 'E',
        onClick: () => void runCommand('inbox.done', undefined),
      },
    ];
  }
  if (item.check?.rule === 'underLogged') {
    const day = item.check.day;
    return [
      {
        label: 'Log time…',
        onClick: () => {
          void runCommand('nav.open', { page: 'week' });
          if (day) void runCommand('week.showDay', { date: day });
        },
      },
      {
        label: 'Open Week',
        onClick: () => void runCommand('nav.open', { page: 'week' }),
      },
    ];
  }
  return [
    {
      label: 'Comment',
      shortcut: 'C',
      onClick: () => void runCommand('inbox.comment', undefined),
    },
    { label: 'Change status…', onClick: openInJira },
  ];
}

/** Snooze times, and (for one target) the conditions it can wait for. */
function snoozeOptions(
  item: InboxItem | undefined,
  now: number,
  prefs: SnoozePrefs,
) {
  const pick = (until?: number, condition?: SnoozeCondition) => () =>
    void runCommand('inbox.snoozeWith', { until, condition });
  const times = snoozeTimes(now, (until) => pick(until)(), prefs);

  // Conditions only make sense for one item driven by events.
  const conditions: SnoozeOption[] = [];
  if (item && item.events.length > 0) {
    const actors = new Map<string, InboxActor>();
    for (const event of item.events) {
      if (event.actor && !event.self) actors.set(event.actor.id, event.actor);
    }
    const options: SnoozeCondition[] = [
      ...[...actors.values()].map((actor) => ({
        kind: 'commentBy' as const,
        actor,
      })),
      { kind: 'statusChange' },
      { kind: 'anyChange' },
    ];
    for (const condition of options) {
      conditions.push({
        id:
          condition.kind === 'commentBy'
            ? `by:${condition.actor.id}`
            : condition.kind,
        label: snoozeText(condition),
        onSelect: pick(undefined, condition),
      });
    }
  }
  return { times, conditions };
}

/** The rule note: "name — reason", editable when the rule is known. */
function ruleNote(item: InboxItem) {
  const rule = item.rule;
  if (rule) {
    return {
      text: rule.reason ? `${rule.name} — ${rule.reason}` : rule.name,
      onEdit: () => void runCommand('rules.edit', { id: rule.id }),
    };
  }
  return item.check ? { text: CHECK_RULES[item.check.rule] } : undefined;
}

function requestNote(clientLabel: string) {
  return `An MCP request from ${clientLabel}: nothing changes until you approve it, and you can undo an approval.`;
}

function askNote(target: string | undefined) {
  const base =
    'JiraAssistant can’t change Jira yet: approve opens the issue so you can do it.';
  return target
    ? `${base} This clears itself once the issue reaches ${target}.`
    : base;
}

/** The right panel on Needs me: the selected item, what happened, what to do. */
export function InboxDetailContainer() {
  const inbox = useInbox();
  const now = useNow();
  const prefs = useStore('app.preferences');
  const { platform, shortcutFor } = usePlatform();
  const [cursor, setCursor] = useInboxCursor();
  const snoozeRef = useRef<HTMLSpanElement>(null);
  const snoozeShown = useRef(false);

  const linkFor = useIssueLinks();
  const openMenu = useContextMenu();
  const markUnread = useMutation('inboxMarkUnread');
  const approveRequest = useMutation('mcpRequestApprove');
  const denyRequest = useMutation('mcpRequestDeny');
  // Which request was last approved or denied, so its failure (expired,
  // already decided) shows on that request and nowhere else.
  const [decided, setDecided] = useState<{
    id: string;
    action: 'approve' | 'deny';
  } | null>(null);
  const requestActions = {
    approve: (id: string) => {
      setDecided({ id, action: 'approve' });
      void approveRequest.run({ id });
    },
    deny: (id: string) => {
      setDecided({ id, action: 'deny' });
      void denyRequest.run({ id });
    },
  };
  const [detailsFor, setDetailsFor] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  // Hidden runs opened in place, by their first event; reset per item.
  const [unfolded, setUnfolded] = useState<{
    id: string;
    runs: ReadonlySet<string>;
  } | null>(null);

  const items = inbox.data?.items ?? [];
  const snoozed = inbox.data?.snoozed ?? [];
  const item =
    items.find((i) => i.id === cursor.current) ??
    snoozed.find((i) => i.id === cursor.current);

  // What was unread on arrival stays marked "New" until you leave the item,
  // even though arriving marks it read. Marking unread here moves it up.
  const [seen, setSeen] = useState<{ id: string; from: number } | null>(null);
  useEffect(() => {
    if (!item) return;
    if (seen?.id !== item.id || item.unreadFrom < seen.from) {
      setSeen({ id: item.id, from: item.unreadFrom });
    }
  }, [item?.id, item?.unreadFrom]);

  // H or the Snooze button: the native snooze menu, under the button. Ticked
  // rows are what H snoozes; conditions only when that is this one item.
  useEffect(() => {
    if (!cursor.snoozeMenu || snoozeShown.current) return;
    if (!item) {
      setCursor({ snoozeMenu: false });
      return;
    }
    const picked = cursor.picked;
    const many = picked.size > 1 || (picked.size === 1 && !picked.has(item.id));
    const { times, conditions } = snoozeOptions(
      many ? undefined : item,
      Date.now(),
      prefs,
    );
    const title = many
      ? `Snooze ${picked.size} ${picked.size === 1 ? 'item' : 'items'} until`
      : `Snooze ${item.issue?.key ?? 'Worklog'} until`;
    const anchor = snoozeRef.current;
    snoozeShown.current = true;
    void openMenu(
      snoozeMenu(title, times, conditions),
      anchor ? menuAnchor(anchor) : undefined,
    ).finally(() => {
      snoozeShown.current = false;
      setCursor({ snoozeMenu: false });
    });
  }, [cursor.snoozeMenu]);

  // Arriving on an item scrolls its first unread event into view.
  const dividerId = useId();
  useEffect(() => {
    document.getElementById(dividerId)?.scrollIntoView({ block: 'start' });
  }, [item?.id]);

  if (!item) {
    if (items.length === 0 && snoozed.length > 0) {
      return (
        <SnoozedListPresenter
          items={snoozed.map((s) => ({
            id: s.id,
            issueKey: s.issue?.key ?? 'Worklog',
            title: s.issue?.summary ?? s.check?.day ?? '',
            until: s.snooze?.condition
              ? snoozeText(s.snooze.condition)
              : s.snooze?.until
                ? `Until ${formatClock(s.snooze.until, prefs.timeFormat, { weekday: true })}`
                : '',
          }))}
          linkFor={linkFor}
          onWake={(id) => void runCommand('inbox.wake', { ids: [id] })}
        />
      );
    }
    return (
      <MessagePresenter
        title={items.length ? 'Select an item' : 'Nothing selected'}
      />
    );
  }

  const issue = item.issue;
  const issueKey = issue?.key ?? 'Worklog';
  const kind = itemKind(item);
  const events = item.events;
  const unreadFrom = seen?.id === item.id ? seen.from : item.unreadFrom;
  // "New · N" counts what shows; hidden changes count only when nothing else is new.
  const newEvents = events.slice(unreadFrom);
  const newCount =
    newEvents.filter((event) => event.level !== 'hidden').length ||
    newEvents.length;
  const openRuns = unfolded?.id === item.id ? unfolded.runs : new Set<string>();
  const toggleRun = (id: string) => {
    const next = new Set(openRuns);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setUnfolded({ id: item.id, runs: next });
  };
  const ruleNames = inbox.data?.ruleNames ?? {};
  const request = item.request;
  const requestError =
    request && decided?.id === request.id
      ? (decided.action === 'approve' ? approveRequest : denyRequest).error
      : undefined;
  const requestPanel = request ? (
    <McpRequestPresenter
      clientLabel={request.clientLabel}
      tool={request.tool}
      summary={request.summary}
      replaces={(request.replaces ?? []).map(replacedLabel)}
      rules={requestRules(request.args).map((rule) => ({
        name: rule.name,
        tokens: ruleSentence(rule),
      }))}
      argsJson={
        request.args === undefined
          ? undefined
          : (JSON.stringify(request.args, null, 2) ?? String(request.args))
      }
      detailsOpen={detailsFor === request.id}
      onToggleDetails={() =>
        setDetailsFor(detailsFor === request.id ? null : request.id)
      }
      error={
        requestError &&
        requestError.replace(
          /^Error invoking remote method '[^']*': (?:\w*Error: )?/,
          '',
        )
      }
    />
  ) : undefined;
  const drawEvent = (index: number) => {
    const event = events[index];
    const hidden = event.level === 'hidden';
    const ruleId = event.ruleIds?.[0];
    return (
      <InboxEventPresenter
        actor={eventActor(event)}
        avatarUrl={event.actor?.avatarUrl}
        text={eventText(event, issue?.type)}
        time={formatAge(event.at, now)}
        quote={event.body}
        unread={index >= unreadFrom}
        dim={hidden}
        note={
          hidden
            ? ruleId
              ? `Hidden by ${ruleNames[ruleId] ?? 'a rule'}`
              : 'No rule matched'
            : undefined
        }
        menuOpen={menuFor === event.id}
        menuTriggers={menuTriggers((at) => eventMenu(index, at))}
        onMenu={(at) => eventMenu(index, at)}
        linkFor={linkFor}
      />
    );
  };
  const drawRun = (run: EventRun): ReactNode => {
    if (run.kind === 'event') return drawEvent(run.index);
    const open = openRuns.has(run.id);
    const count = run.indexes.length;
    return (
      <Fragment key={run.id}>
        <FoldButton expanded={open} onToggle={() => toggleRun(run.id)}>
          {count} hidden {count === 1 ? 'change' : 'changes'}
        </FoldButton>
        {open &&
          run.indexes.map((index) => (
            <Fragment key={events[index].id}>{drawEvent(index)}</Fragment>
          ))}
      </Fragment>
    );
  };

  const shortcut = (id: Parameters<typeof shortcutFor>[0], fallback: string) =>
    shortcutFor(id) ?? bindingLabel(fallback, platform);

  const eventMenu = (index: number, at?: { x: number; y: number }) => {
    const event = events[index];
    const isComment = event.type === 'comment' || event.type === 'mention';
    const commentId = event.id.startsWith('c:') ? event.id.slice(2) : null;
    const issueUrl = issue ? linkFor(issue.key).href : '';
    const url =
      commentId && issueUrl
        ? `${issueUrl}?focusedCommentId=${commentId}`
        : issueUrl;
    const openUrl = () => void runCommand('app.openExternal', { url });
    setMenuFor(event.id);
    void openMenu(
      [
        {
          label: 'Mark unread from here',
          run: () => {
            setSeen({ id: item.id, from: index });
            void markUnread.run({ ids: [item.id], from: event.at });
          },
        },
        {
          label: 'Mark issue unread',
          accelerator: 'U',
          run: () => {
            setSeen({ id: item.id, from: 0 });
            void markUnread.run({ ids: [item.id] });
          },
        },
        {
          label: 'Hide changes like this…',
          run: () =>
            void runCommand('rules.fromEvent', {
              itemId: item.id,
              eventId: event.id,
            }),
        },
        { separator: true },
        // No composer in the app yet: replying happens in Jira.
        ...(isComment && commentId
          ? [
              {
                label: 'Quote in reply',
                accelerator: 'R',
                enabled: !!url,
                run: openUrl,
              },
            ]
          : []),
        {
          label: commentId ? 'Open comment in browser' : 'Open in browser',
          accelerator: 'CmdOrCtrl+Enter',
          enabled: !!url,
          run: openUrl,
        },
        {
          label: commentId ? 'Copy link to comment' : 'Copy link',
          accelerator: 'Shift+CmdOrCtrl+C',
          enabled: !!url,
          run: () => void runCommand('app.copyText', { text: url }),
        },
      ],
      at,
    ).finally(() => setMenuFor(null));
  };

  // Keyed by item so each one opens scrolled to the top (or to its divider).
  return (
    <DetailPanelLayout
      key={item.id}
      header={
        <InboxDetailHeaderPresenter
          issueKey={issueKey}
          status={
            issue
              ? { kind: statusKind(issue.status), name: issue.status.name }
              : undefined
          }
          keyLink={issue ? linkFor(issue.key) : undefined}
          actions={{
            unread: item.unread,
            onToggleRead: () => void runCommand('inbox.toggleRead', undefined),
            onSnooze: () => void runCommand('inbox.snooze', undefined),
            onDone: () => void runCommand('inbox.done', undefined),
            onDismiss: () => void runCommand('inbox.dismiss', undefined),
            onOpenInJira: issue
              ? () => void runCommand('issue.openInBrowser', { key: issue.key })
              : undefined,
            shortcuts: {
              toggleRead: shortcutFor('inbox.toggleRead'),
              snooze: shortcutFor('inbox.snooze'),
              done: shortcutFor('inbox.done'),
              dismiss: shortcutFor('inbox.dismiss'),
              openInJira: shortcut('issue.openInBrowser', 'Mod+Enter'),
            },
          }}
          snoozeRef={snoozeRef}
          snoozeOpen={cursor.snoozeMenu}
        />
      }
      body={
        <InboxDetailBodyPresenter
          title={itemRow(item, now).title}
          epic={
            issue?.epic
              ? {
                  name: issue.epic.summary || issue.epic.key,
                  tone: epicTone(issue.epic.key),
                }
              : undefined
          }
          kind={kind}
          rule={ruleNote(item)}
          ask={
            item.request
              ? {
                  text: requestText(item.request),
                  note: requestNote(item.request.clientLabel),
                }
              : item.ask
                ? { text: item.ask.text, note: askNote(item.ask.target) }
                : undefined
          }
          events={
            events.length > 0
              ? eventRuns(events, unreadFrom).map((run) => {
                  const first =
                    run.kind === 'event' ? run.index : run.indexes[0];
                  return (
                    <Fragment key={events[first].id}>
                      {first === unreadFrom && newEvents.length > 0 && (
                        <NewDivider id={dividerId} count={newCount} />
                      )}
                      {drawRun(run)}
                    </Fragment>
                  );
                })
              : null
          }
          extra={requestPanel}
          actions={actionsFor(item, requestActions)}
          details={
            issue && item.id.startsWith('issue:') ? (
              <IssueDetailsContainer
                key={issue.key}
                issueKey={issue.key}
                linkFor={linkFor}
              />
            ) : undefined
          }
        />
      }
    />
  );
}
