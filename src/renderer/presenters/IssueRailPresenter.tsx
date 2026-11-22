import type { Face } from '../../shared/data/models';
import type { ReactNode } from 'react';
import type { StatusKind } from '../../shared/workflow';
import {
  Avatar,
  GhostButton,
  Icon,
  InlineInput,
  IssueTypeIcon,
  LinkTile,
  Loader,
  PropDotMark,
  RailField,
  RailGroup,
  RailHint,
  RailItem,
  RailSection,
  ReleaseMark,
  StatePill,
  StatusIcon,
  SyncMark,
  Text,
  ToolButton,
  testPart,
  type LinkBrand,
  type PropDot,
  type IconName,
  type RailAction,
  type RailItemAction,
  type RailReason,
  type RailRun,
  type SyncMarkView,
} from '../primitives';
import {
  checksStatus,
  devRowIcon,
  fieldActionTitle,
} from '../view-models/issueRail';
import type { DecisionRowView } from '../view-models/decisions';
import type { ReleaseLaneView } from '../view-models/releaseLanes';
import { GroupMarkerPresenter } from './GroupMarkerPresenter';
import type { IssueTypeView } from '../view-models/issueRow';
import styles from './IssueRailPresenter.module.css';

export interface FieldView {
  label: string;
  value: string;
  dot?: PropDot;
  /** A person: their avatar before the name. */
  person?: Face;
  /** A change to it not in Jira yet, or refused. */
  mark?: SyncMarkView;
  /** Set where it can change here (status, assignee): the value opens its menu. */
  onChange?: () => void;
  /**
   * Pages its values open (a fix version's release): a button each after
   * the value, which itself still opens the field's menu.
   */
  opens?: { name: string; onOpen: () => void }[];
  /** Being edited in place (labels, a date, points): the field instead of the value. */
  editing?: {
    value: string;
    type: 'text' | 'date' | 'number';
    placeholder?: string;
    onChange: (value: string) => void;
    onCommit: () => void;
    onCancel: () => void;
  };
}

/** Fields whose label here isn't the name they go by under an issue's title. */
const FIELD_TEST_IDS: Partial<Record<string, string>> = {
  Lead: 'issue-assignee',
  Target: 'issue-due-date',
  Due: 'issue-due-date',
  'Fix version': 'issue-fix-versions',
};

/** A field's id, the same as its chip's: `issue-status`. */
const fieldTestId = (label: string) =>
  FIELD_TEST_IDS[label] ?? testPart('issue', label);

/** A field's value: its avatar or dot, the text, and its sync mark. */
function FieldValue({ field }: { field: FieldView }) {
  return (
    <>
      {field.person ? (
        <Avatar
          testId={testPart(fieldTestId(field.label), 'avatar')}
          name={field.person.name}
          src={field.person.avatarUrl}
          size="xs"
        />
      ) : (
        field.dot && <PropDotMark dot={field.dot} />
      )}
      {field.value}
      {field.mark && (
        <SyncMark
          testId={testPart(fieldTestId(field.label), 'mark')}
          {...field.mark}
          size="xs"
        />
      )}
    </>
  );
}

/** A field edited in place: Enter saves, Esc puts it back, leaving saves. */
function FieldEditor({
  field,
  editing,
}: {
  field: string;
  editing: NonNullable<FieldView['editing']>;
}) {
  return (
    <InlineInput
      testId={testPart(fieldTestId(field), 'input')}
      label={field}
      value={editing.value}
      type={editing.type}
      placeholder={editing.placeholder}
      autoFocus
      onChange={editing.onChange}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          editing.onCommit();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          editing.onCancel();
        }
      }}
      onBlur={editing.onCommit}
    />
  );
}

