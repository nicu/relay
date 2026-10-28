import { useAnalyzerPreview } from '../data/useAnalyzer';
import { useAnalyzerInput } from '../hooks/useAnalyzerInput';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { AnalyzerResultPresenter } from '../presenters/AnalyzerResultPresenter';
import { EditorHeaderPresenter } from '../presenters/EditorHeaderPresenter';
import { Loader } from '../primitives';
import {
  dateView,
  readingNotes,
  referenceViews,
  signalViews,
} from '../view/analyzerShape';

/** Develop › Analyzer's side panel: the reading of the page's text, whole. */
export function AnalyzerPanelContainer() {
  const [input] = useAnalyzerInput();
  const preview = useAnalyzerPreview(input);
  const data = preview.data;
  return (
    <DetailPanelLayout
      name="analyzer"
      header={
        <EditorHeaderPresenter icon="search" title="Reading" saved={false} />
      }
      body={
        data ? (
          <AnalyzerResultPresenter
            signals={signalViews(data.analysis)}
            due={data.analysis.due ? dateView(data.analysis.due) : null}
            dates={data.analysis.dates.map(dateView)}
            keywords={data.analysis.keywords.map((k) => k.text)}
            mainIdeas={data.analysis.mainIdeas.map((span) => span.text)}
            references={referenceViews(data.analysis)}
            notes={readingNotes(data)}
            json={JSON.stringify(data.analysis, null, 2)}
          />
        ) : (
          <Loader size="panel" label="Reading…" />
        )
      }
    />
  );
}
