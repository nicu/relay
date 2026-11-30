// The Assistant's worker as a test plays it (docs/testing.md): main talks
// to it on the real channel (ASSISTANT_CHANNEL), its own end the worker's
// (`processEnd`), and the test says what the model does: its steps, the
// data tools it calls, how the turn ends. The Assistant's tests use it, and
// the headless test app forks it for every turn (src/test/electron.ts).

import { processEnd, type ChannelPort } from '../main/core/channel';
import {
  ASSISTANT_CHANNEL,
  type StartTurn,
  type ToolAnswer,
  type TurnEnding,
  type TurnProgress,
} from '../main/assistant/protocol';
import type { TurnWorker } from '../main/assistant/turn-runner';

/** What main asked or told the worker, or answered it, in the order it came. */
type Heard =
  | ({ type: 'turn' } & StartTurn)
  | { type: 'cancel' }
  | { type: 'stop' }
  | ({ type: 'toolAnswer'; callId: string } & ToolAnswer);

/** What the test has the worker say: progress, an ending, or a data tool to run. */
type Said =
  | TurnProgress
  | TurnEnding
  | { type: 'tool'; callId: string; name: string; input: unknown };

/**
 * The model's end of a turn: the test says what it answers. Main talks to
 * it on the real channel; its own end is the worker's (`processEnd`).
 */
export class FakeWorker implements TurnWorker {
  sent: Heard[] = [];
  killed = false;
  /** Whether `postMessage` throws: the worker is gone. */
  gone = false;
  private toMain: ((message: unknown) => void)[] = [];
  private toWorker: ((message: unknown, ports: unknown[]) => void)[] = [];
  private exits: (() => void)[] = [];
  /** The running turn's answer, once the test says how it ended. */
  private ending: ((ending: TurnEnding) => void) | null = null;
  private main = processEnd(
    ASSISTANT_CHANNEL,
    {
      send: (message) => this.toMain.forEach((hear) => hear(message)),
      listen: (hear) => void this.toWorker.push(hear),
    } satisfies ChannelPort,
    {
      turn: (turn, { signal }) => {
        this.sent.push({ type: 'turn', ...turn });
        signal.addEventListener('abort', () =>
          this.sent.push({ type: 'cancel' }),
        );
        return new Promise<TurnEnding>((resolve) => {
          this.ending = resolve;
        });
      },
    },
    { stop: () => void this.sent.push({ type: 'stop' }) },
  );

  on(event: 'message', listener: (message: unknown) => void): void;
  on(event: 'exit', listener: () => void): void;
  on(event: string, listener: (message: unknown) => void) {
    if (event === 'message') this.toMain.push(listener);
    else this.exits.push(listener as () => void);
  }
  once(_event: 'exit', listener: () => void) {
    this.exits.push(listener);
  }
  postMessage(message: unknown) {
    if (this.gone) throw new Error('gone');
    for (const hear of this.toWorker) hear(message, []);
  }
  kill() {
    this.killed = true;
  }

  /** The turn it runs now: a kept worker runs several, one after another. */
  get turn() {
    return this.sent.findLast(
      (m): m is Extract<Heard, { type: 'turn' }> => m.type === 'turn',
    )!;
  }
  get stopped() {
    return this.sent.some((m) => m.type === 'stop');
  }
  /** Main cancelled the turn it was running (Stop, its time limit). */
  get cancelled() {
    return this.sent.some((m) => m.type === 'cancel');
  }
  say(said: Said) {
    if (said.type === 'tool') {
      const { callId, name, input } = said;
      void this.main.request('tool', { name, input }).then(
        (answer) => this.sent.push({ type: 'toolAnswer', callId, ...answer }),
        () => undefined,
      );
    } else if (['step', 'delta', 'call', 'callEnd'].includes(said.type))
      this.main.tell('progress', said as TurnProgress);
    else {
      // The turn's answer: main hears it once its promise settles (`flush`).
      this.ending?.(said as TurnEnding);
      this.ending = null;
    }
  }
  exit() {
    for (const listener of this.exits) listener();
  }
  answer(
    text: string,
    more: Partial<Extract<TurnEnding, { type: 'done' }>> = {},
  ) {
    this.say({
      type: 'done',
      text,
      files: [],
      repos: [],
      commits: [],
      changed: [],
      toolCalls: [],
      toolMs: 0,
      modelCalls: 1,
      ...more,
    });
  }
}
