import { useState } from 'react';
import { useMutation } from '../data/useMutation';

/**
 * Approving or denying an MCP request in its review, and its Details fold.
 * `onDecided` follows a decision that went through (the review closes, or
 * steps to the next); one that failed (expired, already decided) keeps the
 * request, saying why.
 */
export function useMcpRequestDecision(onDecided: (id: string) => void) {
  const approveRequest = useMutation('mcpRequestApprove');
  const denyRequest = useMutation('mcpRequestDeny');
  // Which request was last approved or denied, so its failure shows on that
  // request and nowhere else.
  const [decided, setDecided] = useState<{
    id: string;
    action: 'approve' | 'deny';
  } | null>(null);
  const [detailsFor, setDetailsFor] = useState<string | null>(null);

  const decide = (id: string, action: 'approve' | 'deny') => {
    setDecided({ id, action });
    const mutation = action === 'approve' ? approveRequest : denyRequest;
    void mutation.run({ id }).then((failed) => {
      if (failed === undefined) onDecided(id);
    });
  };

  return {
    approve: (id: string) => decide(id, 'approve'),
    deny: (id: string) => decide(id, 'deny'),
    errorOf: (id: string) =>
      decided?.id === id
        ? (decided.action === 'approve' ? approveRequest : denyRequest).error
        : undefined,
    detailsOpen: (id: string) => detailsFor === id,
    toggleDetails: (id: string) => setDetailsFor(detailsFor === id ? null : id),
  };
}
