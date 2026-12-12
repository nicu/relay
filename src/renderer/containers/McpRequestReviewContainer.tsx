import { KeyedTextContainer } from './KeyedTextContainer';
import {
  mcpRequestNote,
  mcpRequestText,
  type PendingMcpRequest,
} from '../../shared/mcp';
import { bindingLabel } from '../../shared/keymap';
import { useMcpRequestDecision } from '../hooks/useMcpRequestDecision';
import { usePlatform } from '../hooks/usePlatform';
import { cleanIpcError } from '../lib/ipcError';
import { McpRequestPresenter } from '../presenters/McpRequestPresenter';
import { ReviewDialogPresenter } from '../presenters/ReviewDialogPresenter';
import { mcpRequestView } from '../view-models/review';

/**
 * An MCP client's write waiting for approval, in the review dialog
 * (docs/mcp-server.md › Modes and approval): who asks, the tool and what it
 * would do, then Deny and Approve (`mcpRequestApprove` / `mcpRequestDeny`,
 * an approval undoable). ↵ approves; Esc or × closes, deciding nothing.
 */
export function McpRequestReviewContainer({
  request,
  meta,
  onDecided,
  onClose,
}: {
  request: PendingMcpRequest;
  /** Where it stands among those waiting: "1 of 3". */
  meta?: string;
  /** A decision went through: the review steps on, or closes. */
  onDecided: (id: string) => void;
  onClose: () => void;
}) {
  const decision = useMcpRequestDecision(onDecided);
  const { platform } = usePlatform();
  const { id } = request;
  const error = decision.errorOf(id);
  return (
    <ReviewDialogPresenter
      testId="mcp-request-dialog"
      title={mcpRequestText(request)}
      heading={<KeyedTextContainer text={mcpRequestText(request)} />}
      meta={meta}
      note={mcpRequestNote(request.clientLabel, request.plugin)}
      noteTestId="mcp-request-note"
      decline={{
        testId: 'mcp-request-deny',
        label: 'Deny',
        onClick: () => decision.deny(id),
      }}
      accept={{
        testId: 'mcp-request-approve',
        label: 'Approve',
        enabled: true,
        shortcut: bindingLabel('Enter', platform),
        onClick: () => decision.approve(id),
      }}
      onClose={onClose}
    >
      <McpRequestPresenter
        {...mcpRequestView(request)}
        summary={<KeyedTextContainer text={request.summary} />}
        detailsOpen={decision.detailsOpen(id)}
        onToggleDetails={() => decision.toggleDetails(id)}
        error={error && cleanIpcError(error)}
      />
    </ReviewDialogPresenter>
  );
}
