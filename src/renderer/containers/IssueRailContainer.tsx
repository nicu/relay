import { useState, type ReactNode } from 'react';
import type { IssueDevelopment, IssueWebLink } from '../../shared/data/models';
import type { IssueDetails } from '../../shared/data/queries';
import { dayStart } from '../../shared/calendar';
import { formatAge, formatDayTitle, plural } from '../../shared/format';
import {
  epicView,
  issueTypeKind,
  priorityLevel,
  statusKind,
} from '../../shared/workflow';
import { epicIssuesLoading, useEpicPage } from '../data/useEpicPage';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useIssueDetails } from '../data/useIssueDetails';
import { useIssueMailThreads } from '../data/useMail';
import { addressName } from '../../shared/mail';
import { asksYou } from '../view/mailShape';
import { useMutation } from '../data/useMutation';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useNow } from '../hooks/useNow';
import { useStore } from '../hooks/useStore';
import {
  IssueDevelopmentPresenter,
  IssueFieldsPresenter,
  IssueLinksPresenter,
  IssueReleasesPresenter,
  IssueConversationsPresenter,
  ConversationRailRowPresenter,
  DevRowPresenter,
  LinkRowPresenter,
  ReleaseRowPresenter,
  type ReleaseView,
  type ConversationView,
  type DevRowView,
  type FieldView,
  type LinkView,
} from '../presenters/IssueRailPresenter';
import { HeaderBar, InlineInput, Loader, type LinkBrand } from '../primitives';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { IssueRailLayout } from '../layouts/IssueRailLayout';
import { RailListContainer } from './RailListContainer';
import { IssueRelatedContainer } from './IssueRelatedContainer';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { syncMarkView } from '../view/syncStatus';

/** "Open all" opens at most this many links. */
const MAX_OPEN = 12;

/** A link's service, for its tile: by host. */
function brandOf(link: IssueWebLink): { brand: LinkBrand; letter: string } {
  const host = link.host.toLowerCase();
  if (host.endsWith('figma.com')) return { brand: 'figma', letter: 'F' };
  if (host.endsWith('atlassian.net') || host.endsWith('atlassian.com')) {
    return {
      brand: 'atlassian',
      letter: link.url.includes('/wiki') ? 'C' : 'J',
    };
  }
  if (host.endsWith('slack.com')) return { brand: 'slack', letter: 'S' };
  if (host.endsWith('google.com')) return { brand: 'google', letter: 'D' };
  if (host.endsWith('github.com')) return { brand: 'github', letter: 'G' };
  if (host.endsWith('notion.so') || host.endsWith('notion.site')) {
    return { brand: 'notion', letter: 'N' };
  }
  return { brand: 'other', letter: (host[0] ?? '?').toUpperCase() };
}

const REVIEW_PILLS = {
  approved: { tone: 'ok', label: 'Approved' },
  'changes-requested': { tone: 'sel', label: 'Changes requested' },
  pending: { tone: 'muted', label: 'In review' },
} as const;

const STATUS_PILLS = {
  open: { tone: 'ok', label: 'Open' },
  draft: { tone: 'muted', label: 'Draft' },
  merged: { tone: 'rev', label: 'Merged' },
  declined: { tone: 'bad', label: 'Declined' },
} as const;

function devRows(dev: IssueDevelopment, now: number): DevRowView[] {
  const open = (url?: string) =>
    url ? () => void runCommand('app.openExternal', { url }) : undefined;
  const rows: DevRowView[] = [
    ...dev.branches.map((branch): DevRowView => ({
      id: `branch:${branch.repo ?? ''}:${branch.name}`,
      kind: 'branch',
      label: branch.name,
      mono: true,
      onOpen: open(branch.url),
    })),
    ...dev.pullRequests.map((pr): DevRowView => ({
      id: `pr:${pr.id}`,
      kind: 'pull-request',
      label: `${pr.id.startsWith('#') ? pr.id : `#${pr.id}`} ${pr.title}`,
      // An open PR shows its review; a closed one how it closed.
      pill:
        pr.status === 'open' && pr.review
          ? REVIEW_PILLS[pr.review]
          : STATUS_PILLS[pr.status],
      onOpen: open(pr.url),
    })),
  ];
  if (dev.commits.count > 0) {
    const latest = dev.commits.latest;
    rows.push({
      id: 'commits',
      kind: 'commits',
      label: plural(dev.commits.count, 'commit'),
      meta: latest
        ? [latest.id, latest.at && formatAge(latest.at, now)]
            .filter(Boolean)
            .join(' · ')
        : undefined,
      onOpen: open(latest?.url),
    });
  }
  if (dev.builds && dev.builds.total > 0) {
    const ok = dev.builds.failed === 0;
    rows.push({
      id: 'checks',
      kind: 'checks',
      label: ok ? 'Checks passed' : `${dev.builds.failed} checks failed`,
      meta: `${dev.builds.passed} / ${dev.builds.total}`,
      ok,
    });
  }
  return rows;
}

