// What the AI SDK asks the Built-in model, in node-llama-cpp's terms: the
// prompt as its chat history, and the tools as functions whose parameters
// it can constrain with a grammar. Pure (types only from node-llama-cpp),
// so it is tested without the native runtime.

import type {
  JSONSchema7,
  LanguageModelV4FunctionTool,
  LanguageModelV4Prompt,
  LanguageModelV4ToolResultOutput,
} from '@ai-sdk/provider';
import type {
  ChatHistoryItem,
  ChatModelFunctionCall,
  ChatModelFunctions,
  ChatModelResponse,
  GbnfJsonSchema,
} from 'node-llama-cpp';

/** A tool result as the model reads it: text as is, anything else as JSON. */
function resultValue(output: LanguageModelV4ToolResultOutput): unknown {
  switch (output.type) {
    case 'text':
    case 'error-text':
      return output.value;
    case 'json':
    case 'error-json':
      return output.value;
    case 'execution-denied':
      return output.reason ?? 'The call was refused.';
    default:
      return JSON.stringify(output);
  }
}

/**
 * The AI SDK's prompt as node-llama-cpp's chat history: system and user
 * text as they are; each assistant message a model response holding its
 * text and its tool calls, each call with the result the next tool message
 * gave it (a model continues after the last one).
 */
export function toChatHistory(
  prompt: LanguageModelV4Prompt,
): ChatHistoryItem[] {
  const history: ChatHistoryItem[] = [];
  const calls = new Map<string, ChatModelFunctionCall>();
  for (const message of prompt) {
    switch (message.role) {
      case 'system':
        history.push({ type: 'system', text: message.content });
        break;
      case 'user': {
        const text = message.content
          .flatMap((part) => (part.type === 'text' ? [part.text] : []))
          .join('\n');
        history.push({ type: 'user', text });
        break;
      }
      case 'assistant': {
        const last = history.at(-1);
        const response: ChatModelResponse =
          last?.type === 'model' ? last : { type: 'model', response: [] };
        if (response !== last) history.push(response);
        for (const part of message.content) {
          if (part.type === 'text' && part.text) {
            response.response.push(part.text);
          } else if (part.type === 'tool-call') {
            const call: ChatModelFunctionCall = {
              type: 'functionCall',
              name: part.toolName,
              params: part.input,
              result: undefined,
            };
            calls.set(part.toolCallId, call);
            response.response.push(call);
          }
        }
        break;
      }
      case 'tool':
        for (const part of message.content) {
          if (part.type !== 'tool-result') continue;
          const call = calls.get(part.toolCallId);
          if (call) call.result = resultValue(part.output);
        }
        break;
    }
  }
  return history;
}

const STRING_FORMATS = new Set(['date-time', 'time', 'date']);

type Schema = JSONSchema7 | boolean | undefined;

/**
 * A tool's JSON Schema in the subset node-llama-cpp turns into a grammar:
 * types, enums, consts, objects, arrays and string lengths stay; `anyOf`
 * becomes `oneOf`; what it can't enforce (patterns, bounds, defaults,
 * other formats) goes. Anything it can't express is any JSON value.
 */
