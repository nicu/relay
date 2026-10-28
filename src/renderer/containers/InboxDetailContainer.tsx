import { COMMANDS } from '../../shared/commands';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type {
  InboxActor,
  InboxEvent,
  InboxItem,
  InboxProposal,
  SnoozeCondition,
} from '../../shared/data/inbox';
import { plural } from '../../shared/format';
import { CHECK_RULES, snoozeText } from '../../shared/inbox-text';
import { ruleSentence } from '../../shared/rules/text';
import { statusView } from '../../shared/workflow';
import { useInbox } from '../data/useInbox';
import { useMutation } from '../data/useMutation';
import { assistantReady, runCommand } from '../hooks/useCommands';
import {
  menuAnchor,
  useContextMenu,
  type MenuEntry,
} from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useIssueTools } from '../hooks/useIssueTools';
import { useInboxCursor } from '../hooks/useInboxCursor';
import { useMailActions } from '../hooks/useMailActions';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { InboxDetailHeaderPresenter } from '../presenters/InboxDetailHeaderPresenter';
import {
  IssueReasonPresenter,
  type ReasonAction,
} from '../presenters/IssueReasonPresenter';
import { McpRequestPresenter } from '../presenters/McpRequestPresenter';
import { IssuePanelContainer } from './IssuePanelContainer';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { SnoozedHeaderPresenter } from '../presenters/SnoozedHeaderPresenter';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { SnoozedRowPresenter } from '../presenters/SnoozedRowPresenter';
import { VirtualListContainer } from './VirtualListContainer';
import { replacedLabel, requestText } from '../../shared/inbox-text';
import { requestRules } from '../../shared/rules/normalize';
import { cleanIpcError } from '../view/ipcError';
import { itemRow, untilText } from '../view/inboxShape';
import { useStore } from '../hooks/useStore';
import { useTokenPx } from '../hooks/useTokenPx';
import {
  snoozeMenu,
  snoozeTimes,
  type SnoozeOption,
  type SnoozePrefs,
} from '../view/snoozeMenu';

/**
 * The item's own actions, for asks, requests and checks. Commenting and
 * changing status live in the composer.
 */
