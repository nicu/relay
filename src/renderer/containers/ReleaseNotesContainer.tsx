import { useState } from 'react';
import { useReleaseReadiness } from '../data/useReleaseReadiness';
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
 * The shown release's notes draft in a project's rail: grouped by epic,
 * ↵ or a click edits a line in place (`release.editNote`, an undo step),
 * Copy runs `release.copyNotes`.
 */
export function ReleaseNotesContainer({
  projectKey,
  release,
}: {
  projectKey: string;
  release: string;
}) {
  const read = useReleaseReadiness(projectKey, release);
  const page = read.data;
  const [editing, setEditing] = useState<{ key: string; text: string } | null>(
    null,
  );
  if (!page) return null;
  const rows = releaseNoteRows(page.notes, page.readiness);
  const lines = rows.filter((row) => row.kind === 'line').length;
  const save = () => {
    if (!editing) return;
    const line = rows.find(
      (row) => row.kind === 'line' && row.key === editing.key,
    );
    setEditing(null);
    if (line?.kind === 'line' && line.text === editing.text) return;
    void runCommand('release.editNote', {
      project: projectKey,
      release,
      key: editing.key,
      text: editing.text,
    });
  };
  return (
    <ReleaseNotesPresenter
      release={release}
      count={lines}
      onCopy={() =>
        void runCommand('release.copyNotes', { project: projectKey, release })
      }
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
