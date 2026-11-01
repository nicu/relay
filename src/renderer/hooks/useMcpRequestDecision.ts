import { useState } from 'react';
import { useMutation } from '../data/useMutation';

/** Approving or denying an MCP request, and its panel's Details fold. */
export function useMcpRequestDecision() {
  const approveRequest = useMutation('mcpRequestApprove');
  const denyRequest = useMutation('mcpRequestDeny');
  // Which request was last approved or denied, so its failure (expired,
  // already decided) shows on that request and nowhere else.
  const [decided, setDecided] = useState<{
    id: string;
    action: 'approve' | 'deny';
  } | null>(null);
  const [detailsFor, setDetailsFor] = useState<string | null>(null);

  return {
    approve: (id: string) => {
      setDecided({ id, action: 'approve' });
      void approveRequest.run({ id });
    },
    deny: (id: string) => {
      setDecided({ id, action: 'deny' });
      void denyRequest.run({ id });
    },
    errorOf: (id: string) =>
      decided?.id === id
        ? (decided.action === 'approve' ? approveRequest : denyRequest).error
        : undefined,
    detailsOpen: (id: string) => detailsFor === id,
    toggleDetails: (id: string) => setDetailsFor(detailsFor === id ? null : id),
  };
}

export type McpRequestDecision = ReturnType<typeof useMcpRequestDecision>;
