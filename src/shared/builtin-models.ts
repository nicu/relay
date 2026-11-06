// The Built-in provider's models (docs/plans/builtin-model.md): small
// GGUF models Relay runs itself, in the Assistant's utility process, once
// downloaded on demand into userData/models/. Each file is pinned: its URL
// names a Hugging Face commit, and its size and SHA-256 are checked before
// it is used. Shared so main (downloads it), the worker (runs it) and
// Settings › Model (shows it) agree.

import { formatStorageSize } from './format';

export type BuiltinModelId =
  | 'gemma-3-1b-it'
  | 'gemma-3-4b-it'
  | 'gemma-4-e2b-it';

export interface BuiltinModel {
  id: BuiltinModelId;
  /** As Settings › Model names it. */
  label: string;
  /** Its file in userData/models/. */
  file: string;
  /** Pinned to a commit, so the file behind it never changes. */
  url: string;
  size: number;
  sha256: string;
  /** The context the runtime gives it, in tokens: a bigger one costs memory. */
  contextSize: number;
  /**
   * Whether it can call tools at all. One that calls them badly always
   * answers single-shot (the turn's context, no tool loop); one that can
   * still answers an issue's recipe single-shot (`builtinTurnTools`).
   */
  tools: boolean;
}

const HF = 'https://huggingface.co/ggml-org';

/** What Settings › Model offers, smallest first. */
export const BUILTIN_MODELS: readonly BuiltinModel[] = [
  {
    id: 'gemma-3-1b-it',
    label: 'Gemma 3 1B',
    file: 'gemma-3-1b-it-Q4_K_M.gguf',
    url: `${HF}/gemma-3-1b-it-GGUF/resolve/f9c28bcd85737ffc5aef028638d3341d49869c27/gemma-3-1b-it-Q4_K_M.gguf`,
    size: 806_058_240,
    sha256: '8ccc5cd1f1b3602548715ae25a66ed73fd5dc68a210412eea643eb20eb75a135',
    contextSize: 16_384,
    tools: false,
  },
  {
    id: 'gemma-3-4b-it',
    label: 'Gemma 3 4B',
    file: 'gemma-3-4b-it-Q4_K_M.gguf',
    url: `${HF}/gemma-3-4b-it-GGUF/resolve/d0976223747697cb51e056d85c532013931fe52e/gemma-3-4b-it-Q4_K_M.gguf`,
    size: 2_489_757_856,
    sha256: '882e8d2db44dc554fb0ea5077cb7e4bc49e7342a1f0da57901c0802ea21a0863',
    contextSize: 16_384,
    tools: false,
  },
  {
    // Newer (April 2026, Apache 2.0), with tool-call tokens of its own.
    id: 'gemma-4-e2b-it',
    label: 'Gemma 4 E2B',
    file: 'gemma-4-E2B-it-Q4_0.gguf',
    url: `${HF}/gemma-4-E2B-it-GGUF/resolve/6938c58e698502037401a5f19f6905f2fb2f7dee/gemma-4-E2B-it-Q4_0.gguf`,
    size: 2_841_481_184,
    sha256: '8e30dff3ac4c8434c49a7036fa15564bdbb6044e42bf04550bf1a096ad7e6a52',
    contextSize: 16_384,
    tools: true,
  },
];

/**
 * The tools a Built-in model that calls tools is offered: Relay's few read
 * tools that answer most questions. All of them (about 30, 24 KB of
 * schemas) take a small model a long while to read on every step, and
 * crowd out what it should answer from.
 */
export const BUILTIN_TOOLS: readonly string[] = [
  'get_issue',
  'search_issues',
  'list_issues',
  'list_epic_issues',
  'list_comments',
  'get_activity',
  'get_worklogs',
];

/**
 * Whether a Built-in turn is offered tools. An issue's recipe already has
 * what it needs (main gathers the issue, its comments, fields and epic, the
 * worker its code), and a small model offered tools there tends to ask for
 * the issue instead of reading it; a question, or a recipe about no one
 * issue (Standup notes), needs them to look things up.
 */
