import type { PendingMcpRequest } from '../../shared/mcp';
import { useDataQuery, type ReadResult } from './useDataQuery';
import { NO_PARAMS } from '../../shared/data/params';

/**
 * MCP clients' writes waiting for approval, oldest first
 * (docs/mcp-server.md › Modes and approval): reviewed with the change sets,
 * in their dialog and the sidebar's `N to review`.
 */
export function usePendingMcpRequests(): ReadResult<PendingMcpRequest[]> {
  return useDataQuery('mcpRequests', NO_PARAMS);
}
