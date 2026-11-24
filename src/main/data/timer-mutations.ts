// Timers (docs/plans/playbooks.md › Timers): one entry per issue per day,
// local only, undone by putting the entries back as they were. Nothing
// reaches Jira: time does once its timesheet draft is accepted. Each start
// and stop is kept behind the entries (`timer_events`), never undone: it
// says what happened.

import type { MutationName, MutationParams } from '../../shared/data/mutations';
import { isIssueKey } from '../../shared/issue-key';
import {
  entrySeconds,
  newTimerId,
  timerBoundsProblem,
  timersLabel,
  type TimerEntry,
  type TimerEvent,
} from '../../shared/timers';
import type { TimerRepository } from '../db/timers';
import type { MutationImpl } from './mutations';
import type { UndoPlan } from './undo';
import { dayOf } from '../../shared/calendar';

type TimerMutationName = Extract<MutationName, `timer${string}`>;

export type TimerMutations = {
  [M in TimerMutationName]: MutationImpl<MutationParams<M>>;
};

/** What a write changes: these entries before, these after (missing: gone). */
interface Change {
  before: TimerEntry[];
  after: TimerEntry[];
  /** Starts and stops it makes, kept once applied. */
  events?: TimerEvent[];
}

export function createTimerMutations(deps: {
  timers: TimerRepository;
  newId?: () => string;
  now?: () => number;
}): TimerMutations {
  const { timers } = deps;
  const newId = deps.newId ?? newTimerId;
  const now = deps.now ?? Date.now;

  const write = ({ before, after, events }: Change) => {
    const kept = new Set(after.map((entry) => entry.id));
    timers.remove(
      before.filter((entry) => !kept.has(entry.id)).map((entry) => entry.id),
    );
    timers.put(after);
    if (events?.length) timers.log(events);
  };

  /** Writes `change`, and puts its `before` back on undo. */
  const plan = (
    change: Change,
    words: { label: string; done: string },
  ): UndoPlan => ({
    ...words,
    capture: () => {
      const ids = [...change.before, ...change.after].map((one) => one.id);
      const before = timers.byIds(ids);
      return () => write({ before: change.after, after: before });
    },
    apply: () => write(change),
  });

  const keyOf = (key: string) => {
    const upper = key.trim().toUpperCase();
    if (!isIssueKey(upper)) throw new Error(`${key} isn't an issue's key.`);
    return upper;
  };

  const checked = (entry: TimerEntry, at: number) => {
    const problem = timerBoundsProblem(
      entry.startedAt,
      entrySeconds(entry, at),
      at,
    );
    if (problem) throw new Error(problem);
  };

  /** An entry stopped at `at`: what ran added to what it held. */
  const stoppedAt = (entry: TimerEntry, at: number): TimerEntry => ({
    ...entry,
    seconds: entrySeconds(entry, Math.max(at, entry.runningSince ?? at)),
    runningSince: null,
  });

  const stopEvent = (entry: TimerEntry, at: number): TimerEvent => ({
    entryId: entry.id,
    issueKey: entry.issueKey,
    kind: 'stop',
    at,
  });

  const started = (params: MutationParams<'timerStart'>): Change | null => {
    const key = keyOf(params.key);
    const at = params.at ?? now();
    if (at > now()) throw new Error("A timer can't start in the future.");
    const running = timers.running();
    const others = params.stopOthers
      ? running.filter((entry) => entry.issueKey !== key)
      : [];
    const stops = others.map((entry) => stoppedAt(entry, at));
    const events = others.map((entry) => stopEvent(entry, at));
    if (running.some((entry) => entry.issueKey === key)) {
      return stops.length ? { before: others, after: stops, events } : null;
    }
    // Its entry for the day runs again, unless its time went into a draft:
    // then the rest of the day is a new entry.
    const today = timers
      .onDay(key, dayOf(at))
      .filter((entry) => !entry.draftId)
      .at(-1);
    const entry: TimerEntry = today
      ? { ...today, runningSince: at, hidden: false }
      : {
          id: params.id ?? newId(),
          issueKey: key,
          day: dayOf(at),
          startedAt: at,
          seconds: 0,
          runningSince: at,
          source: params.source ?? 'manual',
        };
    if (params.from) entry.startedFrom = params.from;
    return {
      before: [...others, ...(today ? [today] : [])],
      after: [...stops, entry],
      events: [
        ...events,
        {
          entryId: entry.id,
          issueKey: key,
          kind: 'start',
          at,
          ...(params.from ? { from: params.from } : {}),
        },
      ],
    };
  };

  const stopped = ({ ids, at }: MutationParams<'timerStop'>): Change | null => {
    const when = at ?? now();
    const before = timers
      .byIds(ids)
      .filter((entry) => entry.runningSince !== null);
    if (!before.length) return null;
    return {
      before,
      after: before.map((entry) => stoppedAt(entry, when)),
      events: before.map((entry) => stopEvent(entry, when)),
    };
  };

  const adjusted = (params: MutationParams<'timerAdjust'>): Change | null => {
    const before = timers.get(params.id);
    if (!before) throw new Error('That timer no longer exists.');
    const at = now();
    const after: TimerEntry = {
      ...before,
      ...(params.startedAt !== undefined
        ? { startedAt: params.startedAt, day: dayOf(params.startedAt) }
        : {}),
      // A running one holds this much now, and runs on from here.
      ...(params.seconds !== undefined
        ? {
            seconds: Math.max(0, Math.round(params.seconds)),
            runningSince: before.runningSince === null ? null : at,
          }
        : {}),
    };
    checked(after, at);
    if (
      after.startedAt === before.startedAt &&
      entrySeconds(after, at) === entrySeconds(before, at)
    ) {
      return null;
    }
    return { before: [before], after: [after] };
  };

  const discarded = ({
    ids,
  }: MutationParams<'timerDiscard'>): Change | null => {
    const before = timers.byIds(ids);
    return before.length ? { before, after: [] } : null;
  };

  const hidden = ({ key }: MutationParams<'timerHide'>): Change | null => {
    const before = timers
      .onDay(keyOf(key), dayOf(now()))
      .filter((entry) => entry.runningSince === null && !entry.hidden);
    if (!before.length) return null;
    return {
      before,
      after: before.map((entry) => ({ ...entry, hidden: true })),
    };
  };

  const added = (params: MutationParams<'timerAdd'>): Change => {
    const key = keyOf(params.key);
    const seconds = Math.max(0, Math.round(params.seconds));
    const day = dayOf(params.startedAt);
    const today = timers
      .onDay(key, day)
      .filter((entry) => !entry.draftId)
      .at(-1);
    const entry: TimerEntry = today
      ? {
          ...today,
          startedAt: Math.min(today.startedAt, params.startedAt),
          seconds: today.seconds + seconds,
        }
      : {
          id: params.id ?? newId(),
          issueKey: key,
          day,
          startedAt: params.startedAt,
          seconds,
          runningSince: null,
          source: 'manual',
          startedFrom: 'timesheet',
        };
    checked(entry, now());
    return { before: today ? [today] : [], after: [entry] };
  };

  /** A mutation from its change and its words. */
  const of = <P>(
    change: (params: P) => Change | null,
    words: (made: Change, params: P) => { label: string; done: string },
  ): MutationImpl<P> => ({
    run: (params) => {
      const made = change(params);
      if (made) write(made);
    },
    undoable: (params) => {
      const made = change(params);
      return made && plan(made, words(made, params));
    },
  });

  const keyIn = (made: Change) =>
    timersLabel(made.after.length ? made.after : made.before);

  return {
    timerStart: of(started, (made, params) => {
      const key = keyOf(params.key);
      const others = made.before.filter((one) => one.issueKey !== key);
      const switched = others.length ? `; stopped ${timersLabel(others)}` : '';
      return {
        label: `Start timer on ${key}`,
        done: `Started timer on ${key}${switched}`,
      };
    }),
    timerStop: of(stopped, (made) => ({
      label: `Stop timer on ${keyIn(made)}`,
      done: `Stopped timer on ${keyIn(made)}`,
    })),
    timerAdjust: of(adjusted, (made) => ({
      label: `Adjust timer on ${keyIn(made)}`,
      done: `Adjusted timer on ${keyIn(made)}`,
    })),
    timerDiscard: of(discarded, (made) => ({
      label: `Discard timer on ${keyIn(made)}`,
      done: `Discarded timer on ${keyIn(made)}`,
    })),
    timerHide: of(hidden, (made) => ({
      label: `Remove ${keyIn(made)} from Timers`,
      done: `Removed ${keyIn(made)} from Timers`,
    })),
    timerAdd: of(added, (made) => ({
      label: `Add time on ${keyIn(made)}`,
      done: `Added time on ${keyIn(made)}`,
    })),
  };
}