/**
 * The issue page's right panel: Details, Development (from Jira's dev tool
 * integration), Links (Jira's, yours, and those in the text) and Related.
 * An epic's: Releases (its issues' fix versions), Details, Development and
 * Links. `sideSwitch` (the side panel's `Details · ✦ Assistant`) heads it.
 * An epic's page shows its rail in `EpicPanelContainer` instead.
 */
export function IssueRailContainer({
  issueKey,
  sideSwitch,
}: {
  issueKey: string | null;
  sideSwitch?: ReactNode;
}) {
  if (!issueKey) return <EmptyPanelPresenter kind="issue" />;
  return (
    <IssueRail key={issueKey} issueKey={issueKey} sideSwitch={sideSwitch} />
  );
}

/** A Details field being edited in place, and what's typed so far. */
interface FieldEdit {
  field: 'labels' | 'duedate' | 'startDate' | 'points';
  value: string;
}

/** The Details row edited in place (one at a time), committed through `issueSetField`. */
function useFieldEditor(issueKey: string): FieldEditor {
  const setField = useMutation('issueSetField');
  const [edit, setEdit] = useState<FieldEdit | null>(null);
  return {
    edit,
    start: (field, value) => setEdit({ field, value }),
    change: (value) => setEdit((current) => current && { ...current, value }),
    cancel: () => setEdit(null),
    commit: () => {
      if (!edit) return;
      setEdit(null);
      const value = edit.value.trim();
      void setField.run({
        key: issueKey,
        field: edit.field,
        value:
          edit.field === 'labels'
            ? value
            : value === ''
              ? null
              : edit.field === 'points'
                ? Number(value)
                : value,
      });
    },
  };
}

function IssueRail({
  issueKey,
  sideSwitch,
}: {
  issueKey: string;
  sideSwitch?: ReactNode;
}) {
  const details = useIssueDetails(issueKey);
  const data = details.data;
  const editor = useFieldEditor(issueKey);
  const phase = useLoaderVisible(
    !data && (details.status === 'loading' || details.refreshing),
  );
  // Under the switch's header, when it has one.
  const framed = (body: ReactNode) =>
    sideSwitch ? (
      <DetailPanelLayout
        bare
        header={<HeaderBar dense tabs={sideSwitch} />}
        body={body}
      />
    ) : (
      body
    );
  if (!data || phase !== 'content') {
    return framed(
      phase === 'loader' ? <Loader size="panel" label="Loading…" /> : null,
    );
  }
  if (issueTypeKind(data.issue.type) === 'epic') {
    return framed(<EpicRail issueKey={issueKey} data={data} />);
  }
  return framed(
    <RailSections
      issueKey={issueKey}
      data={data}
      fields={issueFields(data, editor)}
      related
    />,
  );
}

/**
 * An epic page's own pane (`EpicPanelContainer`): its rail, once the epic
 * has loaded.
 */
export function EpicRailContainer({ issueKey }: { issueKey: string }) {
  const details = useIssueDetails(issueKey);
  const data = details.data;
  const phase = useLoaderVisible(
    !data && (details.status === 'loading' || details.refreshing),
  );
  if (!data || phase !== 'content') {
    return phase === 'loader' ? <Loader size="panel" label="Loading…" /> : null;
  }
  return <EpicRail key={issueKey} issueKey={issueKey} data={data} />;
}

