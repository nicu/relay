import type { ConceptHistory, ConceptPage } from '../../shared/knowledge/api';
import {
  useKnowledgeDiscussed,
  useKnowledgeHistory,
} from '../data/useKnowledge';
import {
  openCited,
  openEvidence,
  openKnowledgeSource,
  showEvidence,
  useShownEvidence,
} from '../hooks/productPage';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { CitedRowPresenter } from '../presenters/CitedRowPresenter';
import { CodeEvidenceRowPresenter } from '../presenters/CodeEvidenceRowPresenter';
import { HistoryChangeRowPresenter } from '../presenters/HistoryChangeRowPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { StatementRowPresenter } from '../presenters/StatementRowPresenter';
import { Loader } from '../primitives';
import {
  CHANGE_MARKS,
  canOpenSource,
  changeDiff,
  citedView,
  codeRows,
  codeRowView,
  historyRows,
  nowRows,
  sourceIcon,
  statementRowView,
} from '../view-models/knowledge';
import { KnowledgeListContainer } from './KnowledgeListContainer';

/** A concept's Now: Shipped · Pending · Planned statements, then its code. */
export function ConceptNowContainer({ page }: { page: ConceptPage }) {
  const shown = useShownEvidence();
  return (
    <KnowledgeListContainer
      rows={nowRows(page)}
      label="Now"
      selected={shown?.id ?? null}
      onClear={() => showEvidence(null)}
      onSelect={(row) => openEvidence(row.key)}
      onActivate={(row) => openEvidence(row.key)}
      getLabel={(row) =>
        row.kind === 'statement' ? row.statement.sentence : ''
      }
      empty={
        <MessagePresenter
          testId="concept-now-empty"
          title="Nothing stated yet"
          detail="No spec, decision or code says how this works now."
        />
      }
      renderRow={(row, state) =>
        row.kind === 'statement' ? (
          <StatementRowPresenter
            statement={statementRowView(row.statement)}
            selected={state.selected}
            focused={state.focused}
            onOpenSource={() => openKnowledgeSource(row.statement.source)}
          />
        ) : (
          row.kind === 'code' && (
            <CodeEvidenceRowPresenter
              code={codeRowView(row.code)}
              selected={state.selected}
              focused={state.focused}
              onOpenSource={() => openKnowledgeSource(row.code.source)}
            />
          )
        )
      }
    />
  );
}

/**
 * A History list (a concept's, one release's across concepts): by release,
 * each change with its + ~ − mark, ~~before~~ → after, planned and moved.
 */
export function HistoryListContainer({ history }: { history: ConceptHistory }) {
  const shown = useShownEvidence();
  return (
    <KnowledgeListContainer
      rows={historyRows(history)}
      label="History"
      selected={shown?.id ?? null}
      onClear={() => showEvidence(null)}
      onSelect={(row) => {
        if (row.kind === 'change' && row.change.statementId) {
          openEvidence(row.change.statementId);
        }
      }}
      onActivate={(row) => {
        if (row.kind === 'change') openKnowledgeSource(row.change.source);
      }}
      getLabel={(row) => (row.kind === 'change' ? row.change.text : '')}
      empty={
        <MessagePresenter
          testId="history-empty"
          title="No changes yet"
          detail="What started, changed or ended shows here by release."
        />
      }
      renderRow={(row, state) =>
        row.kind === 'change' && (
          <HistoryChangeRowPresenter
            mark={CHANGE_MARKS[row.change.kind]}
            text={row.change.text}
            diff={changeDiff(row.change)}
            sourceIcon={sourceIcon(row.change.source)}
            sourceLabel={row.change.source.label}
            selected={
              state.selected ||
              (!!row.change.statementId && row.change.statementId === shown?.id)
            }
            focused={state.focused}
            onOpenSource={
              canOpenSource(row.change.source)
                ? () => openKnowledgeSource(row.change.source)
                : undefined
            }
          />
        )
      }
    />
  );
}

/** A concept's History tab. */
export function ConceptHistoryContainer({ id }: { id: string }) {
  const history = useKnowledgeHistory(id);
  const phase = useLoaderVisible(history.status === 'loading');
  if (!history.data) {
    return (
      phase === 'loader' && <Loader size="panel" label="Loading history" />
    );
  }
  return <HistoryListContainer history={history.data} />;
}

/** A concept's Discussed tab: comments and talk that aren't specs. */
export function ConceptDiscussedContainer({ id }: { id: string }) {
  const discussed = useKnowledgeDiscussed(id);
  const shown = useShownEvidence();
  const phase = useLoaderVisible(discussed.status === 'loading');
  if (!discussed.data) {
    return (
      phase === 'loader' && <Loader size="panel" label="Loading discussion" />
    );
  }
  const rows = discussed.data.map((cited) => ({
    kind: 'cited' as const,
    key: cited.id,
    cited,
  }));
  return (
    <KnowledgeListContainer
      rows={rows}
      label="Discussed"
      selected={shown?.id ?? null}
      onClear={() => showEvidence(null)}
      onSelect={(row) => openCited(row.cited)}
      onActivate={(row) => openKnowledgeSource(row.cited.source)}
      getLabel={(row) => row.cited.quote}
      empty={
        <MessagePresenter
          testId="discussed-empty"
          title="Nothing discussed"
          detail="Comments about it that aren’t specs show here."
        />
      }
      renderRow={(row, state) => (
        <CitedRowPresenter
          cited={citedView(row.cited)}
          row={{ selected: state.selected, focused: state.focused }}
          onOpen={() => openCited(row.cited)}
          onOpenSource={() => openKnowledgeSource(row.cited.source)}
        />
      )}
    />
  );
}

/** A concept's Code tab: its code evidence, by file. */
export function ConceptCodeContainer({ page }: { page: ConceptPage }) {
  const shown = useShownEvidence();
  return (
    <KnowledgeListContainer
      rows={codeRows(page.code)}
      label="Code"
      selected={shown?.id ?? null}
      onClear={() => showEvidence(null)}
      onSelect={(row) => openEvidence(row.key)}
      onActivate={(row) => {
        if (row.kind === 'code') openKnowledgeSource(row.code.source);
      }}
      getLabel={(row) => (row.kind === 'code' ? row.code.text : '')}
      empty={
        <MessagePresenter
          testId="code-empty"
          title="No code found"
          detail="Link the repository that holds it, or add a code path in the Glossary."
        />
      }
      renderRow={(row, state) =>
        row.kind === 'code' && (
          <CodeEvidenceRowPresenter
            code={codeRowView(row.code)}
            selected={state.selected}
            focused={state.focused}
            onOpenSource={() => openKnowledgeSource(row.code.source)}
          />
        )
      }
    />
  );
}
