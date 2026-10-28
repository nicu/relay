import { useMemo, type ReactNode } from 'react';
import type {
  ConversationDetail,
  ConversationScope,
} from '../../shared/conversations';
import type { Issue, IssueRef } from '../../shared/data/models';
import { formatAge } from '../../shared/format';
import { ruleSentence } from '../../shared/rules/text';
import { epicView, statusKind } from '../../shared/workflow';
import {
  useEpicsProgress,
  useIssuesDetails,
} from '../data/useAssistantContext';
import { useConversation } from '../data/useConversations';
import { useIssueFieldAssistant } from '../data/useFieldAssistant';
import { useIssueDetails } from '../data/useIssueDetails';
import { useIssueMailFacts } from '../data/useMail';
import { useIssueRichFields } from '../data/useRichFields';
import { useRuleRuns, useRules } from '../data/useRules';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useConversationCursor } from '../hooks/useConversationCursor';
import { issueMenu, useIssueEntries } from '../hooks/useIssueLinks';
import { useNewChatScope } from '../hooks/useNewChatScope';
import { useNow } from '../hooks/useNow';
import { useTabs } from '../hooks/useTabs';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { IssueRailLayout } from '../layouts/IssueRailLayout';
import {
  AssistantContextHeaderPresenter,
  ContextIssueCardPresenter,
  ContextListPresenter,
  ContextRuleCardPresenter,
  EpicProgressRowPresenter,
  FieldStateRowPresenter,
  type ContextScopeView,
} from '../presenters/AssistantContextPresenter';
import {
  DevRowPresenter,
  RelatedRowPresenter,
  type DevRowView,
  type RelatedView,
} from '../presenters/IssueRailPresenter';
import {
  fieldStates,
  mentionedKeys,
  newChatScope,
  scopeEpic,
  usedInChat,
  weekApplies,
  type FieldStateView,
} from '../view/assistantPageShape';
import { scopeLabel } from '../view/assistantShape';
import { issueTypeView } from '../view/issueShape';
import { mailFactsLine } from '../view/mailShape';
import { RailListContainer } from './RailListContainer';

/** Recently open issues the new chat's context lists. */
const RECENT_MAX = 5;
/** Linked threads an issue chat gives the model (as main's context does). */
const MAIL_MAX = 10;
/** Mentioned issues the context lists; the rest are counted. */
const MENTIONED_MAX = 50;
/** An issue as a context row draws it (Mentioned, Recently open). */
const relatedOf = (issue: Issue): RelatedView => ({
  key: issue.key,
  summary: issue.summary,
  status: statusKind(issue.status),
  type: issueTypeView(issue.type),
  relation: '',
});

/** What Open in the toolbar opens for a general chat's scope, if anything. */
function openScope(scope: ConversationScope | undefined) {
  switch (scope?.kind) {
    case 'epic':
      return () => void runCommand('issue.open', { key: scope.key });
    case 'issues':
      return scope.keys.length === 1
        ? () => void runCommand('issue.open', { key: scope.keys[0] })
        : undefined;
    case 'myWork':
      return () => void runCommand('nav.myWork', undefined);
    case 'rule':
      return () => void runCommand('rules.edit', { id: scope.id });
    default:
      return undefined;
  }
}

/**
 * The Assistant page's right panel: the open chat's context, under
 * `Context` and a toolbar row with its scope, Open and Hide. An issue
 * chat: its issue, its text fields' state, and what the answers read from
 * code. A general chat: the issues and epics its answers mention (a
 * rule's: the rule first, its sentence and when it last matched). A new
 * chat: the recently open issues to @-mention.
 */
export function AssistantPanelContainer() {
  const [cursor] = useConversationCursor();
  const composing = cursor.composing || !cursor.current;
  return composing ? (
    <NewChatContext />
  ) : (
    <ChatContext key={cursor.current} id={cursor.current!} />
  );
}

/** The column: its header and toolbar, then its sections. */
function ContextColumn({
  scope,
  onOpen,
  openLabel,
  children,
}: {
  scope: ContextScopeView;
  onOpen?: () => void;
  openLabel?: string;
  children?: ReactNode;
}) {
  return (
    <DetailPanelLayout
      name="assistant-context"
      header={
        <AssistantContextHeaderPresenter
          scope={scope}
          onOpen={onOpen}
          openLabel={openLabel}
        />
      }
      bare
      body={<IssueRailLayout>{children}</IssueRailLayout>}
    />
  );
}

