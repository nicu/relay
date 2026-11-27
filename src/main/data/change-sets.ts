// Change sets in main (docs/plans/change-sets.md): proposing one (normalize,
// check against what its source may touch, mark likely duplicates, store),
// reading those waiting for review (query `changeSets`),
// applying the operations the user kept (each its own write, through the
// outbox; from a window one undo step) and dismissing it. Electron-free:
// features/change-sets.ts gives it its commands.

import {
  checkOps,
  opIssues,
  type ChangeScope,
} from '../../shared/change-sets/check';
import {
  newChangeSetId,
  type ChangeOp,
  type ChangeOpKind,
  type ChangeSet,
  type ChangeSetOutcome,
  type ProposeResult,
} from '../../shared/change-sets/model';
import { normalizeOps } from '../../shared/change-sets/normalize';
import { keysInText, markDuplicates } from '../../shared/change-sets/skill';
import { withText } from '../../shared/change-sets/text';
import type { CommandParams } from '../../shared/commands';
import type { ChangeSetCall } from '../../shared/data/mutations';
import { topics, type Topic } from '../../shared/data/topics';
import { issueKeyProject } from '../../shared/issue-key';
import { isDraftIssueKey } from '../../shared/new-issue';
import { decisionEpicOf } from '../../shared/decisions';
import { changeOpAction } from '../../shared/actions/from';
import { createActionResolver } from '../actions/resolve';
import type { CommandBus } from '../core/commands';
import type { ChangeSetRepository } from '../db/change-sets';
import type { Write, WriteCall } from './mutations';
import { runQuery, type Queries } from './queries';
import { errorMessage } from '../../shared/errors';

/** Kinds anything may propose now. */
export const PROPOSABLE: readonly ChangeOpKind[] = [
  'createIssue',
  'comment',
  'setField',
  'link',
  'addDecision',
  'attachCapture',
];

export interface ChangeSetDeps {
  repo: ChangeSetRepository;
  write: Write;
  queries: Queries;
  commands: Pick<CommandBus, 'run'>;
  /** The projects the user follows (`jira.projects`). */
  projects: () => readonly string[];
  changed: (touched: Topic[]) => void;
  now?: () => number;
  /** A capture's attachment writes (`captureAttachCalls`); none: captures can't be attached. */
  captureCalls?: (id: string, key: string) => WriteCall[];
}

/** How one op is written (a capture: one write per file), or why it can't be. */
type Resolved =
  | { call: WriteCall; draftKey?: string; more?: WriteCall[] }
  | { error: string };

