import type { KeyboardEvent } from 'react';
import { KNOWLEDGE_KEYS, viewCommandForKeyPress } from '../../shared/keymap';
import type { ProductSection, ProductView } from '../../shared/pages';
import { readShownEvidence, showEvidence } from '../hooks/productPage';
import { canRunCommand, runCommand } from '../hooks/useCommands';
import { useKnowledgeStatus } from '../hooks/useKnowledgeStatus';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { ProductPageLayout } from '../layouts/ProductPageLayout';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { ProductHeaderPresenter } from '../presenters/ProductHeaderPresenter';
import {
  FIRST_RUN,
  knowledgeStatusLine,
  neverIndexed,
} from '../view-models/knowledge';
import { ProductAskContainer } from './ProductAskContainer';
import { ProductConceptsContainer } from './ProductConceptsContainer';
import { ProductConflictsContainer } from './ProductConflictsContainer';
import { ProductGlossaryContainer } from './ProductGlossaryContainer';

const SECTIONS = [
  { value: 'ask', label: 'Ask', icon: 'search' },
  { value: 'concepts', label: 'Concepts', icon: 'book' },
  { value: 'glossary', label: 'Glossary', icon: 'list' },
  { value: 'conflicts', label: 'Conflicts', icon: 'warning' },
] as const;

const SECTION_COMMANDS = {
  ask: 'knowledge.ask',
  concepts: 'knowledge.openConcepts',
  glossary: 'knowledge.openGlossary',
  conflicts: 'knowledge.reviewConflicts',
} as const;

/**
 * The Product page (docs/plans/product-knowledge.md §8): Ask · Concepts ·
 * Glossary · Conflicts under one header with the indexing status and
 * Sync. Its view keys (⌥↵, ⌥O, ⌥Y, ⌥N, ⌥A, ⌥B) run here for the section
 * shown; Esc closes the evidence in the side panel. Local data shows
 * offline; before anything is indexed it says what to do.
 */
export function ProductPageContainer({ view }: { view: ProductView }) {
  const status = useKnowledgeStatus();
  const { timeFormat } = useStore('app.preferences');
  const { platform, keymap, shortcutFor } = usePlatform();

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape' && readShownEvidence()) {
      event.preventDefault();
      showEvidence(null);
      return;
    }
    const id = viewCommandForKeyPress(event, platform, KNOWLEDGE_KEYS, keymap);
    // Only what the section shown runs: else ⌥ types its character.
    if (!id || !canRunCommand(id)) return;
    event.preventDefault();
    void runCommand(id, undefined);
  };

  const sections = {
    ask: () => <ProductAskContainer />,
    concepts: () => (
      <ProductConceptsContainer
        conceptId={view.conceptId}
        release={view.release}
      />
    ),
    glossary: () => <ProductGlossaryContainer />,
    conflicts: () => <ProductConflictsContainer />,
  };

  return (
    <ProductPageLayout
      onKeyDown={onKeyDown}
      header={
        <ProductHeaderPresenter
          section={view.section}
          sections={SECTIONS}
          status={knowledgeStatusLine(status, timeFormat)}
          syncLabel="Sync"
          syncShortcut={shortcutFor('knowledge.sync')}
          onSection={(section: ProductSection) =>
            void runCommand(SECTION_COMMANDS[section], undefined)
          }
          onSync={() => void runCommand('knowledge.sync', undefined)}
        />
      }
      body={
        neverIndexed(status) ? (
          <MessagePresenter
            testId="product-first-run"
            title={FIRST_RUN.title}
            detail={FIRST_RUN.detail}
            action={{
              label: 'Sync',
              shortcut: shortcutFor('knowledge.sync'),
              onClick: () => void runCommand('knowledge.sync', undefined),
              testId: 'product-first-run-sync',
            }}
          />
        ) : (
          sections[view.section]()
        )
      }
    />
  );
}
