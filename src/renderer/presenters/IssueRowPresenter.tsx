import type { CSSProperties } from 'react';
import type { Face } from '../../shared/data/models';
import type {
  EpicTone,
  PriorityLevel,
  StatusKind,
} from '../../shared/workflow';
import {
  Avatar,
  Chip,
  Dot,
  type IssueLinkActions,
  ListRow,
  PullRequestLink,
  StatePill,
  StatusIcon,
  SyncMark,
  type SyncMarkView,
  Text,
  ToneIcon,
} from '../primitives';
import type { IssueRowTag, IssueTypeView } from '../view-models/issueRow';
import { IssueDateAndPriorityPresenter } from './IssueDateAndPriorityPresenter';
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
  epic?: { key: string; name: string; tone: EpicTone };
  /** Resting on its epic's pill previews the epic (`useIssueLinks`' `onPreview`). */
  epicPreview?: (element: Element | null) => void;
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
  /** Its priority, as the issue's chips draw it (a dot for Jira's own). */
  priority?: { name: string; level?: PriorityLevel };
  /** Its due date (`Due Fri 12`); a red dot once `late`. */
  due?: { label: string; late: boolean };
  /** Someone else changed it since it was last opened: a dot after its title. */
  changed?: boolean;
}

/**
 * One issue as a list row: status, key, title, parent, a dot when it
 * changed since it was opened, Blocked, then the epic, PR, points, due
 * date, priority, assignee and age it has.
 */
export function IssueRowPresenter({
  issueKey,
  title,
  status,
  statusName,
  parentKey,
  epic,
  epicPreview,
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
  priority,
  due,
  changed,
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
        {changed && (
          <span
            className={styles.changed}
            title="Changed since you last opened it"
            data-testid="issue-row-changed"
          >
            <Dot tone="sel" />
          </span>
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
      {(epic || pullRequest || points || due || priority) && (
        <span className={styles.props}>
          {epic && (
            <span className={styles.epic}>
              <Chip
                variant="outlined"
                shape="pill"
                size="sm"
                lead={<Dot tone={epic.tone} size="swatch" />}
                testId="issue-row-epic"
                onPreview={epicPreview}
              >
                {epic.name}
              </Chip>
            </span>
          )}
          {pullRequest && (
            <PullRequestLink
              testId="issue-row-pull-request"
              label={pullRequest}
              focusable={false}
            />
          )}
          {points && (
            <Chip
              variant="outlined"
              shape="pill"
              size="sm"
              testId="issue-row-points"
            >
              {points}
            </Chip>
          )}
          <IssueDateAndPriorityPresenter
            due={due}
            priority={priority}
            testIdPrefix="issue-row"
          />
        </span>
      )}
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
      {tag && (
        <span className={styles.tag} title={tag.title}>
          <StatePill testId="issue-row-tag" tone={tag.tone}>
            {tag.label}
          </StatePill>
        </span>
      )}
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