export function createChangeSets(deps: ChangeSetDeps) {
  const { repo, write, queries, commands } = deps;
  const actions = createActionResolver({ queries, commands, now: deps.now });
  const now = deps.now ?? Date.now;
  const changes = topics.changes();

  /** Whether the app holds the issue (a draft too). */
  const stored = (key: string) =>
    !!runQuery(queries, 'issueFields', { key }).data;

  /** Stored issues like a title, best first, for duplicates. */
  const like = (text: string) =>
    runQuery(queries, 'searchIssues', { text, limit: 5 }).data.items.map(
      (hit) => ({
        key: hit.key,
        summary: hit.summary,
      }),
    );

  /**
   * What a proposal may touch: `known`, every stored issue its ops name;
   * `source`, the issue it ran on, those its text names and those named
   * in `issues` (what the model was shown), if stored.
   */
  const scopeOf = (
    ops: readonly ChangeOp[],
    params: CommandParams<'changes.propose'> & { issues?: readonly string[] },
  ): ChangeScope => {
    const named = new Set(ops.flatMap(opIssues));
    const allowed =
      params.scope === 'known'
        ? named
        : new Set(
            [
              params.source.issueKey,
              ...keysInText(params.sourceText),
              ...(params.issues ?? []),
            ].flatMap((key) => (key ? [key.toUpperCase()] : [])),
          );
    const issues = new Set(
      [...named].filter((key) => allowed.has(key) && stored(key)),
    );
    const projects = new Set(deps.projects());
    // The issue it ran on's project, even before the projects are read.
    if (params.source.issueKey && !isDraftIssueKey(params.source.issueKey)) {
      projects.add(issueKeyProject(params.source.issueKey));
    }
    return { kinds: PROPOSABLE, issues, projects };
  };

  /**
   * A decision's epic, from the issue it was made on (the one the set ran
   * on when it names none), never the proposer's word for it: an epic the
   * issue isn't in would widen what the set touches. Only with neither (an
   * MCP client naming an epic) is the epic its own target.
   */
  const withEpic = (op: ChangeOp, issueKey?: string): ChangeOp => {
    if (op.kind !== 'addDecision') return op;
    const key = op.issueKey ?? issueKey;
    if (!key) return op;
    const issue = runQuery(queries, 'issueFields', { key }).data?.issue;
    const { epicKey: _given, ...rest } = op;
    const epicKey = issue ? decisionEpicOf(issue) : null;
    return { ...rest, issueKey: key, ...(epicKey ? { epicKey } : {}) };
  };

  const propose = (
    params: CommandParams<'changes.propose'> & {
      /** Issues besides the source's own it may touch (those the model saw). */
      issues?: readonly string[];
    },
  ): ProposeResult => {
    const sourceText = params.sourceText?.trim() || undefined;
    const read = normalizeOps(params.ops, sourceText);
    const ops = read.ops.map((op) => withEpic(op, params.source.issueKey));
    const checked = checkOps(ops, scopeOf(ops, params));
    const rejected = [...read.rejected, ...checked.rejected];
    // Renumbered, so ids read op-1, op-2… as shown.
    const kept = markDuplicates(checked.ops, like).map((op, index) => ({
      ...op,
      id: `op-${index + 1}`,
    }));
    if (kept.length === 0) return { id: null, count: 0, ops: kept, rejected };
    const set: ChangeSet = {
      id: newChangeSetId(),
      source: params.source,
      ...(sourceText ? { sourceText } : {}),
      ops: kept,
      rejected,
      status: 'pending',
      createdAt: now(),
      decidedAt: null,
    };
    repo.create(set);
    deps.changed([changes]);
    return { id: set.id, count: kept.length, ops: kept, rejected };
  };

  /** The write an op makes, read against what the app holds now (the one executor's). */
  const resolve = async (op: ChangeOp): Promise<Resolved> => {
    // Several writes, one per file, all in the set's one undo step.
    if (op.kind === 'attachCapture') {
      if (!deps.captureCalls)
        return { error: 'Captures can’t be attached here.' };
      const [call, ...more] = deps.captureCalls(op.captureId, op.issueKey);
      return call ? { call, more } : { error: 'The capture has no files.' };
    }
    const resolved = await actions.resolve(changeOpAction(op), {
      ...(op.kind === 'addDecision' && op.epicKey
        ? { epicKey: op.epicKey }
        : {}),
      ...(op.evidence?.quote ? { quote: op.evidence.quote } : {}),
    });
    // Every op is one write, so a set's are one undo step.
    if ('command' in resolved) return { error: 'That change isn’t one write.' };
    return resolved;
  };

  /** The set if it still waits; otherwise a sentence the UI can show. */
  const waiting = (id: string) => {
    const set = repo.get(id);
    if (!set) throw new Error('These changes no longer exist.');
    if (set.status !== 'pending') {
      throw new Error(`These changes were already ${set.status}.`);
    }
    return set;
  };

  const apply = async (
    params: CommandParams<'changes.apply'>,
    record: boolean,
  ): Promise<ChangeSetOutcome> => {
    const set = waiting(params.id);
    const kept = params.opIds ? new Set(params.opIds) : null;
    const chosen = set.ops
      .filter((op) => !kept || kept.has(op.id))
      .map((op) => {
        const edit = params.edits?.[op.id];
        return edit === undefined ? op : withText(op, edit);
      });
    // Edits are checked as proposals are, on the issues the set already had.
    const checked = checkOps(chosen, {
      kinds: PROPOSABLE,
      issues: new Set(set.ops.flatMap(opIssues)),
      projects: new Set(
        set.ops.flatMap((op) =>
          op.kind === 'createIssue' ? [op.projectKey] : [],
        ),
      ),
    });
    const refused = checked.rejected.map(({ op, reason }) => ({
      opId: (op as ChangeOp).id,
      error: reason,
    }));
    const calls: ChangeSetCall[] = [];
    for (const op of checked.ops) {
      let resolved: Resolved;
      try {
        resolved = await resolve(op);
      } catch (error) {
        resolved = { error: errorMessage(error) };
      }
      if ('error' in resolved) {
        refused.push({ opId: op.id, error: resolved.error });
      } else {
        calls.push({
          opId: op.id,
          // `resolve` never makes a change set's own write.
          mutation: resolved.call.mutation as ChangeSetCall['mutation'],
          params: resolved.call.params,
          ...(resolved.draftKey ? { draftKey: resolved.draftKey } : {}),
        });
        for (const more of resolved.more ?? [])
          calls.push({
            opId: op.id,
            mutation: more.mutation as ChangeSetCall['mutation'],
            params: more.params,
          });
      }
    }
    write('changeSetApply', { id: set.id, calls, refused }, { record });
    const after = repo.get(set.id);
    return (
      after?.outcome ?? { applied: [], unchanged: [], refused, created: {} }
    );
  };

  const dismiss = (id: string, record: boolean) => {
    write('changeSetDismiss', { id }, { record });
  };

  return { propose, apply, dismiss, get: (id: string) => repo.get(id) };
}

export type ChangeSets = ReturnType<typeof createChangeSets>;