/** An epic's rail: its issues' releases, then its own fields. */
function EpicRail({
  issueKey,
  data,
}: {
  issueKey: string;
  data: IssueDetails;
}) {
  const epic = useEpicPage(issueKey);
  const now = useNow();
  const editor = useFieldEditor(issueKey);
  // While its issues load for the first time, as the page does.
  const phase = useLoaderVisible(epicIssuesLoading(epic));
  const day = (value: string) =>
    formatDayTitle(dayStart(value), now, { otherYear: true });
  const changed = data.pending.fields;
  const fields: FieldView[] = [
    {
      label: 'Lead',
      ...(data.assignee
        ? {
            value: data.assignee.isMe ? 'You' : data.assignee.name,
            person: data.assignee,
          }
        : { value: 'None' }),
      mark: syncMarkView('lead', data.pending.assignee),
      onChange: () =>
        void runCommand('issue.changeAssignee', { key: issueKey }),
    },
    ...(data.hasStartDate || data.startDate
      ? [
          {
            label: 'Start',
            value: data.startDate ? day(data.startDate) : 'None',
            mark: syncMarkView('start date', changed.startDate),
            ...(data.hasStartDate
              ? editable(editor, 'startDate', data.startDate ?? '', 'date')
              : {}),
          },
        ]
      : []),
    {
      label: 'Target',
      value: data.dueDate ? day(data.dueDate) : 'None',
      mark: syncMarkView('target', changed.duedate),
      ...editable(editor, 'duedate', data.dueDate ?? '', 'date'),
    },
    {
      label: 'Labels',
      value: data.labels.length > 0 ? data.labels.join(', ') : 'None',
      mark: syncMarkView('labels', changed.labels),
      ...editable(editor, 'labels', data.labels.join(' '), 'text'),
    },
  ];
  const releases: ReleaseView[] = (epic.data?.releases ?? []).map(
    (release) => ({
      name: release.name,
      done: release.done === release.total,
      progress: `${release.done}/${release.total}`,
    }),
  );
  if (phase !== 'content') {
    return phase === 'loader' ? <Loader size="panel" label="Loading…" /> : null;
  }
  return (
    <RailSections
      issueKey={issueKey}
      data={data}
      fields={fields}
      lead={
        <IssueReleasesPresenter
          count={releases.length}
          list={
            <RailListContainer<ReleaseView>
              items={releases}
              getKey={(release) => release.name}
              getLabel={(release) => release.name}
              label="Releases"
              renderItem={(release) => (
                <ReleaseRowPresenter release={release} />
              )}
            />
          }
        />
      }
    />
  );
}

interface FieldEditor {
  edit: FieldEdit | null;
  start: (field: FieldEdit['field'], value: string) => void;
  change: (value: string) => void;
  commit: () => void;
  cancel: () => void;
}

/** A Details row edited in place: its value, or the field while it's edited. */
function editable(
  editor: FieldEditor,
  field: FieldEdit['field'],
  current: string,
  type: 'text' | 'date' | 'number',
  placeholder?: string,
): Pick<FieldView, 'onChange' | 'editing'> {
  return {
    onChange: () => editor.start(field, current),
    editing:
      editor.edit?.field === field
        ? {
            value: editor.edit.value,
            type,
            placeholder,
            onChange: editor.change,
            onCommit: editor.commit,
            onCancel: editor.cancel,
          }
        : undefined,
  };
}

