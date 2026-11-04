import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useKnowledgeConcepts } from '../data/useKnowledge';
import { runCommand } from '../hooks/useCommands';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { usePersistentState } from '../hooks/usePersistentState';
import { useTokenPx } from '../hooks/useTokenPx';
import {
  FilteredListLayout,
  ProductSplitLayout,
} from '../layouts/ProductPageLayout';
import { ConceptTreeRowPresenter } from '../presenters/ConceptTreeRowPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Kbd, Loader, SearchField } from '../primitives';
import {
  changedLately,
  conceptTotal,
  conceptTree,
  matchesConcept,
} from '../view-models/knowledge';
import { ConceptPageContainer } from './ConceptPageContainer';
import { ProductReleaseContainer } from './ProductReleaseContainer';
import { VirtualTreeContainer } from './VirtualTreeContainer';

/**
 * Concepts (docs/plans/product-knowledge.md §8, mock 02): the concepts as a
 * tree by their parents, on the sidebar's rows, with a filter (`/`), each
 * one's count and a dot when it changed lately; beside it the concept (or
 * release) shown. ↑↓ walk the tree, opening each.
 */
export function ProductConceptsContainer({
  conceptId,
  release,
}: {
  conceptId?: string;
  release?: { project: string; name: string };
}) {
  const concepts = useKnowledgeConcepts();
  const [filter, setFilter] = useState('');
  const filterRef = useRef<HTMLInputElement>(null);
  const [folded, setFolded] = usePersistentState<string[]>(
    'relay.product.folded',
    [],
  );
  const rowHeight = useTokenPx('--row-h');
  const now = useNow();
  const phase = useLoaderVisible(concepts.status === 'loading', 'concepts');

  const shown = useMemo(
    () => (concepts.data ?? []).filter((one) => matchesConcept(one, filter)),
    [concepts.data, filter],
  );
  const roots = useMemo(() => conceptTree(shown), [shown]);
  const expanded = useMemo(() => {
    const all = new Set(shown.map((one) => one.id));
    for (const key of folded) all.delete(key);
    return all;
  }, [shown, folded]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== '/' || event.target === filterRef.current) return;
    event.preventDefault();
    filterRef.current?.focus();
  };

  let list;
  if (!concepts.data) {
    list =
      phase === 'loader' ? (
        <Loader size="panel" label="Loading concepts" />
      ) : null;
  } else {
    list = (
      <VirtualTreeContainer
        roots={roots}
        expanded={expanded}
        onExpandedChange={(next) =>
          setFolded(shown.map((one) => one.id).filter((id) => !next.has(id)))
        }
        rowSize={() => rowHeight}
        getLabel={(concept) => concept.name}
        selection={conceptId ? new Set([conceptId]) : new Set<string>()}
        onSelectionChange={(next) => {
          const [id] = next;
          if (id && id !== conceptId) {
            void runCommand('knowledge.openConcept', { id });
          }
        }}
        onActivate={(keys) =>
          keys[0] && void runCommand('knowledge.openConcept', { id: keys[0] })
        }
        label="Concepts"
        empty={
          <MessagePresenter
            testId="concepts-empty"
            title={filter ? 'No concept matches' : 'No concepts yet'}
            detail={
              filter
                ? 'Try another name, or an alias.'
                : 'Concepts are found in the projects you follow and the repositories you link.'
            }
          />
        }
        renderItem={(concept, state) => (
          <ConceptTreeRowPresenter
            id={concept.id}
            name={concept.name}
            count={conceptTotal(concept)}
            changed={changedLately(concept, now)}
            depth={state.level - 1}
            hasChildren={state.hasChildren}
            expanded={state.expanded}
            selected={state.selected}
            focused={state.focused}
          />
        )}
      />
    );
  }

  let page;
  if (release) {
    page = (
      <ProductReleaseContainer project={release.project} name={release.name} />
    );
  } else if (conceptId) {
    page = <ConceptPageContainer key={conceptId} id={conceptId} />;
  } else {
    page = (
      <MessagePresenter
        testId="concepts-pick"
        title="Pick a concept"
        detail="Its statements now, how it changed, and the issues and code behind them."
      />
    );
  }

  return (
    <ProductSplitLayout
      onKeyDown={onKeyDown}
      list={
        <FilteredListLayout
          filter={
            <SearchField
              testId="concepts-filter"
              ref={filterRef}
              label="Filter concepts"
              placeholder="Filter concepts…"
              value={filter}
              onChange={setFilter}
              trailing={<Kbd>/</Kbd>}
            />
          }
          list={list}
        />
      }
      page={page}
    />
  );
}
