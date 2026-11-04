import {
  conceptPage,
  productPage,
  productView,
  releasePage,
} from '../../shared/pages';
import { requestAsk, showEvidence } from './productPage';
import { runCommand, useCommandHandler } from './useCommands';

interface Navigation {
  activeId: string;
  go: (id: string) => void;
}

/**
 * The Product page's ways in, from anywhere (docs/plans/product-knowledge.md
 * §8): its sections, a concept, a release, a question to ask, and evidence
 * in its side panel. Mounted once per window, with its navigation.
 */
export function useProductCommands(navigation: Navigation) {
  const { go } = navigation;
  useCommandHandler('nav.product', () => go(productPage()));
  useCommandHandler('knowledge.ask', (params) => {
    go(productPage('ask'));
    const question = params?.question?.trim();
    if (question) requestAsk(question);
  });
  useCommandHandler('knowledge.openConcepts', () =>
    go(productPage('concepts')),
  );
  useCommandHandler('knowledge.openGlossary', () =>
    go(productPage('glossary')),
  );
  useCommandHandler('knowledge.reviewConflicts', () =>
    go(productPage('conflicts')),
  );
  useCommandHandler('knowledge.openConcept', ({ id }) => go(conceptPage(id)));
  useCommandHandler('knowledge.openRelease', ({ project, name }) =>
    go(releasePage(project, name)),
  );
  useCommandHandler('knowledge.openEvidence', ({ id }) => {
    // The panel is the Product page's: elsewhere, Ask shows beside it.
    const shown = productView(navigation.activeId);
    if (!shown) go(productPage('ask'));
    showEvidence(id, { conceptId: shown?.conceptId });
    void runCommand('view.showInspector', undefined);
  });
}
