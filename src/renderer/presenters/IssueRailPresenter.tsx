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
  type LinkBrand,
  type PropDot,
  type RailAction,
  type SyncMarkView,
} from '../primitives';
import type { IssueTypeView } from '../view/issueShape';
import styles from './IssueRailPresenter.module.css';

export interface FieldView {
  label: string;
  value: string;
  dot?: PropDot;
  /** A person: their avatar before the name. */
  person?: { name: string; avatarUrl?: string };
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

/** A field's value: its avatar or dot, the text, and its sync mark. */
function FieldValue({ field }: { field: FieldView }) {
  return (
    <>
      {field.person ? (
        <Avatar
          name={field.person.name}
          src={field.person.avatarUrl}
          size="xs"
        />
      ) : (
        field.dot && <PropDotMark dot={field.dot} />
      )}
      {field.value}
      {field.mark && <SyncMark {...field.mark} size="xs" />}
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
    <RailSection title="Details">
      {fields.map((field) => (
        <RailField
          key={field.label}
          label={field.label}
          title={
            field.onChange && !field.editing
              ? `Change ${field.label.toLowerCase()}`
              : undefined
          }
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
    <RailSection title="Releases" count={count}>
      {list}
    </RailSection>
  );
}

/** One release: `◆ ONE 4.12   3/4`, the diamond filled once all are done. */
export function ReleaseRowPresenter({ release }: { release: ReleaseView }) {
  return (
    <RailItem
      lead={<ReleaseMark done={release.done} />}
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
    <RailSection title="Development" actions={actions}>
      {state === 'loader' && (
        <RailHint>
          <Loader size="inline" label="Loading…" />
        </RailHint>
      )}
      {state === 'none' && <RailHint>{hint}</RailHint>}
      {state === 'ready' && list}
      {state === 'ready' && <RailHint>{hint}</RailHint>}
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
      lead={
        row.kind === 'checks' ? (
          <StatusIcon kind={row.ok ? 'ready' : 'failedQA'} />
        ) : (
          <Icon
            name={row.kind === 'commits' ? 'commit' : row.kind}
            size="header"
          />
        )
      }
      label={row.label}
      mono={row.mono}
      meta={row.meta}
      metaMono={row.kind === 'commits'}
      pill={
        row.pill && <StatePill tone={row.pill.tone}>{row.pill.label}</StatePill>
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
    <RailSection title="Links" count={count} actions={actions}>
      {list}
      {adder && <div className={styles.adder}>{adder}</div>}
      {count === 0 && !adder && (
        <RailHint>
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
      lead={<LinkTile brand={link.brand} letter={link.letter} />}
      label={link.title}
      meta={link.host}
      title={link.url}
      interactive
      focused={focused}
    />
  );
}

export interface ConversationView {
  id: string;
  subject: string;
  /** `Ana Lee · 2d`. */
  meta: string;
  /** It still asks you something. */
  asksYou: boolean;
}

/**
 * Conversations: the mail threads linked to the issue, newest first, as a
 * (virtual) list of `ConversationRailRowPresenter`s; shown only with some.
 */
export function IssueConversationsPresenter({
  count,
  list,
}: {
  count: number;
  list: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <RailSection title="Conversations" count={count}>
      {list}
    </RailSection>
  );
}

/** One thread: `✉ Rollout date for PAY-404  [Action]  Ana Lee · 2d`. */
export function ConversationRailRowPresenter({
  thread,
  focused,
}: {
  thread: ConversationView;
  focused?: boolean;
}) {
  return (
    <RailItem
      lead={<Icon name="mail" size="sm" />}
      label={thread.subject}
      pill={thread.asksYou && <StatePill tone="sel">Action</StatePill>}
      meta={thread.meta}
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
  /** A link not in Jira yet, or refused (and why). */
  sync?: SyncMarkView;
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
      <section className={styles.related}>
        <span className={styles.relatedHeading}>
          <Text variant="heading">Related</Text>
          <Text variant="count">{count}</Text>
          {onAdd && (
            <span className={styles.relatedAdd}>
              <GhostButton
                icon="plus"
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
      title="Related"
      count={count}
      actions={
        onAdd ? [{ label: 'Link to issue', icon: 'plus', onClick: onAdd }] : []
      }
    >
      {list}
      {count === 0 && (
        <RailHint>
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
  return <RailGroup title={title} count={count} />;
}

/** One related issue: status, type and key, summary, how it relates. */
export function RelatedRowPresenter({
  item,
  focused,
}: {
  item: RelatedView;
  focused?: boolean;
}) {
  return (
    <RailItem
      lead={item.status && <StatusIcon kind={item.status} />}
      prefix={item.key}
      prefixLead={
        item.type && (
          <IssueTypeIcon kind={item.type.kind} label={item.type.name} />
        )
      }
      label={item.summary}
      pill={
        item.sync && (
          <SyncMark state={item.sync.state} title={item.sync.title} size="xs" />
        )
      }
      meta={item.relation || undefined}
      interactive
      focused={focused}
    />
  );
}
