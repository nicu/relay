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
  testPart,
  type LinkBrand,
  type PropDot,
  type IconName,
  type RailAction,
  type RailItemAction,
  type RailReason,
  type RailRun,
  type ReasonStyle,
  type SyncMarkView,
} from '../primitives';
import {
  checksStatus,
  devRowIcon,
  fieldActionTitle,
} from '../view-models/issueRail';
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

/** One release: `◆ ONE 4.12   3/4`, the diamond filled once all are done. */
export function ReleaseRowPresenter({ release }: { release: ReleaseView }) {
  return (
    <RailItem
      testId={{ id: 'release-row', 'data-release': release.name }}
      lead={<ReleaseMark testId="release-row-mark" done={release.done} />}
      label={release.name}
      meta={release.progress}
      metaMono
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

/**
 * Code: from the linked repositories' git history, the commits naming the
 * issue and the issues related by code, as a (virtual) list of
 * `RelatedGroupPresenter`s, `DevRowPresenter`s and `RelatedRowPresenter`s;
 * then where the commits were looked for. Drawn only with commits.
 */
export function IssueCodePresenter({
  count,
  list,
  hint,
  panel,
}: {
  /** Commits found. */
  count: number;
  list: ReactNode;
  hint: string;
  /** Under the description in the issue panel, as Related is there, without the hint. */
  panel?: boolean;
}) {
  if (panel) {
    return (
      <section data-testid="issue-code" className={styles.related}>
        <span className={styles.relatedHeading}>
          <Text testId="issue-code-title" variant="heading">
            Code
          </Text>
          <Text testId="issue-code-count" variant="count">
            {count}
          </Text>
        </span>
        {list}
      </section>
    );
  }
  return (
    <RailSection testId="issue-code" title="Code" count={count}>
      {list}
      <RailHint testId="issue-code-hint">{hint}</RailHint>
    </RailSection>
  );
}

/** A branch, PR, the commits, the checks or files read. */
export function DevRowPresenter({
  row,
  focused,
}: {
  row: DevRowView;
  focused?: boolean;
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
}

/**
 * Links: docs, designs and threads about the issue, as a (virtual) list of
 * `LinkRowPresenter`s; "Open all" and add.
 */
export function IssueLinksPresenter({
  count,
  list,
  adder,
  onOpenAll,
  onAdd,
}: {
  count: number;
  list: ReactNode;
  /** The add-a-link field, while open. */
  adder?: ReactNode;
  onOpenAll: () => void;
  onAdd: () => void;
}) {
  const actions: RailAction[] = [
    ...(count > 0
      ? [
          {
            label: 'Open all',
            title: 'Open all in your browser',
            onClick: onOpenAll,
          },
        ]
      : []),
    { label: 'Add link', icon: 'plus', onClick: onAdd },
  ];
  return (
    <RailSection
      testId="issue-links"
      title="Links"
      count={count}
      actions={actions}
    >
      {list}
      {adder && <div className={styles.adder}>{adder}</div>}
      {count === 0 && !adder && (
        <RailHint testId="issue-links-hint">
          <Text variant="meta">
            Keep the docs, designs and threads for this issue here.
          </Text>
        </RailHint>
      )}
    </RailSection>
  );
}

/** One link: its brand's tile, title and host; the URL as its tooltip. */
export function LinkRowPresenter({
  link,
  focused,
}: {
  link: LinkView;
  focused?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'link-row', 'data-link-id': link.id }}
      lead={<LinkTile brand={link.brand} letter={link.letter} />}
      label={link.title}
      meta={link.host}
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
  /** Why it's related, each with its icon (Related by code), before `relation`. */
  reasons?: RailReason[];
  /** A link not in Jira yet, or refused (and why). */
  sync?: SyncMarkView;
  /** Its own button at the end (a mention's Link). */
  action?: RailItemAction;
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
            Related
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
      title="Related"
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
  reasonStyle,
}: {
  item: RelatedView;
  focused?: boolean;
  /** How its reasons show (Settings › Appearance). */
  reasonStyle?: ReasonStyle;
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
      reasonStyle={reasonStyle}
      meta={item.relation || undefined}
      action={item.action}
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
 * Mentioned in: the issues whose text names this one, each followed by the
 * places in it (a virtual list of `RelatedRowPresenter`s and
 * `MentionRowPresenter`s); one with no link to it says Not linked and
 * offers Link. Drawn only with mentions.
 */
export function IssueMentionsPresenter({
  count,
  unlinked,
  list,
}: {
  /** Issues naming it. */
  count: number;
  /** Of which not linked to it. */
  unlinked: number;
  list: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <RailSection testId="issue-mentions" title="Mentioned in" count={count}>
      {list}
      {unlinked > 0 && (
        <RailHint testId="issue-mentions-hint">
          <Text variant="meta">
            {unlinked === 1
              ? 'One names it without a link. Link adds Relates to.'
              : `${unlinked} name it without a link. Link adds Relates to.`}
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
}: {
  place: MentionPlaceView;
  focused?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'mention-row', 'data-place': place.id }}
      lead={<Icon name={place.icon} size="sm" />}
      label={place.text}
      runs={place.runs}
      meta={place.where}
      interactive
      focused={focused}
    />
  );
}
