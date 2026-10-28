import type { Analysis, Signal } from '../../shared/analysis';
import type { AnalyzerPreview } from '../../shared/analyzer';
import type { TextKind } from '../../shared/analysis';
import { plural } from '../../shared/format';

export const ANALYZER_KINDS: { value: TextKind; label: string }[] = [
  { value: 'mail', label: 'Mail' },
  { value: 'comment', label: 'Comment' },
  { value: 'description', label: 'Description' },
];

/** A signal as the panel lists it: its value, score and the words behind it. */
export interface SignalView {
  label: string;
  value: string;
  /** `unknown` reads quiet, any other value plain. */
  known: boolean;
  score: string;
  evidence: string[];
}

const score = (n: number) => n.toFixed(2);

function signalView(label: string, signal: Signal<string>): SignalView {
  return {
    label,
    value: signal.value,
    known: signal.value !== 'unknown',
    score: score(signal.score),
    evidence: signal.evidence.map(
      (span) => `${span.inSubject ? 'Subject: ' : ''}${span.text}`,
    ),
  };
}

export const signalViews = (analysis: Analysis): SignalView[] => [
  signalView('Action required', analysis.actionRequired),
  signalView('Urgency', analysis.urgency),
  signalView('Tone', analysis.tone),
];

const TIERS: Record<number, string> = { 1: 'exact', 2: 'named', 3: 'similar' };

/** A reference as a line: `PAY-12`, `issue · exact · 1.00`, the words matched. */
export const referenceViews = (analysis: Analysis) =>
  analysis.references.map((ref) => ({
    id: ref.id,
    meta: `${ref.kind} · ${TIERS[ref.tier] ?? ref.tier} · ${score(ref.score)}`,
    evidence: ref.evidence.text,
  }));

/** `2026-11-06 17:00 · "by Friday 5pm"`. */
export const dateView = (date: Analysis['dates'][number]) =>
  `${date.day}${date.time ? ` ${date.time}` : ''} · “${date.evidence.text}”`;

/** What cleaning did and the vocabulary matched against, in a line each. */
export function readingNotes(preview: AnalyzerPreview): string[] {
  const { cleaned, vocabulary } = preview;
  const c = preview.analysis.cleaned;
  return [
    `Read ${plural(c.length, 'character')} of the cleaned text${
      c.quotedDropped ? ', quoted replies dropped' : ''
    }${c.cut ? ', cut at the limit' : ''}`,
    cleaned.trim() ? '' : 'Nothing left once cleaned',
    `Vocabulary: ${plural(vocabulary.projects, 'project')}, ${plural(vocabulary.epics, 'epic')}, ${plural(vocabulary.components, 'component')}, ${plural(vocabulary.labels, 'label')}, ${plural(vocabulary.versions, 'version')}; ${plural(vocabulary.documents, 'issue')} for keyword weights`,
  ].filter(Boolean);
}
