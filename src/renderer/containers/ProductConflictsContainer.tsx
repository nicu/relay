import { useMemo, useState } from 'react';
import { useKnowledgeConflicts } from '../data/useKnowledge';
import { useMutation } from '../data/useMutation';
import { openCited, openKnowledgeSource } from '../hooks/productPage';
import { useCommandHandler } from '../hooks/useCommands';
import { useListHints } from '../hooks/useListHints';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { ConflictRowPresenter } from '../presenters/ConflictRowPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import {
  CONFLICT_STATE_TAGS,
  citedView,
  conflictCorrection,
  conflictRows,
} from '../view-models/knowledge';
import { KeyHintsContainer } from './KeyHintsContainer';
import { KnowledgeListContainer } from './KnowledgeListContainer';

const ALL = { all: true };

/**
 * Conflicts (docs/plans/product-knowledge.md §4.5, §8): one list across
 * concepts, both sides quoted, to review first. ⌥Y confirms ("yes, these
 * disagree"), ⌥N dismisses ("not the same thing"), ⌥A / ⌥B say which side
 * is right; each is one correction, undone with ⌘Z.
 */
export function ProductConflictsContainer() {
  const conflicts = useKnowledgeConflicts(ALL);
  const correct = useMutation('knowledgeCorrect');
  const { hint, hints } = useListHints();
  const [picked, setSelected] = useState<string | null>(null);
  const phase = useLoaderVisible(conflicts.status === 'loading', 'conflicts');
  const rows = useMemo(
    () => conflictRows(conflicts.data ?? []),
    [conflicts.data],
  );
  // The first to review until one is picked.
  const selected =
    picked ?? rows.find((row) => row.kind === 'conflict')?.key ?? null;
  const focused = conflicts.data?.find((one) => one.id === selected);

  const decide = (decision: 'confirmed' | 'dismissed', right?: 'a' | 'b') => {
    const body = focused && conflictCorrection(focused, decision, right);
    if (body) void correct.run({ body });
  };
  const can = !!focused && !!conflictCorrection(focused, 'confirmed');
  useCommandHandler('knowledge.accept', () => decide('confirmed'), can);
  useCommandHandler('knowledge.reject', () => decide('dismissed'), can);
  useCommandHandler('knowledge.chooseA', () => decide('confirmed', 'a'), can);
  useCommandHandler('knowledge.chooseB', () => decide('confirmed', 'b'), can);

  let list;
  if (!conflicts.data) {
    list =
      phase === 'loader' ? (
        <Loader size="page" label="Loading conflicts" />
      ) : null;
  } else {
    list = (
      <KnowledgeListContainer
        rows={rows}
        label="Conflicts"
        selected={selected}
        onSelect={(row) => setSelected(row.key)}
        onActivate={(row) => {
          if (row.kind === 'conflict') openCited(row.conflict.a);
        }}
        getLabel={(row) => (row.kind === 'conflict' ? row.conflict.reason : '')}
        empty={
          <MessagePresenter
            testId="conflicts-empty"
            title="No conflicts"
            detail="When current sources disagree (a spec and the code, two specs), they show here to review."
          />
        }
        renderRow={(row, state) =>
          row.kind === 'conflict' && (
            <ConflictRowPresenter
              id={row.conflict.id}
              reason={row.conflict.reason}
              state={CONFLICT_STATE_TAGS[row.conflict.state]}
              a={citedView(row.conflict.a)}
              b={citedView(row.conflict.b)}
              right={row.conflict.right}
              selected={state.selected}
              focused={state.focused}
              onOpen={(side) => openCited(row.conflict[side])}
              onOpenSource={(side) =>
                openKnowledgeSource(row.conflict[side].source)
              }
            />
          )
        }
      />
    );
  }

  return (
    <>
      {list}
      <KeyHintsContainer
        hints={hints(
          [
            ...hint('knowledge.accept', 'Confirm'),
            ...hint('knowledge.reject', 'Dismiss'),
            ...hint('knowledge.chooseA', 'A is right'),
            ...hint('knowledge.chooseB', 'B is right'),
          ],
          { issues: false },
        )}
      />
    </>
  );
}
