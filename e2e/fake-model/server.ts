// A fake OpenAI-compatible model server the real app talks to over HTTP in
// end-to-end tests and the Guide's screenshots (docs/testing.md › The
// Assistant's model), like the fake Jira: on 127.0.0.1, only the routes the
// app calls, every request recorded. It answers from a script, never from a
// model: each streamed request takes the next answer, which is words or tool
// calls, streamed as the AI SDK's openai-compatible provider reads them
// (server-sent chat completion chunks, then `[DONE]`). A tool call goes back
// to the app, which runs the tool and asks again with its result: that ask
// takes the next answer. Given the fake Jira's origin, it passes on
// everything outside `/v1/` to it (see the constructor).

import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A tool call the model makes: a tool the request offered, and its input. */
export interface ScriptedCall {
  name: string;
  input: Record<string, unknown>;
}

/** One answer: words, or tool calls (the app answers them with a new request). */
export type Answer = string | { calls: ScriptedCall[] };

/** A chat completion request, as the app sent it. */
export interface ModelRequest {
  model: string;
  stream: boolean;
  messages: { role: string; content: unknown }[];
  /** The tools offered, by name. */
  tools: string[];
  body: Record<string, unknown>;
}

/** What answers a request: a fixed answer, or one made from the request. */
export type Script = Answer | ((request: ModelRequest) => Answer);

/** The model's id, as Test lists it and the answers' footers name it. */
export const MODEL = 'qwen3-coder-30b';

/** Words per streamed chunk: the answer arrives as a model writes it. */
const WORDS_PER_CHUNK = 4;

export class FakeModel {
  /** Every chat completion request, warm-ups left out. */
  readonly requests: ModelRequest[] = [];
  /** What went wrong: a request with no answer left, a call to a tool not offered. */
  readonly problems: string[] = [];
  private queue: Script[] = [];
  private server = http.createServer(
    (request, response) => void this.handle(request, response),
  );
  private calls = 0;
  origin = '';
  /**
   * How long it takes: before the first words (or calls), and between
   * chunks. Instant by default; a screenshot's answer can say "first words
   * after 0.6s", as a model would.
   */
  pace = { firstMs: 0, chunkMs: 0 };

  /**
   * `jira`: the fake Jira's origin, to pass on whatever isn't the model's
   * (`/v1/…`). Demo mode's main process reaches only the fake Jira's origin
   * (docs/security.md), so serving both from one lets main's Test and
   * warm-up reach the model too, as the Assistant's worker does.
   */
  constructor(private readonly jira: string | null = null) {}

  /** The base URL the app's Endpoint is set to. */
  get baseUrl() {
    return `${this.origin}/v1`;
  }

  /**
   * `port`: one to try first, so a shot of Settings shows the same endpoint
   * each run; another free one when it's taken.
   */
  async start(port = 0) {
    await new Promise<void>((resolve, reject) => {
      const retry = (error: NodeJS.ErrnoException) => {
        if (error.code !== 'EADDRINUSE' || port === 0) return reject(error);
        this.server.listen(0, '127.0.0.1', resolve);
      };
      this.server.once('error', retry);
      this.server.listen(port, '127.0.0.1', () => {
        this.server.off('error', retry);
        resolve();
      });
    });
    const { port: bound } = this.server.address() as AddressInfo;
    this.origin = `http://127.0.0.1:${bound}`;
    return this;
  }

  async stop() {
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }

  /** Queues answers, one per streamed request, in order. */
  answer(...scripts: Script[]) {
    this.queue.push(...scripts);
    return this;
  }

  /** How many scripted answers are still waiting. */
  get pending() {
    return this.queue.length;
  }