/** An issue's Details: status, people, priority, type, epic, sprint… */
function issueFields(data: IssueDetails, editor: FieldEditor): FieldView[] {
  const changed = data.pending.fields;
  const { issue } = data;
  const priority = data.priority ? priorityLevel(data.priority) : undefined;
  const epic = issue.epic && epicView(issue.epic);
  return [
    {
      label: 'Status',
      value: issue.status.name,
      dot: { status: statusKind(issue.status) },
      mark: syncMarkView('status', data.pending.status),
      onChange: () => void runCommand('issue.changeStatus', { key: issue.key }),
    },
    {
      label: 'Assignee',
      ...(data.assignee
        ? {
            value: data.assignee.isMe ? 'You' : data.assignee.name,
            person: data.assignee,
          }
        : { value: 'Unassigned' }),
      mark: syncMarkView('assignee', data.pending.assignee),
      onChange: () =>
        void runCommand('issue.changeAssignee', { key: issue.key }),
    },
    {
      label: 'Reporter',
      ...(data.reporter
        ? {
            value: data.reporter.isMe ? 'You' : data.reporter.name,
            person: data.reporter,
          }
        : { value: 'None' }),
      mark: syncMarkView('reporter', changed.reporter),
      onChange: () =>
        void runCommand('issue.changeReporter', { key: issue.key }),
    },
    {
      label: 'Priority',
      value: data.priority ?? 'None',
      dot: priority ? { priority } : undefined,
      mark: syncMarkView('priority', changed.priority),
      onChange: () =>
        void runCommand('issue.changePriority', { key: issue.key }),
    },
    { label: 'Type', value: issue.type },
    ...(epic || data.epicChoices.length > 0
      ? [
          {
            label: 'Epic',
            value: epic ? epic.name : 'None',
            dot: epic ? { epic: epic.tone } : undefined,
            mark: syncMarkView('epic', changed.epic),
            onChange:
              data.epicChoices.length > 0
                ? () => void runCommand('issue.changeEpic', { key: issue.key })
                : undefined,
          },
        ]
      : []),
    ...(data.sprint || data.canSprint
      ? [
          {
            label: 'Sprint',
            value: data.sprint ?? 'Backlog',
            mark: syncMarkView('sprint', changed.sprint),
            onChange: data.canSprint
              ? () => void runCommand('issue.changeSprint', { key: issue.key })
              : undefined,
          },
        ]
      : []),
    {
      label: 'Fix version',
      value: data.fixVersions.length > 0 ? data.fixVersions.join(', ') : 'None',
      mark: syncMarkView('fix versions', changed.fixVersions),
      onChange: () =>
        void runCommand('issue.changeFixVersions', { key: issue.key }),
    },
    ...(data.points
      ? [
          {
            label: 'Points',
            value:
              data.points.value === null ? 'None' : String(data.points.value),
            mark: syncMarkView('story points', changed.points),
            ...editable(
              editor,
              'points',
              data.points.value === null ? '' : String(data.points.value),
              'number',
            ),
          },
        ]
      : data.estimate
        ? [{ label: 'Estimate', value: data.estimate }]
        : []),
    {
      label: 'Labels',
      value: data.labels.length > 0 ? data.labels.join(', ') : 'None',
      mark: syncMarkView('labels', changed.labels),
      ...editable(
        editor,
        'labels',
        data.labels.join(' '),
        'text',
        'frontend api-v2',
      ),
    },
    ...(data.hasStartDate || data.startDate
      ? [
          {
            label: 'Start',
            value: data.startDate ?? 'None',
            mark: syncMarkView('start date', changed.startDate),
            ...(data.hasStartDate
              ? editable(editor, 'startDate', data.startDate ?? '', 'date')
              : {}),
          },
        ]
      : []),
    {
      label: 'Due',
      value: data.dueDate ?? 'None',
      mark: syncMarkView('due date', changed.duedate),
      ...editable(editor, 'duedate', data.dueDate ?? '', 'date'),
    },
  ];
}

/**
 * Conversations: the mail threads linked to the issue, newest first; a row
 * opens its thread on the Mail page.
 */
function IssueConversations({ issueKey }: { issueKey: string }) {
  const threads = useIssueMailThreads(issueKey);
  const now = useNow();
  const rows: ConversationView[] = (threads.data ?? []).map((thread) => ({
    id: thread.id,
    subject: thread.subject || '(no subject)',
    meta: [
      thread.from && addressName(thread.from),
      formatAge(thread.lastAt, now),
    ]
      .filter(Boolean)
      .join(' · '),
    asksYou: asksYou(thread),
  }));
  return (
    <IssueConversationsPresenter
      count={rows.length}
      list={
        <RailListContainer<ConversationView>
          items={rows}
          getKey={(row) => row.id}
          getLabel={(row) => row.subject}
          label="Conversations"
          renderItem={(row, state) => (
            <ConversationRailRowPresenter
              thread={row}
              focused={state.focused}
            />
          )}
          onOpen={(row) => void runCommand('mail.openThread', { id: row.id })}
        />
      }
    />
  );
}

/**
 * The sections: what leads (an epic's Releases), Details, Development,
 * Links, Conversations (linked mail), and Related when asked for.
 */
