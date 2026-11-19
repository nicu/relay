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
  | 'gemma-4-e2b-it'
  | 'gemma-4-e4b-it'
  | 'qwen3-4b-instruct'
  | 'qwen3.5-4b'
  | 'gpt-oss-20b';

/** A model file the download manager fetches (main/models/download.ts). */
export interface ModelFile {
  /** Its file in userData/models/. */
  file: string;
  /** Pinned to a commit, so the file behind it never changes. */
  url: string;
  size: number;
  sha256: string;
}

export interface BuiltinModel extends ModelFile {
  id: BuiltinModelId;
  /** As Settings › Model names it. */
  label: string;
  /** The context the runtime gives it, in tokens: a bigger one costs memory. */
  contextSize: number;
  /**
   * Whether it can call tools at all. One that calls them badly always
   * answers single-shot (the turn's context, no tool loop); one that can
   * still answers an issue's skill single-shot (`builtinTurnTools`).
   */
  tools: boolean;
  /** The memory it needs to run well, said in its menu entry when it's a lot. */
  needsMemoryGb?: number;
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
  {
    // Gemma 4's bigger small model: more careful, about 8 GB while answering.
    id: 'gemma-4-e4b-it',
    label: 'Gemma 4 E4B',
    file: 'gemma-4-E4B-it-Q4_0.gguf',
    url: `${HF}/gemma-4-E4B-it-GGUF/resolve/a69f018d7678a2b9f5e705f8903d6fb29b9b25dc/gemma-4-E4B-it-Q4_0.gguf`,
    size: 4_590_807_392,
    sha256: 'a555b900214b477d8880e7832e0b8925e139b0159640036b09fe472b6f2097f2',
    contextSize: 16_384,
    tools: true,
  },
  {
    // Alibaba's Qwen 3, the July 2025 Instruct (no thinking), Apache 2.0.
    id: 'qwen3-4b-instruct',
    label: 'Qwen 3 4B',
    file: 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
    url: 'https://huggingface.co/lmstudio-community/Qwen3-4B-Instruct-2507-GGUF/resolve/4edb920b6f14e3b9284d4502a6485103d72cde05/Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
    size: 2_497_280_448,
    sha256: '8cdb57cbb880d313736a9bc4e3d3d2485f145b5e19cf33783746e753e82641fc',
    contextSize: 16_384,
    tools: true,
  },
  {
    // Qwen 3.5 (2026), Apache 2.0; runs with thinking discouraged.
    id: 'qwen3.5-4b',
    label: 'Qwen 3.5 4B',
    file: 'Qwen3.5-4B-Q4_K_M.gguf',
    url: 'https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/e87f176479d0855a907a41277aca2f8ee7a09523/Qwen3.5-4B-Q4_K_M.gguf',
    size: 2_740_937_888,
    sha256: '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4',
    contextSize: 16_384,
    tools: true,
  },
  {
    // OpenAI's open-weight model, Apache 2.0: a mixture of experts (3.6B
    // active of 21B), so it answers about as fast as a 4B, in far more memory.
    id: 'gpt-oss-20b',
    label: 'gpt-oss 20B',
    file: 'gpt-oss-20b-MXFP4.gguf',
    url: `${HF}/gpt-oss-20b-GGUF/resolve/15dcfc7e7c608c6161507211ed43c5b590801b4b/gpt-oss-20b-MXFP4.gguf`,
    size: 12_109_566_624,
    sha256: '27cd6c432c7672cb812a92f611cf3ba7bbc35928262bb1e1253ff4ee6ae35901',
    contextSize: 16_384,
    tools: true,
    needsMemoryGb: 16,
  },
];

/**
 * The tools a Built-in model that calls tools is offered: Relay's few read
 * tools that answer most questions, and making issue drafts. All of them (about 30, 24 KB of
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
  // Drafts stay in Relay until the user publishes them, so any chat may make them.
  'create_issue_draft',
  // Pages in the user's browser (docs/plans/browser-bridge.md); calling a
  // page's tool only with Read & write, as for any model.
  'browser_tabs',
  'browser_page_tools',
  'browser_open',
  'browser_back',
  'browser_wait_for_user',
  'browser_page_call',
  'browser_wait_for_tools',
  'browser_screenshot',
  'browser_record_start',
  'browser_record_stop',
  'browser_video_start',
  'browser_video_stop',
];

/**
 * Whether a Built-in turn is offered tools. A skill never is: an issue's
 * has what it needs (main gathers the issue, its comments, fields and
 * epic, the worker its code), a general one gets its data read first
 * (`builtinPrefetch`), and a small model offered tools there tends to ask
 * for the issue instead of reading it. A question on a model that calls
 * tools well gets them, to look things up.
 */
export const builtinTurnTools = (
  model: Pick<BuiltinModel, 'tools'>,
  turn: { skill: boolean },
) => model.tools && !turn.skill;

/** A data tool main runs before a Built-in turn, its result put in the request. */
export interface Prefetch {
  name: string;
  input: Record<string, string>;
  /** What it is, as the request heads it. */
  label: string;
}

