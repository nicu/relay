import { useEffect, useRef } from 'react';
import type { FieldTarget } from '../../shared/field-suggestions';
import { runCommand } from './useCommands';
import { createLocalStore, useLocalStore } from './localStore';

// ── A field, asked for by Show in issue ────────────────────────────────
// Works like `requestConversationTab`: the description and fields showing
// the issue unfold the field and scroll to it now, or once they mount after
// the issue opens.

const fieldRequest = createLocalStore<{
  key: string;
  field: FieldTarget;
} | null>(null);
/** Issues whose fields show in this window now, with how many times. */
const shownCards = new Map<string, number>();

/**
 * Asks the fields showing `key` to unfold `field` and scroll to it (now,
 * or once they mount). False when nothing shows them yet: the caller opens
 * the issue.
 */
export function requestFieldTab(key: string, field: FieldTarget): boolean {
  fieldRequest.set({ key, field });
  return (shownCards.get(key) ?? 0) > 0;
}

/** For an issue's fields: `reveal` runs whenever `requestFieldTab` asks for its issue. */
export function useFieldTabRequest(
  issueKey: string,
  reveal: (field: FieldTarget) => void,
) {
  const request = useLocalStore(fieldRequest);
  const revealRef = useRef(reveal);
  revealRef.current = reveal;
  useEffect(() => {
    shownCards.set(issueKey, (shownCards.get(issueKey) ?? 0) + 1);
    return () => {
      const left = (shownCards.get(issueKey) ?? 1) - 1;
      if (left > 0) shownCards.set(issueKey, left);
      else shownCards.delete(issueKey);
    };
  }, [issueKey]);
  useEffect(() => {
    if (request?.key !== issueKey) return;
    fieldRequest.set(null);
    revealRef.current(request.field);
  }, [request, issueKey]);
}

/**
 * Show in issue: the suggestion's field where the issue shows, else the
 * issue opened with that field unfolded.
 */
export function showFieldInIssue(key: string, field: FieldTarget) {
  if (!requestFieldTab(key, field)) void runCommand('issue.open', { key });
}

// ── Which issues show a suggestion waiting ─────────────────────────────
// ⌘K lists the suggestion commands for the selected issue only when its
// fields in this window show one waiting.

const waitingCards = new Map<string, number>();

/** For an issue's fields: registers `issueKey` while `waiting`. */
export function useWaitingSuggestion(issueKey: string, waiting: boolean) {
  useEffect(() => {
    if (!waiting) return undefined;
    waitingCards.set(issueKey, (waitingCards.get(issueKey) ?? 0) + 1);
    return () => {
      const left = (waitingCards.get(issueKey) ?? 1) - 1;
      if (left > 0) waitingCards.set(issueKey, left);
      else waitingCards.delete(issueKey);
    };
  }, [issueKey, waiting]);
}

/** Whether this window shows a suggestion waiting for `key`. */
export function hasWaitingSuggestion(key: string) {
  return (waitingCards.get(key) ?? 0) > 0;
}
