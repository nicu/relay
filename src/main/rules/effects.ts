// What a run of the rules wants done. The engine returns these as data; a
// caller applies them (apply.ts) or only reports them.

import type { TurnOrigin } from '../../shared/assistant';
import type { WorkScope } from '../../shared/conversations';
import type { Level } from '../../shared/rules/run';
import type { RuleAsk } from '../db/rules';

/** A skill a rule asks the Assistant to run (docs/rules.md › Ask the Assistant). */
export interface AssistantRequest {
  ruleId: string;
  skillId: string;
  skillName: string;
  /** Each matched issue's own run. */
  issueKey?: string;
  /** A general run, once per rule and run. */
  scope?: WorkScope;
  origin: TurnOrigin;
}

export type Effect =
  | { kind: 'level'; eventId: string; level: Level; ruleIds: string[] }
  /** The complete set of subjects a state or day rule holds for now. */
  | { kind: 'holds'; ruleId: string; subjects: string[] }
  /**
   * A summary rule's slot: its Inbox item lists `keys` (none: no item),
   * replacing the previous slot's. `slot` is the run time.
   */
  | { kind: 'summary'; ruleId: string; slot: string; keys: string[] }
  /** A standup rule's slot: its Inbox item, the day's standup notes. */
  | { kind: 'standup'; ruleId: string; date: string }
  | {
      kind: 'notify';
      title: string;
      body?: string;
      issueKey?: string;
      eventId?: string;
      ruleId: string;
    }
  | { kind: 'snooze'; itemId: string; until: number }
  | { kind: 'markRead'; itemId: string; through: number }
  | { kind: 'ask'; ask: RuleAsk }
  | { kind: 'assistant'; request: AssistantRequest }
  | { kind: 'hit'; ruleId: string; subject: string; eventId?: string };

/** A notification to show; the feature decides how (one, or a summary). */
export interface PendingNotification {
  title: string;
  body?: string;
  issueKey?: string;
  eventId?: string;
  ruleId: string;
}