/** Details: the issue's fields, label and value. */
export function IssueFieldsPresenter({ fields }: { fields: FieldView[] }) {
  return (
    <RailSection testId="issue-details" title="Details">
      {fields.map((field) => (
        <RailField
          testId={fieldTestId(field.label)}
          key={field.label}
          label={field.label}
          title={fieldActionTitle(field)}
          onClick={field.editing ? undefined : field.onChange}
          actions={
            !field.editing &&
            field.opens?.map((open) => (
              <ToolButton
                key={open.name}
                testId={{
                  id: `${fieldTestId(field.label)}-open`,
                  'data-value': open.name,
                }}
                icon="release"
                label={`Open ${open.name}`}
                size="sm"
                onClick={open.onOpen}
              />
            ))
          }
        >
          {field.editing ? (
            <FieldEditor field={field.label} editing={field.editing} />
          ) : (
            <FieldValue field={field} />
          )}
        </RailField>
      ))}
    </RailSection>
  );
}

export interface ReleaseView {
  name: string;
  /** Every issue with this version is done. */
  done: boolean;
  /** `3/4`. */
  progress: string;
}

/**
 * Releases: the fix versions an epic's issues ship in, as a (virtual) list
 * of `ReleaseRowPresenter`s.
 */
export function IssueReleasesPresenter({
  count,
  list,
}: {
  count: number;
  list: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <RailSection testId="issue-releases" title="Releases" count={count}>
      {list}
    </RailSection>
  );
}

/**
 * Epics at risk: a project's epics projected past their target, latest
 * first, each a `RelatedRowPresenter` with how late it looks (`+2 wk`).
 */
export function EpicsAtRiskPresenter({
  count,
  list,
}: {
  count: number;
  list: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <RailSection testId="epics-at-risk" title="Epics at risk" count={count}>
      {list}
    </RailSection>
  );
}

/**
 * One release: `◆ ONE 4.12   3/4`, the diamond filled once all are done;
 * `interactive` when a click shows its issues, `selected` while its page
 * shows them (a click shows every issue again).
 */
export function ReleaseRowPresenter({
  release,
  focused,
  interactive,
}: {
  release: ReleaseView;
  focused?: boolean;
  /** A click opens the release's page (`release.open`). */
  interactive?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'release-row', 'data-release': release.name }}
      lead={<ReleaseMark testId="release-row-mark" done={release.done} />}
      label={release.name}
      meta={release.progress}
      metaMono
      interactive={interactive}
      focused={focused}
      title={interactive ? `Open ${release.name}, across projects` : undefined}
    />
  );
}

export interface ReleaseProjectView {
  project: string;
  /** Jira's name for it, else its key. */
  name: string;
  /** `v4.2.0 · Fri 20 Nov · 1/2`: its own spelling, date, done of total. */
  meta: string;
  done: boolean;
}

/** A release's projects: each a row, a click shows only its issues. */
export function ReleaseProjectsPresenter({
  count,
  list,
}: {
  count: number;
  list: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <RailSection testId="release-projects" title="Projects" count={count}>
      {list}
    </RailSection>
  );
}

/** The Releases page's releases of one role (Shipped, Current, Next). */
export function ReleaseLanesPresenter({
  title,
  count,
  list,
}: {
  title: string;
  count: number;
  list: ReactNode;
}) {
  return (
    <RailSection
      testId={{ id: 'release-lanes', 'data-role': title }}
      title={title}
      count={count}
    >
      {list}
    </RailSection>
  );
}

/** One of them: its role's mark, name, day and `done/total`; a click opens it. */
export function ReleaseLaneRowPresenter({
  lane,
  focused,
}: {
  lane: ReleaseLaneView;
  focused?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'release-lane-row', 'data-release': lane.name }}
      lead={
        <GroupMarkerPresenter
          marker={{ kind: 'release', role: lane.role, late: lane.late }}
        />
      }
      label={lane.name}
      meta={lane.meta}
      metaMono
      interactive
      focused={focused}
      title={`${lane.title} · Open ${lane.name}`}
    />
  );
}

