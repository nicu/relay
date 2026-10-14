import type { ReactNode } from 'react';
import type { StatusKind } from '../../shared/workflow';
import {
  Avatar,
  Icon,
  IssueTypeIcon,
  LinkTile,
  PropDotMark,
  RailField,
  RailHint,
  RailItem,
  RailSection,
  ReleaseMark,
  Skeleton,
  StatePill,
  StatusIcon,
  Text,
  type LinkBrand,
  type PropDot,
  type RailAction,
} from '../primitives';
import type { IssueTypeView } from '../view/issueShape';
import styles from './IssueRailPresenter.module.css';

type At = { x: number; y: number } | undefined;

export interface FieldView {
  label: string;
  value: string;
  dot?: PropDot;
  /** A person: their avatar before the name. */
  person?: { name: string; avatarUrl?: string };
}

/** Details: the issue's fields, label and value. */
export function IssueFieldsPresenter({ fields }: { fields: FieldView[] }) {
  return (
    <RailSection title="Details">
      {fields.map((field) => (
        <RailField key={field.label} label={field.label}>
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
  loading,
}: {
  count: number;
  list: ReactNode;
  /** The epic's issues aren't fetched yet: placeholder rows. */
  loading?: boolean;
}) {
  if (loading) {
    return <RailPlaceholderPresenter title="Releases" lines={[0.7, 0.55]} />;
  }
  if (count === 0) return null;
  return (
    <RailSection title="Releases" count={count}>
      {list}
    </RailSection>
  );
}

/**
 * A section whose rows are still coming from Jira: its heading over
 * placeholder lines (`lines`: each one's share of the width).
 */
export function RailPlaceholderPresenter({
  title,
  lines,
}: {
  title: string;
  lines: number[];
}) {
  return (
    <RailSection title={title}>
      <span className={styles.placeholder}>
        {lines.map((width, index) => (
          <Skeleton key={index} width={width} />
        ))}
      </span>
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
  kind: 'branch' | 'pull-request' | 'commits' | 'checks';
  label: string;
  mono?: boolean;
  meta?: string;
  pill?: { tone: 'ok' | 'sel' | 'rev' | 'bad' | 'muted'; label: string };
  /** Checks: passing or not, for the glyph's colour. */
  ok?: boolean;
  onOpen?: () => void;
}

/** Development: branches, pull requests, commits and checks from Jira. */
export function IssueDevelopmentPresenter({
  rows,
  state,
  hint,
  onOpenAll,
}: {
  rows: DevRowView[];
  /** `none`: Jira reports nothing; `loading`: not fetched yet. */
  state: 'ready' | 'loading' | 'none';
  hint: string;
  onOpenAll?: () => void;
}) {
  const actions: RailAction[] = onOpenAll
    ? [{ label: 'Open in browser', icon: 'external', onClick: onOpenAll }]
    : [];
  return (
    <RailSection title="Development" actions={actions}>
      {state === 'loading' && <RailHint>Loading from Jira…</RailHint>}
      {state === 'none' && <RailHint>{hint}</RailHint>}
      {state === 'ready' &&
        rows.map((row) => (
          <RailItem
            key={row.id}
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
              row.pill && (
                <StatePill tone={row.pill.tone}>{row.pill.label}</StatePill>
              )
            }
            onOpen={row.onOpen}
          />
        ))}
      {state === 'ready' && <RailHint>{hint}</RailHint>}
    </RailSection>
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

/** Links: docs, designs and threads about the issue; "Open all" and add. */
export function IssueLinksPresenter({
  links,
  adder,
  onOpen,
  onMenu,
  onOpenAll,
  onAdd,
}: {
  links: LinkView[];
  /** The add-a-link field, while open. */
  adder?: ReactNode;
  onOpen: (id: string) => void;
  onMenu: (id: string, at: At) => void;
  onOpenAll: () => void;
  onAdd: () => void;
}) {
  const actions: RailAction[] = [
    ...(links.length > 0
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
    <RailSection title="Links" count={links.length} actions={actions}>
      {links.map((link) => (
        <RailItem
          key={link.id}
          lead={<LinkTile brand={link.brand} letter={link.letter} />}
          label={link.title}
          meta={link.host}
          title={link.url}
          onOpen={() => onOpen(link.id)}
          onMenu={(at) => onMenu(link.id, at)}
        />
      ))}
      {adder && <div className={styles.adder}>{adder}</div>}
      {links.length === 0 && !adder && (
        <RailHint>
          <Text variant="meta">
            Keep the docs, designs and threads for this issue here.
          </Text>
        </RailHint>
      )}
    </RailSection>
  );
}

export interface RelatedView {
  key: string;
  summary: string;
  status: StatusKind;
  type?: IssueTypeView;
  relation: string;
}

/** Related: subtasks, the parent and linked issues. */
export function IssueRelatedPresenter({
  items,
  onOpen,
  onMenu,
}: {
  items: RelatedView[];
  onOpen: (key: string) => void;
  onMenu: (key: string, at: At) => void;
}) {
  if (items.length === 0) return null;
  return (
    <RailSection title="Related" count={items.length}>
      {items.map((item) => (
        <RailItem
          key={`${item.relation}:${item.key}`}
          lead={<StatusIcon kind={item.status} />}
          prefix={item.key}
          prefixLead={
            item.type && (
              <IssueTypeIcon kind={item.type.kind} label={item.type.name} />
            )
          }
          label={item.summary}
          meta={item.relation}
          onOpen={() => onOpen(item.key)}
          onMenu={(at) => onMenu(item.key, at)}
        />
      ))}
    </RailSection>
  );
}