function ChatContext({ id }: { id: string }) {
  const detail = useConversation(id).data;
  if (!detail) return <ContextColumn scope={{ label: '' }} />;
  return detail.conversation.issueKey ? (
    <IssueChatContext detail={detail} issueKey={detail.conversation.issueKey} />
  ) : (
    <GeneralChatContext detail={detail} />
  );
}

/** The menu of an issue row in the context: the issue's block. */
function useIssueRowMenu() {
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  return (key: string, at?: { x: number; y: number }) =>
    void openMenu(issueMenu(key, entriesFor(key, { localKeys: false })), at);
}

function IssueChatContext({
  detail,
  issueKey,
}: {
  detail: ConversationDetail;
  issueKey: string;
}) {
  const { messages } = detail;
  const now = useNow(60_000);
  const issue = useIssueDetails(issueKey).data;
  const rich = useIssueRichFields(issueKey).data;
  const assistant = useIssueFieldAssistant(issueKey).data;
  const used = useMemo(() => usedInChat(messages), [messages]);
  // Its linked mail as the model gets it: facts, never a mail's words.
  const mail = useIssueMailFacts(issueKey, MAIL_MAX).data ?? [];
  const mailShown = detail.conversation.context.includes('mail');

  const fields = fieldStates({
    description: issue?.description,
    fields: rich ?? [],
    suggestions: assistant?.suggestions ?? [],
    activity: issue?.activity ?? [],
    now,
  });
  const open = () => void runCommand('issue.open', { key: issueKey });

  return (
    <ContextColumn
      scope={{ label: issueKey, isKey: true }}
      onOpen={open}
      openLabel={`Open ${issueKey}`}
    >
      {issue && (
        <ContextIssueCardPresenter
          issue={{
            status: statusKind(issue.issue.status),
            statusName: issue.issue.status.name,
            summary: issue.issue.summary,
            assignee: issue.assignee,
            fixVersions: issue.fixVersions,
          }}
        />
      )}
      <ContextListPresenter
        title="Fields"
        list={
          <RailListContainer<FieldStateView>
            items={fields}
            getKey={(field) => field.field}
            getLabel={(field) => field.name}
            label="Fields"
            renderItem={(field, state) => (
              <FieldStateRowPresenter field={field} focused={state.focused} />
            )}
            // The field on the issue's page, unfolded (its suggestion too).
            onOpen={(field) =>
              void runCommand('issue.showSuggestion', {
                key: issueKey,
                field: field.field,
              })
            }
          />
        }
      />
      {mailShown && mail.length > 0 && (
        <ContextListPresenter
          title="Mail"
          list={null}
          hint={mailFactsLine(mail)}
        />
      )}
      {used.length > 0 && (
        <ContextListPresenter
          title="Used in this chat"
          list={
            <RailListContainer<DevRowView>
              items={used}
              getKey={(row) => row.id}
              getLabel={(row) => row.label}
              label="Used in this chat"
              renderItem={(row, state) => (
                <DevRowPresenter row={row} focused={state.focused} />
              )}
            />
          }
        />
      )}
    </ContextColumn>
  );
}

