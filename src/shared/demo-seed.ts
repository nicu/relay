// What a test puts in the demo's data that the demo itself never makes (it
// never syncs, and serves no MCP client): `demo.seed`, registered only with
// RELAY_DEMO (src/main/demo/seed-command.ts). Main stores it through its
// repositories and announces it, as a sync or a tool would, so no test writes
// SQLite while main has it open (docs/testing.md).

import type { MutationName } from './data/mutations';
import type { IssueListView } from './data/topics';
import type { Action } from './rules/model';

export interface DemoSeed {
  /** Asks a rule left after a sync, as the engine stores them. */
  ruleAsks?: {
    id: string;
    ruleId: string;
    issueKey: string;
    action: Action;
  }[];
  /** MCP writes waiting for approval, as `writeOrAsk` stores them. */
  mcpRequests?: {
    id: string;
    clientId: string;
    clientLabel: string;
    tool: string;
    args: unknown;
    call: { mutation: MutationName; params: unknown };
    summary: string;
  }[];
  /** Stored issues put on a list, in this order, as a sync would. */
  lists?: { list: IssueListView; keys: string[] }[];
}
