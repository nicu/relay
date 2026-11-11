// Capture's main commands (docs/plans/capture.md): keep a fragment, and
// make things of it, each taking a capture's id and explicit targets so a
// click, ⌘K, MCP, a skill or a plugin runs them the same way. Writes go
// through the mutation registry (undo; a comment and a draft through the
// outbox), what was made rides in the same undo step. Electron-free: the
// clipboard and windows are the feature's (features/capture.ts).

import { randomUUID } from 'node:crypto';
import {
  captureComment,
  captureContext,
  captureDraft,
  captureKnowledgeId,
  captureProject,
  captureSkillIssue,
  captureTitle,
  captureWho,
  personName,
  readEmailHeaders,
  type Capture,
  type CaptureAction,
} from '../../shared/capture';
import type { CommandParams } from '../../shared/commands';
import { topics, type Topic } from '../../shared/data/topics';
import { sameName } from '../../shared/issue-choices';
import { isIssueKey } from '../../shared/issue-key';
import { redactSecrets } from '../../shared/knowledge/redact';
import type { SourceItem } from '../../shared/knowledge/types';
import type { CommandBus, CommandContext } from '../core/commands';
import type { StoreHub } from '../core/stores';
import type { Write, WriteAlso } from '../data/mutations';
import type { CaptureRepository } from '../db/captures';
import type { KnowledgeRepository } from '../db/knowledge';
import type { ErrorLog } from '../errors/log';

/** What the clipboard holds, as text and HTML ('' when it holds none). */
export interface CaptureClipboard {
  read(): Promise<{ text: string; html: string }>;
}

export interface CaptureCommandDeps {
  commands: Pick<CommandBus, 'handle' | 'run'>;
  stores: Pick<StoreHub, 'get'>;
  captures: CaptureRepository;
  /** Product knowledge's log, appended to by Save to knowledge. */
  knowledge: Pick<KnowledgeRepository, 'appendItems'>;
  write: Write;
  /** Announces what changed outside a write (the knowledge mark). */
  changed: (touched: Topic[]) => void;
  errors: Pick<ErrorLog, 'record'>;
  newId?: () => string;
  now?: () => number;
}

/** A new capture's id. */
export const newCaptureId = () => `cap-${randomUUID()}`;

/** Issue types a capture's draft never takes on its own. */
const NOT_A_DRAFT = /^(epic|sub-?task)$/i;

/** The capture, or an error a caller can read. */
function stored(captures: CaptureRepository, id: string): Capture {
  const capture = captures.get(id);
  if (!capture) throw new Error(`No capture ${id}: it was deleted.`);
  return capture;
}

/** A key as given, checked: `PAY-12`, a draft's `D-3`. */
function issueKey(key: string): string {
  const upper = key.trim().toUpperCase();
  if (!isIssueKey(upper)) throw new Error(`“${key}” is not an issue key.`);
  return upper;
}

/** The sender as product knowledge's identities name them. */
function authorOf(capture: Capture): SourceItem['author'] {
  const from = capture.meta.from;
  if (!from) return null;
  const address =
    /<([^>]+@[^>]+)>/.exec(from)?.[1] ??
    (from.includes('@') ? from.trim() : null);
  return address
    ? { kind: 'email', value: address.toLowerCase(), name: personName(from) }
    : null;
}

/** A capture as product knowledge's log keeps it (secrets redacted). */
export function knowledgeItem(capture: Capture): SourceItem {
  const body =
    capture.source === 'email'
      ? (readEmailHeaders(capture.text)?.body ?? capture.text)
      : capture.text;
  return {
    id: captureKnowledgeId(capture.id),
    source: 'capture',
    kind: 'capture',
    occurredAt: capture.createdAt,
    author: authorOf(capture),
    content: {
      captureId: capture.id,
      source: capture.source,
      title: captureTitle(capture),
      text: redactSecrets(body),
      who: captureWho(capture),
      issueKey: capture.issueKey,
      epicKey: capture.epicKey,
      projectKey: capture.projectKey,
    },
  };
}

