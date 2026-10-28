// Develop › Analyzer's read (shared/analyzer.ts): a pasted text through the
// analyzer with the current vocabulary and similar issues, stored nowhere.
// Development builds only; elsewhere it reads nothing.

import { clean } from '../../shared/analysis';
import type { AnalyzerPreview } from '../../shared/analyzer';
import type { AnalysisFeature } from '../features/analysis';
import type { Queries } from './queries';

export function createAnalyzerQueries(deps: {
  analysis: AnalysisFeature;
  /** A development build: only then does the page exist. */
  enabled: boolean;
}): Pick<Queries, 'analyzerPreview'> {
  return {
    analyzerPreview: ({ kind, subject, text, sentAt }) => {
      if (!deps.enabled)
        throw new Error('The Analyzer is for development builds.');
      const { service, context } = deps.analysis;
      const analysis = service.preview(
        { kind, text, subject, sentAt, ...context() },
        { similar: true },
      );
      const words = service.vocabulary();
      const preview: AnalyzerPreview = {
        analysis,
        cleaned: clean(text).text,
        vocabulary: {
          projects: words.projectKeys.length,
          epics: words.epics.length,
          components: words.components.length,
          labels: words.labels.length,
          versions: words.versions.length,
          documents: words.documentCount,
        },
      };
      return { data: preview, syncedAt: null };
    },
  };
}