function actionsFor(
  item: InboxItem,
  request: { approve: (id: string) => void; deny: (id: string) => void },
  mail: ReturnType<typeof useMailActions>,
  onApprove: (id: string) => void,
): ReasonAction[] {
  const key = item.issue?.key;
  const openInJira = () =>
    key && void runCommand('issue.openInBrowser', { key });
  const done: ReasonAction = {
    label: 'Done',
    shortcut: 'E',
    onClick: () => void runCommand('inbox.done', undefined),
  };
  const proposal = item.ask?.proposal;
  if (item.ask && proposal) {
    const { id } = item.ask;
    return [
      {
        label: 'Approve',
        onClick: () => {
          onApprove(id);
          mail.approve(id, proposal);
        },
      },
      {
        label: 'Edit',
        onClick: () =>
          mail.editProposal(proposal, !!key && key === proposal.key),
      },
      { label: 'Dismiss', onClick: () => mail.dismiss(id, proposal) },
    ];
  }
  if (item.mail) {
    const { threadId } = item.mail;
    return [
      {
        label: 'Open Thread',
        onClick: () => void runCommand('mail.openThread', { id: threadId }),
      },
      {
        label: COMMANDS['mail.openInGmail'].title,
        onClick: () => void runCommand('mail.openInGmail', { id: threadId }),
      },
      done,
    ];
  }
  if (item.request) {
    const { id } = item.request;
    return [
      { label: 'Approve', onClick: () => request.approve(id) },
      { label: 'Deny', onClick: () => request.deny(id) },
    ];
  }
  const review = item.ask?.review;
  if (review) {
    // The draft is in the conversation: review, edit and post it there.
    const { conversationId, issueKey } = review;
    return [
      // The chat only while a model is set up.
      ...(assistantReady()
        ? [
            {
              label: 'Open conversation',
              onClick: () =>
                void (issueKey
                  ? runCommand('issue.openConversation', { key: issueKey })
                  : runCommand('assistant.openConversation', {
                      id: conversationId,
                    })),
            },
          ]
        : []),
      done,
    ];
  }
  if (item.ask) {
    return [{ label: 'Approve in Jira', onClick: openInJira }, done];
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

/**
 * "Here because: <reason>", editable when the rule is known; a mail's
 * quotes the words that brought it (Why is this here?).
 */
export function ruleNote(item: InboxItem) {
  const rule = item.rule;
  const quotes = item.mail?.evidence.length
    ? { quotes: item.mail.evidence }
    : {};
  if (rule) {
    return {
      text: rule.reason || rule.name,
      onEdit: () => void runCommand('rules.edit', { id: rule.id }),
      ...quotes,
    };
  }
  return item.check ? { text: CHECK_RULES[item.check.rule] } : undefined;
}

function requestNote(clientLabel: string) {
  return `An MCP request from ${clientLabel}: nothing changes until you approve it, and you can undo an approval.`;
}

function reviewNote(error: string | undefined) {
  return error
    ? `The Assistant couldn’t draft it: ${error}`
    : 'A rule asked the Assistant for this draft. Nothing is posted until you post or save it in the conversation; this clears itself then, or when you discard it.';
}

function proposalNote(kind: InboxProposal['kind'], error?: string) {
  if (error) return error;
  return kind === 'createIssue'
    ? 'A rule made this draft from a mail: Approve publishes it to Jira, Edit opens the draft, Dismiss discards it.'
    : 'A rule proposed this from a mail: nothing changes until you approve it, and you can undo an approval.';
}

function askNote(target: string | undefined) {
  const base =
    'Relay can’t change Jira yet: approve opens the issue so you can do it.';
  return target
    ? `${base} This clears itself once the issue reaches ${target}.`
    : base;
}

/** The right panel on Inbox: the selected item, what happened, what to do. */
export function InboxDetailContainer({
  sideSwitch,
}: {
  /** First in the item's header: the side panel's `Issue | ✦ Assistant`. */
  sideSwitch?: ReactNode;
} = {}) {
  const inbox = useInbox();
  const now = useNow();
  const prefs = useStore('app.preferences');
  const { shortcutFor } = usePlatform();
  const [cursor, setCursor] = useInboxCursor();
  const snoozeRef = useRef<HTMLSpanElement>(null);
  const snoozeShown = useRef(false);

  const linkFor = useIssueLinks();

  const openMenu = useContextMenu();
  const rowHeight = useTokenPx('--inbox-row-h');
  const [snoozedSelection, setSnoozedSelection] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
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
  const mail = useMailActions();
  // Which proposal was last approved, so its failure shows on it alone.
  const [approved, setApproved] = useState<string | null>(null);

  const items = inbox.data?.items ?? [];
  const snoozed = inbox.data?.snoozed ?? [];
  const item =
    items.find((i) => i.id === cursor.current) ??
    snoozed.find((i) => i.id === cursor.current);
  // The item's issue's Log time, Copy link and way out, after the triage.
  const tools = useIssueTools(item?.issue?.key ?? '');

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
      ? `Snooze ${plural(picked.size, 'item')} until`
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
        // What's snoozed and until when, as Inbox's own snoozed rows.
        <DetailPanelLayout
          bare
          header={<SnoozedHeaderPresenter count={snoozed.length} />}
          body={
            <VirtualListContainer<InboxItem>
              items={snoozed}
              getKey={(s) => s.id}
              estimateSize={() => rowHeight}
              multiple={false}
              selection={snoozedSelection}
              onSelectionChange={setSnoozedSelection}
              // Enter brings it back, as its button does.
              onActivate={(ids) => void runCommand('inbox.wake', { ids })}
              getLabel={(s) => itemRow(s, now).title}
              label="Snoozed"
              renderItem={(s, state) => (
                <SnoozedRowPresenter
                  issueKey={s.issue?.key ?? 'Worklog'}
                  type={itemRow(s, now).type}
                  title={itemRow(s, now).title}
                  until={untilText(s, prefs.timeFormat)}
                  selected={state.selected}
                  focused={state.focused}
                  onWake={() => void runCommand('inbox.wake', { ids: [s.id] })}
                  keyLink={s.issue ? linkFor(s.issue.key) : undefined}
                />
              )}
            />
          }
        />
      );
    }
    return <EmptyPanelPresenter kind={items.length ? 'item' : 'caught-up'} />;
  }

  const issue = item.issue;
  const issueKey = itemRow(item, now).issueKey;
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
      error={requestError && cleanIpcError(requestError)}
    />
  ) : undefined;

  // Atop an Activity change's menu: what Inbox can do from that change.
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
          sideSwitch={sideSwitch}
          issueKey={issueKey}
          type={itemRow(item, now).type}
          status={issue ? statusView(issue.status) : undefined}
          keyLink={issue ? linkFor(issue.key) : undefined}
          actions={{
            unread: item.unread,
            onToggleRead: () => void runCommand('inbox.toggleRead', undefined),
            onSnooze: () => void runCommand('inbox.snooze', undefined),
            onDone: () => void runCommand('inbox.done', undefined),
            onDismiss: () => void runCommand('inbox.dismiss', undefined),
            onHideLikeThis:
              issue && item.events.length > 0
                ? () => void runCommand('rules.fromEvent', { itemId: item.id })
                : undefined,
            shortcuts: {
              toggleRead: shortcutFor('inbox.toggleRead'),
              snooze: shortcutFor('inbox.snooze'),
              done: shortcutFor('inbox.done'),
              dismiss: shortcutFor('inbox.dismiss'),
            },
          }}
          {...(issue ? tools : {})}
          snoozeRef={snoozeRef}
          snoozeOpen={cursor.snoozeMenu}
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
                ? {
                    text: item.ask.text,
                    note: item.ask.proposal
                      ? proposalNote(
                          item.ask.proposal.kind,
                          approved === item.ask.id
                            ? mail.approveError &&
                                cleanIpcError(mail.approveError)
                            : undefined,
                        )
                      : item.ask.review
                        ? reviewNote(item.ask.review.error)
                        : askNote(item.ask.target),
                  }
                : undefined
          }
          extra={requestPanel}
          actions={actionsFor(item, requestActions, mail, setApproved)}
        />
      }
    />
  );
}
