import type { KeyboardEvent } from 'react';
import type { QuestionReading, SourceRef } from '../../shared/knowledge/api';
import { createLocalStore, useLocalStore } from './localStore';
import { runCommand } from './useCommands';

// One window's Product page state, shared by its views and its side panel
// (docs/plans/product-knowledge.md §8), kept while the window is open.

/**
 * Opens where evidence came from, through the app's own commands: an issue
 * (a comment's too) in the app, a commit on its remote's site (checked
 * there). Anything else has nowhere to go.
 */
export function openKnowledgeSource(source: SourceRef) {
  if (source.issueKey) {
    void runCommand('issue.open', { key: source.issueKey });
  } else if (source.repo && source.sha) {
    void runCommand('activity.openCommit', {
      repo: source.repo,
      sha: source.sha,
    });
  }
}

/** The evidence the side panel shows; `n` changes with each request. */
export interface ShownEvidence {
  id: string;
  /** The concept it was opened from, for Not about this concept. */
  conceptId?: string;
  /** Its source, when the opener knows it (a citation's). */
  source?: SourceRef;
  n: number;
}

const evidence = createLocalStore<ShownEvidence | null>(null);

// Citations' sources, by evidence id, as the answers shown named them: a
// passage the panel can't read whole still opens its source.
const citedSources = new Map<string, SourceRef>();

/** Remembers where a cited piece of evidence came from. */
export function rememberSource(id: string, source: SourceRef) {
  citedSources.set(id, source);
}

/** Opens evidence in the side panel (`knowledge.openEvidence`). */
export function openEvidence(id: string) {
  void runCommand('knowledge.openEvidence', { id });
}

/** Opens a citation's evidence, its source remembered for ⌥O. */
export function openCited(cited: { id: string; source: SourceRef }) {
  rememberSource(cited.id, cited.source);
  openEvidence(cited.id);
}

/** Shows evidence in the Product page's side panel (null: none). */
export function showEvidence(
  id: string | null,
  more: { conceptId?: string } = {},
) {
  const last = evidence.get();
  evidence.set(
    id === null
      ? null
      : { id, ...more, source: citedSources.get(id), n: (last?.n ?? 0) + 1 },
  );
}

export const useShownEvidence = () => useLocalStore(evidence);
export const readShownEvidence = () => evidence.get();

/** What Ask asked last: its question, and the reading as edited. */
export interface AskState {
  question: string;
  reading?: QuestionReading;
  /** Changes with each question asked. */
  n: number;
}

const ask = createLocalStore<AskState | null>(null);

/** Asks a question (from the box, ⌘K, `knowledge.ask`, a Try chip). */
export function requestAsk(question: string) {
  ask.set({ question, n: (ask.get()?.n ?? 0) + 1 });
}

/** Reads the asked question another way (Ask's chips): it asks again. */
export function setAskReading(reading: QuestionReading) {
  const current = ask.get();
  if (current) ask.set({ ...current, reading });
}

export const useAskState = () => useLocalStore(ask);

/** Forgets what was asked and shown (a new account, a test). */
export function resetProductPage() {
  ask.set(null);
  evidence.set(null);
  citedSources.clear();
}

/** ⌥1–⌥9: the citation a key press opens, if it's one. */
export function citationKey(event: KeyboardEvent): number | null {
  if (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) {
    return null;
  }
  const digit = /^Digit([1-9])$/.exec(event.code);
  return digit ? Number(digit[1]) : null;
}
