// One way main and a utility process talk (docs/plans/foundations.md ›
// Phase 6): a channel names the requests each side answers and the events
// each side tells. A request has an id, can be cancelled and time out, and
// fails with `{ message, ref }`, redacted before it crosses; an event is
// told and not answered. When its process exits, the host closes the
// channel: what's waiting fails, what's running is aborted, and the host
// decides whether to start it again. Electron-free: either end is a port
// (`processPort` for main, `parentPort` in the process), so tests fake one.

import { errorMessage, redactErrorText } from '../../shared/errors';

/** What one side answers and tells: request name → (input) => output; event name → payload. */
export interface ChannelSide {
  requests: Record<string, (input: never) => unknown>;
  events: Record<string, unknown>;
}

/**
 * A channel between main and one kind of utility process: its name, and,
 * as types only, what each side answers and tells.
 */
export interface ChannelDefinition<
  Main extends ChannelSide,
  Process extends ChannelSide,
> {
  name: string;
  /** Types only: never read. */
  readonly sides?: { main: Main; process: Process };
}

export const defineChannel = <
  Main extends ChannelSide,
  Process extends ChannelSide,
>(
  name: string,
): ChannelDefinition<Main, Process> => ({ name });

/** A failure as it crosses: its text redacted, and the error log's ref. */
export interface ChannelFailure {
  message: string;
  ref?: string;
}

/** What crosses the port. */
export type ChannelMessage =
  | {
      channel: string;
      kind: 'request';
      id: number;
      name: string;
      input: unknown;
    }
  | { channel: string; kind: 'answer'; id: number; ok: true; value: unknown }
  | {
      channel: string;
      kind: 'answer';
      id: number;
      ok: false;
      failure: ChannelFailure;
    }
  | { channel: string; kind: 'cancel'; id: number }
  | { channel: string; kind: 'event'; name: string; payload: unknown };

/** Either end's port: sends a message, hears each one (with ports moved along). */
export interface ChannelPort {
  send(message: ChannelMessage, transfer?: unknown[]): void;
  listen(hear: (message: unknown, ports: unknown[]) => void): void;
}

/** Main's end: a utility process as `utilityProcess.fork` gives it. */
export function processPort(child: {
  postMessage(message: unknown, transfer?: never[]): void;
  on(event: 'message', listener: (message: unknown) => void): unknown;
}): ChannelPort {
  return {
    send: (message, transfer) =>
      child.postMessage(message, transfer as never[] | undefined),
    listen: (hear) => void child.on('message', (message) => hear(message, [])),
  };
}

/** The process's end: `process.parentPort`. */
export function parentPort(port: {
  postMessage(message: unknown, transfer?: never[]): void;
  on(
    event: 'message',
    listener: (event: { data: unknown; ports?: unknown[] }) => void,
  ): unknown;
}): ChannelPort {
  return {
    send: (message, transfer) =>
      port.postMessage(message, transfer as never[] | undefined),
    listen: (hear) =>
      void port.on('message', (event) => hear(event.data, event.ports ?? [])),
  };
}

type Input<F> = F extends (input: infer I) => unknown ? I : never;
type Output<F> = F extends (input: never) => infer O ? Awaited<O> : never;

/** What a handler is given beside its input. */
export interface Asked {
  /** Aborted when the asker cancels, gives up, or the channel closes. */
  signal: AbortSignal;
}

/** The requests one side answers, each a function of its input. */
export type Handlers<Side extends ChannelSide> = {
  [K in keyof Side['requests']]: (
    input: Input<Side['requests'][K]>,
    asked: Asked,
  ) => Output<Side['requests'][K]> | Promise<Output<Side['requests'][K]>>;
};

/** What one side hears of the other's events, each with any ports moved along. */
export type Listeners<Side extends ChannelSide> = {
  [K in keyof Side['events']]?: (
    payload: Side['events'][K],
    ports: unknown[],
  ) => void;
};

