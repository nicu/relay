import { useKnowledgeRelease } from '../data/useKnowledge';
import { useListHints } from '../hooks/useListHints';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { ConceptPageLayout } from '../layouts/ProductPageLayout';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader, Text } from '../primitives';
import { HistoryListContainer } from './ConceptTabsContainer';
import { KeyHintsContainer } from './KeyHintsContainer';

/**
 * One release across concepts (`knowledge.openRelease`): what started,
 * changed or ended in it, as a concept's History lists it.
 */
export function ProductReleaseContainer({
  project,
  name,
}: {
  project: string;
  name: string;
}) {
  const release = useKnowledgeRelease(project, name);
  const { hint, hints } = useListHints();
  const phase = useLoaderVisible(release.status === 'loading');
  let body;
  if (release.data) {
    body = <HistoryListContainer history={release.data} />;
  } else if (release.status === 'error') {
    body = (
      <MessagePresenter
        title="Couldn’t read this release"
        detail={release.error}
        tone="error"
      />
    );
  } else {
    body = phase === 'loader' && <Loader size="page" label="Loading release" />;
  }
  return (
    <ConceptPageLayout
      head={
        <Text testId="release-title" variant="viewTitle" as="h2">
          {`${project} ${name}`}
        </Text>
      }
      body={
        <>
          {body}
          <KeyHintsContainer
            hints={hints(hint('knowledge.openSource', 'Source'), {
              issues: false,
            })}
          />
        </>
      }
    />
  );
}
