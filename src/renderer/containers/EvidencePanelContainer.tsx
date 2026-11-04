import { useKnowledgeEvidence } from '../data/useKnowledge';
import {
  openEvidence,
  openKnowledgeSource,
  showEvidence,
  useShownEvidence,
  type ShownEvidence,
} from '../hooks/productPage';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { usePlatform } from '../hooks/usePlatform';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import {
  EvidenceBodyPresenter,
  EvidenceHeaderPresenter,
} from '../presenters/EvidencePanelPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import {
  evidenceBodyView,
  evidenceSource,
  evidenceTitle,
} from '../view-models/knowledge';

/**
 * The Product page's side panel: the evidence picked (a statement, a code
 * line, a citation), whole (docs/plans/product-knowledge.md §8, mock 04).
 * ⌥O opens its source, Esc closes it.
 */
export function EvidencePanelContainer() {
  const shown = useShownEvidence();
  if (!shown) return <EmptyPanelPresenter kind="evidence" />;
  return <EvidenceDetailContainer key={shown.id} shown={shown} />;
}

function EvidenceDetailContainer({ shown }: { shown: ShownEvidence }) {
  const evidence = useKnowledgeEvidence(shown.id);
  const { shortcutFor } = usePlatform();
  const phase = useLoaderVisible(evidence.status === 'loading', shown.id);
  const detail = evidence.data;
  const source = (detail && evidenceSource(detail)) ?? shown.source ?? null;
  useCommandHandler(
    'knowledge.openSource',
    () => source && openKnowledgeSource(source),
    !!source,
  );
  const close = () => showEvidence(null);

  let body;
  if (detail) {
    body = (
      <EvidenceBodyPresenter
        {...evidenceBodyView(detail)}
        openShortcut={shortcutFor('knowledge.openSource')}
        // TODO(product-knowledge): no correction takes one piece of
        // evidence off one concept yet (CorrectionBody has none); the
        // action shows, disabled, until it does.
        notAbout={
          shown.conceptId
            ? {
                disabled: 'Coming with the correction that unlinks evidence.',
                onRun: () => undefined,
              }
            : null
        }
        onOpenSource={() => source && openKnowledgeSource(source)}
        onOpenConcept={(id) => void runCommand('knowledge.openConcept', { id })}
        onOpenEvidence={openEvidence}
      />
    );
  } else if (evidence.status === 'ready' || evidence.status === 'error') {
    body = (
      <MessagePresenter
        testId="evidence-gone"
        title={
          evidence.status === 'error'
            ? 'Couldn’t read this evidence'
            : 'Only a passage'
        }
        detail={
          evidence.status === 'error'
            ? evidence.error
            : 'It isn’t a statement or a line of code; its source has the rest.'
        }
        tone={evidence.status === 'error' ? 'error' : 'quiet'}
        action={
          shown.source
            ? {
                label: 'Open source',
                shortcut: shortcutFor('knowledge.openSource'),
                onClick: () =>
                  shown.source && openKnowledgeSource(shown.source),
                testId: 'evidence-gone-open-source',
              }
            : undefined
        }
      />
    );
  } else {
    body = phase === 'loader' && <Loader size="panel" label="Loading…" />;
  }

  return (
    <DetailPanelLayout
      name="evidence"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        close();
      }}
      header={
        <EvidenceHeaderPresenter
          title={detail ? evidenceTitle(detail) : 'Evidence'}
          closeShortcut="Esc"
          onClose={close}
        />
      }
      body={body}
    />
  );
}