export const builtinTurnTools = (
  model: Pick<BuiltinModel, 'tools'>,
  turn: { recipe: boolean; issue: boolean },
) => model.tools && !(turn.recipe && turn.issue);

/** The model a Built-in provider starts with. */
export const DEFAULT_BUILTIN_MODEL: BuiltinModelId = 'gemma-4-e2b-it';

export const builtinModel = (id: string): BuiltinModel | undefined =>
  BUILTIN_MODELS.find((model) => model.id === id);

/**
 * Where a model's download stands. `absent`: nothing on disk; `paused`: a
 * partial file waits to be resumed; `verifying`: all of it arrived and its
 * checksum is being read; `ready`: checked and in its place.
 */
export type ModelDownloadState =
  | 'absent'
  | 'downloading'
  | 'paused'
  | 'verifying'
  | 'ready'
  | 'failed';

export interface ModelDownload {
  state: ModelDownloadState;
  /** Bytes on disk so far (the whole size once ready). */
  received: number;
  size: number;
  /** Why the last try failed, in words. */
  error: string | null;
  /** Demo mode recorded the download instead of making it. */
  recorded?: boolean;
}

/** Store `assistant.models`: every catalog model's download. */
export type ModelDownloads = Record<BuiltinModelId, ModelDownload>;

export const absentDownload = (model: BuiltinModel): ModelDownload => ({
  state: 'absent',
  received: 0,
  size: model.size,
  error: null,
});

/** Settings › Model's menu: each model with its download size. */
export const builtinModelOptions = () =>
  BUILTIN_MODELS.map((model) => ({
    value: model.id,
    label: `${model.label} · ${formatStorageSize(model.size)}`,
  }));

/** A download's line in words: "Not downloaded · 2.5 GB", "Downloading 42%…". */
export function modelDownloadLine(download: ModelDownload) {
  const of = `${formatStorageSize(download.received)} of ${formatStorageSize(download.size)}`;
  const percent = download.size
    ? Math.floor((download.received / download.size) * 100)
    : 0;
  switch (download.state) {
    case 'absent':
      return {
        tone: 'muted' as const,
        text: `Not downloaded · ${formatStorageSize(download.size)}`,
        detail: download.recorded
          ? 'Demo mode recorded the download instead of making it.'
          : 'Downloads once from Hugging Face, then runs on this computer.',
      };
    case 'downloading':
      return {
        tone: 'muted' as const,
        text: `Downloading ${percent}%`,
        detail: of,
      };
    case 'paused':
      return {
        tone: 'muted' as const,
        text: `Paused at ${percent}%`,
        detail: of,
      };
    case 'verifying':
      return { tone: 'muted' as const, text: 'Checking the download…' };
    case 'ready':
      return {
        tone: 'ok' as const,
        text: 'Ready',
        detail: `${formatStorageSize(download.size)} on this computer. Nothing leaves it.`,
      };
    case 'failed':
      return {
        tone: 'bad' as const,
        text: 'Download failed',
        detail: download.error ?? undefined,
      };
  }
}

/** The commands a download offers in its state, first the main one. */
export function modelDownloadActions(download: ModelDownload) {
  switch (download.state) {
    case 'absent':
      return [{ label: 'Download', command: 'download' as const }];
    case 'downloading':
      return [{ label: 'Pause', command: 'pause' as const }];
    case 'paused':
      return [
        { label: 'Resume', command: 'download' as const },
        { label: 'Remove', command: 'remove' as const },
      ];
    case 'verifying':
      return [];
    case 'ready':
      return [{ label: 'Remove', command: 'remove' as const }];
    case 'failed':
      return [
        { label: 'Try again', command: 'download' as const },
        ...(download.received > 0
          ? [{ label: 'Remove', command: 'remove' as const }]
          : []),
      ];
  }
}
