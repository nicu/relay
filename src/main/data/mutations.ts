// Mutation implementations, by registry name. Inbox mutations change local
// state only; they read the current inbox to know each item's signature.
//
// A mutation opts in to undo with `undoable`, which returns an `UndoPlan`
// (src/main/data/undo.ts) instead of writing. Inbox plans snapshot the
// `inbox_state` rows they touch and restore them on undo.

import {
  mutationTopics,
  type MutationName,
  type MutationParams,
} from '../../shared/data/mutations';
import type { Topic } from '../../shared/data/topics';
import { emptyState, type InboxRepository, type ItemState } from '../db/inbox';
import type { BuiltInbox } from './inbox';
import { combinePlans, type Revert, type UndoPlan } from './undo';
import { errorMessage } from '../../shared/errors';
import { errorRefs, type ErrorRecorder } from '../errors/log';

export interface MutationImpl<P> {
  run(params: P): void;
  /**
   * Present on undoable mutations: the same write as a plan the undo stack
   * runs, or null when it would change nothing (nothing is recorded).
   */
  undoable?(params: P): UndoPlan | null;
  /**
   * The topics it touches when what's stored decides them (an MCP request
   * runs its stored call), in place of `MUTATION_TOPICS`'. Read before it
   * runs.
   */
  topics?(params: P): Topic[];
}

export type Mutations = {
  [M in MutationName]: MutationImpl<MutationParams<M>>;
};

/** The inbox's own mutations; rule mutations live in rule-mutations.ts. */
export type InboxMutations = {
  [M in Extract<MutationName, `inbox${string}`>]: MutationImpl<
    MutationParams<M>
  >;
};

