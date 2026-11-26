import { useState } from 'react';
import type { PendingRuleAsk } from '../../shared/data/rules';
import { errorMessage } from '../../shared/errors';
import { cleanIpcError } from '../lib/ipcError';
import { runCommand } from './useCommands';

/**
 * Approving or dismissing a rule's Jira action in the review
 * (`rules.approveAsk` / `rules.dismissAsk`). A move that wants more opens
 * its dialog, which resolves the ask once moved. `onDecided` follows a
 * decision that went through (the review closes, or steps to the next);
 * one that failed keeps the ask, saying why.
 */
export function useRuleAskDecision(onDecided: (id: string) => void) {
  const [failed, setFailed] = useState<{ id: string; error: string } | null>(
    null,
  );
  const fail = (id: string) => (error: unknown) =>
    setFailed({ id, error: cleanIpcError(errorMessage(error)) });

  const approve = (ask: PendingRuleAsk) => {
    const { id, issueKey } = ask;
    runCommand('rules.approveAsk', { id }).then((outcome) => {
      onDecided(id);
      if (outcome?.state !== 'asks') return;
      void runCommand('issues.moveWithFields', {
        key: issueKey,
        statusId: outcome.to.id,
        prepared: { to: outcome.to, asks: outcome.asks },
        approves: id,
      });
    }, fail(id));
  };

  const dismiss = (id: string) => {
    runCommand('rules.dismissAsk', { id }).then(() => onDecided(id), fail(id));
  };

  return {
    approve,
    dismiss,
    errorOf: (id: string) => (failed?.id === id ? failed.error : undefined),
  };
}
