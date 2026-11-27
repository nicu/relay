// The Assistant's Claude path (docs/assistant.md › Providers): one turn on
// Anthropic's API through its official SDK, with the same tools, history
// and request the OpenAI-compatible path gives the AI SDK. Runs in the
// worker; the worker turns what it reports into steps, deltas and `done`.

import Anthropic from '@anthropic-ai/sdk';
import { asSchema, type ToolSet } from 'ai';
import { FINISH_NOW } from './prompts';
import type { HistoryMessage, PicturedOutput } from './protocol';
import { errorMessage } from '../../shared/errors';

type Tool = Anthropic.Beta.Messages.BetaTool;
type MessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type ToolResult = Anthropic.Beta.Messages.BetaToolResultBlockParam;

/** Room for thinking and the answer; streamed, so no request timeout. */
const MAX_TOKENS = 64_000;
/** The room when the model's own limit can't be read. */
const SAFE_MAX_TOKENS = 4096;
/** The models with server-side fallbacks; the Models API doesn't say. */
const HAS_FALLBACKS = /^claude-(fable-5-1|opus-5-5|opus-5|sonnet-5-5)$/;
/**
 * Models that take tools added mid-conversation (`tool_addition`), so a
 * toolset loaded mid-run keeps the prompt cache: every tool is declared
 * up front, those not loaded deferred. Others are sent the tools held
 * each call, the cache starting over when one loads.
 */
const ADDS_TOOLS =
  /^claude-(opus-4-8|opus-5|opus-5-5|fable-5|fable-5-1|fable-5-2|mythos-5|mythos-5-1|mythos-5-2|sonnet-5-5|haiku-5-5)$/;
const TOOL_CHANGES = 'mid-conversation-tool-changes-2026-07-01';
/** A tool input the stream couldn't parse at all is asked for again this often. */
const JSON_RETRIES = 2;

/** One tool call of the turn, as the worker reports it. */
export interface ClaudeCall {
  id: string;
  name: string;
  input: unknown;
  output: unknown;
  ms: number;
  failed?: boolean;
}

export interface ClaudeTurn {
  apiKey: string;
  model: string;
  instructions: string;
  history: HistoryMessage[];
  request: string;
  tools: ToolSet;
  /** The tools offered now (the toolsets held); it grows as one loads. */
  active: ReadonlySet<string>;
  /** The tools loaded since last asked, to announce. */
  takeLoaded(): string[];
  maxSteps: number;
  signal: AbortSignal;
  /** A model call starts (1 for the first). */
  onCall(count: number): void;
  onText(delta: string): void;
  onToolStart(call: { id: string; name: string; input: unknown }): void;
  onToolEnd(call: ClaudeCall): void;
}

/** Claude declined the request (and every fallback model did too). */
export class ClaudeRefusal extends Error {}

/**
 * The request's options this model takes, from the Models API: the Model
 * menu lists every model of the account, and older ones refuse some. If it
 * can't be read, the plain request (the call itself then says what's wrong).
 */
async function modelOptions(
  client: Anthropic,
  model: string,
  signal: AbortSignal,
): Promise<
  Pick<
    Anthropic.Beta.Messages.MessageCreateParamsStreaming,
    'max_tokens' | 'thinking' | 'output_config' | 'betas' | 'fallbacks'
  >
> {
  const info = await client.models
    .retrieve(model, undefined, { signal })
    .catch(() => null);
  const known = info?.capabilities;
  return {
    max_tokens: info
      ? Math.min(MAX_TOKENS, info.max_tokens ?? MAX_TOKENS)
      : SAFE_MAX_TOKENS,
    ...(known?.thinking.types.adaptive.supported
      ? { thinking: { type: 'adaptive' as const } }
      : {}),
    ...(known?.effort.medium.supported
      ? { output_config: { effort: 'medium' as const } }
      : {}),
    // A declined request runs again on a fallback model.
    ...(HAS_FALLBACKS.test(model)
      ? {
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default' as const,
        }
      : {}),
  };
}

/**
 * Runs the turn: model calls and their tool calls, up to `maxSteps` calls,
 * the last one with tools off. Null when the signal stopped it.
 */