  private async handle(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url ?? '/', this.origin);
    if (this.jira && !url.pathname.startsWith('/v1/')) {
      return this.pass(request, response, this.jira);
    }
    if (request.method === 'GET' && url.pathname === '/v1/models') {
      return json(response, {
        object: 'list',
        data: [{ id: MODEL, object: 'model', owned_by: 'relay-guides' }],
      });
    }
    if (request.method === 'POST' && url.pathname === '/v1/chat/completions') {
      const body = await readJson(request);
      // The warm-up (one token, not streamed) loads the model: no answer.
      if (body.stream !== true) {
        return json(response, completion(String(body.model), 'Hi'));
      }
      const asked: ModelRequest = {
        model: String(body.model),
        stream: true,
        messages: Array.isArray(body.messages) ? body.messages : [],
        tools: Array.isArray(body.tools)
          ? body.tools.map(
              (tool: { function?: { name?: string } }) =>
                tool.function?.name ?? '',
            )
          : [],
        body,
      };
      this.requests.push(asked);
      return this.stream(response, asked);
    }
    this.problems.push(`no route for ${request.method} ${url.pathname}`);
    response.writeHead(501).end();
  }

  /** Passes a request on to `origin` as it came, and its answer back. */
  private pass(
    request: IncomingMessage,
    response: ServerResponse,
    origin: string,
  ) {
    const target = new URL(request.url ?? '/', origin);
    const onward = http.request(
      target,
      {
        method: request.method,
        headers: { ...request.headers, host: target.host },
      },
      (answer) => {
        response.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(response);
      },
    );
    onward.on('error', () => response.destroy());
    request.pipe(onward);
  }

  private async stream(response: ServerResponse, asked: ModelRequest) {
    const next = this.queue.shift();
    let answer: Answer;
    if (next === undefined) {
      this.problems.push(
        `no answer scripted for request ${this.requests.length}`,
      );
      answer = 'The fake model has no answer scripted for this.';
    } else {
      answer = typeof next === 'function' ? next(asked) : next;
    }
    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    const id = `chatcmpl-${this.requests.length}`;
    const send = (
      delta: Record<string, unknown>,
      finish: string | null = null,
    ) =>
      response.write(
        `data: ${JSON.stringify({
          id,
          object: 'chat.completion.chunk',
          created: 0,
          model: asked.model,
          choices: [{ index: 0, delta, finish_reason: finish }],
        })}\n\n`,
      );
    send({ role: 'assistant', content: '' });
    await wait(this.pace.firstMs);
    if (typeof answer === 'string') {
      for (const chunk of chunks(answer)) {
        send({ content: chunk });
        await wait(this.pace.chunkMs);
      }
      send({}, 'stop');
    } else {
      for (const call of answer.calls) {
        if (!asked.tools.includes(call.name)) {
          this.problems.push(
            `${call.name} was called but not offered (${asked.tools.join(', ') || 'no tools'})`,
          );
        }
      }
      send({
        tool_calls: answer.calls.map((call, index) => ({
          index,
          id: `call_${++this.calls}`,
          type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.input) },
        })),
      });
      send({}, 'tool_calls');
    }
    response.end('data: [DONE]\n\n');
  }
}

const wait = (ms: number) =>
  ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : null;

/** The text in pieces of a few words, spaces and line breaks kept. */
function chunks(text: string) {
  const words = text.split(/(?<=\s)/);
  const out: string[] = [];
  for (let i = 0; i < words.length; i += WORDS_PER_CHUNK) {
    out.push(words.slice(i, i + WORDS_PER_CHUNK).join(''));
  }
  return out;
}

const completion = (model: string, text: string) => ({
  id: 'chatcmpl-warm',
  object: 'chat.completion',
  created: 0,
  model,
  choices: [
    {
      index: 0,
      message: { role: 'assistant', content: text },
      finish_reason: 'stop',
    },
  ],
});

function json(response: ServerResponse, body: unknown) {
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(body));
}

async function readJson(request: IncomingMessage) {
  let text = '';
  for await (const chunk of request) text += chunk;
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {};
  }
}