export function toGbnfSchema(schema: Schema): GbnfJsonSchema {
  const any: GbnfJsonSchema = {
    type: ['string', 'number', 'boolean', 'null'],
  };
  if (!schema || schema === true) return any;
  const description =
    typeof schema.description === 'string'
      ? { description: schema.description }
      : {};
  if (schema.const !== undefined && isScalar(schema.const))
    return { const: schema.const, ...description };
  if (Array.isArray(schema.enum) && schema.enum.every(isScalar))
    return { enum: schema.enum, ...description };
  const alternatives = schema.anyOf ?? schema.oneOf;
  if (Array.isArray(alternatives) && alternatives.length > 0)
    return {
      oneOf: alternatives.map((item) => toGbnfSchema(item)),
      ...description,
    };
  const type = Array.isArray(schema.type)
    ? schema.type.length === 1
      ? schema.type[0]
      : schema.type
    : (schema.type ?? (schema.properties ? 'object' : undefined));
  if (Array.isArray(type)) {
    // `["string", "null"]`: each as its own alternative.
    return {
      oneOf: type.map((one) => toGbnfSchema({ ...schema, type: one })),
      ...description,
    };
  }
  switch (type) {
    case 'object': {
      // The grammar writes out every property, so an optional one may be
      // null (`withoutNulls` drops it again before the tool sees it).
      const required = new Set(schema.required ?? []);
      const properties = Object.fromEntries(
        Object.entries(schema.properties ?? {}).map(([name, value]) => {
          const property = toGbnfSchema(value);
          return [
            name,
            required.has(name)
              ? property
              : { oneOf: [property, { type: 'null' }] },
          ];
        }),
      );
      return {
        type: 'object',
        properties,
        ...(Object.keys(properties).length === 0
          ? { additionalProperties: true }
          : {}),
        ...description,
      } as GbnfJsonSchema;
    }
    case 'array':
      return {
        type: 'array',
        ...(schema.items && !Array.isArray(schema.items)
          ? { items: toGbnfSchema(schema.items) }
          : {}),
        ...(typeof schema.minItems === 'number'
          ? { minItems: schema.minItems }
          : {}),
        ...(typeof schema.maxItems === 'number'
          ? { maxItems: schema.maxItems }
          : {}),
        ...description,
      };
    case 'string':
      if (schema.format && STRING_FORMATS.has(schema.format))
        return {
          type: 'string',
          format: schema.format as 'date-time' | 'time' | 'date',
          ...description,
        };
      return {
        type: 'string',
        ...(typeof schema.minLength === 'number'
          ? { minLength: schema.minLength }
          : {}),
        ...(typeof schema.maxLength === 'number'
          ? { maxLength: schema.maxLength }
          : {}),
        ...description,
      };
    case 'number':
    case 'integer':
    case 'boolean':
    case 'null':
      return { type, ...description };
    default:
      return any;
  }
}

/** Where the worker asks for an answer of a JSON Schema (`providerOptions`). */
export const BUILTIN_OPTIONS = 'relayBuiltin';

/**
 * The JSON Schema a call's answer must follow (a change set's), in the
 * grammar's subset; none: free text. Asked for in `providerOptions`.
 */
export function answerSchema(
  options: Record<string, Record<string, unknown>> | undefined,
): GbnfJsonSchema | undefined {
  const schema = options?.[BUILTIN_OPTIONS]?.jsonSchema;
  return schema && typeof schema === 'object'
    ? toGbnfSchema(schema as JSONSchema7)
    : undefined;
}

/** A tool's input with the nulls the grammar wrote for optional properties left out. */
export function withoutNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutNulls);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item !== null)
      .map(([name, item]) => [name, withoutNulls(item)]),
  );
}

function isScalar(value: unknown): value is string | number | boolean | null {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

/** The AI SDK's function tools as node-llama-cpp functions; none when there are none. */
export function toFunctions(
  tools: readonly { type: string }[] | undefined,
): ChatModelFunctions | undefined {
  const functions = (tools ?? []).filter(
    (tool): tool is LanguageModelV4FunctionTool => tool.type === 'function',
  );
  if (functions.length === 0) return undefined;
  return Object.fromEntries(
    functions.map((tool) => [
      tool.name,
      {
        ...(tool.description ? { description: tool.description } : {}),
        params: toGbnfSchema(tool.inputSchema),
      },
    ]),
  );
}

/**
 * An answer that asks which issue instead of answering about the one it
 * was given ("Please provide the Jira issue key"); short, so a real answer
 * that mentions a key never counts.
 */
export function asksForTheIssue(
  text: string,
  given: string | null | undefined,
) {
  if (!given || text.length > 400) return false;
  return /\b(provide|share|give|tell|specify|which)\b[^.?!]{0,60}\b(issue|ticket|key)\b/i.test(
    text,
  );
}
