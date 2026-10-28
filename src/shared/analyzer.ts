// Develop › Analyzer: a pasted text read as the analyzer reads mail and
// Jira text (docs/plans/text-analysis.md), for checking and tuning it.
// Development builds only; nothing is stored.

import type { Analysis, TextKind } from './analysis';

/** What the page sends: the text, as which kind, its subject and date. */
export interface AnalyzerInput {
  kind: TextKind;
  subject: string;
  text: string;
  /** Epoch ms: dates and deadlines resolve against it. */
  sentAt: number;
}

/** The reading, the cleaned text its offsets point into, what it matched against. */
export interface AnalyzerPreview {
  analysis: Analysis;
  /** What the analyzer read once quotes, signatures and footers went. */
  cleaned: string;
  /** How much of Jira the vocabulary holds (tier 2 and 3 references). */
  vocabulary: {
    projects: number;
    epics: number;
    components: number;
    labels: number;
    versions: number;
    documents: number;
  };
}