function RailSections({
  issueKey,
  data,
  fields,
  lead,
  related,
}: {
  issueKey: string;
  data: IssueDetails;
  fields: FieldView[];
  lead?: ReactNode;
  related?: boolean;
}) {
  const now = useNow();
  const openMenu = useContextMenu();
  const addLink = useMutation('issueLinkAdd');
  const removeLink = useMutation('issueLinkRemove');
  const [adding, setAdding] = useState<string | null>(null);
  useCommandHandler('issue.addLink', () => setAdding(''));

  const dev = data.development;
  const connection = useStore('jira.connection');
  // The browser sign-in can't read Jira's development info (main skips it).
  const browserSignIn =
    connection.status === 'connected' && connection.via === 'oauth';
  const fetched = data.detailsSyncedAt !== null;
  // Not fetched yet: blank, then the loader (held its minimum).
  const devPhase = useLoaderVisible(!dev && !fetched);
  const devState = devPhase !== 'content' ? devPhase : dev ? 'ready' : 'none';
  const prUrl = dev?.pullRequests.find((pr) => pr.url)?.url;

  const links: LinkView[] = data.links.map((link) => ({
    id: link.id,
    title: link.title,
    host: link.host,
    url: link.url,
    ...brandOf(link),
  }));
  const openUrl = (url: string) => void runCommand('app.openExternal', { url });
  const devItems = dev ? devRows(dev, now) : [];

  const submitLink = () => {
    const url = adding?.trim();
    if (!url) return setAdding(null);
    const full = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    void addLink.run({ key: issueKey, url: full });
    setAdding(null);
  };

  return (
    <IssueRailLayout>
      {lead}
      {fields.length > 0 && <IssueFieldsPresenter fields={fields} />}
      <IssueDevelopmentPresenter
        state={devState}
        list={
          <RailListContainer<DevRowView>
            items={devItems}
            getKey={(row) => row.id}
            getLabel={(row) => row.label}
            label="Development"
            renderItem={(row, state) => (
              <DevRowPresenter row={row} focused={state.focused} />
            )}
            onOpen={(row) => row.onOpen?.()}
          />
        }
        hint={
          dev
            ? `Found by the key ${issueKey} in branch names, PR titles and commit messages.`
            : browserSignIn
              ? 'Jira shares development info only when signed in with an API token.'
              : `Nothing from GitHub or Bitbucket yet. Jira links a branch, commit or PR when ${issueKey} is in its name.`
        }
        onOpenAll={prUrl ? () => openUrl(prUrl) : undefined}
      />
      <IssueLinksPresenter
        count={links.length}
        list={
          <RailListContainer<LinkView>
            items={links}
            getKey={(link) => link.id}
            getLabel={(link) => link.title}
            label="Links"
            renderItem={(link, state) => (
              <LinkRowPresenter link={link} focused={state.focused} />
            )}
            onOpen={(link) => openUrl(link.url)}
            onMenu={(view, at) => {
              const link = data.links.find((l) => l.id === view.id);
              if (!link) return;
              void openMenu(
                [
                  { label: 'Open in browser', run: () => openUrl(link.url) },
                  {
                    label: 'Copy link',
                    run: () =>
                      void runCommand('app.copyText', { text: link.url }),
                  },
                  ...(link.source === 'local'
                    ? [
                        { separator: true } as const,
                        {
                          label: 'Remove',
                          run: () =>
                            void removeLink.run({ key: issueKey, id: link.id }),
                        },
                      ]
                    : []),
                ],
                at,
              );
            }}
          />
        }
        onOpenAll={() => {
          for (const link of links.slice(0, MAX_OPEN)) openUrl(link.url);
        }}
        onAdd={() => setAdding('')}
        adder={
          adding !== null && (
            <InlineInput
              label="Link to add"
              placeholder="Paste a link, then press Enter"
              value={adding}
              onChange={setAdding}
              autoFocus
              onKeyDown={(event) => {
                if (event.key === 'Enter') submitLink();
                if (event.key === 'Escape') setAdding(null);
              }}
              onBlur={() => setAdding(null)}
            />
          )
        }
      />
      <IssueConversations issueKey={issueKey} />
      {related && (
        <IssueRelatedContainer issueKey={issueKey} related={data.related} />
      )}
    </IssueRailLayout>
  );
}
