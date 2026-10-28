// A message rule's Propose (docs/plans/email.md › Proposals): what an
// analysed message implies, made concrete as a change waiting in Inbox's
// Asks first, stored with the Jira asks (`rule_asks`, the action's JSON
// carrying `propose`). Text from extraction only: the thread's subject, the
// message's main ideas quoted, who wrote it and when. A Create issue's
// draft (`D-…`) is made now, linked to the thread; nothing reaches Jira
// until the user approves. Each message proposes once per rule action.

import type { Reference } from '../../shared/analysis';
import { mutationTopics } from '../../shared/data/mutations';
import { topics, type Topic } from '../../shared/data/topics';
import { mailProposalText, type MailAddress } from '../../shared/mail';
import { defaultIssueType } from '../../shared/new-issue';
import { sameStatus, type ProposeAction } from '../../shared/rules/model';
import type { CommandBus } from '../core/commands';
import type { Mutations } from '../data/mutations';
import type { IssueRepository } from '../db/issues';
import type { MailRepository } from '../db/mail';
import type { AskProposal, RulesRepository } from '../db/rules';

export interface ProposalDeps {
  rules: RulesRepository;
  mail: MailRepository;
  issues: IssueRepository;
  /** The composed mutations, run as the app (never on the undo stack). */
  mutations: () => Mutations;
  commands: Pick<CommandBus, 'run'>;
  /** Announces what changed (sync.changed). */
  changed: (topics: Topic[]) => void;
  now?: () => number;
}

/** One rule action over one analysed message. */
export interface ProposalInput {
  ruleId: string;
  action: ProposeAction;
  /** The action's place in the rule's Then (two Proposes, two asks). */
  index: number;
  messageId: string;
  threadId: string;
  /** The message's main ideas, verbatim. */
  ideas: string[];
  from?: MailAddress;
  date: number;
  /** The message's references (the analyzer's, every tier). */
  references: Reference[];
}

/** The ask's id: one per rule action and message, so it proposes once. */
export const proposalId = (input: ProposalInput) =>
  `ask:${input.ruleId}:mail:${input.messageId}${input.index > 0 ? `:${input.index}` : ''}`;

const projectOf = (key: string) => /^([A-Z][A-Z0-9_]+)-\d+$/.exec(key)?.[1];

/**
 * Makes the proposal, or says why not (nothing to comment on, no project
 * for a new issue). Already proposed: `null`, and nothing is made again.
 */
export async function propose(
  deps: ProposalDeps,
  input: ProposalInput,
): Promise<string | null> {
  const now = deps.now ?? Date.now;
  const id = proposalId(input);
  if (deps.rules.ask(id)) return null;
  const thread = deps.mail.threadDetail(input.threadId);
  if (!thread) return 'Thread gone';
  const { action } = input;

  // The issue it's about: the message's own key, else the thread's link.
  const linked = [
    ...input.references
      .filter((r) => r.kind === 'issue' && r.tier === 1)
      .map((r) => r.id),
    ...thread.links
      .filter(
        (l) =>
          l.targetKind === 'issue' &&
          (l.state === 'auto' || l.state === 'confirmed'),
      )
      .map((l) => l.targetId),
  ][0];
  const { title, body } = mailProposalText({
    ...input,
    subject: thread.subject,
  });
  const base: AskProposal = {
    threadId: input.threadId,
    messageId: input.messageId,
    subject: thread.subject,
  };

  const add = (issueKey: string, propose: AskProposal) => {
    deps.rules.addAsk({
      id,
      ruleId: input.ruleId,
      issueKey,
      action,
      propose,
      createdAt: now(),
      resolvedAt: null,
    });
    deps.changed([topics.inbox(), topics.mail()]);
    return null;
  };

  switch (action.kind) {
    case 'comment':
      if (!linked) return 'No linked issue';
      return add(linked, { ...base, text: body });
    case 'move': {
      if (!linked) return 'No linked issue';
      if (!action.to) return 'Pick a status';
      const issue = deps.issues.byKeys([linked]).get(linked);
      if (issue && sameStatus(issue.status, action.to)) {
        return `Already in ${action.to.name}`;
      }
      return add(linked, base);
    }
    case 'setField':
      if (!linked) return 'No linked issue';
      if (!action.field) return 'Pick a field';
      return add(linked, base);
    case 'link': {
      const suggestion = thread.links.find((l) => l.state === 'suggested');
      if (!suggestion) return 'Nothing suggested';
      const target = {
        targetKind: suggestion.targetKind,
        targetId: suggestion.targetId,
      };
      const issueKey =
        target.targetKind === 'issue' || target.targetKind === 'epic'
          ? target.targetId
          : '';
      return add(issueKey, { ...base, target });
    }
    case 'createIssue': {
      // The rule's project and epic, else what the mail points to.
      const stored = linked
        ? deps.issues.byKeys([linked]).get(linked)
        : undefined;
      const epicRef = input.references.find(
        (r) => r.kind === 'epic' && r.tier === 1,
      )?.id;
      const projectKey =
        action.project ||
        stored?.projectKey ||
        (linked && projectOf(linked)) ||
        (epicRef && projectOf(epicRef));
      if (!projectKey) return 'No project: name one in the rule';
      const epicKey = action.epic || epicRef || stored?.epic?.key || null;
      const options = await deps.commands.run(
        'issues.createOptions',
        { projectKey },
        null,
      );
      const types = options?.types ?? [];
      const type = action.issueType
        ? types.find(
            (t) => t.name.toLowerCase() === action.issueType!.toLowerCase(),
          )
        : defaultIssueType(types);
      if (!type)
        return `No ${action.issueType ?? 'issue'} type in ${projectKey}`;
      const key = await deps.commands.run(
        'issues.newDraftKey',
        undefined,
        null,
      );
      // Another run may have proposed while this one waited.
      if (!key || deps.rules.ask(id)) return null;
      const params = {
        threadId: input.threadId,
        key,
        projectKey,
        type: { id: type.id, name: type.name },
        summary: title,
        description: body,
        epicKey,
      };
      deps.mutations().mailIssueDraft.run(params);
      deps.changed(mutationTopics('mailIssueDraft', params));
      return add(key, { ...base, title, text: body });
    }
  }
}