export function createMutations(deps: {
  inbox: InboxRepository;
  current: () => BuiltInbox;
  now?: () => number;
}): InboxMutations {
  const now = deps.now ?? Date.now;
  const update = (
    ids: string[],
    change: (state: ItemState, built: BuiltInbox) => void,
  ) => {
    const built = deps.current();
    const states = deps.inbox.states(ids);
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
  const snooze = (
    ids: string[],
    until: number | undefined,
    condition: MutationParams<'inboxSnooze'>['condition'],
  ) =>
    update(ids, (state) => {
      state.snoozedAt = now();
      state.snoozeUntil = until ?? null;
      state.snoozeCondition = condition ?? null;
    });
  const wake = (ids: string[]) =>
    update(ids, (state) => {
      state.snoozedAt = null;
      state.snoozeUntil = null;
      state.snoozeCondition = null;
    });
  const listed = () => deps.current().items;
  // Marking read only changes the unread ones; marking unread resets every
  // item to unread from its first event.
  const allTargets = (read: boolean) =>
    listed()
      .filter((item) => !read || item.unread)
      .map((item) => item.id);
  const clearTargets = (onlyRead?: boolean) =>
    listed()
      .filter((item) => !onlyRead || !item.unread)
      .map((item) => item.id);

  // Undo: the rows as they were (or their absence), put back on revert.
  const snapshot = (ids: string[]): Revert => {
    const states = deps.inbox.states(ids);
    const before = ids.map((id) => [id, states.get(id)] as const);
    return () => {
      for (const [id, state] of before) {
        if (state) deps.inbox.saveState(state);
        else deps.inbox.deleteState(id);
      }
    };
  };
  /** `ONE-12` for one item, `3 items` for several. */
  const subject = (ids: string[]) => {
    if (ids.length !== 1) return `${ids.length} items`;
    const built = deps.current();
    const item = [...built.items, ...built.snoozed].find(
      (i) => i.id === ids[0],
    );
    return item?.issue?.key ?? '1 item';
  };
  const plan = (
    rawIds: string[],
    phrase: (what: string) => [label: string, done: string],
    apply: (ids: string[]) => void,
    options: { reveal?: boolean } = {},
  ): UndoPlan | null => {
    const known = deps.current().signatures;
    const ids = [...new Set(rawIds)].filter((id) => known.has(id));
    if (ids.length === 0) return null;
    const [label, done] = phrase(subject(ids));
    return {
      label,
      done,
      capture: () => snapshot(ids),
      apply: () => apply(ids),
      afterUndo: options.reveal
        ? { id: 'inbox.reveal', params: { ids } }
        : undefined,
    };
  };
  const as = (state: string) => (what: string) =>
    [`Mark ${what} as ${state}`, `Marked ${what} as ${state}`] as [
      string,
      string,
    ];
  const howText = { done: 'done', dismissed: 'not mine' } as const;

  return {
    inboxMarkRead: {
      run: ({ ids }) => markRead(ids),
      undoable: ({ ids }) => plan(ids, as('read'), markRead),
    },
    inboxMarkUnread: {
      run: ({ ids, from }) => markUnread(ids, from),
      undoable: ({ ids, from }) =>
        plan(ids, as('unread'), (resolved) => markUnread(resolved, from)),
    },
    inboxMarkAll: {
      run: ({ read }) =>
        read ? markRead(allTargets(true)) : markUnread(allTargets(false)),
      undoable: ({ read }) =>
        read
          ? plan(allTargets(true), as('read'), markRead)
          : plan(allTargets(false), as('unread'), (ids) => markUnread(ids)),
    },
    inboxClear: {
      run: ({ ids, how }) => clear(ids, how),
      undoable: ({ ids, how }) =>
        plan(ids, as(howText[how]), (resolved) => clear(resolved, how), {
          reveal: true,
        }),
    },
    inboxClearAll: {
      run: ({ onlyRead }) => clear(clearTargets(onlyRead), 'done'),
      undoable: ({ onlyRead }) =>
        plan(clearTargets(onlyRead), as('done'), (ids) => clear(ids, 'done')),
    },
    inboxSnooze: {
      run: ({ ids, until, condition }) => snooze(ids, until, condition),
      undoable: ({ ids, until, condition }) =>
        plan(
          ids,
          (what) => [`Snooze ${what}`, `Snoozed ${what}`],
          (resolved) => snooze(resolved, until, condition),
          { reveal: true },
        ),
    },
    inboxWake: {
      run: ({ ids }) => wake(ids),
      undoable: ({ ids }) =>
        plan(
          ids,
          (what) => [`Bring back ${what}`, `Brought back ${what}`],
          wake,
        ),
    },
  };
}

/** Records an undoable write instead of running it (see `features/undo.ts`). */
export type RecordUndo = (plan: UndoPlan, topics: Topic[]) => void;

/**
 * Runs a mutation by name with its params. With `record` (writes the user
 * started in the app), an undoable mutation goes through the undo stack;
 * without it (MCP, background work) it simply runs and is never recorded.
 */
/**
 * A write by name, as any caller makes it: the mutation runs, and what it
 * touched is announced. `record`: it's the user's own action, an undo step.
 */
/**
 * Local state that goes with a write and comes back with its undo, as one
 * step (a rule's ask, resolved by the change it asked for).
 */
export interface WriteAlso {
  apply(): void;
  revert(): void;
  /** Topics it changes, announced with the write's. */
  topics: Topic[];
}

type WriteOne = <M extends MutationName>(
  mutation: M,
  params: MutationParams<M>,
  options: { record: boolean; also?: WriteAlso },
) => void;

/** A write, and `all` for several as one (`WriteAll`). */
export type Write = WriteOne & { all: WriteAll };

/** One write by name, of several made together. */
export type WriteCall = {
  [M in MutationName]: { mutation: M; params: MutationParams<M> };
}[MutationName];

/** How each of several writes went: made, nothing to change, or why not. */
export type WriteResult = 'written' | 'unchanged' | { error: string };

/**
 * Several writes made together (a change to a selection): one the app can't
 * make says why and the others still go; recorded, those that change
 * something are one undo step, named by `step` from how many they are.
 */
export type WriteAll = (
  calls: readonly WriteCall[],
  options: {
    record: boolean;
    step: (count: number) => Pick<UndoPlan, 'label' | 'done'>;
  },
) => WriteResult[];

/** The plan with `also` done in its step and put back by its undo. */
const withAlso = (plan: UndoPlan, also: WriteAlso): UndoPlan => ({
  ...plan,
  capture: () => {
    const revert = plan.capture();
    return () => {
      revert();
      also.revert();
    };
  },
  apply: () => {
    plan.apply();
    also.apply();
  },
});

/** The topics a write touches: the mutation's own say, else the registry's. */
export function writeTopics<M extends MutationName>(
  mutations: Mutations,
  mutation: M,
  params: MutationParams<M>,
): Topic[] {
  const impl = mutations[mutation] as MutationImpl<MutationParams<M>>;
  return impl.topics?.(params) ?? mutationTopics(mutation, params);
}

export function createWrite(
  mutations: Mutations,
  recordUndo: RecordUndo,
  changed: (topics: Topic[]) => void,
  /** Where a write that fails is recorded, once, whoever made it. */
  errors?: Pick<ErrorRecorder, 'record' | 'recovered'>,
): Write {
  const failed = (mutation: MutationName, error: unknown) =>
    errors?.record({
      source: 'data',
      command: mutation,
      message: errorMessage(error),
      ref: errorRefs.mutation(mutation),
    });
  const worked = (mutation: MutationName) =>
    errors?.recovered(errorRefs.mutation(mutation));

  const writeOne: WriteOne = (mutation, params, { record, also }) => {
    const touched = [
      ...writeTopics(mutations, mutation, params),
      ...(also?.topics ?? []),
    ];
    // Recorded, `also` rides in the step; otherwise it runs after the write.
    let recorded = false;
    const undo: RecordUndo | undefined = record
      ? (plan, topics) => {
          recorded = true;
          recordUndo(also ? withAlso(plan, also) : plan, topics);
        }
      : undefined;
    runMutation(mutations, mutation, params, touched, undo);
    if (also && !recorded) also.apply();
    changed(touched);
  };
  const write: WriteOne = (mutation, params, options) => {
    try {
      writeOne(mutation, params, options);
    } catch (error) {
      failed(mutation, error);
      throw error;
    }
    worked(mutation);
  };

  const all: WriteAll = (calls, { record, step }) => {
    const plans: UndoPlan[] = [];
    const touched: Topic[] = [];
    const planned: number[] = [];
    const results = calls.map(({ mutation, params }, index): WriteResult => {
      const impl = mutations[mutation] as MutationImpl<typeof params>;
      const topics = writeTopics(mutations, mutation, params);
      try {
        if (record && impl.undoable) {
          const plan = impl.undoable(params);
          if (!plan) return 'unchanged';
          plans.push(plan);
          planned.push(index);
        } else impl.run(params);
      } catch (error) {
        failed(mutation, error);
        return { error: errorMessage(error) };
      }
      touched.push(...topics);
      return 'written';
    });
    if (plans.length > 0) {
      try {
        recordUndo(combinePlans(plans, step(plans.length)), touched);
      } catch (error) {
        // One transaction: none of the step was made.
        for (const index of planned) {
          results[index] = { error: errorMessage(error) };
          failed(calls[index].mutation, error);
        }
      }
    }
    if (touched.length > 0) changed(touched);
    return results;
  };

  return Object.assign(write, { all });
}

export function runMutation<M extends MutationName>(
  mutations: Mutations,
  mutation: M,
  params: MutationParams<M>,
  topics: Topic[],
  record?: RecordUndo,
) {
  const impl = mutations[mutation] as MutationImpl<MutationParams<M>>;
  const plan = record && impl.undoable?.(params);
  if (plan) record(plan, topics);
  else impl.run(params);
}
