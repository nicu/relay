import { useMemo } from 'react';
import { counted } from '../../shared/format';
import { useKnowledgeIssueCode } from '../data/useKnowledge';
import { runCommand } from '../hooks/useCommands';
import {
  DiagramRowPresenter,
  IssueDiagramPresenter,
} from '../presenters/IssueRailPresenter';
import { RailListContainer } from './RailListContainer';

interface DiagramRow {
  key: string;
  label: string;
  meta: string;
}

/**
 * An epic's Diagram in the rail (docs/plans/code-diagrams.md): its code
 * drawn, the files its issues' commits changed and what they import;
 * nothing while no commit changed a file still there.
 */
export function EpicDiagramContainer({ issueKey }: { issueKey: string }) {
  const code = useKnowledgeIssueCode(issueKey);
  const files = code.data?.files.filter((file) => file.current).length ?? 0;
  const rows = useMemo<DiagramRow[]>(
    () =>
      files > 0
        ? [{ key: 'code', label: 'Code diagram', meta: counted(files, 'file') }]
        : [],
    [files],
  );
  if (!rows.length) return null;
  return (
    <IssueDiagramPresenter
      list={
        <RailListContainer<DiagramRow>
          items={rows}
          getKey={(row) => row.key}
          getLabel={(row) => row.label}
          label="Diagram"
          renderItem={(row, state) => (
            <DiagramRowPresenter
              label={row.label}
              meta={row.meta}
              focused={state.focused}
            />
          )}
          onOpen={() =>
            void runCommand('diagram.open', {
              spec: { kind: 'epic', root: issueKey },
            })
          }
        />
      }
    />
  );
}