export function registerCaptureCommands(deps: CaptureCommandDeps) {
  const { commands, captures, write } = deps;
  const now = deps.now ?? Date.now;
  const newId = deps.newId ?? newCaptureId;
  const record = (origin: CommandContext) => !!origin.window;

  /**
   * What was made, kept on the capture in the same step as the write: undo
   * takes it off again. A comment links an unlinked capture to its issue.
   */
  const made = (
    capture: Capture,
    action: CaptureAction,
    link?: string,
  ): WriteAlso => ({
    apply: () => {
      captures.setActions(capture.id, [...capture.actions, action]);
      if (link && !capture.issueKey) {
        captures.setContext(capture.id, {
          issueKey: link,
          epicKey: capture.epicKey,
          projectKey: capture.projectKey,
        });
      }
    },
    revert: () => {
      captures.setActions(capture.id, capture.actions);
      captures.setContext(capture.id, capture);
    },
    topics: [topics.captures(), topics.inbox()] as Topic[],
  });

  const create = (
    params: CommandParams<'capture.create'>,
    recorded: boolean,
  ): { id: string } | null => {
    const id = newId();
    write(
      'captureCreate',
      {
        id,
        ...(params.text !== undefined ? { text: params.text } : {}),
        ...(params.html !== undefined ? { html: params.html } : {}),
        ...(params.eml !== undefined ? { eml: params.eml } : {}),
        ...(params.issueKey ? { issueKey: params.issueKey } : {}),
      },
      { record: recorded },
    );
    return captures.get(id) ? { id } : null;
  };

  commands.handle('capture.create', (params, origin) =>
    create(params ?? {}, record(origin)),
  );

  commands.handle('capture.comment', ({ id, key }, origin) => {
    const capture = stored(captures, id);
    const target = issueKey(key);
    write(
      'issueCommentAdd',
      { key: target, body: captureComment(capture) },
      {
        record: record(origin),
        also: made(
          capture,
          { kind: 'comment', key: target, at: now() },
          target,
        ),
      },
    );
    return { key: target };
  });

  commands.handle('capture.newDraft', async (params, origin) => {
    const capture = stored(captures, params.id);
    const followed = deps.stores.get('projects.followed');
    const projectKey =
      params.projectKey?.trim().toUpperCase() ||
      captureProject(capture, followed);
    if (!projectKey) {
      throw new Error('Follow a project first: a draft needs one to go in.');
    }
    const options = await commands.run(
      'issues.createOptions',
      { projectKey },
      null,
    );
    const types = options?.types ?? [];
    const wanted = params.type?.trim();
    const type = wanted
      ? types.find((one) => sameName(one.name, wanted))
      : (types.find((one) => sameName(one.name, 'Task')) ??
        types.find((one) => !NOT_A_DRAFT.test(one.name)));
    if (!type) {
      throw new Error(
        wanted
          ? `${projectKey} has no type “${wanted}”.`
          : `No issue types known for ${projectKey}.`,
      );
    }
    const key = await commands.run('issues.newDraftKey', undefined, null);
    if (!key) throw new Error('Relay gave no key for the draft.');
    const draft = captureDraft(capture);
    const epic =
      params.epicKey?.trim().toUpperCase() ||
      (capture.epicKey && capture.epicKey.startsWith(`${projectKey}-`)
        ? capture.epicKey
        : null);
    write(
      'issueCreate',
      {
        key,
        projectKey,
        type: { id: type.id, name: type.name },
        summary: draft.summary,
        description: draft.description,
        assignToMe: false,
        epicKey: epic,
      },
      {
        record: record(origin),
        also: made(capture, { kind: 'draft', key, at: now() }),
      },
    );
    return { key };
  });

  commands.handle('capture.link', ({ id, key }, origin) => {
    stored(captures, id);
    write(
      'captureLink',
      { id, key: key === null ? null : issueKey(key) },
      { record: record(origin) },
    );
  });

  commands.handle('capture.delete', ({ ids }, origin) => {
    write('captureDelete', { ids }, { record: record(origin) });
  });

  commands.handle('capture.context', ({ id }) => {
    const capture = captures.get(id);
    return capture ? captureContext(capture) : null;
  });

  // A skill on the capture: its context block is the text the skill reads
  // (who, when, the issues named, then the words), so a change-set skill's
  // quotes are found in it. Runs as the window's own run would.
  commands.handle('capture.runSkill', async ({ id, skillId }, origin) => {
    const capture = captures.get(id);
    if (!capture) return null;
    const issueKey = captureSkillIssue(capture);
    const started = await commands.run(
      'assistant.runSkill',
      {
        skillId,
        text: captureContext(capture).prompt,
        ...(issueKey ? { issueKey } : {}),
      },
      origin.window,
    );
    return started ?? null;
  });

  // Appended to the log (a new version when it changed since), then indexed
  // in the background: search finds it once the index run is done.
  commands.handle('capture.saveToKnowledge', ({ id }) => {
    const capture = stored(captures, id);
    const item = knowledgeItem(capture);
    deps.knowledge.appendItems([item], now());
    if (!capture.actions.some((action) => action.kind === 'knowledge')) {
      captures.setActions(id, [
        ...capture.actions,
        { kind: 'knowledge', at: now() },
      ]);
      deps.changed([topics.captures(), topics.inbox()]);
    }
    void Promise.resolve()
      .then(() => commands.run('knowledge.reindex', undefined, null))
      .catch((error: unknown) =>
        deps.errors.record({
          source: 'capture',
          command: 'capture.saveToKnowledge',
          message: `Indexing the capture failed: ${error instanceof Error ? error.message : String(error)}`,
          ref: `capture:${id}`,
        }),
      );
    return { itemId: item.id };
  });

  return { create };
}
