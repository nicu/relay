import { useState } from 'react';
import type { PaletteLookup } from '../view-models/commandPaletteRows';
import { runCommand } from './useCommands';
import { errorMessage } from '../../shared/errors';
import { lookupIssue } from '../data/jiraReads';

/**
 * ⌘K's lookup in Jira of what was typed, as a key. Found: the palette closes
 * and the issue opens; otherwise `lookup` says why, for its row.
 */
export function usePaletteLookup(close: () => void) {
  const [lookup, setLookup] = useState<PaletteLookup | null>(null);

  const runLookup = async (typed: string) => {
    const key = typed.toUpperCase();
    // Picked again after it failed or found nothing: that's Try again.
    const again =
      lookup?.query === typed &&
      (lookup.state === 'failed' || lookup.state === 'missing');
    setLookup({ query: typed, state: 'running', key });
    try {
      const result = await lookupIssue(typed, again);
      if (!result?.found) {
        setLookup({ query: typed, state: 'missing', key });
        return;
      }
      close();
      void runCommand('issues.open', { key: result.key });
    } catch (error) {
      setLookup({
        query: typed,
        state: 'failed',
        key,
        error: errorMessage(error),
      });
    }
  };

  return { lookup, runLookup, clearLookup: () => setLookup(null) };
}