export function ReleaseProjectRowPresenter({
  project,
  focused,
  selected,
}: {
  project: ReleaseProjectView;
  focused?: boolean;
  selected?: boolean;
}) {
  return (
    <RailItem
      testId={{
        id: 'release-project-row',
        'data-project': project.project,
        'data-selected': selected ? 'true' : undefined,
      }}
      lead={<ReleaseMark testId="release-project-mark" done={project.done} />}
      label={project.name}
      meta={project.meta}
      metaMono
      interactive
      focused={focused}
      selected={selected}
      title={
        selected
          ? 'Show every project again'
          : `Show only ${project.name}’s issues`
      }
    />
  );
}

export interface DevRowView {
  id: string;
  /** `commits`: the commits, or one commit; `file`: files read (the Assistant's Used in this chat). */
  kind: 'branch' | 'pull-request' | 'commits' | 'checks' | 'file';
  label: string;
  mono?: boolean;
  meta?: string;
  pill?: { tone: 'ok' | 'sel' | 'rev' | 'bad' | 'muted'; label: string };
  /** Checks: passing or not, for the glyph's colour. */
  ok?: boolean;
  onOpen?: () => void;
}

/**
 * Development: branches, pull requests, commits and checks from Jira, as a
 * (virtual) list of `DevRowPresenter`s, and how they were found.
 */
export function IssueDevelopmentPresenter({
  list,
  state,
  hint,
  onOpenAll,
}: {
  list: ReactNode;
  /**
   * `none`: Jira reports nothing; `blank` / `loader`: not fetched yet (the
   * loader's phase: nothing, then the loader).
   */
  state: 'ready' | 'blank' | 'loader' | 'none';
  hint: string;
  onOpenAll?: () => void;
}) {
  const actions: RailAction[] = onOpenAll
    ? [{ label: 'Open in browser', icon: 'external', onClick: onOpenAll }]
    : [];
  return (
    <RailSection
      testId="issue-development"
      title="Development"
      actions={actions}
    >
      {state === 'loader' && (
        <RailHint>
          <Loader
            testId="issue-development-loader"
            size="inline"
            label="Loading…"
          />
        </RailHint>
      )}
      {state === 'none' && (
        <RailHint testId="issue-development-hint">{hint}</RailHint>
      )}
      {state === 'ready' && list}
      {state === 'ready' && (
        <RailHint testId="issue-development-hint">{hint}</RailHint>
      )}
    </RailSection>
  );
}

/** A branch, PR, the commits, the checks or files read. */
export function DevRowPresenter({
  row,
  focused,
  nested,
}: {
  row: DevRowView;
  focused?: boolean;
  /** Under its issue in a tree. */
  nested?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'dev-row', 'data-row-id': row.id, 'data-kind': row.kind }}
      lead={
        row.kind === 'checks' ? (
          <StatusIcon testId="dev-row-checks" kind={checksStatus(row.ok)} />
        ) : (
          <Icon name={devRowIcon(row.kind)} size="header" />
        )
      }
      label={row.label}
      mono={row.mono}
      meta={row.meta}
      metaMono={row.kind === 'commits'}
      pill={
        row.pill && (
          <StatePill testId="dev-row-pill" tone={row.pill.tone}>
            {row.pill.label}
          </StatePill>
        )
      }
      interactive={!!row.onOpen}
      focused={focused}
      nested={nested}
    />
  );
}

export interface LinkView {
  id: string;
  title: string;
  host: string;
  url: string;
  brand: LinkBrand;
  letter: string;
  /** What the row says beside the title instead of the host (a doc's scope and snapshot). */
  meta?: string;
  /** Its own button, beside the title. */
  action?: RailItemAction;
}

/** One link: its brand's tile, title and host; the URL as its tooltip. */
export function LinkRowPresenter({
  link,
  focused,
  nested,
}: {
  link: LinkView;
  focused?: boolean;
  /** In a tree beside rows that fold: the chevron's slot, so it lines up. */
  nested?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'link-row', 'data-link-id': link.id }}
      nested={nested}
      lead={<LinkTile brand={link.brand} letter={link.letter} />}
      label={link.title}
      meta={link.meta ?? link.host}
      action={link.action}
      title={link.url}
      interactive
      focused={focused}
    />
  );
}