export interface RequestOptions {
  /** Given up after this long: it fails, and the other side is told to stop. */
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** An error a request failed with: the other side's, a timeout, a close. */
export class ChannelError extends Error {
  readonly ref?: string;
  /** It took longer than its `timeoutMs`. */
  readonly timedOut: boolean;
  constructor(
    message: string,
    options: { ref?: string; timedOut?: boolean } = {},
  ) {
    super(message);
    this.name = 'ChannelError';
    this.ref = options.ref;
    this.timedOut = options.timedOut ?? false;
  }
}

export interface Channel<Mine extends ChannelSide, Theirs extends ChannelSide> {
  /** Asks the other side; its answer, or why it failed. */
  request<K extends keyof Theirs['requests'] & string>(
    name: K,
    input: Input<Theirs['requests'][K]>,
    options?: RequestOptions,
  ): Promise<Output<Theirs['requests'][K]>>;
  /** Tells the other side, moving `transfer` (ports) along. */
  tell<K extends keyof Mine['events'] & string>(
    name: K,
    payload: Mine['events'][K],
    transfer?: unknown[],
  ): void;
  /**
   * Its process is gone (or going): what's waiting fails with `reason`,
   * what's running is aborted, and nothing more is sent or heard.
   */
  close(reason: string): void;
  /** Requests waiting for an answer. */
  waiting(): number;
}

const failureOf = (error: unknown): ChannelFailure => {
  const ref =
    error && typeof error === 'object' && 'ref' in error
      ? (error as { ref?: unknown }).ref
      : undefined;
  return {
    message: redactErrorText(errorMessage(error)),
    ...(typeof ref === 'string' ? { ref } : {}),
  };
};

const isMessage = (value: unknown, channel: string): value is ChannelMessage =>
  !!value &&
  typeof value === 'object' &&
  (value as { channel?: unknown }).channel === channel &&
  typeof (value as { kind?: unknown }).kind === 'string';

function open<Mine extends ChannelSide, Theirs extends ChannelSide>(
  channel: string,
  port: ChannelPort,
  handlers: Handlers<Mine>,
  listeners: Listeners<Theirs>,
): Channel<Mine, Theirs> {
  let next = 0;
  let closed: string | null = null;
  const waiting = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: ChannelError) => void }
  >();
  const running = new Map<number, AbortController>();

  const send = (message: ChannelMessage, transfer?: unknown[]) => {
    if (closed === null) port.send(message, transfer);
  };

  const answer = async (id: number, name: string, input: unknown) => {
    const handler = (handlers as Record<string, Handlers<Mine>[string]>)[name];
    const controller = new AbortController();
    running.set(id, controller);
    try {
      if (!handler) throw new Error(`Unknown request: ${name}`);
      const value = await handler(input as never, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted)
        send({ channel, kind: 'answer', id, ok: true, value: value ?? null });
    } catch (error) {
      if (!controller.signal.aborted)
        send({
          channel,
          kind: 'answer',
          id,
          ok: false,
          failure: failureOf(error),
        });
    } finally {
      running.delete(id);
    }
  };

  port.listen((message, ports) => {
    if (closed !== null || !isMessage(message, channel)) return;
    switch (message.kind) {
      case 'request':
        void answer(message.id, message.name, message.input);
        return;
      case 'answer': {
        const entry = waiting.get(message.id);
        if (!entry) return;
        waiting.delete(message.id);
        if (message.ok) entry.resolve(message.value);
        else
          entry.reject(
            new ChannelError(message.failure.message, {
              ref: message.failure.ref,
            }),
          );
        return;
      }
      case 'cancel':
        running.get(message.id)?.abort();
        return;
      case 'event': {
        const listener = (
          listeners as Record<
            string,
            ((payload: unknown, ports: unknown[]) => void) | undefined
          >
        )[message.name];
        listener?.(message.payload, ports);
        return;
      }
    }
  });

  return {
    request(name, input, options = {}) {
      return new Promise((resolve, reject) => {
        if (closed !== null) {
          reject(new ChannelError(closed));
          return;
        }
        const id = ++next;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const giveUp = (error: ChannelError) => {
          if (!waiting.has(id)) return;
          waiting.delete(id);
          send({ channel, kind: 'cancel', id });
          settle();
          reject(error);
        };
        const onAbort = () => giveUp(new ChannelError(`${name} was cancelled`));
        const settle = () => {
          if (timer) clearTimeout(timer);
          options.signal?.removeEventListener('abort', onAbort);
        };
        waiting.set(id, {
          resolve: (value) => {
            settle();
            resolve(value as never);
          },
          reject: (error) => {
            settle();
            reject(error);
          },
        });
        if (options.timeoutMs !== undefined)
          timer = setTimeout(
            () =>
              giveUp(
                new ChannelError(
                  `${name} took longer than ${Math.round(options.timeoutMs! / 1000)}s`,
                  { timedOut: true },
                ),
              ),
            options.timeoutMs,
          );
        if (options.signal?.aborted) {
          onAbort();
          return;
        }
        options.signal?.addEventListener('abort', onAbort);
        try {
          port.send({ channel, kind: 'request', id, name, input });
        } catch (error) {
          waiting.delete(id);
          settle();
          reject(new ChannelError(errorMessage(error)));
        }
      });
    },
    tell(name, payload, transfer) {
      send({ channel, kind: 'event', name, payload }, transfer);
    },
    close(reason) {
      if (closed !== null) return;
      closed = reason;
      for (const controller of running.values()) controller.abort();
      running.clear();
      const pending = [...waiting.values()];
      waiting.clear();
      for (const { reject } of pending) reject(new ChannelError(reason));
    },
    waiting: () => waiting.size,
  };
}

type MainOf<D> = D extends ChannelDefinition<infer M, ChannelSide> ? M : never;
type ProcessOf<D> =
  D extends ChannelDefinition<ChannelSide, infer P> ? P : never;

/** Main's end of a channel `D`, as a host keeps it. */
export type MainChannel<D> = Channel<MainOf<D>, ProcessOf<D>>;

/** The process's end of a channel `D`. */
export type ProcessChannel<D> = Channel<ProcessOf<D>, MainOf<D>>;

/** Main's end of `definition` on `port`: it answers main's requests, hears the process's events. */
export function mainEnd<D extends ChannelDefinition<ChannelSide, ChannelSide>>(
  definition: D,
  port: ChannelPort,
  handlers: Handlers<MainOf<D>>,
  listeners: Listeners<ProcessOf<D>> = {},
): MainChannel<D> {
  return open(definition.name, port, handlers, listeners);
}

/** The process's end of `definition` on `port`. */
export function processEnd<
  D extends ChannelDefinition<ChannelSide, ChannelSide>,
>(
  definition: D,
  port: ChannelPort,
  handlers: Handlers<ProcessOf<D>>,
  listeners: Listeners<MainOf<D>> = {},
): ProcessChannel<D> {
  return open(definition.name, port, handlers, listeners);
}
