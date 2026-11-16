// The Built-in provider's model as an AI SDK language model, so the worker's
// tool loop (`streamText`: steps, tools, the last step that only writes)
// runs it exactly as it runs an OpenAI-compatible endpoint. It runs
// node-llama-cpp in this utility process (Metal on Apple silicon, else the
// CPU), loaded on the turn's first model call and kept for its later ones,
// so their shared start (the instructions, the history) is evaluated once.
// Only the worker imports it, and only for a Built-in turn.

import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4FinishReason,
  LanguageModelV4StreamPart,
  LanguageModelV4Usage,
} from '@ai-sdk/provider';
import type {
  ChatWrapperSettings,
  GbnfJsonSchema,
  Llama,
  LlamaChat,
  LlamaContext,
  LlamaModel,
} from 'node-llama-cpp';
import {
  answerSchema,
  toChatHistory,
  toFunctions,
  withoutNulls,
} from './prompt';

export interface BuiltinModelOptions {
  /** The model's checked GGUF file. */
  file: string;
  /** The catalog's id, for the step lines and timings. */
  modelId: string;
  contextSize: number;
  /** Once loaded: how long it took, and the GPU it runs on (`Metal`; none: the CPU). */
  onLoaded?: (loaded: { ms: number; gpu: string | null }) => void;
}

/** The answer's limit when the AI SDK sets none: a skill's answer is short. */
const MAX_TOKENS = 2048;

const NO_USAGE: LanguageModelV4Usage = {
  inputTokens: {
    total: undefined,
    noCache: undefined,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: undefined, text: undefined, reasoning: undefined },
};

/** The runtime, the model and one chat on one context: made once per turn. */
interface Loaded {
  llama: Llama;
  model: LlamaModel;
  context: LlamaContext;
  chat: LlamaChat;
}

type Runtime = typeof import('node-llama-cpp');

/** The GPU the runtime uses, as a person names it; null on the CPU. */
const gpuName = (llama: Llama) =>
  llama.gpu === false
    ? null
    : ({ metal: 'Metal', cuda: 'CUDA', vulkan: 'Vulkan' } as const)[llama.gpu];

/**
 * The chat format, where the one node-llama-cpp reads from the file isn't
 * the best: Gemma 3 calls tools as it was trained to (`gemma3ToolCode`);
 * Gemma 4 and Qwen answer without thinking first, which costs a small
 * model more than it gains on a skill.
 */
function chatWrapperFor(model: LlamaModel, runtime: Runtime) {
  const architecture = String(model.fileInfo.metadata.general.architecture);
  if (architecture === 'gemma3')
    return { chatWrapper: gemma3ToolCode(runtime) };
  if (architecture.startsWith('gemma4'))
    return { chatWrapper: gemma4ToolResponses(runtime) };
  // Qwen 3.5 thinks first unless told not to, and can spend its whole
  // answer on it; Qwen 3's Instruct models don't, and stay as they are.
  const resolved = runtime.resolveChatWrapper(model);
  if (resolved instanceof runtime.QwenChatWrapper)
    return {
      chatWrapper: new runtime.QwenChatWrapper({
        variation: resolved.variation,
        thoughts: 'discourage',
      }),
    };
  return {};
}

/**
 * Gemma 4 without thinking, its tool results in the tokens it was trained
 * on: `<|tool_response>response:name{value:…}<tool_response|>`, as the
 * model file's own template writes them. node-llama-cpp 3.22's wrapper
 * writes `<tool_response>…</tool_response>`, which aren't tokens of Gemma
 * 4: the model reads the result as words of its own and ends the turn with
 * nothing more to say (the Assistant's "gave no answer").
 */
