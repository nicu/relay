import {
  useKnowledgeConcept,
  useKnowledgeConcepts,
} from '../data/useKnowledge';
import { useListHints } from '../hooks/useListHints';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { usePersistentState } from '../hooks/usePersistentState';
import { runCommand } from '../hooks/useCommands';
import { ConceptPageLayout } from '../layouts/ProductPageLayout';
import { ConceptHeaderPresenter } from '../presenters/ConceptHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader, PanelTabs } from '../primitives';
import {
  CONCEPT_STATE_TAGS,
  conceptCounts,
  conceptNames,
} from '../view-models/knowledge';
import {
  ConceptCodeContainer,
  ConceptDiscussedContainer,
  ConceptHistoryContainer,
  ConceptNowContainer,
} from './ConceptTabsContainer';
import { ConceptIssuesContainer } from './ConceptIssuesContainer';
import { KeyHintsContainer } from './KeyHintsContainer';

type ConceptTab = 'now' | 'history' | 'discussed' | 'issues' | 'code';

/**
 * A concept's page (docs/plans/product-knowledge.md §8, mocks 02 and 03):
 * its head (name, aliases, parents, code paths, counts, Conflicts n), then
 * Now · History · Discussed · Issues · Code. ↑↓ and ↵ show a row's
 * evidence in the side panel.
 */
export function ConceptPageContainer({ id }: { id: string }) {
  const page = useKnowledgeConcept(id);
  const all = useKnowledgeConcepts();
  const [tab, setTab] = usePersistentState<ConceptTab>(
    'relay.product.conceptTab',
    'now',
  );
  const { hint, hints } = useListHints();
  const phase = useLoaderVisible(page.status === 'loading', `concept:${id}`);
  const data = page.data;

  if (!data) {
    if (page.status === 'error') {
      return (
        <MessagePresenter
          title="Couldn’t read this concept"
          detail={page.error}
          tone="error"
        />
      );
    }
    if (page.status === 'ready') {
      return (
        <MessagePresenter
          testId="concept-missing"
          title="No such concept"
          detail="It may have been merged or renamed. Pick one from the list."
        />
      );
    }
    return phase === 'loader' && <Loader size="page" label="Loading concept" />;
  }

  const { concept } = data;
  const names = conceptNames(all.data ?? []);
  const statements = data.now.reduce(
    (sum, group) => sum + group.statements.length,
    0,
  );
  const tabs = [
    { value: 'now' as const, label: 'Now', count: statements },
    { value: 'history' as const, label: 'History' },
    {
      value: 'discussed' as const,
      label: 'Discussed',
      count: concept.counts.discussed,
    },
    { value: 'issues' as const, label: 'Issues' },
    { value: 'code' as const, label: 'Code', count: data.code.length },
  ];
  const bodies = {
    now: <ConceptNowContainer page={data} />,
    history: <ConceptHistoryContainer id={id} />,
    discussed: <ConceptDiscussedContainer id={id} />,
    issues: <ConceptIssuesContainer page={data} />,
    code: <ConceptCodeContainer page={data} />,
  };

  return (
    <ConceptPageLayout
      head={
        <ConceptHeaderPresenter
          name={concept.name}
          state={
            concept.state === 'accepted'
              ? undefined
              : CONCEPT_STATE_TAGS[concept.state]
          }
          aliases={concept.aliases.join(', ')}
          parents={concept.parents.map((parent) => ({
            id: parent,
            name: names.get(parent) ?? parent,
          }))}
          paths={concept.paths.join('  ')}
          counts={conceptCounts(concept)}
          conflicts={data.conflicts.length}
          onParent={(parent) =>
            void runCommand('knowledge.openConcept', { id: parent })
          }
          onConflicts={() =>
            void runCommand('knowledge.reviewConflicts', undefined)
          }
        />
      }
      tabs={
        <PanelTabs
          testId="concept-tabs"
          label="Concept"
          variant="underline"
          tabs={tabs}
          value={tab}
          onChange={setTab}
        />
      }
      body={
        <>
          {bodies[tab]}
          {tab !== 'issues' && (
            <KeyHintsContainer
              hints={hints(hint('knowledge.openSource', 'Source'), {
                issues: false,
              })}
            />
          )}
        </>
      }
    />
  );
}
