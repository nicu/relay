import { useMemo } from 'react';
import { useAnalyzerPreview } from '../data/useAnalyzer';
import { useAnalyzerInput } from '../hooks/useAnalyzerInput';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { AnalyzerInputPresenter } from '../presenters/AnalyzerInputPresenter';
import { IssuesViewHeaderPresenter } from '../presenters/IssuesViewHeaderPresenter';
import { ANALYZER_KINDS } from '../view/analyzerShape';
import { analysisRuns } from '../view/mailShape';

/**
 * Develop › Analyzer (page `analyzer`, development builds only): paste a
 * mail or a Jira text and see how the analyzer reads it, as it's typed.
 * The reading's details are in the side panel (`AnalyzerPanelContainer`).
 * Nothing is stored and Gmail isn't asked.
 */
export function AnalyzerPageContainer() {
  const [input, setInput] = useAnalyzerInput();
  const preview = useAnalyzerPreview(input);
  const read = useMemo(
    () =>
      preview.data
        ? analysisRuns(preview.data.cleaned, preview.data.analysis)
        : null,
    [preview.data],
  );
  return (
    <IssuesViewLayout
      header={
        <IssuesViewHeaderPresenter
          title="Analyzer"
          {...(preview.status === 'error' && preview.error
            ? { status: preview.error }
            : {})}
        />
      }
      body={
        <AnalyzerInputPresenter
          kinds={ANALYZER_KINDS}
          kind={input.kind}
          subject={input.subject}
          text={input.text}
          read={read}
          onKindChange={(kind) => setInput({ kind })}
          onSubjectChange={(subject) => setInput({ subject })}
          onTextChange={(text) => setInput({ text })}
        />
      }
    />
  );
}
