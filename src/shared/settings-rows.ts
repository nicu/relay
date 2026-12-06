// What Settings' rows decide: pure, so a plugin, MCP or main can do the same.

import { CLI_LABEL, cliOf } from './assistant-cli';
import {
  DEFAULT_PROVIDER_MODEL,
  fixedEndpoint,
  isLocalEndpoint,
  providerCompany,
  type AssistantSettings,
} from './assistant';

type Provider = AssistantSettings['provider'];

/** The days of a week in its order: 0 = Sunday … 6 = Saturday. */
export const weekOrder = (weekStartsOn: number) =>
  Array.from({ length: 7 }, (_, i) => (weekStartsOn + i) % 7);

/** `days` with `day` taken out, or put in, in order. */
export const toggledDay = (days: readonly number[], day: number) =>
  days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort();

/** The working days with `day` flipped; null: nobody works no days. */
export function toggledWorkingDay(worked: readonly number[], day: number) {
  if (worked.length === 1 && worked[0] === day) return null;
  return toggledDay(worked, day);
}

/** The Model page's providers, in the order they're offered. */
export const PROVIDERS: { value: Provider; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'anthropic', label: 'Claude' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'openai-compatible', label: 'OpenAI-compatible' },
  { value: 'claude-cli', label: 'Claude Code' },
  { value: 'codex-cli', label: 'Codex' },
];

/**
 * The settings with `provider` picked. A model's name is the provider's
 * own: a new provider starts with its default, or none until one is picked.
 */
export function withProvider(
  assistant: AssistantSettings,
  provider: Provider,
): AssistantSettings {
  return {
    ...assistant,
    provider,
    ...(provider !== assistant.provider
      ? { model: DEFAULT_PROVIDER_MODEL[provider] ?? '' }
      : {}),
  };
}

/** How the model is picked: typed, or from what the endpoint listed. */
export type ModelChoice =
  | { kind: 'typed'; note: string }
  | { kind: 'listed'; models: string[]; shown: string; note?: string };

/** The model row, given what the last test listed. */
export function modelChoice(
  assistant: AssistantSettings,
  models: readonly string[],
): ModelChoice {
  if (models.length === 0) {
    const cli = cliOf(assistant.provider);
    return {
      kind: 'typed',
      note: cli
        ? `A model name ${CLI_LABEL[cli]} takes, or default for its own.`
        : fixedEndpoint(assistant.provider)
          ? 'Add your API key, then Test to pick from your models.'
          : 'The name the endpoint knows it by. Test the connection to pick from a list.',
    };
  }
  const listed = models.includes(assistant.model) || !assistant.model;
  return {
    kind: 'listed',
    models: [...(listed ? [] : [assistant.model]), ...models],
    shown: assistant.model || 'Choose a model',
    note: listed ? undefined : 'Not listed by the endpoint.',
  };
}

/** Where an API key comes from, and that it stays in the keychain. */
export function apiKeyNote(provider: Provider) {
  switch (provider) {
    case 'anthropic':
      return 'Your Claude API key (console.anthropic.com). Kept in the keychain and never shown again.';
    case 'openai':
      return 'Your OpenAI API key (platform.openai.com). Kept in the keychain and never shown again.';
    default:
      return 'Kept in the keychain and never shown again. Local servers need none.';
  }
}

/** What leaves the computer with these settings, in a sentence. */
export function privacyNote(assistant: AssistantSettings) {
  if (assistant.provider === 'off') return 'Nothing: the assistant is off.';
  const cli = cliOf(assistant.provider);
  if (cli)
    return `The issue and excerpts of its repositories go to ${providerCompany(assistant.provider)} through ${CLI_LABEL[cli]} on this computer, under the account it’s signed in to.`;
  if (fixedEndpoint(assistant.provider)) {
    return `The issue and excerpts of its repositories go to ${providerCompany(assistant.provider)} when you run the assistant.`;
  }
  return isLocalEndpoint(assistant.baseUrl)
    ? 'Nothing: the endpoint is on this computer, so issues and code stay here.'
    : 'The issue and excerpts of its repositories go to the endpoint above when you run the assistant.';
}