export function gemma4ToolResponses({
  Gemma4ChatWrapper,
  LlamaText,
  SpecialTokensText,
}: Pick<Runtime, 'Gemma4ChatWrapper' | 'LlamaText' | 'SpecialTokensText'>) {
  const { settings } = new Gemma4ChatWrapper();
  return new (class extends Gemma4ChatWrapper {
    override readonly wrapperName = 'Gemma 4 (tool responses)';
    override readonly settings: ChatWrapperSettings = {
      ...settings,
      functions: {
        ...settings.functions,
        result: {
          prefix: LlamaText(
            new SpecialTokensText('<|tool_response>'),
            'response:{{functionName}}{value:',
          ),
          suffix: LlamaText('}', new SpecialTokensText('<tool_response|>')),
        },
      },
    };
  })({ reasoning: false });
}

/**
 * Gemma 3's chat with tools in the form it was trained on: a call is a
 * ```tool_code block (`name({...})`) and its result a ```tool_output
 * block. node-llama-cpp's default for Gemma (`||call: name(...)`) is a
 * syntax the model never saw, so it writes tool_code as plain text instead.
 */
function gemma3ToolCode({ ChatWrapper, GemmaChatWrapper, LlamaText }: Runtime) {
  return new (class extends GemmaChatWrapper {
    override readonly wrapperName = 'Gemma 3 (tool_code)';
    override readonly settings: ChatWrapperSettings = {
      ...ChatWrapper.defaultSettings,
      supportsSystemMessages: false,
      functions: {
        call: {
          optionalPrefixSpace: true,
          prefix: '```tool_code\n',
          paramsPrefix: '(',
          suffix: ')\n```',
          emptyCallParamsPlaceholder: {},
          prefixAlternateMatches: ['```tool_code'],
        },
        result: { prefix: '\n```tool_output\n', suffix: '\n```\n' },
      },
    };
    override generateAvailableFunctionsSystemText(
      functions: Parameters<
        InstanceType<
          Runtime['GemmaChatWrapper']
        >['generateAvailableFunctionsSystemText']
      >[0],
      { documentParams = true }: { documentParams?: boolean },
    ) {
      const names = Object.keys(functions);
      if (names.length === 0) return LlamaText([]);
      const listed = names.map((name) => {
        const { description, params } = functions[name];
        return `- ${name}(${documentParams && params ? JSON.stringify(params) : ''})${description ? `: ${description}` : ''}`;
      });
      return LlamaText(
        [
          'You can call these tools. To call one, write only a ```tool_code block with the call, its input as one JSON object, and stop:',
          '```tool_code\nget_issue({"key": "PAY-12"})\n```',
          'Its result comes back in a ```tool_output block. Then answer from it, in your own words. Never make up what a tool would return.',
          '',
          ...listed,
        ].join('\n'),
      );
    }
  })();
}

