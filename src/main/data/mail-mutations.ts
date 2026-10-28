// Mail's mutations, by registry name (docs/plans/email.md › Linking,
// Proposals): a thread's links (confirmed, dismissed, picked by hand; local
// only, a link never reaches Jira), Done on a thread, a draft issue made
// from one, and deciding a message rule's proposal. Each is undoable by
// putting back what it changed; Jira writes go through the mutations they
// wrap, so the outbox undoes them as it does any.

import type { MutationName, MutationParams } from '../../shared/data/mutations';
import type { MailLinkState, MailLinkTarget } from '../../shared/mail';
import type { StatusRef } from '../../shared/rules/model';
import type { Database } from '../db/database';
import { emptyState, type InboxRepository } from '../db/inbox';
import type { IssueRepository } from '../db/issues';
import { createMailRepository } from '../db/mail';
import type { RuleAsk, RulesRepository } from '../db/rules';
import type { MutationImpl, Mutations } from './mutations';
import type { Revert, UndoPlan } from './undo';

type MailMutationName = Extract<MutationName, `mail${string}`>;

export type MailMutations = {
  [M in MailMutationName]: MutationImpl<MutationParams<M>>;
};

/** A mutation by name and its params, as a proposal's Approve runs it. */
type Call = {
  [M in MutationName]: { mutation: M; params: MutationParams<M> };
}[MutationName];

/**
 * A Set field proposal's field, by the name a rule gives it, as
 * `issueSetField` takes it. Only plain fields: the others need the issue's
 * own pickers, so Edit opens it.
 */
function fieldEdit(
  key: string,
  name: string,
  value: string,
): MutationParams<'issueSetField'> | null {
  const field = name.trim().toLowerCase().replace(/\s+/g, ' ');
  switch (field) {
    case 'summary':
    case 'title':
      return value.trim() ? { key, field: 'summary', value } : null;
    case 'description':
      return { key, field: 'description', value: value || null };
    case 'label':
    case 'labels':
      return {
        key,
        field: 'labels',
        value: value
          .split(/[,\s]+/)
          .map((label) => label.trim())
          .filter(Boolean),
      };
    case 'due':
    case 'due date':
    case 'duedate':
      return /^\d{4}-\d{2}-\d{2}$/.test(value.trim())
        ? { key, field: 'duedate', value: value.trim() }
        : null;
    case 'points':
    case 'story points': {
      const points = Number(value);
      return value.trim() && Number.isFinite(points)
        ? { key, field: 'points', value: points }
        : null;
    }
  }
  return null;
}

