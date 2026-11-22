// What the rule tools share (docs/rules.md): the words they use for a rule's
// `when`, and the inputs and refusals more than one family takes.

import { z } from 'zod';

export const ruleIds = z
  .array(z.string().min(1))
  .min(1)
  .describe('Rule ids, as rules_list returns them.');

export const NOT_A_RULE =
  "That isn't a rule. Build one with rules_draft, or start from rules_get on an existing rule for the shape.";

/**
 * A rule's `when`, the one choice that decides what it looks at
 * (docs/rules.md › Model), as the tools describe it.
 */
export const WHEN_KINDS_TEXT =
  "A rule's `when.kind` decides what it looks at: `change` (each new change from Jira: What happened in `event`, optional On issues where in `if`; Inbox, Hide or Clear; Stop other rules), `state` (\"while an issue is …\": each of the user's issues as it is, after each sync; `if` only; `noUpdateDays` counts working days, `releaseDays` working days until the issue's soonest unreleased fix version ships (below 0 once late); an Inbox item while it holds, side effects once when it starts to hold), `day` (each recent day by the user's working days and days off: `loggedTime` in hours, or `\"workday\"` for a working day's hours (working hours less the break); `{hours}` in text is the hours that row compares with; Inbox, Notify, Snooze, Ask the Assistant), `summary` (`{ kind: 'summary', days, at }`, e.g. weekdays at 09:00: the issues matching `if` then, one notification and one optional Inbox item listing them, every slot that has matches).";

/** A rule command's answer; none means Jira isn't connected. */
export const needsConnection = <T>(value: T | undefined): T => {
  if (value === undefined || value === null)
    throw new Error('Connect Relay to Jira to run rules.');
  return value;
};