export interface RelatedView {
  key: string;
  summary: string;
  /** None for an issue Relay doesn't hold yet: the row is its key alone. */
  status?: StatusKind;
  type?: IssueTypeView;
  /** How it relates, after the summary; none where its group says so. */
  relation?: string;
  /** Why it's related, each with its icon (Connections), before `relation`. */
  reasons?: RailReason[];
  /** A link not in Jira yet, or refused (and why). */
  sync?: SyncMarkView;
  /** Its own button at the end (a mention's Link). */
  action?: RailItemAction;
  /** Its summary in pieces, the `hit` ones strong (the words a search matched). */
  runs?: readonly RailRun[];
  /** Its tooltip: why it's listed (a similar issue's reasons). */
  why?: string;
}

/**
 * Related: the parent, subtasks and linked issues, grouped by how they
 * relate, as a (virtual) list of `RelatedGroupPresenter`s and
 * `RelatedRowPresenter`s. `onAdd` links another issue (+). The rail's is a
 * section, shown empty with a hint; the issue panel's sits under the
 * description, shown only with issues.
 */
export function IssueRelatedPresenter({
  count,
  list,
  onAdd,
  panel,
}: {
  count: number;
  list: ReactNode;
  onAdd?: () => void;
  panel?: boolean;
}) {
  if (panel) {
    if (count === 0) return null;
    return (
      <section data-testid="issue-related" className={styles.related}>
        <span className={styles.relatedHeading}>
          <Text testId="issue-related-title" variant="heading">
            Linked work
          </Text>
          <Text testId="issue-related-count" variant="count">
            {count}
          </Text>
          {onAdd && (
            <span className={styles.relatedAdd}>
              <GhostButton
                icon="plus"
                testId="issue-related-link-to-issue"
                label="Link to issue"
                iconOnly
                onClick={onAdd}
              />
            </span>
          )}
        </span>
        {list}
      </section>
    );
  }
  if (count === 0 && !onAdd) return null;
  return (
    <RailSection
      testId="issue-related"
      title="Linked work"
      count={count}
      actions={
        onAdd ? [{ label: 'Link to issue', icon: 'plus', onClick: onAdd }] : []
      }
    >
      {list}
      {count === 0 && (
        <RailHint testId="issue-related-hint">
          <Text variant="meta">
            Link what blocks this issue, what it blocks, and what it relates to.
          </Text>
        </RailHint>
      )}
    </RailSection>
  );
}

/** A group of Related: `Blocked by 2`. */
export function RelatedGroupPresenter({
  title,
  count,
}: {
  title: string;
  count: number;
}) {
  return (
    <RailGroup
      testId={{ id: 'related-group', 'data-group': title }}
      title={title}
      count={count}
    />
  );
}

/** One related issue: status, type and key, summary, how it relates. */
export function RelatedRowPresenter({
  item,
  focused,
  fold,
  nested,
}: {
  item: RelatedView;
  focused?: boolean;
  /** In a tree: its chevron, or (`nested`) the slot where one goes. */
  fold?: { expanded: boolean; onToggle: () => void };
  nested?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'related-row', 'data-issue-key': item.key }}
      lead={
        item.status && (
          <StatusIcon testId="related-row-status" kind={item.status} />
        )
      }
      prefix={item.key}
      prefixLead={
        item.type && (
          <IssueTypeIcon
            testId="related-row-type"
            kind={item.type.kind}
            label={item.type.name}
          />
        )
      }
      label={item.summary}
      runs={item.runs}
      title={item.why}
      pill={
        item.sync && (
          <SyncMark
            testId="related-row-sync"
            state={item.sync.state}
            title={item.sync.title}
            size="xs"
          />
        )
      }
      reasons={item.reasons}
      meta={item.relation || undefined}
      action={item.action}
      fold={fold}
      nested={nested}
      interactive
      focused={focused}
    />
  );
}

