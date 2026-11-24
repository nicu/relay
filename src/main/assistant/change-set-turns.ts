// A skill whose result is a change set (target `changeSet`,
// docs/plans/change-sets.md): what its turn asks the model, with the
// issues it may name, and what becomes of the answer: proposed, checked,
// for review in its dialog. The same issues bound what the model is shown and
// what its answer may touch.

import { isoDate } from '../../shared/calendar';
import type { ProposeResult } from '../../shared/change-sets/model';
import { parseModelAnswer } from '../../shared/change-sets/normalize';
import {
  candidateIssues,
  changeSetRequest,
  requestSourceText,
  type CandidateIssue,
} from '../../shared/change-sets/skill';
import { changeSetAnswer } from '../../shared/change-sets/text';
import type { CommandParams } from '../../shared/commands';
import { issueKeyProject } from '../../shared/issue-key';
import { isDraftIssueKey } from '../../shared/new-issue';
import type { Skill } from '../../shared/skills';
import type { Queries } from '../data/queries';
import { errorMessage } from '../../shared/errors';

/** Proposing a change set (features/change-sets.ts › `propose`). */
export type ProposeChanges = (
  params: CommandParams<'changes.propose'> & { issues?: readonly string[] },
) => ProposeResult;

export type ChangeSetQueries = Pick<Queries, 'issueFields' | 'searchIssues'>;

export const isChangeSetSkill = (skill: Skill | null | undefined) =>
  skill?.target.kind === 'changeSet';

/** The issues the turn is shown, read the same way when it asks and when it answers. */
function candidates(
  queries: ChangeSetQueries,
  issueKey: string | null,
  text: string | undefined,
): CandidateIssue[] {
  const issue = (key: string): CandidateIssue | undefined => {
    const fields = queries.issueFields({ key }).data;
    return fields
      ? {
          key: fields.issue.key,
          summary: fields.issue.summary,
          status: fields.issue.status.name,
        }
      : undefined;
  };
  return candidateIssues({
    issueKey,
    text,
    issue,
    search: (words) =>
      queries.searchIssues({ text: words, limit: 3 }).data.items.map((hit) => ({
        key: hit.key,
        summary: hit.summary,
        status: hit.status.name,
      })),
  });
}

/** What a change-set skill's turn asks: its request message carries the text. */
export function changeSetTurnRequest(
  queries: ChangeSetQueries,
  skill: Skill,
  issueKey: string | null,
  requestMessage: string,
): string {
  const text = requestSourceText(requestMessage);
  return changeSetRequest({
    prompt: skill.prompt,
    text,
    issueKey,
    candidates: candidates(queries, issueKey, text),
    projects:
      issueKey && !isDraftIssueKey(issueKey) ? [issueKeyProject(issueKey)] : [],
    today: isoDate(new Date()),
  });
}

/**
 * The answer proposed as a change set, its source the skill (and the
 * issue it ran on); what the chat says of it.
 */
export function proposeFromAnswer(
  propose: ProposeChanges,
  queries: ChangeSetQueries,
  input: {
    skill: Skill;
    issueKey: string | null;
    conversationId: string;
    requestMessage: string;
    answer: string;
  },
): string {
  const text = requestSourceText(input.requestMessage);
  const parsed = parseModelAnswer(input.answer);
  if (parsed === null) {
    return `The answer wasn’t the changes asked for, so nothing was proposed:\n\n${input.answer}`;
  }
  const shown = candidates(queries, input.issueKey, text);
  try {
    const result = propose({
      source: {
        kind: 'skill',
        label: input.skill.name,
        skillId: input.skill.id,
        conversationId: input.conversationId,
        ...(input.issueKey ? { issueKey: input.issueKey } : {}),
      },
      ops: parsed,
      ...(text ? { sourceText: text } : {}),
      scope: 'source',
      issues: shown.map((c) => c.key),
    });
    return changeSetAnswer(result);
  } catch (error) {
    // The answer stays in the chat; the failure is said, not lost.
    const why = errorMessage(error);
    return `Couldn’t propose these changes (${why}):\n\n${input.answer}`;
  }
}
