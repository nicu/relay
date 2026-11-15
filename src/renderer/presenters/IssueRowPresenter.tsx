import type { CSSProperties } from 'react';
import type { Face } from '../../shared/data/models';
import type { EpicTone, StatusKind } from '../../shared/workflow';
import {
  type IssueLinkActions,
  Avatar,
  Disclosure,
  Label,
  ListRow,
  PullRequestLink,
  Pressable,
  StatePill,
  StatusIcon,
  SyncMark,
  Text,
  ToneIcon,
  type SyncMarkView,
} from '../primitives';
import type { IssueRowTag, IssueTypeView } from '../view-models/issueRow';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './IssueRowPresenter.module.css';

export interface IssueSummaryProps {
  issueKey: string;
  title: string;
  status: StatusKind;
  /** Jira's name for its status, the status icon's tooltip. */
  statusName?: string;
  /** A subtask's parent key, shown as `› KEY`. */
  parentKey?: string;
  epic?: { name: string; tone: EpicTone };
  /** Time since the last update; hidden when absent. */
  age?: string;
  /** Longest key in the list, in characters, so titles line up. */
  keyChars?: number;
  selected: boolean;
  focused: boolean;
  /** Makes the key a link (click opens, menu on right-click). */
  keyLink?: IssueLinkActions & { href: string };
  /** The issue's type, drawn as an icon before the key. */
  type?: IssueTypeView;
  /** Its pull request (`#1493`), when known. */
  pullRequest?: string;
  /** Story points, as written. */
  points?: string;
  assignee?: Face;
  /** A status or assignee change not in Jira yet: marked where that shows. */
  statusMark?: SyncMarkView;
  assigneeMark?: SyncMarkView;
  /** It's blocked: a `Blocked` pill, this its tooltip (`Blocked by ONE-12`). */
  blocked?: string;
  /** It blocks others: a red `Blocks ONE-20` pill, its tooltip all of them. */
  blocking?: { label: string; title: string };
  /** One word for what happened to it (a standup's `Worked on`), a pill before its age. */
  tag?: IssueRowTag;
  /** How many suggestions Triage has for it: `✦ 2` before its age. */
  suggested?: number;
  /**
   * Its tag's reasons are shown under it (`tag.reasons`): the pill shows
   * and hides them (`onToggleReasons`), its chevron says which.
   */
  reasonsShown?: boolean;
  onToggleReasons?: () => void;
}

/**
 * One issue as a list row: status, key, title, parent, Blocked, then the
 * epic, PR, points, assignee and age it has.
 */
export function IssueRowPresenter({
  issueKey,
  title,
  status,
  statusName,
  parentKey,
  epic,
  age,
  keyChars = 0,
  selected,
  focused,
  keyLink,
  type,
  pullRequest,
  points,
  assignee,
  statusMark,
  assigneeMark,
  blocked,
  blocking,
  tag,
  suggested,
  reasonsShown,
  onToggleReasons,
}: IssueSummaryProps) {
  return (
    <ListRow
      testId={{ id: 'issue-row', 'data-issue-key': issueKey }}
      selected={selected}
      focused={focused}
    >
      <StatusIcon testId="issue-row-status" kind={status} label={statusName} />
      <span
        className={type ? styles.typedKey : styles.key}
        style={{ '--key-chars': keyChars } as CSSProperties}
      >
        <IssueKeyPresenter
          testId="issue-row-key"
          issueKey={issueKey}
          keyLink={keyLink}
          type={type}
        />
      </span>
      {statusMark && (
        <SyncMark testId="issue-row-status-mark" {...statusMark} />
      )}
      <span className={styles.title}>
        <Text testId="issue-row-title" variant="rowTitle" truncate>
          {title}
        </Text>
        {parentKey && (
          <Text testId="issue-row-parent" variant="count">
            › {parentKey}
          </Text>
        )}
      </span>
      {blocked && (
        <span className={styles.blocked} title={blocked}>
          <StatePill testId="issue-row-blocked" tone="bad" icon="ban">
            Blocked
          </StatePill>
        </span>
      )}
      {blocking && (
        <span className={styles.blocked} title={blocking.title}>
          <StatePill testId="issue-row-blocking" tone="bad" icon="warning">
            {blocking.label}
          </StatePill>
        </span>
      )}
      <span className={styles.fill} />
      {epic && (
        <span className={styles.epic}>
          <Label testId="issue-row-epic" tone={epic.tone}>
            {epic.name}
          </Label>
        </span>
      )}
      {pullRequest && (
        <PullRequestLink
          testId="issue-row-pull-request"
          label={pullRequest}
          focusable={false}
        />
      )}
      {points && <Label testId="issue-row-points">{points}</Label>}
      {assigneeMark && (
        <SyncMark testId="issue-row-assignee-mark" {...assigneeMark} />
      )}
      {assignee && (
        <Avatar
          testId="issue-row-assignee"
          name={assignee.name}
          src={assignee.avatarUrl}
          size="sm"
        />
      )}
      {tag &&
        (onToggleReasons ? (
          <Pressable
            testId="issue-row-reasons"
            className={styles.tag}
            title={tag.title}
            expanded={!!reasonsShown}
            isolate
            onClick={onToggleReasons}
          >
            <StatePill testId="issue-row-tag" tone={tag.tone}>
              {tag.label}
            </StatePill>
            <Disclosure expanded={!!reasonsShown} />
          </Pressable>
        ) : (
          <span className={styles.tag} title={tag.title}>
            <StatePill testId="issue-row-tag" tone={tag.tone}>
              {tag.label}
            </StatePill>
          </span>
        ))}
      {!!suggested && (
        <span
          className={styles.suggested}
          title={`${suggested} ${suggested === 1 ? 'suggestion' : 'suggestions'}`}
        >
          <ToneIcon name="sparkle" tone="sel" size="sm" />
          <Text testId="issue-row-suggested" variant="count">
            {suggested}
          </Text>
        </span>
      )}
      {age && (
        <span className={styles.age}>
          <Text testId="issue-row-age" variant="age">
            {age}
          </Text>
        </span>
      )}
    </ListRow>
  );
}