/** One place naming the issue: where (`Comment by Ana Pop`), and its words. */
export interface MentionPlaceView {
  id: string;
  icon: IconName;
  /** The excerpt as text (its tooltip, type-to-find). */
  text: string;
  /** The excerpt, the key marked. */
  runs: RailRun[];
  /** Where it is: `Description`, `Comment by Ana Pop`, a field's name. */
  where: string;
}

/**
 * Connections: what Relay finds that Jira doesn't hold, as a (virtual) tree:
 * the issues tied to this one by their text or its code and not linked
 * (`RelatedRowPresenter`s, each over where: `MentionRowPresenter`s and
 * `DevRowPresenter`s), then the web links added here
 * (`LinkRowPresenter`s); Open all and + add one. Folded until opened.
 */
export function IssueConnectionsPresenter({
  count,
  links,
  tree,
  adder,
  onOpenAll,
  onAdd,
}: {
  /** Issues and links. */
  count: number;
  /** Of which links, for Open all. */
  links: number;
  tree: ReactNode;
  /** The add-a-link field, while open. */
  adder?: ReactNode;
  onOpenAll: () => void;
  onAdd: () => void;
}) {
  const actions: RailAction[] = [
    ...(links > 0
      ? [
          {
            label: 'Open all',
            title: 'Open all links in your browser',
            onClick: onOpenAll,
          },
        ]
      : []),
    { label: 'Add link', icon: 'plus', onClick: onAdd },
  ];
  return (
    <RailSection
      testId="issue-connections"
      title="Connections"
      count={count}
      actions={actions}
      foldedByDefault
      footer={adder && <div className={styles.adder}>{adder}</div>}
    >
      {tree}
      {count === 0 && !adder && (
        <RailHint testId="issue-connections-hint">
          <Text variant="meta">
            Issues that name this one or share its code, and links for it: the
            docs, designs and threads.
          </Text>
        </RailHint>
      )}
    </RailSection>
  );
}

/** A place naming the issue: its kind's glyph, the words around the key, where. */
export function MentionRowPresenter({
  place,
  focused,
  nested,
}: {
  place: MentionPlaceView;
  focused?: boolean;
  /** Under its issue in a tree. */
  nested?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'mention-row', 'data-place': place.id }}
      nested={nested}
      lead={<Icon name={place.icon} size="sm" />}
      label={place.text}
      runs={place.runs}
      meta={place.where}
      interactive
      focused={focused}
    />
  );
}

/**
 * Decisions (docs/plans/decision-record.md): an epic's decision record,
 * newest first, as a (virtual) list of `DecisionRowPresenter`s; + records
 * one. With none, a hint on how to record one.
 */
export function IssueDecisionsPresenter({
  count,
  list,
  onAdd,
}: {
  count: number;
  list: ReactNode;
  onAdd: () => void;
}) {
  return (
    <RailSection
      testId="issue-decisions"
      title="Decisions"
      count={count}
      actions={[{ label: 'Record decision', icon: 'plus', onClick: onAdd }]}
    >
      {list}
      {count === 0 && (
        <RailHint testId="issue-decisions-hint">
          <Text variant="meta">
            Why it is like this: right-click a comment (or text selected in one)
            and pick Record as Decision, or + to write one. Kept in Relay, not
            Jira.
          </Text>
        </RailHint>
      )}
    </RailSection>
  );
}

/** One decision: who decided, what, and `12 Nov · Ana Pop`. */
export function DecisionRowPresenter({
  decision,
  focused,
}: {
  decision: DecisionRowView;
  focused?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'decision-row', 'data-decision-id': decision.id }}
      lead={
        decision.by ? (
          <Avatar
            testId="decision-row-avatar"
            name={decision.by.name}
            src={decision.by.avatarUrl}
            size="xs"
          />
        ) : (
          <Icon name="circle-check-big" size="sm" />
        )
      }
      label={decision.text}
      meta={decision.meta}
      title={decision.title}
      interactive={decision.opens}
      focused={focused}
    />
  );
}
