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
import { useIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { issueMenu, useIssueEntries } from '../hooks/useIssueLinks';
import { useKnownEpic } from '../hooks/useKnownEpic';
import { useNow } from '../hooks/useNow';
import {
  IssueDevelopmentPresenter,
  IssueFieldsPresenter,
  IssueLinksPresenter,
  IssueRelatedPresenter,
  IssueReleasesPresenter,
  RailPlaceholderPresenter,
  ReleaseRowPresenter,
  type ReleaseView,
  type DevRowView,
  type FieldView,
  type LinkView,
} from '../presenters/IssueRailPresenter';
import { InlineInput, type LinkBrand } from '../primitives';
import { IssueRailLayout } from '../layouts/IssueRailLayout';
import { RailListLayout } from '../layouts/RailListLayout';
import { useTokenPx } from '../hooks/useTokenPx';
import { EpicPanelContainer } from './EpicPanelContainer';
import { VirtualListContainer } from './VirtualListContainer';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { issueTypeView } from '../view/issueShape';

/** "Open all" opens at most this many links. */
const MAX_OPEN = 12;
/** Releases show this many rows; more scroll. */
const RELEASE_ROWS = 8;
const NO_SELECTION: ReadonlySet<string> = new Set();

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
    ...dev.branches.map(
      (branch): DevRowView => ({
        id: `branch:${branch.repo ?? ''}:${branch.name}`,
        kind: 'branch',
        label: branch.name,
        mono: true,
        onOpen: open(branch.url),
      }),
    ),
    ...dev.pullRequests.map(
      (pr): DevRowView => ({
        id: `pr:${pr.id}`,
        kind: 'pull-request',
        label: `${pr.id.startsWith('#') ? pr.id : `#${pr.id}`} ${pr.title}`,
        // An open PR shows its review; a closed one how it closed.
        pill:
          pr.status === 'open' && pr.review
            ? REVIEW_PILLS[pr.review]
            : STATUS_PILLS[pr.status],
        onOpen: open(pr.url),
      }),
    ),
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
 * Links.
 */
export function IssueRailContainer({ issueKey }: { issueKey: string | null }) {
  if (!issueKey) return <EmptyPanelPresenter kind="issue" />;
  return <IssueRail key={issueKey} issueKey={issueKey} />;
}

function IssueRail({ issueKey }: { issueKey: string }) {
  const details = useIssueDetails(issueKey);
  const known = useKnownEpic(issueKey);
  const data = details.data;
  // Not stored yet: the sections' headings over placeholders while Jira
  // answers; nothing once it can't.
  if (!data) {
    return details.status === 'loading' || details.refreshing ? (
      <IssueRailLayout>
        {known && (
          <RailPlaceholderPresenter title="Releases" lines={[0.7, 0.55]} />
        )}
        <RailPlaceholderPresenter title="Details" lines={[0.6, 0.5, 0.4]} />
        <RailPlaceholderPresenter title="Development" lines={[0.55]} />
        <RailPlaceholderPresenter title="Links" lines={[0.65]} />
      </IssueRailLayout>
    ) : null;
  }
  if (issueTypeKind(data.issue.type) === 'epic') {
    return (
      <EpicPanelContainer
        epicKey={issueKey}
        rail={<EpicRail issueKey={issueKey} data={data} />}
      />
    );
  }
  return (
    <RailSections
      issueKey={issueKey}
      data={data}
      fields={issueFields(data)}
      related
    />
  );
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
  const rowHeight = useTokenPx('--rail-item-h');
  const day = (value: string) =>
    formatDayTitle(dayStart(value), now, { otherYear: true });
  // Only the fields with a value.
  const fields: FieldView[] = [
    ...(data.assignee
      ? [
          {
            label: 'Lead',
            value: data.assignee.isMe ? 'You' : data.assignee.name,
            person: data.assignee,
          },
        ]
      : []),
    ...(data.startDate ? [{ label: 'Start', value: day(data.startDate) }] : []),
    ...(data.dueDate ? [{ label: 'Target', value: day(data.dueDate) }] : []),
    ...(data.labels.length > 0
      ? [{ label: 'Labels', value: data.labels.join(', ') }]
      : []),
  ];
  const releases: ReleaseView[] = (epic.data?.releases ?? []).map(
    (release) => ({
      name: release.name,
      done: release.done === release.total,
      progress: `${release.done}/${release.total}`,
    }),
  );
  return (
    <RailSections
      issueKey={issueKey}
      data={data}
      fields={fields}
      lead={
        <IssueReleasesPresenter
          count={releases.length}
          loading={epicIssuesLoading(epic)}
          list={
            <RailListLayout
              height={Math.min(releases.length, RELEASE_ROWS) * rowHeight}
            >
              <VirtualListContainer<ReleaseView>
                items={releases}
                getKey={(release) => release.name}
                estimateSize={() => rowHeight}
                isSelectable={() => false}
                selection={NO_SELECTION}
                onSelectionChange={() => undefined}
                getLabel={(release) => release.name}
                label="Releases"
                renderItem={(release) => (
                  <ReleaseRowPresenter release={release} />
                )}
              />
            </RailListLayout>
          }
        />
      }
    />
  );
}

/** An issue's Details: status, people, priority, type, epic, sprint… */
function issueFields(data: IssueDetails): FieldView[] {
  const { issue } = data;
  const priority = data.priority ? priorityLevel(data.priority) : undefined;
  const epic = issue.epic && epicView(issue.epic);
  return [
    {
      label: 'Status',
      value: issue.status.name,
      dot: { status: statusKind(issue.status) },
    },
    data.assignee
      ? {
          label: 'Assignee',
          value: data.assignee.isMe ? 'You' : data.assignee.name,
          person: data.assignee,
        }
      : { label: 'Assignee', value: 'Unassigned' },
    ...(data.reporter
      ? [
          {
            label: 'Reporter',
            value: data.reporter.isMe ? 'You' : data.reporter.name,
            person: data.reporter,
          },
        ]
      : []),
    ...(data.priority
      ? [
          {
            label: 'Priority',
            value: data.priority,
            dot: priority ? { priority } : undefined,
          },
        ]
      : []),
    { label: 'Type', value: issue.type },
    ...(epic
      ? [{ label: 'Epic', value: epic.name, dot: { epic: epic.tone } }]
      : []),
    ...(data.sprint ? [{ label: 'Sprint', value: data.sprint }] : []),
    ...(data.fixVersions.length > 0
      ? [{ label: 'Fix version', value: data.fixVersions.join(', ') }]
      : []),
    ...(data.estimate ? [{ label: 'Estimate', value: data.estimate }] : []),
  ];
}

/**
 * The sections: what leads (an epic's Releases), Details, Development,
 * Links, and Related when asked for.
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
  const entriesFor = useIssueEntries();
  const addLink = useMutation('issueLinkAdd');
  const removeLink = useMutation('issueLinkRemove');
  const [adding, setAdding] = useState<string | null>(null);
  useCommandHandler('issue.addLink', () => setAdding(''));

  const dev = data.development;
  const fetched = data.detailsSyncedAt !== null;
  const devState = dev ? 'ready' : fetched ? 'none' : 'loading';
  const prUrl = dev?.pullRequests.find((pr) => pr.url)?.url;

  const links: LinkView[] = data.links.map((link) => ({
    id: link.id,
    title: link.title,
    host: link.host,
    url: link.url,
    ...brandOf(link),
  }));
  const openUrl = (url: string) => void runCommand('app.openExternal', { url });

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
        rows={dev ? devRows(dev, now) : []}
        hint={
          dev
            ? `Found by the key ${issueKey} in branch names, PR titles and commit messages.`
            : `Nothing from GitHub or Bitbucket yet. Jira links a branch, commit or PR when ${issueKey} is in its name.`
        }
        onOpenAll={prUrl ? () => openUrl(prUrl) : undefined}
      />
      <IssueLinksPresenter
        links={links}
        onOpen={(id) => {
          const link = links.find((l) => l.id === id);
          if (link) openUrl(link.url);
        }}
        onOpenAll={() => {
          for (const link of links.slice(0, MAX_OPEN)) openUrl(link.url);
        }}
        onAdd={() => setAdding('')}
        onMenu={(id, at) => {
          const link = data.links.find((l) => l.id === id);
          if (!link) return;
          void openMenu(
            [
              { label: 'Open in browser', run: () => openUrl(link.url) },
              {
                label: 'Copy link',
                run: () => void runCommand('app.copyText', { text: link.url }),
              },
              ...(link.source === 'local'
                ? [
                    { separator: true } as const,
                    {
                      label: 'Remove',
                      run: () => void removeLink.run({ key: issueKey, id }),
                    },
                  ]
                : []),
            ],
            at,
          );
        }}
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
      {related && (
        <IssueRelatedPresenter
          items={data.related.map((r) => ({
            key: r.key,
            summary: r.summary,
            status: statusKind(r.status),
            type: issueTypeView(r.type),
            relation: r.relation,
          }))}
          onOpen={(key) => void runCommand('issue.open', { key })}
          onMenu={(key, at) =>
            void openMenu(
              issueMenu(key, entriesFor(key, { localKeys: false }), {
                peek: false,
              }),
              at,
            )
          }
        />
      )}
    </IssueRailLayout>
  );
}
