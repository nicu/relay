import type { ReactNode } from 'react';
import {
  InlineInput,
  RailHint,
  RailItem,
  RailSection,
  StatePill,
  Text,
} from '../primitives';
import type { IssueRowTag } from '../view-models/issueRow';
import { GroupHeaderPresenter } from './GroupHeaderPresenter';

/**
 * Release notes: the shown release's draft, grouped by epic, each line the
 * issue's summary or the words edited here (never sent to Jira); Copy puts
 * it on the clipboard as Markdown.
 */
export function ReleaseNotesPresenter({
  release,
  count,
  list,
  onCopy,
}: {
  release: string;
  count: number;
  list: ReactNode;
  onCopy: () => void;
}) {
  return (
    <RailSection
      testId="release-notes"
      title="Release notes"
      count={count}
      actions={[
        {
          label: 'Copy release notes',
          icon: 'copy',
          title: `Copy the notes for ${release} as Markdown`,
          onClick: onCopy,
        },
      ]}
    >
      {list}
      <RailHint testId="release-notes-hint">
        <Text variant="meta">
          Grouped by epic. Each line is the issue’s summary: ↵ edits it here,
          never in Jira.
        </Text>
      </RailHint>
    </RailSection>
  );
}

/** An epic's heading in the notes. */
export function ReleaseNoteGroupPresenter({
  title,
  count,
}: {
  title: string;
  count: number;
}) {
  return (
    <GroupHeaderPresenter
      variant="rail"
      testId={{ id: 'release-notes-group', 'data-group': title }}
      title={title}
      count={count}
    />
  );
}

/** One line: its words, the key, and what readiness says of it. */
export function ReleaseNoteLinePresenter({
  issueKey,
  text,
  edited,
  flag,
  focused,
}: {
  issueKey: string;
  text: string;
  edited: boolean;
  flag?: IssueRowTag;
  focused?: boolean;
}) {
  return (
    <RailItem
      testId={{
        id: 'release-note-line',
        'data-issue-key': issueKey,
        'data-edited': edited ? 'true' : undefined,
      }}
      label={text}
      meta={issueKey}
      metaMono
      pill={
        flag && (
          <StatePill testId="release-note-flag" tone={flag.tone}>
            {flag.label}
          </StatePill>
        )
      }
      title={flag?.title ?? (edited ? 'Edited here' : 'Its summary in Jira')}
      interactive
      focused={focused}
    />
  );
}

/** A line being edited: ↵ keeps it, Esc leaves it, empty puts the summary back. */
export function ReleaseNoteEditPresenter({
  issueKey,
  value,
  onChange,
  onDone,
  onCancel,
}: {
  issueKey: string;
  value: string;
  onChange: (value: string) => void;
  onDone: () => void;
  onCancel: () => void;
}) {
  return (
    <InlineInput
      testId={{ id: 'release-note-edit', 'data-issue-key': issueKey }}
      label={`${issueKey}'s line`}
      value={value}
      onChange={onChange}
      autoFocus
      onBlur={onDone}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          onDone();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onCancel();
        }
      }}
    />
  );
}
