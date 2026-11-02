// The turns in store `assistant.turns`: what each is doing while it's queued
// or running, and the last few finished. Rules and every window watch it.

import type { AssistantTurn } from '../../shared/assistant';
import type { FromWorker } from './protocol';

export type Turns = Record<string, AssistantTurn>;

/** Where the turns are held: the app's store, or anything like it. */
export interface TurnsCell {
  get(): Turns;
  set(turns: Turns): void;
}

export type TurnStore = ReturnType<typeof createTurnStore>;

/** Finished turns kept in the store; older ones are dropped. */
const KEEP_FINISHED = 20;

/** Whether a turn is still to answer: queued or running. */
export const isActive = (
  turn: AssistantTurn | undefined,
): turn is AssistantTurn =>
  turn?.state === 'queued' || turn?.state === 'running';

/** Drops the oldest finished turns past KEEP_FINISHED; active ones stay. */
export function pruneTurns(all: Turns): Turns {
  const finished = Object.values(all)
    .filter((turn) => turn.state !== 'queued' && turn.state !== 'running')
    .sort(
      (a, b) =>
        (b.endedAt ?? b.startedAt ?? b.queuedAt) -
        (a.endedAt ?? a.startedAt ?? a.queuedAt),
    );
  if (finished.length <= KEEP_FINISHED) return all;
  const kept = { ...all };
  for (const turn of finished.slice(KEEP_FINISHED)) delete kept[turn.id];
  return kept;
}

/** A turn with what the worker just reported on its way to the answer. */
export function withProgress(
  turn: AssistantTurn,
  reply: Extract<FromWorker, { type: 'step' | 'delta' | 'call' | 'callEnd' }>,
): AssistantTurn {
  switch (reply.type) {
    case 'step':
      return { ...turn, steps: [...turn.steps, reply.text] };
    case 'delta':
      return {
        ...turn,
        text: (reply.reset ? '' : (turn.text ?? '')) + reply.text,
        firstAt: turn.firstAt ?? Date.now(),
      };
    case 'call':
      return {
        ...turn,
        calls: [
          ...(turn.calls ?? []),
          {
            id: reply.id,
            name: reply.name,
            label: reply.label,
            input: reply.input,
            at: Date.now() - (turn.startedAt ?? turn.queuedAt),
          },
        ],
        firstAt: turn.firstAt ?? Date.now(),
      };
    case 'callEnd':
      return {
        ...turn,
        calls: (turn.calls ?? []).map((call) =>
          call.id === reply.id
            ? {
                ...call,
                output: reply.output,
                ms: reply.ms,
                ...(reply.failed ? { failed: true } : {}),
              }
            : call,
        ),
      };
  }
}

export function createTurnStore(cell: TurnsCell) {
  return {
    all: () => cell.get(),
    get: (id: string): AssistantTurn | undefined => cell.get()[id],
    add: (turn: AssistantTurn) =>
      cell.set(pruneTurns({ ...cell.get(), [turn.id]: turn })),
    update: (id: string, change: (turn: AssistantTurn) => AssistantTurn) => {
      const turn = cell.get()[id];
      if (turn) cell.set(pruneTurns({ ...cell.get(), [id]: change(turn) }));
    },
  };
}