function GeneralChatContext({ detail }: { detail: ConversationDetail }) {
  const { conversation, messages } = detail;
  const rowMenu = useIssueRowMenu();
  // Every key the answers name, newest answer first; one Relay doesn't
  // hold yet is its key alone (opening it fetches it).
  const allKeys = useMemo(() => mentionedKeys(messages), [messages]);
  const keys = useMemo(() => allKeys.slice(0, MENTIONED_MAX), [allKeys]);
  const more = allKeys.length - keys.length;
  const found = useIssuesDetails(keys);
  const mentioned = keys.map((key): RelatedView => {
    const issue = found.get(key)?.issue;
    return issue ? relatedOf(issue) : { key, summary: '', relation: '' };
  });

  // The epics of what it mentions, the scope's own first.
  const epics = useMemo(() => {
    const byKey = new Map<string, IssueRef>();
    const own = scopeEpic(conversation.scope);
    if (own) byKey.set(own, { key: own, summary: '' });
    for (const details of found.values()) {
      const epic = details.issue.epic;
      if (epic && !byKey.has(epic.key)) byKey.set(epic.key, epic);
    }
    return [...byKey.values()];
  }, [conversation.scope, found]);
  const epicKeys = useMemo(() => epics.map((epic) => epic.key), [epics]);
  const progress = useEpicsProgress(epicKeys);
  const epicRows = epics.map((epic) => {
    const done = progress.get(epic.key);
    return {
      key: epic.key,
      ...epicView(epic),
      progress:
        done && done.total > 0 ? `${Math.round(done.done * 100)}%` : '—',
    };
  });

  const scope = conversation.scope;
  const rule = useRules().data?.rules.find(
    (entry) => scope?.kind === 'rule' && entry.rule.id === scope.id,
  )?.rule;
  const lastRun = useRuleRuns(scope?.kind === 'rule' ? scope.id : '').data?.[0];
  const now = useNow(60_000);
  const label = rule ? rule.name : scopeLabel(scope);
  return (
    <ContextColumn
      scope={{ label }}
      onOpen={openScope(scope)}
      openLabel={`Open ${label}`}
    >
      {rule && (
        <ContextRuleCardPresenter
          rule={{
            name: rule.name,
            tokens: ruleSentence(rule),
            enabled: rule.enabled,
            lastMatched: lastRun
              ? `Last matched · ${formatAge(lastRun.at, now)}`
              : 'No match in the runs kept',
          }}
        />
      )}
      {scope?.kind === 'rule' && !rule && (
        <ContextListPresenter
          title="Rule"
          list={null}
          hint="This rule was deleted."
        />
      )}
      {mentioned.length > 0 && (
        <ContextListPresenter
          title="Mentioned"
          count={allKeys.length}
          hint={more > 0 ? `+${more} more` : undefined}
          list={
            <RailListContainer<RelatedView>
              items={mentioned}
              getKey={(item) => item.key}
              getLabel={(item) => `${item.key} ${item.summary}`}
              label="Mentioned"
              renderItem={(item, state) => (
                <RelatedRowPresenter item={item} focused={state.focused} />
              )}
              onOpen={(item) =>
                void runCommand('issue.open', { key: item.key })
              }
              onMenu={(item, at) => rowMenu(item.key, at)}
            />
          }
        />
      )}
      {epicRows.length > 0 && (
        <ContextListPresenter
          title="Epics"
          list={
            <RailListContainer<(typeof epicRows)[number]>
              items={epicRows}
              getKey={(epic) => epic.key}
              getLabel={(epic) => epic.name}
              label="Epics"
              renderItem={(epic, state) => (
                <EpicProgressRowPresenter
                  name={epic.name}
                  tone={epic.tone}
                  progress={epic.progress}
                  focused={state.focused}
                />
              )}
              onOpen={(epic) =>
                void runCommand('issue.open', { key: epic.key })
              }
              onMenu={(epic, at) => rowMenu(epic.key, at)}
            />
          }
        />
      )}
    </ContextColumn>
  );
}

function NewChatContext() {
  const [{ about, week }, setScope] = useNewChatScope();
  const { view: tabs } = useTabs();
  const rowMenu = useIssueRowMenu();
  const recent = tabs.recent
    .map((r) => tabs.issues[r.key])
    .filter((issue): issue is Issue => !!issue)
    .slice(0, RECENT_MAX)
    .map(relatedOf);
  // Nothing picked: My work, as the box asks it.
  const picked = about.kind !== 'myWork' ? about.key : undefined;
  const scope: ContextScopeView = picked
    ? {
        label: scopeLabel(newChatScope(about, week && weekApplies(about))),
        isKey: about.kind === 'issue',
      }
    : { label: 'nothing picked yet' };
  return (
    <ContextColumn
      scope={scope}
      onOpen={
        picked
          ? () => void runCommand('issue.open', { key: picked })
          : undefined
      }
      openLabel={picked ? `Open ${picked}` : undefined}
    >
      {recent.length > 0 && (
        <ContextListPresenter
          title="Recently open"
          list={
            <RailListContainer<RelatedView>
              items={recent}
              getKey={(item) => item.key}
              getLabel={(item) => `${item.key} ${item.summary}`}
              label="Recently open"
              renderItem={(item, state) => (
                <RelatedRowPresenter item={item} focused={state.focused} />
              )}
              // As # in the box would: the chat is about it.
              onOpen={(item) =>
                setScope({
                  about: {
                    kind: item.type?.kind === 'epic' ? 'epic' : 'issue',
                    key: item.key,
                  },
                })
              }
              onMenu={(item, at) => rowMenu(item.key, at)}
            />
          }
          hint="Type # to scope the chat to one of them."
        />
      )}
    </ContextColumn>
  );
}
