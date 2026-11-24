import type { CommandId } from '../../shared/commands';
import type { MutationName } from '../../shared/data/mutations';
import {
  MCP_REQUEST_TTL,
  type McpRequest,
  type McpRequestStatus,
} from '../../shared/mcp';
import { redactErrorText } from '../../shared/errors';
import { rowsOf, type Database } from './database';

/** What an approved request runs: a mutation or a main-host command, by name. */
export type McpWriteCall =
  | { mutation: MutationName; params: unknown }
  | { command: CommandId; params: unknown };

/** A request with the call it stored. */
export interface StoredMcpRequest extends McpRequest {
  /** The tool's validated input, as the client sent it. */
  args: unknown;
  call: McpWriteCall;
}

export interface McpRequestRepository {
  create(input: {
    id: string;
    clientId: string;
    clientLabel: string;
    tool: string;
    args: unknown;
    call: McpWriteCall;
    summary: string;
    at: number;
  }): StoredMcpRequest;
  /** One request; a pending one past its TTL is marked expired first. */
  get(id: string): StoredMcpRequest | null;
  /** Requests still waiting, oldest first (expires the stale ones first). */
  pending(): StoredMcpRequest[];
  /**
   * Those still waiting at `at`, oldest first, without marking the stale
   * ones expired: a pure read (query `mcpRequests`, the read worker's too).
   */
  waiting(at: number): StoredMcpRequest[];
  /** Marks a request decided, with the outcome when there is one. */
  decide(
    id: string,
    status: Exclude<McpRequestStatus, 'pending'>,
    at: number,
    outcome?: { result?: unknown; error?: string },
  ): void;
  /** Stores a result or error that arrived after the decision. */
  setOutcome(id: string, outcome: { result?: unknown; error?: string }): void;
  /** Writes a request back as it was (undo of an approval). */
  restore(request: StoredMcpRequest): void;
  /** Marks pending requests older than the TTL expired; returns how many. */
  expire(now: number): number;
  /** Denies a client's pending requests (it was removed); returns how many. */
  denyClient(clientId: string, at: number): number;
  clear(): void;
}

interface Row {
  id: string;
  client_id: string;
  client_label: string;
  tool: string;
  args: string;
  call: string;
  summary: string;
  status: string;
  created_at: number;
  decided_at: number | null;
  result: string | null;
  error: string | null;
}

const parse = (text: string | null): unknown => {
  if (text === null) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const fromRow = (row: Row): StoredMcpRequest => ({
  id: row.id,
  clientId: row.client_id,
  clientLabel: row.client_label,
  tool: row.tool,
  summary: row.summary,
  status: row.status as McpRequestStatus,
  createdAt: row.created_at,
  decidedAt: row.decided_at,
  ...(row.result !== null ? { result: parse(row.result) } : {}),
  ...(row.error !== null ? { error: row.error } : {}),
  args: parse(row.args),
  call: parse(row.call) as McpWriteCall,
});

const json = (value: unknown) =>
  value === undefined ? null : JSON.stringify(value);

export function createMcpRequestRepository(
  db: Database,
  options: {
    now?: () => number;
    /** Called when pending requests expired (on any read or `expire`). */
    onExpire?: () => void;
  } = {},
): McpRequestRepository {
  const now = options.now ?? Date.now;
  const insert = db.prepare(
    `INSERT OR REPLACE INTO mcp_requests
       (id, client_id, client_label, tool, args, call, summary, status, created_at, decided_at, result, error)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const byId = db.prepare('SELECT * FROM mcp_requests WHERE id = ?');
  const waiting = db.prepare(
    "SELECT * FROM mcp_requests WHERE status = 'pending' ORDER BY created_at",
  );
  const waitingSince = db.prepare(
    "SELECT * FROM mcp_requests WHERE status = 'pending' AND created_at > ? ORDER BY created_at",
  );
  const decide = db.prepare(
    "UPDATE mcp_requests SET status = ?, decided_at = ?, result = ?, error = ? WHERE id = ? AND status = 'pending'",
  );
  const outcome = db.prepare(
    'UPDATE mcp_requests SET result = ?, error = ? WHERE id = ?',
  );
  const expire = db.prepare(
    "UPDATE mcp_requests SET status = 'expired', decided_at = created_at + ? WHERE status = 'pending' AND created_at <= ?",
  );
  const denyClient = db.prepare(
    "UPDATE mcp_requests SET status = 'denied', decided_at = ? WHERE client_id = ? AND status = 'pending'",
  );
  // Decided requests are kept a week, so get_request can still answer.
  const prune = db.prepare(
    "DELETE FROM mcp_requests WHERE status != 'pending' AND created_at < ?",
  );

  const expireStale = (at: number) => {
    const changed = Number(
      expire.run(MCP_REQUEST_TTL, at - MCP_REQUEST_TTL).changes,
    );
    prune.run(at - 7 * MCP_REQUEST_TTL);
    if (changed > 0) options.onExpire?.();
    return changed;
  };

  const write = (request: StoredMcpRequest) => {
    insert.run(
      request.id,
      request.clientId,
      request.clientLabel,
      request.tool,
      JSON.stringify(request.args ?? null),
      JSON.stringify(request.call),
      request.summary,
      request.status,
      request.createdAt,
      request.decidedAt,
      json(request.result),
      redactErrorText(request.error) ?? null,
    );
  };

  return {
    create(input) {
      const request: StoredMcpRequest = {
        id: input.id,
        clientId: input.clientId,
        clientLabel: input.clientLabel,
        tool: input.tool,
        summary: input.summary,
        status: 'pending',
        createdAt: input.at,
        decidedAt: null,
        args: input.args,
        call: input.call,
      };
      write(request);
      return request;
    },
    get(id) {
      expireStale(now());
      const row = byId.get(id) as Row | undefined;
      return row ? fromRow(row) : null;
    },
    pending() {
      expireStale(now());
      return rowsOf<Row>(waiting.all()).map(fromRow);
    },
    waiting(at) {
      return rowsOf<Row>(waitingSince.all(at - MCP_REQUEST_TTL)).map(fromRow);
    },
    decide(id, status, at, result) {
      decide.run(
        status,
        at,
        json(result?.result),
        redactErrorText(result?.error) ?? null,
        id,
      );
    },
    setOutcome(id, result) {
      outcome.run(
        json(result.result),
        redactErrorText(result.error) ?? null,
        id,
      );
    },
    restore(request) {
      write(request);
    },
    expire: expireStale,
    denyClient(clientId, at) {
      return Number(denyClient.run(at, clientId).changes);
    },
    clear() {
      db.exec('DELETE FROM mcp_requests');
    },
  };
}
