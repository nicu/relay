import { useMemo, useState } from 'react';
import type { CorrectionBody } from '../../shared/knowledge/types';
import { useKnowledgeConcepts } from '../data/useKnowledge';
import { useMutation } from '../data/useMutation';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useListHints } from '../hooks/useListHints';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { usePlatform } from '../hooks/usePlatform';
import { FilteredListLayout } from '../layouts/ProductPageLayout';
import { GlossaryRowPresenter } from '../presenters/GlossaryRowPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader, SearchField, Text } from '../primitives';
import {
  CONCEPT_STATE_TAGS,
  conceptNames,
  conceptTotal,
  glossaryRows,
  matchesConcept,
  nextToReview,
  toReview,
} from '../view-models/knowledge';
import { glossaryMenu } from '../view-models/knowledgeMenus';
import { KeyHintsContainer } from './KeyHintsContainer';
import { KnowledgeListContainer } from './KnowledgeListContainer';

/**
 * The Glossary (docs/plans/product-knowledge.md §4.3, §8): every concept
 * with its state, aliases, parents and paths, what's to review first.
 * ⌥Y accepts and ⌥N rejects the focused concept, going on to the next to
 * review; its menu renames it, its aliases and parents, merges it. Each
 * is one correction, undone with ⌘Z.
 */
export function ProductGlossaryContainer() {
  const concepts = useKnowledgeConcepts(true);
  const correct = useMutation('knowledgeCorrect');
  const openMenu = useContextMenu();
  const { acceleratorFor } = usePlatform();
  const { hint, hints } = useListHints();
  const [filter, setFilter] = useState('');
  const [picked, setSelected] = useState<string | null>(null);
  const phase = useLoaderVisible(concepts.status === 'loading', 'glossary');

  const all = concepts.data ?? [];
  const rows = useMemo(
    () => glossaryRows(all.filter((one) => matchesConcept(one, filter))),
    [all, filter],
  );
  const names = conceptNames(all);
  // The first to review until one is picked.
  const selected =
    picked ?? rows.find((row) => row.kind === 'concept')?.key ?? null;
  const focused = all.find((one) => one.id === selected);

  const apply = (body: CorrectionBody) => void correct.run({ body });
  const decide = (kind: 'concept.accept' | 'concept.reject') => {
    if (!focused) return;
    setSelected(nextToReview(rows, focused.id));
    apply({ kind, concept: focused.id });
  };
  useCommandHandler(
    'knowledge.accept',
    () => decide('concept.accept'),
    !!focused,
  );
  useCommandHandler(
    'knowledge.reject',
    () => decide('concept.reject'),
    !!focused,
  );

  let list;
  if (!concepts.data) {
    list =
      phase === 'loader' ? (
        <Loader size="page" label="Loading glossary" />
      ) : null;
  } else {
    list = (
      <KnowledgeListContainer
        rows={rows}
        label="Glossary"
        selected={selected}
        onSelect={(row) => setSelected(row.key)}
        onActivate={(row) =>
          void runCommand('knowledge.openConcept', { id: row.key })
        }
        getLabel={(row) => (row.kind === 'concept' ? row.concept.name : '')}
        onRowMenu={(row, at) => {
          if (row.kind !== 'concept') return;
          setSelected(row.key);
          void openMenu(
            glossaryMenu(row.concept, all, {
              correct: apply,
              open: (id) => void runCommand('knowledge.openConcept', { id }),
              acceptKey: acceleratorFor('knowledge.accept'),
              rejectKey: acceleratorFor('knowledge.reject'),
            }),
            at,
          );
        }}
        empty={
          <MessagePresenter
            testId="glossary-empty"
            title={filter ? 'No concept matches' : 'No concepts yet'}
            detail="Concepts come from components, labels, epics, recurring phrases and code."
          />
        }
        renderRow={(row, state) =>
          row.kind === 'concept' && (
            <GlossaryRowPresenter
              id={row.concept.id}
              name={row.concept.name}
              state={CONCEPT_STATE_TAGS[row.concept.state]}
              aliases={row.concept.aliases.join(', ')}
              parents={row.concept.parents
                .map((parent) => names.get(parent) ?? parent)
                .join(', ')}
              paths={(row.concept.paths ?? []).join('  ')}
              count={conceptTotal(row.concept)}
              selected={state.selected}
              focused={state.focused}
            />
          )
        }
      />
    );
  }

  const review = toReview(all);
  return (
    <>
      <FilteredListLayout
        filter={
          <SearchField
            testId="glossary-filter"
            label="Filter the glossary"
            placeholder="Filter concepts and aliases…"
            value={filter}
            onChange={setFilter}
          />
        }
        note={
          review && (
            <Text testId="glossary-to-review" variant="meta">
              {review}
            </Text>
          )
        }
        list={list}
      />
      <KeyHintsContainer
        hints={hints(
          [
            ...hint('knowledge.accept', 'Accept'),
            ...hint('knowledge.reject', 'Reject'),
          ],
          { issues: false },
        )}
      />
    </>
  );
}
