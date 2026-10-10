// Mutation implementations, by registry name. Inbox mutations change local
// state only; they read the current inbox to know each item's signature.

import type { MutationName, MutationParams } from '../../shared/data/mutations';
import { emptyState, type InboxRepository } from '../db/inbox';
import type { BuiltInbox } from './inbox';

export type Mutations = {
  [M in MutationName]: (params: MutationParams<M>) => void;
};

export function createMutations(deps: {
  inbox: InboxRepository;
  current: () => BuiltInbox;
  now?: () => number;
}): Mutations {
  const now = deps.now ?? Date.now;
  const update = (
    ids: string[],
    change: (state: ReturnType<typeof emptyState>, built: BuiltInbox) => void,
  ) => {
    const built = deps.current();
    const states = deps.inbox.states();
    for (const id of ids) {
      if (!built.signatures.has(id)) continue;
      const state = states.get(id) ?? emptyState(id);
      change(state, built);
      deps.inbox.saveState(state);
    }
  };

  const markRead = (ids: string[]) =>
    update(ids, (state, built) => {
      state.readThrough = built.signatures.get(state.itemId) ?? null;
    });
  const markUnread = (ids: string[], from?: number) =>
    update(ids, (state) => {
      // One before the event, so the event itself counts as unread.
      state.readThrough = from === undefined ? 0 : from - 1;
    });
  const clear = (ids: string[], how: 'done' | 'dismissed') =>
    update(ids, (state, built) => {
      const label = built.labels.get(state.itemId);
      state.clearedThrough = built.signatures.get(state.itemId) ?? null;
      state.readThrough = state.clearedThrough;
      state.clearedAt = now();
      state.clearedHow = how;
      state.clearedLabel = label?.label ?? null;
      state.clearedText = label?.text ?? null;
      state.snoozedAt = null;
      state.snoozeUntil = null;
      state.snoozeCondition = null;
    });
  const listedIds = () => deps.current().items.map((item) => item.id);

  return {
    inboxMarkRead: ({ ids }) => markRead(ids),
    inboxMarkUnread: ({ ids, from }) => markUnread(ids, from),
    inboxMarkAll: ({ read }) =>
      read ? markRead(listedIds()) : markUnread(listedIds()),
    inboxClear: ({ ids, how }) => clear(ids, how),
    inboxClearAll: ({ onlyRead }) =>
      clear(
        deps
          .current()
          .items.filter((item) => !onlyRead || !item.unread)
          .map((item) => item.id),
        'done',
      ),
    inboxSnooze: ({ ids, until, condition }) =>
      update(ids, (state) => {
        state.snoozedAt = now();
        state.snoozeUntil = until ?? null;
        state.snoozeCondition = condition ?? null;
      }),
    inboxWake: ({ ids }) =>
      update(ids, (state) => {
        state.snoozedAt = null;
        state.snoozeUntil = null;
        state.snoozeCondition = null;
      }),
  };
}

/** Runs a mutation by name with its params. */
export function runMutation<M extends MutationName>(
  mutations: Mutations,
  mutation: M,
  params: MutationParams<M>,
) {
  (mutations[mutation] as (p: MutationParams<M>) => void)(params);
}
