// What waits for the user after a run: Jira asks resolving once the issue
// shows the change was made, and Ask the Assistant's finished turns becoming
// Inbox items that open their conversation.

import type { AssistantTurn } from '../../shared/assistant';
import type { WorkScope } from '../../shared/conversations';
import type { Rule } from '../../shared/rules/model';
import { noChangeText, scopeText } from '../../shared/rules/text';
import type { Preferences } from '../../shared/settings';
import type { StoredEvent } from '../db/inbox';
import type { IssueRepository } from '../db/issues';
import type { RuleAsk, RulesRepository } from '../db/rules';
import type { PendingNotification } from './effects';
import type { IssueFacts } from './facts';
import type { Snapshot } from './gather';

/** Whether the issue shows the change an ask was for. */
function askDone(ask: RuleAsk, issue: IssueFacts, events: StoredEvent[]) {
  const changedLater = (test: (e: StoredEvent) => boolean) =>
    events.some(
      (e) => e.issueKey === ask.issueKey && e.at > ask.createdAt && test(e),
    );
  const { action } = ask;
  switch (action.do) {
    case 'transition':
      if (!action.to) return false;
      return action.to.id
        ? issue.status.id === action.to.id
        : issue.status.name === action.to.name;
    case 'add_to_release':
      return changedLater(
        (e) => e.type === 'field' && /^fix ?versions?$/i.test(e.field ?? ''),
      );
    case 'comment':
      return changedLater((e) => !!e.self && e.type === 'comment');
    default:
      return false;
  }
}

/** The action a turn ran for, on its rule. */
const turnAction = (rule: Rule | undefined, turn: AssistantTurn) => {
  const action = rule?.then.find(
    (a) => a.do === 'assistant' && a.recipeId === turn.recipeId,
  );
  return action?.do === 'assistant' ? action : undefined;
};

/** A finished turn as an Inbox item. */
function reviewAsk(
  turn: AssistantTurn,
  ruleId: string,
  recipeName: string,
  workScope: WorkScope | undefined,
  at: number,
): RuleAsk {
  const failed = turn.state === 'failed';
  const note = !failed && !turn.drafts;
  return {
    id: `assistant:${turn.id}`,
    ruleId,
    issueKey: turn.issueKey ?? '',
    action: {
      do: 'assistant',
      recipeId: turn.recipeId ?? '',
      recipeName,
      ...(workScope ? { scope: workScope } : {}),
    },
    review: {
      conversationId: turn.conversationId,
      ...(turn.messageId ? { messageId: turn.messageId } : {}),
      ...(!turn.issueKey && workScope ? { title: scopeText(workScope) } : {}),
      ...(failed ? { error: turn.error ?? 'The Assistant failed' } : {}),
      ...(failed && turn.reason === 'no-change' ? { noChange: true } : {}),
      ...(note ? { note: true } : {}),
    },
    createdAt: at,
    resolvedAt: null,
  };
}

/** What the notification of a finished turn says. */
function reviewBody(turn: AssistantTurn, recipeName: string) {
  if (turn.state === 'failed') {
    return turn.reason === 'no-change'
      ? noChangeText(recipeName, turn.issueKey)
      : `${recipeName} failed: ${turn.error ?? 'the Assistant failed'}`;
  }
  return turn.drafts ? `${recipeName} ready to review` : `${recipeName} ready`;
}

export interface ReviewDeps {
  rules: RulesRepository;
  issues: IssueRepository;
  preferences: () => Pick<Preferences, 'notifyFor'>;
  notify: (batch: PendingNotification[]) => void;
  now: () => number;
}

export function createReviews(deps: ReviewDeps) {
  const { rules: repo, now } = deps;

  /** Asks clear themselves once the issue shows the change was made. */
  const resolveAsks = ({ all: events, facts }: Snapshot) => {
    for (const ask of repo.asks()) {
      if (ask.resolvedAt !== null) continue;
      const issue = facts.get(ask.issueKey);
      if (issue && askDone(ask, issue, events)) repo.resolveAsk(ask.id, now());
    }
  };

  /**
   * As Inbox items do (Notify for: Inbox items), or when the rule notifies
   * too (rules only): one when it's ready, not when it starts.
   */
  const notifyReview = (
    turn: AssistantTurn,
    ruleId: string,
    rule: Rule | undefined,
    recipeName: string,
    scope: WorkScope | undefined,
  ) => {
    const { notifyFor } = deps.preferences();
    const wants =
      notifyFor === 'inbox' ||
      (notifyFor === 'rules' && !!rule?.then.some((a) => a.do === 'notify'));
    if (!wants) return;
    const issue = turn.issueKey
      ? deps.issues.byKeys([turn.issueKey]).get(turn.issueKey)
      : undefined;
    const named = scope ? `Assistant · ${scopeText(scope)}` : 'Assistant';
    deps.notify([
      {
        title: issue
          ? `${issue.key} ${issue.summary}`
          : (turn.issueKey ?? named),
        body: reviewBody(turn, recipeName),
        issueKey: turn.issueKey,
        ruleId,
      },
    ]);
  };

  /**
   * A rule's Assistant turn finished (store `assistant.turns`): its draft,
   * or its answer when the recipe writes a note, becomes an Inbox item that
   * opens the conversation, and notifies. A failed one says so. Returns
   * whether an item was added.
   */
  const reviewTurn = (turn: AssistantTurn): boolean => {
    if (turn.origin.kind === 'app') return false;
    if (turn.state !== 'done' && turn.state !== 'failed') return false;
    const { ruleId } = turn.origin;
    if (repo.asks().some((ask) => ask.id === `assistant:${turn.id}`)) {
      return false;
    }
    const rule = repo.list().find((r) => r.id === ruleId);
    const action = turnAction(rule, turn);
    const recipeName = turn.recipeName || action?.recipeName || 'Draft';
    const at = turn.endedAt ?? now();
    repo.addAsk(reviewAsk(turn, ruleId, recipeName, action?.scope, at));
    notifyReview(turn, ruleId, rule, recipeName, action?.scope);
    return true;
  };

  /** Review items whose draft was dealt with leave Inbox; returns whether any did. */
  const resolveReviews = () => {
    const settled = repo.settledReviews();
    for (const id of settled) repo.resolveAsk(id, now());
    return settled.length > 0;
  };

  return { resolveAsks, reviewTurn, resolveReviews };
}
