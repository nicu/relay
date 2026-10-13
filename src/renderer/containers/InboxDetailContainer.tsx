import { useEffect, useRef, useState } from 'react';
import type {
  InboxActor,
  InboxEvent,
  InboxItem,
  SnoozeCondition,
} from '../../shared/data/inbox';
import { formatClock } from '../../shared/format';
import { bindingLabel } from '../../shared/keymap';
import { CHECK_RULES, snoozeText } from '../../shared/inbox-text';
import { ruleSentence } from '../../shared/rules/text';
import { statusKind } from '../../shared/workflow';
import { useInbox } from '../data/useInbox';
import { useMutation } from '../data/useMutation';
import { runCommand } from '../hooks/useCommands';
import {
  menuAnchor,
  useContextMenu,
  useMenuButton,
  type MenuEntry,
} from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useInboxCursor } from '../hooks/useInboxCursor';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { InboxDetailHeaderPresenter } from '../presenters/InboxDetailHeaderPresenter';
import {
  IssueReasonPresenter,
  type ReasonAction,
} from '../presenters/IssueReasonPresenter';
import { McpRequestPresenter } from '../presenters/McpRequestPresenter';
import { IssuePanelContainer } from './IssuePanelContainer';
import { EmptyPanelContainer } from './EmptyPanelContainer';
import { SnoozedListPresenter } from '../presenters/SnoozedListPresenter';
import {
  itemRow,
  replacedLabel,
  requestRules,
  requestText,
} from './inboxShape';
import { useStore } from '../hooks/useStore';
import {
  snoozeMenu,
  snoozeTimes,
  type SnoozeOption,
  type SnoozePrefs,
} from './snoozeTimes';

/**
 * The item's own actions, for asks, requests and checks. Commenting and
 * changing status live in the composer.
 */
function actionsFor(
  item: InboxItem,
  request: { approve: (id: string) => void; deny: (id: string) => void },
): ReasonAction[] {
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
  return [];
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

/** "Here because: <reason>", editable when the rule is known. */
function ruleNote(item: InboxItem) {
  const rule = item.rule;
  if (rule) {
    return {
      text: rule.reason || rule.name,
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
  const moreMenu = useMenuButton<HTMLSpanElement>();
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

  const items = inbox.data?.items ?? [];
  const snoozed = inbox.data?.snoozed ?? [];
  const item =
    items.find((i) => i.id === cursor.current) ??
    snoozed.find((i) => i.id === cursor.current);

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
    return <EmptyPanelContainer kind={items.length ? 'item' : 'caught-up'} />;
  }

  const issue = item.issue;
  const issueKey = issue?.key ?? 'Worklog';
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

  // ⋯ in the header: the item's actions that have no button.
  const issueUrl = issue ? linkFor(issue.key).href : '';
  const showMore = () =>
    void moreMenu.show([
      {
        label: 'Hide changes like this…',
        enabled: item.events.length > 0,
        run: () => void runCommand('rules.fromEvent', { itemId: item.id }),
      },
      { separator: true },
      {
        label: issue ? `Copy ${issue.key}` : 'Copy key',
        enabled: !!issue,
        run: () =>
          issue && void runCommand('app.copyText', { text: issue.key }),
      },
      {
        label: 'Copy link',
        enabled: !!issueUrl,
        run: () => void runCommand('app.copyText', { text: issueUrl }),
      },
    ]);
  // Atop an Activity change's menu: what Needs me can do from that change.
  const eventMenu = (event: InboxEvent): MenuEntry[] => [
    {
      label: 'Mark unread from here',
      run: () => void markUnread.run({ ids: [item.id], from: event.at }),
    },
    {
      label: 'Hide changes like this…',
      run: () => void runCommand('rules.fromEvent', { itemId: item.id, event }),
    },
  ];

  const shortcut = (id: Parameters<typeof shortcutFor>[0], fallback: string) =>
    shortcutFor(id) ?? bindingLabel(fallback, platform);

  // Keyed by item so each one opens scrolled to the top.
  return (
    <IssuePanelContainer
      key={item.id}
      view="needs-me"
      issueKey={issue?.key}
      issue={issue}
      focusEvent={item.headline}
      title={itemRow(item, now).title}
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
            onMore: issue ? showMore : undefined,
            onOpenInTab: issue
              ? () => void runCommand('issue.open', { key: issue.key })
              : undefined,
            onOpenInJira: issue
              ? () => void runCommand('issue.openInBrowser', { key: issue.key })
              : undefined,
            shortcuts: {
              toggleRead: shortcutFor('inbox.toggleRead'),
              snooze: shortcutFor('inbox.snooze'),
              done: shortcutFor('inbox.done'),
              dismiss: shortcutFor('inbox.dismiss'),
              openInTab: shortcutFor('issue.openInTab'),
              openInJira: shortcut('issue.openInBrowser', 'Mod+Enter'),
            },
          }}
          snoozeRef={snoozeRef}
          snoozeOpen={cursor.snoozeMenu}
          moreRef={moreMenu.buttonRef}
          moreOpen={moreMenu.open}
        />
      }
      eventMenu={eventMenu}
      reason={
        <IssueReasonPresenter
          reason={ruleNote(item)}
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
          extra={requestPanel}
          actions={actionsFor(item, requestActions)}
        />
      }
    />
  );
}
