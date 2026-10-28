// Mail's mutations, by registry name (docs/plans/email.md › Linking):
// confirming or dismissing a thread's link. Local only (a link never
// reaches Jira), undoable by putting the link's state back.

import type { MutationName, MutationParams } from '../../shared/data/mutations';
import type { MailLinkState, MailLinkTarget } from '../../shared/mail';
import type { Database } from '../db/database';
import { createMailRepository } from '../db/mail';
import type { MutationImpl } from './mutations';
import type { UndoPlan } from './undo';

type MailMutationName = Extract<MutationName, `mail${string}`>;

export type MailMutations = {
  [M in MailMutationName]: MutationImpl<MutationParams<M>>;
};

export function createMailMutations(deps: { db: Database }): MailMutations {
  const repo = createMailRepository(deps.db);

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

  return {
    mailLinkConfirm: {
      run: (target) => run(confirm(target)),
      undoable: confirm,
    },
    mailLinkDismiss: {
      run: (target) => run(dismiss(target)),
      undoable: dismiss,
    },
  };
}