export async function askClaude(turn: ClaudeTurn) {
  const client = new Anthropic({ apiKey: turn.apiKey });
  const options = await modelOptions(client, turn.model, turn.signal);
  const adds = ADDS_TOOLS.test(turn.model);
  const declared: Tool[] = await Promise.all(
    Object.entries(turn.tools).map(async ([name, tool]) => ({
      name,
      // Relay's tools describe themselves in plain text.
      description: typeof tool.description === 'string' ? tool.description : '',
      input_schema: (await asSchema(tool.inputSchema)
        .jsonSchema) as Tool['input_schema'],
      // Large inputs stream as they're written; they're checked below.
      eager_input_streaming: true,
      // Not held yet: declared, out of the model's context until added.
      ...(adds && !turn.active.has(name) ? { defer_loading: true } : {}),
    })),
  );
  // Declared once, the same on every call; else the tools held now.
  const toolsNow = () =>
    adds ? declared : declared.filter((tool) => turn.active.has(tool.name));
  const betas = [
    ...(options.betas ?? []),
    ...(adds && declared.some((tool) => tool.defer_loading)
      ? [TOOL_CHANGES]
      : []),
  ];
  const messages: MessageParam[] = [
    // Earlier calls of a tool held now as calls, any other as text.
    ...historyParams(turn.history, new Set(turn.active)),
    { role: 'user', content: turn.request },
  ];
  const calls: ClaudeCall[] = [];
  let modelCalls = 0;
  let jsonRetries = 0;

  for (let step = 0; step < turn.maxSteps; step++) {
    if (turn.signal.aborted) return null;
    // The last call may only write.
    const tools = toolsNow();
    const last = tools.length > 0 && step === turn.maxSteps - 1;
    if (last) {
      // A tools message stays last: the API takes one only there, or
      // before an answer.
      const tail = messages.at(-1) as { role: string } | undefined;
      const at =
        tail?.role === 'system' ? messages.length - 1 : messages.length;
      messages.splice(at, 0, { role: 'user', content: FINISH_NOW });
    }
    turn.onCall(++modelCalls);
    const stream = client.beta.messages.stream(
      {
        model: turn.model,
        ...options,
        ...(betas.length ? { betas } : {}),
        // The instructions (and the tools before them) repeat on every call.
        system: [
          {
            type: 'text',
            text: turn.instructions,
            cache_control: { type: 'ephemeral' },
          },
        ],
        messages,
        ...(tools.length > 0
          ? { tools, tool_choice: { type: last ? 'none' : 'auto' } }
          : {}),
      },
      { signal: turn.signal },
    );
    stream.on('text', (delta) => turn.onText(delta));

    let message: Anthropic.Beta.Messages.BetaMessage;
    try {
      message = await stream.finalMessage();
      jsonRetries = 0;
    } catch (error) {
      if (turn.signal.aborted) return null;
      // Only a tool input that couldn't be parsed is asked for again.
      if (
        error instanceof Anthropic.APIError ||
        jsonRetries++ >= JSON_RETRIES
      ) {
        throw error;
      }
      step--;
      continue;
    }

    if (message.stop_reason === 'refusal') {
      throw new ClaudeRefusal('Claude declined to answer this.');
    }
    const text = message.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('');
    const uses = message.content.filter(
      (block): block is Anthropic.Beta.Messages.BetaToolUseBlock =>
        block.type === 'tool_use',
    );
    if (uses.length === 0) return { text, calls, modelCalls };
    // A tool input cut off by the limit would run on half its arguments.
    if (message.stop_reason === 'max_tokens') {
      throw new Error('Claude ran out of room while calling a tool.');
    }

    messages.push({ role: 'assistant', content: message.content });
    const results: ToolResult[] = [];
    for (const use of uses) {
      results.push(await runTool(turn, use, calls));
      if (turn.signal.aborted) return null;
    }
    messages.push({ role: 'user', content: results });
    // A toolset loaded: its tools come in after what was sent, so the
    // cached prefix stays as it was.
    const loaded = turn.takeLoaded();
    if (adds && loaded.length > 0) {
      messages.push({
        role: 'system',
        content: loaded.map((name) => ({
          type: 'tool_addition',
          tool: { type: 'tool_reference', name },
        })),
      } as unknown as MessageParam);
    }
  }
  // Every call used tools: the last one's words were the answer so far.
  return { text: '', calls, modelCalls };
}