export function createMailMutations(deps: {
  db: Database;
  inbox: InboxRepository;
  rules: RulesRepository;
  issues: IssueRepository;
  /** The composed mutations (late-bound: they include these). */
  mutations: () => Mutations;
  /** A Move proposal's status as the issue can take it: its id. */
  statusId: (key: string, to: StatusRef) => string | null;
  now?: () => number;
}): MailMutations {
  const now = deps.now ?? Date.now;
  const repo = createMailRepository(deps.db);
  const impl = <M extends MutationName>(name: M) =>
    deps.mutations()[name] as MutationImpl<MutationParams<M>>;

  /** The link moved to `state`; null when it isn't there or already is. */
  const plan = (
    target: MailLinkTarget,
    state: MailLinkState,
    label: string,
    done: string,
  ): UndoPlan | null => {
    const before = repo.linkState(target);
    if (before === null || before === state) return null;
    return {
      label,
      done,
      afterUndo: { id: 'mail.openThread', params: { id: target.threadId } },
      capture: () => {
        const was = repo.linkState(target);
        return () => {
          if (was) repo.setLinkState(target, was);
        };
      },
      apply: () => repo.setLinkState(target, state),
    };
  };

  const confirm = (target: MailLinkTarget) =>
    plan(
      target,
      'confirmed',
      `Confirm link to ${target.targetId}`,
      `Linked to ${target.targetId}`,
    );
  const dismiss = (target: MailLinkTarget) =>
    plan(
      target,
      'dismissed',
      `Dismiss link to ${target.targetId}`,
      `Dismissed ${target.targetId}`,
    );

  const run = (planned: UndoPlan | null) => {
    if (planned) planned.apply();
  };

  /** Puts a link back as it was (or gone, when there was none). */
  const restoreLink = (target: MailLinkTarget): Revert => {
    const was = repo.linkState(target);
    return () => {
      if (was) repo.setLinkState(target, was);
      else repo.removeLink(target);
    };
  };

  // ── By hand ──────────────────────────────────────────────────────────
  const linkAdd = ({
    threadId,
    key,
  }: MutationParams<'mailLinkAdd'>): UndoPlan | null => {
    const target = { threadId, targetKind: 'issue', targetId: key.trim() };
    if (!target.targetId || !repo.thread(threadId)) return null;
    const was = repo.linkState(target);
    if (was === 'auto' || was === 'confirmed') return null;
    return {
      label: `Link to ${target.targetId}`,
      done: `Linked to ${target.targetId}`,
      afterUndo: { id: 'mail.openThread', params: { id: threadId } },
      capture: () => restoreLink(target),
      apply: () => repo.linkByHand(target),
    };
  };

  /** Done on a thread: its item and open action, through its newest message. */
  const markDone = ({
    threadId,
  }: MutationParams<'mailMarkDone'>): UndoPlan | null => {
    const thread = repo.threadDetail(threadId);
    if (!thread) return null;
    const itemId = `mail:${threadId}`;
    const before = deps.inbox.states().get(itemId);
    if ((before?.clearedThrough ?? -Infinity) >= thread.lastAt) return null;
    const subject = thread.subject || '(no subject)';
    return {
      label: `Mark “${subject}” as done`,
      done: `Marked “${subject}” as done`,
      afterUndo: { id: 'mail.openThread', params: { id: threadId } },
      capture: () => {
        const was = deps.inbox.states().get(itemId);
        return () => {
          if (was) deps.inbox.saveState(was);
          else deps.inbox.deleteState(itemId);
        };
      },
      apply: () => {
        const state = deps.inbox.states().get(itemId) ?? emptyState(itemId);
        deps.inbox.saveState({
          ...state,
          clearedThrough: thread.lastAt,
          readThrough: thread.lastAt,
          clearedAt: now(),
          clearedHow: 'done',
          clearedLabel: 'Mail',
          clearedText: subject,
          snoozedAt: null,
          snoozeUntil: null,
          snoozeCondition: null,
        });
      },
    };
  };

  /** A draft made from a thread and linked to it; undo discards it. */
  const issueDraft = (
    params: MutationParams<'mailIssueDraft'>,
  ): UndoPlan | null => {
    if (!repo.thread(params.threadId)) return null;
    const { threadId, ...create } = params;
    const target = { threadId, targetKind: 'issue', targetId: params.key };
    return {
      label: `Create draft “${params.summary}”`,
      done: `Created draft ${params.key}`,
      afterUndo: { id: 'mail.openThread', params: { id: threadId } },
      capture: () => {
        const relink = restoreLink(target);
        return () => {
          impl('issueDraftDiscard').run({ keys: [params.key] });
          relink();
        };
      },
      apply: () => {
        impl('issueCreate').run(create);
        repo.linkByHand(target);
      },
    };
  };

  // ── Proposals ────────────────────────────────────────────────────────
  /** The proposal if it still waits; otherwise a sentence the UI can show. */
  const waiting = (id: string): RuleAsk => {
    const ask = deps.rules.ask(id);
    if (!ask?.propose || ask.action.do !== 'propose') {
      throw new Error('This proposal no longer exists.');
    }
    if (ask.resolvedAt !== null) {
      throw new Error('This proposal was already dealt with.');
    }
    return ask;
  };

  /** What Approve runs: the proposal as the mutation the user would make. */
  const approval = (ask: RuleAsk): Call => {
    const { action, propose, issueKey: key } = ask;
    if (action.do !== 'propose' || !propose) {
      throw new Error('This proposal no longer exists.');
    }
    switch (action.kind) {
      case 'createIssue':
        if (!deps.issues.byKeys([key]).has(key)) {
          throw new Error(`The draft ${key} is gone.`);
        }
        return { mutation: 'issueDraftPublish', params: { keys: [key] } };
      case 'comment':
        return {
          mutation: 'issueCommentAdd',
          params: { key, body: propose.text ?? '' },
        };
      case 'link':
        if (!propose.target) throw new Error('Nothing to link.');
        return {
          mutation: 'mailLinkConfirm',
          params: { threadId: propose.threadId, ...propose.target },
        };
      case 'move': {
        const statusId = action.to ? deps.statusId(key, action.to) : null;
        if (!statusId) {
          throw new Error(
            `${key} can’t move to ${action.to?.name ?? 'that status'} from here; Edit picks its status.`,
          );
        }
        return { mutation: 'issueTransition', params: { key, statusId } };
      }
      case 'setField': {
        const params = fieldEdit(key, action.field ?? '', action.value ?? '');
        if (!params) {
          throw new Error(
            `Relay can’t set ${action.field || 'that field'} to “${action.value ?? ''}” itself; Edit opens ${key}.`,
          );
        }
        return { mutation: 'issueSetField', params };
      }
    }
  };

  /** Recorded: the write's own plan, wrapped to decide the proposal too. */
  const approvePlan = (id: string): UndoPlan | null => {
    const ask = waiting(id);
    const call = approval(ask);
    const inner = (
      deps.mutations()[call.mutation] as MutationImpl<unknown>
    ).undoable?.(call.params);
    // Publishing isn't undoable: it runs, and the proposal is decided.
    if (!inner) return null;
    return {
      label: inner.label,
      done: inner.done,
      capture: () => {
        const revert = inner.capture();
        return () => {
          revert();
          // The proposal waits again, so its item comes back with the undo.
          deps.rules.reopenAsk(id);
        };
      },
      apply: () => {
        inner.apply();
        deps.rules.resolveAsk(id, now());
      },
      afterUndo: { id: 'inbox.reveal', params: { ids: [id] } },
    };
  };

  const approve = (id: string) => {
    const call = approval(waiting(id));
    (deps.mutations()[call.mutation] as MutationImpl<unknown>).run(call.params);
    deps.rules.resolveAsk(id, now());
  };

  /** Dropped; a Create issue's draft, and its link, go with it. */
  const dismissPlan = (id: string): UndoPlan => {
    const ask = waiting(id);
    const draft =
      ask.action.do === 'propose' &&
      ask.action.kind === 'createIssue' &&
      deps.issues.byKeys([ask.issueKey]).has(ask.issueKey)
        ? ask.issueKey
        : null;
    const discard = draft
      ? impl('issueDraftDiscard').undoable?.({ keys: [draft] })
      : null;
    const target = draft && {
      threadId: ask.propose!.threadId,
      targetKind: 'issue',
      targetId: draft,
    };
    return {
      label: draft ? `Dismiss draft ${draft}` : 'Dismiss proposal',
      done: draft ? `Dismissed draft ${draft}` : 'Dismissed proposal',
      capture: () => {
        const revert = discard?.capture();
        const relink = target ? restoreLink(target) : undefined;
        return () => {
          revert?.();
          relink?.();
          deps.rules.reopenAsk(id);
        };
      },
      apply: () => {
        discard?.apply();
        if (target) repo.removeLink(target);
        deps.rules.resolveAsk(id, now());
      },
      afterUndo: { id: 'inbox.reveal', params: { ids: [id] } },
    };
  };

  return {
    mailLinkConfirm: {
      run: (target) => run(confirm(target)),
      undoable: confirm,
    },
    mailLinkDismiss: {
      run: (target) => run(dismiss(target)),
      undoable: dismiss,
    },
    mailLinkAdd: {
      run: (params) => run(linkAdd(params)),
      undoable: linkAdd,
    },
    mailMarkDone: {
      run: (params) => run(markDone(params)),
      undoable: markDone,
    },
    mailIssueDraft: {
      run: (params) => run(issueDraft(params)),
      undoable: issueDraft,
    },
    mailProposalApprove: {
      run: ({ id }) => approve(id),
      undoable: ({ id }) => approvePlan(id),
    },
    mailProposalDismiss: {
      run: ({ id }) => dismissPlan(id).apply(),
      undoable: ({ id }) => dismissPlan(id),
    },
  };
}