/** The weekday before `date` (YYYY-MM-DD): Friday on a Monday. */
export function lastWorkday(date: string) {
  const day = new Date(`${date}T12:00:00Z`);
  do day.setUTCDate(day.getUTCDate() - 1);
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6);
  return day.toISOString().slice(0, 10);
}

const addDay = (date: string, days: number) => {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
};

/**
 * What to read for a Built-in turn before asking the model, so it answers
 * from data rather than calling tools for it: each tagged issue Relay
 * doesn't hold (the first 3), and for a skill about no one issue (What's
 * blocked?, Timesheet gaps) the user's activity since the last workday (the
 * week for Weekly summary) and the issues assigned to them.
 */
export function builtinPrefetch(turn: {
  /** Tagged, but Relay doesn't hold them. */
  missing: readonly string[];
  skill: { builtIn?: string; scope: string } | null;
  issue: boolean;
  /** YYYY-MM-DD. */
  today: string;
}): Prefetch[] {
  const fetches: Prefetch[] = turn.missing.slice(0, 3).map((key) => ({
    name: 'get_issue',
    input: { key },
    label: `Issue ${key}`,
  }));
  if (turn.skill && !turn.issue && turn.skill.scope === 'general') {
    const from =
      turn.skill.builtIn === 'weekly-summary'
        ? addDay(turn.today, -7)
        : lastWorkday(turn.today);
    fetches.push(
      {
        name: 'get_activity',
        input: { from, to: addDay(turn.today, 1) },
        label: `What the user did, ${from} to ${turn.today}`,
      },
      {
        name: 'list_issues',
        input: { view: 'assigned' },
        label: 'The issues assigned to the user',
      },
    );
  }
  return fetches;
}

/** An embedding model's id (docs/plans/hybrid-search.md). */
export type EmbeddingModelId = 'bge-small-en-v1.5';

/**
 * A small embedding model for search by meaning (docs/plans/hybrid-search.md):
 * downloaded by the same manager as the chat models, run by product
 * knowledge's utility processes, never by main.
 */
export interface EmbeddingModel extends ModelFile {
  id: EmbeddingModelId;
  label: string;
  /** The vector's length. */
  dims: number;
  /** The tokens it reads at once; longer text is cut to fit. */
  contextSize: number;
  /** Put before a search's text (the model's retrieval instruction); passages get none. */
  queryPrefix: string;
  /**
   * The cosine similarity under which a passage isn't counted as near:
   * nearest-neighbour search always finds something, however unrelated.
   */
  minSimilarity: number;
}

/** What search by meaning offers. */
export const EMBEDDING_MODELS: readonly EmbeddingModel[] = [
  {
    // BAAI's bge-small-en v1.5 (MIT), 33M parameters, 384 dimensions:
    // small enough to read tens of thousands of passages on the CPU.
    // Size and SHA-256 from Hugging Face's LFS record at this commit.
    id: 'bge-small-en-v1.5',
    label: 'BGE small (English)',
    file: 'bge-small-en-v1.5-q8_0.gguf',
    url: `${HF}/bge-small-en-v1.5-Q8_0-GGUF/resolve/f2068edd9b54f2a369549ccc71f70ed273a2a801/bge-small-en-v1.5-q8_0.gguf`,
    size: 36_685_152,
    sha256: 'f046db1dc724cf4f6f0a0c5917e922823b73eb1d27b8f9a9c2797f7866974804',
    dims: 384,
    contextSize: 512,
    queryPrefix: 'Represent this sentence for searching relevant passages: ',
    minSimilarity: 0.55,
  },
];

/** The embedding model search by meaning uses. */
export const DEFAULT_EMBEDDING_MODEL: EmbeddingModelId = 'bge-small-en-v1.5';

export const embeddingModel = (id: string): EmbeddingModel | undefined =>
  EMBEDDING_MODELS.find((model) => model.id === id);

/** Every model file the download manager offers: chat models and embedding models. */
export type CatalogModelId = BuiltinModelId | EmbeddingModelId;
export const CATALOG_MODELS: readonly (BuiltinModel | EmbeddingModel)[] = [
  ...BUILTIN_MODELS,
  ...EMBEDDING_MODELS,
];
export const catalogModel = (id: string) =>
  CATALOG_MODELS.find((model) => model.id === id);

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

/** Store `assistant.models`: every catalog model's download, embedding models too. */
export type ModelDownloads = Record<CatalogModelId, ModelDownload>;

export const absentDownload = (
  model: Pick<ModelFile, 'size'>,
): ModelDownload => ({
  state: 'absent',
  received: 0,
  size: model.size,
  error: null,
});

/** Settings › Model's menu: each model with its download size. */
export const builtinModelOptions = () =>
  BUILTIN_MODELS.map((model) => ({
    value: model.id,
    label: `${model.label} · ${formatStorageSize(model.size)}${model.needsMemoryGb ? ` · needs ${model.needsMemoryGb} GB of memory` : ''}`,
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