/** Runs one tool call (its input checked first) and reports it. */
async function runTool(
  turn: ClaudeTurn,
  use: Anthropic.Beta.Messages.BetaToolUseBlock,
  calls: ClaudeCall[],
): Promise<ToolResult> {
  const tool = turn.tools[use.name];
  turn.onToolStart({ id: use.id, name: use.name, input: use.input });
  const started = Date.now();
  let output: unknown;
  let failed = false;
  if (!tool?.execute) {
    output = `There is no tool named ${use.name}.`;
    failed = true;
  } else {
    // The stream's tolerant parser can return a cut input: check it.
    const schema = asSchema(tool.inputSchema);
    const checked = schema.validate
      ? await schema.validate(use.input)
      : { success: true as const, value: use.input };
    if (!checked.success) {
      output = `The input doesn't fit ${use.name}: ${checked.error.message}`;
      failed = true;
    } else {
      try {
        output = await tool.execute(checked.value, {
          toolCallId: use.id,
          messages: [],
          abortSignal: turn.signal,
          context: undefined,
        });
      } catch (error) {
        output = errorMessage(error);
        failed = true;
      }
    }
  }
  // A data tool's pictures (a screenshot) go beside its text; the call,
  // shown and kept for later turns, keeps the text alone.
  const pictured = isPictured(output) ? output : null;
  if (pictured) output = pictured.text;
  const call: ClaudeCall = {
    id: use.id,
    name: use.name,
    input: use.input,
    output,
    ms: Date.now() - started,
    ...(failed ? { failed } : {}),
  };
  calls.push(call);
  turn.onToolEnd(call);
  const text =
    typeof output === 'string' ? output : (JSON.stringify(output) ?? '');
  return {
    type: 'tool_result',
    tool_use_id: use.id,
    content: pictured
      ? [
          { type: 'text', text },
          ...pictured.images.map((image) => ({
            type: 'image' as const,
            source: {
              type: 'base64' as const,
              media_type: image.mimeType as PictureType,
              data: image.data,
            },
          })),
        ]
      : text,
    ...(failed ? { is_error: true } : {}),
  };
}

type PictureType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

const isPictured = (value: unknown): value is PicturedOutput =>
  typeof value === 'object' &&
  value !== null &&
  (value as { kind?: unknown }).kind === 'pictured';

/**
 * The conversation so far as Claude's messages: earlier tool calls of the
 * tools offered now as calls and results, any other as a line of text.
 */
function historyParams(
  history: HistoryMessage[],
  offered: Set<string>,
): MessageParam[] {
  const messages: MessageParam[] = [];
  let index = 0;
  for (let i = 0; i < history.length; i++) {
    const item = history[i];
    if (item.role !== 'tool') {
      if (item.text.trim()) {
        messages.push({ role: item.role, content: item.text });
      }
      continue;
    }
    const group: Extract<HistoryMessage, { role: 'tool' }>[] = [];
    while (i < history.length) {
      const next = history[i];
      if (next.role !== 'tool') break;
      group.push(next);
      i++;
    }
    i--;
    const known = group.filter((call) => offered.has(call.name));
    const other = group.filter((call) => !offered.has(call.name));
    if (other.length > 0) {
      messages.push({
        role: 'assistant',
        content: other
          .map((call) => `(Earlier, ${call.name} returned: ${call.output})`)
          .join('\n'),
      });
    }
    if (known.length === 0) continue;
    const ids = known.map(() => `history-${++index}`);
    messages.push({
      role: 'assistant',
      content: known.map((call, n) => ({
        type: 'tool_use' as const,
        id: ids[n],
        name: call.name,
        input: call.input ?? {},
      })),
    });
    messages.push({
      role: 'user',
      content: known.map((call, n) => ({
        type: 'tool_result' as const,
        tool_use_id: ids[n],
        content: call.output,
      })),
    });
  }
  // The first message is the user's.
  if (messages[0]?.role === 'assistant') {
    messages.unshift({ role: 'user', content: '(Earlier in this chat.)' });
  }
  return messages;
}

/** An error from Claude's API in words for the user, or null for any other. */
export function claudeError(error: unknown, model: string): string | null {
  if (error instanceof ClaudeRefusal) return error.message;
  if (
    error instanceof Anthropic.AuthenticationError ||
    error instanceof Anthropic.PermissionDeniedError
  ) {
    return 'Claude refused the API key. Check it in Settings › Model.';
  }
  if (error instanceof Anthropic.NotFoundError) {
    return `Claude has no model named ${model}. Pick one in Settings › Model.`;
  }
  if (error instanceof Anthropic.RateLimitError) {
    return 'Claude is limiting requests on this key. Try again in a moment.';
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return 'Can’t reach Claude. Check your connection.';
  }
  if (error instanceof Anthropic.APIError) {
    return `Claude answered with an error: ${error.message.slice(0, 200)}`;
  }
  return null;
}
