import { useState } from 'react';
import type {
  ReleaseNotesGroup,
  ReleaseReadiness,
} from '../../shared/release-readiness';
import { runCommand } from '../hooks/useCommands';
import {
  ReleaseNoteEditPresenter,
  ReleaseNoteGroupPresenter,
  ReleaseNoteLinePresenter,
  ReleaseNotesPresenter,
} from '../presenters/ReleaseNotesPresenter';
import {
  releaseNoteRows,
  type ReleaseNoteRowView,
} from '../view-models/releaseReadiness';
import { RailListContainer } from './RailListContainer';

/**
 * A release's notes draft in its page's rail, across projects: grouped by
 * project and epic, ↵ or a click edits a line in place (`releases.setNote`,
 * an undo step, under the project and release `noteOf` names for its
 * issue), Copy runs `onCopy`.
 */
export function ReleaseNotesContainer({
  release,
  notes,
  readiness,
  noteOf,
  onCopy,
}: {
  release: string;
  notes: readonly ReleaseNotesGroup[];
  readiness: ReleaseReadiness;
  /** The project and the release's name there that a line's edit is kept under. */
  noteOf: (key: string) => { project: string; release: string };
  onCopy: () => void;
}) {
  const [editing, setEditing] = useState<{ key: string; text: string } | null>(
    null,
  );
  const rows = releaseNoteRows(notes, readiness);
  const lines = rows.filter((row) => row.kind === 'line').length;
  const save = () => {
    if (!editing) return;
    const line = rows.find(
      (row) => row.kind === 'line' && row.key === editing.key,
    );
    setEditing(null);
    if (line?.kind === 'line' && line.text === editing.text) return;
    void runCommand('releases.setNote', {
      ...noteOf(editing.key),
      key: editing.key,
      text: editing.text,
    });
  };
  return (
    <ReleaseNotesPresenter
      release={release}
      count={lines}
      onCopy={onCopy}
      list={
        <RailListContainer<ReleaseNoteRowView>
          items={rows}
          getKey={(row) => row.id}
          getLabel={(row) => (row.kind === 'group' ? row.title : row.text)}
          label="Release notes"
          isSelectable={(row) => row.kind === 'line'}
          renderItem={(row, state) => {
            if (row.kind === 'group')
              return (
                <ReleaseNoteGroupPresenter
                  title={row.title}
                  count={row.count}
                />
              );
            if (editing?.key === row.key)
              return (
                <ReleaseNoteEditPresenter
                  issueKey={row.key}
                  value={editing.text}
                  onChange={(text) => setEditing({ key: row.key, text })}
                  onDone={save}
                  onCancel={() => setEditing(null)}
                />
              );
            return (
              <ReleaseNoteLinePresenter
                issueKey={row.key}
                text={row.text}
                edited={row.edited}
                flag={row.flag}
                focused={state.focused}
              />
            );
          }}
          onOpen={(row) => {
            if (row.kind === 'line')
              setEditing({ key: row.key, text: row.text });
          }}
        />
      }
    />
  );
}