export function createBuiltinModel(
  options: BuiltinModelOptions,
): LanguageModelV4 & { dispose(): Promise<void> } {
  let loading: Promise<Loaded> | null = null;
  const load = () =>
    (loading ??= (async () => {
      const started = Date.now();
      // ESM-only; kept outside the bundle (vite.assistant-worker.config.mts).
      const runtime = await import('node-llama-cpp');
      const { getLlama, LlamaChat } = runtime;
      // Never build from source on the user's computer: the prebuilt
      // binaries ship with the app (forge.config.mts).
      const llama = await getLlama({ build: 'never', progressLogs: false });
      const model = await llama.loadModel({ modelPath: options.file });
      // On a GPU: flash attention, and the attention cache in 8 bits,
      // which about halves its memory at a 16k context.
      const onGpu =
        llama.gpu !== false && (await llama.getGpuDeviceNames()).length > 0;
      const context = await model.createContext({
        contextSize: { max: options.contextSize },
        // llama.cpp takes every math core by default, and its threads wait
        // spinning: on a GPU, which does the work, 2 feed it; on the CPU,
        // half the cores keep the computer usable while it answers.
        threads: onGpu ? 2 : Math.max(2, Math.floor(llama.cpuMathCores / 2)),
        ...(onGpu
          ? {
              flashAttention: true,
              experimentalKvCacheKeyType: 'Q8_0',
              experimentalKvCacheValueType: 'Q8_0',
            }
          : {}),
      });
      const chat = new LlamaChat({
        contextSequence: context.getSequence(),
        ...chatWrapperFor(model, runtime),
      });
      options.onLoaded?.({
        ms: Date.now() - started,
        gpu: onGpu ? gpuName(llama) : null,
      });
      return { llama, model, context, chat };
    })());

  return {
    specificationVersion: 'v4',
    provider: 'relay-builtin',
    modelId: options.modelId,
    supportedUrls: {},

    async doGenerate(call) {
      const { stream } = await this.doStream(call);
      const content: Awaited<
        ReturnType<LanguageModelV4['doGenerate']>
      >['content'] = [];
      let text = '';
      let finishReason: LanguageModelV4FinishReason = {
        unified: 'other',
        raw: undefined,
      };
      for await (const part of stream as unknown as AsyncIterable<LanguageModelV4StreamPart>) {
        if (part.type === 'text-delta') text += part.delta;
        else if (part.type === 'tool-call') content.push(part);
        else if (part.type === 'finish') finishReason = part.finishReason;
        else if (part.type === 'error') throw part.error;
      }
      if (text) content.unshift({ type: 'text', text });
      return { content, finishReason, usage: NO_USAGE, warnings: [] };
    },

    async doStream(call: LanguageModelV4CallOptions) {
      const { llama, chat } = await load();
      const history = toChatHistory(call.prompt);
      const functions =
        call.toolChoice?.type === 'none' ? undefined : toFunctions(call.tools);
      // An answer of a schema (a change set's) with no tools: the grammar
      // writes nothing else, so a small model's JSON always parses.
      const schema = functions ? undefined : answerSchema(call.providerOptions);
      const grammar = schema
        ? await llama.createGrammarForJsonSchema<GbnfJsonSchema>(schema)
        : undefined;
      const stream = new ReadableStream<LanguageModelV4StreamPart>({
        async start(controller) {
          controller.enqueue({ type: 'stream-start', warnings: [] });
          let open = false;
          try {
            const response = await chat.generateResponse(history, {
              ...(grammar ? { grammar } : functions ? { functions } : {}),
              signal: call.abortSignal,
              stopOnAbortSignal: true,
              maxTokens: call.maxOutputTokens ?? MAX_TOKENS,
              ...(call.temperature !== undefined
                ? { temperature: call.temperature }
                : {}),
              onTextChunk: (delta) => {
                if (!open) {
                  open = true;
                  controller.enqueue({ type: 'text-start', id: 'text' });
                }
                controller.enqueue({ type: 'text-delta', id: 'text', delta });
              },
            });
            if (open) controller.enqueue({ type: 'text-end', id: 'text' });
            const calls = response.functionCalls ?? [];
            calls.forEach((made, index) =>
              controller.enqueue({
                type: 'tool-call',
                toolCallId: `builtin-${Date.now().toString(36)}-${index}`,
                toolName: made.functionName,
                input: JSON.stringify(withoutNulls(made.params ?? {})),
              }),
            );
            const stop = response.metadata.stopReason;
            controller.enqueue({
              type: 'finish',
              usage: NO_USAGE,
              finishReason: {
                unified:
                  calls.length > 0
                    ? 'tool-calls'
                    : stop === 'maxTokens'
                      ? 'length'
                      : 'stop',
                raw: stop,
              },
            });
          } catch (error) {
            controller.enqueue({ type: 'error', error });
          } finally {
            controller.close();
          }
        },
      });
      return { stream };
    },

    async dispose() {
      if (!loading) return;
      const loaded = await loading.catch(() => null);
      await loaded?.context.dispose();
      await loaded?.model.dispose();
      await loaded?.llama.dispose();
    },
  };
}
