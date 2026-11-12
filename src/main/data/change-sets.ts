// Change sets in main (docs/plans/change-sets.md): proposing one (normalize,
// check against what its source may touch, mark likely duplicates, store),
// reading those waiting for review (query `changeSets`),
// applying the operations the user kept (each its own write, through the
// outbox; from a window one undo step) and dismissing it. Electron-free:
// features/change-sets.ts gives it its commands.

import { planBatchMove } from '../../shared/batch';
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
import { locateQuote, normalizeOps } from '../../shared/change-sets/normalize';
import { keysInText, markDuplicates } from '../../shared/change-sets/skill';
import { withText } from '../../shared/change-sets/text';
import type { CommandParams } from '../../shared/commands';
import type {
  ChangeSetCall,
  MutationParams,
} from '../../shared/data/mutations';
import { topics, type Topic } from '../../shared/data/topics';
import { fieldChange, sameName } from '../../shared/issue-choices';
import { issueKeyProject } from '../../shared/issue-key';
import { moveMissing } from '../../shared/move';
import { isDraftIssueKey } from '../../shared/new-issue';
import {
  decisionEpicOf,
  newDecisionId,
  type DecisionSource,
} from '../../shared/decisions';
import type { CommandBus } from '../core/commands';
import type { ChangeSetRepository } from '../db/change-sets';
import type { Write, WriteCall } from './mutations';
import { runQuery, type Queries } from './queries';

/** Kinds anything may propose now; notes to product knowledge aren't taken yet. */
export const PROPOSABLE: readonly ChangeOpKind[] = [
  'createIssue',
  'comment',
  'setField',
  'link',
  'addDecision',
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
}

/** How one op is written, or why it can't be. */
type Resolved = { call: WriteCall; draftKey?: string } | { error: string };

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export function createChangeSets(deps: ChangeSetDeps) {
  const { repo, write, queries, commands } = deps;
  const now = deps.now ?? Date.now;
  const changes = topics.changes();

  /** Whether the app holds the issue (a draft too). */
  const stored = (key: string) =>
    !!runQuery(queries, 'issueFields', { key }).data;

  /** Stored issues like a title, best first, for duplicates. */
  const like = (text: string) =>
    runQuery(queries, 'searchIssues', { text, limit: 5 }).data.map((hit) => ({
      key: hit.key,
      summary: hit.summary,
    }));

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

  /** A status by name: the move its workflow makes there, if it asks for nothing more. */
  const moveCall = async (key: string, name: string): Promise<Resolved> => {
    const fields = runQuery(queries, 'issueFields', { key }).data;
    if (!fields) return { error: `${key} isn’t stored.` };
    const read = await commands.run('issues.transitions', { key }, null);
    const moves =
      read?.state === 'ready' ? read.moves : (read?.state ?? 'failed');
    const [step] = planBatchMove(
      [{ key, status: fields.issue.status, moves }],
      { name },
    );
    if (step.do === 'already') return { error: `${key} is already ${name}.` };
    if (step.do === 'cannot') return { error: step.reason };
    const asks = await commands.run(
      'issues.moveAsks',
      { key, statusId: step.statusId },
      null,
    );
    if (asks?.state === 'gone') {
      return {
        error: 'Jira’s workflow no longer leads there from where it is',
      };
    }
    if (asks?.asks && moveMissing(asks.asks).length > 0) {
      return {
        error: `Moving ${key} to ${name} asks for more: change its status yourself.`,
      };
    }
    return {
      call: {
        mutation: 'issueTransition',
        params: { key, statusId: step.statusId },
      },
    };
  };

  /** The write an op makes, read against what the app holds now. */
  const resolve = async (op: ChangeOp): Promise<Resolved> => {
    switch (op.kind) {
      case 'comment':
        return {
          call: {
            mutation: 'issueCommentAdd',
            params: { key: op.issueKey, body: op.body },
          },
        };
      case 'link':
        return {
          call: {
            mutation: 'issueRelationAdd',
            params: {
              key: op.issueKey,
              otherKey: op.otherKey,
              type: op.type,
              side: 'outward',
            },
          },
        };
      case 'createIssue': {
        const options = await commands.run(
          'issues.createOptions',
          { projectKey: op.projectKey },
          null,
        );
        const types = options?.types ?? [];
        const type =
          types.find((t) => sameName(t.name, op.type)) ??
          types.find((t) => sameName(t.name, 'Task'));
        if (!type) {
          return { error: `No issue types known for ${op.projectKey}.` };
        }
        const key = await commands.run('issues.newDraftKey', undefined, null);
        if (!key) return { error: 'Relay gave no key for the draft.' };
        return {
          draftKey: key,
          call: {
            mutation: 'issueCreate',
            params: {
              key,
              projectKey: op.projectKey,
              type: { id: type.id, name: type.name },
              summary: op.summary,
              description: op.description ?? null,
              epicKey: op.epicKey ?? null,
            },
          },
        };
      }
      case 'setField': {
        if (op.field === 'status') {
          return moveCall(op.issueKey, String(op.value));
        }
        const details = runQuery(queries, 'issueDetails', {
          key: op.issueKey,
        }).data;
        if (!details) return { error: `${op.issueKey} isn’t stored.` };
        const versions =
          op.field === 'fixVersions' && op.value !== null
            ? ((
                await commands.run(
                  'issues.versionChoices',
                  { key: op.issueKey },
                  null,
                )
              )?.versions ?? [])
            : [];
        const change = fieldChange(details, op.field, op.value, {
          versions,
          who: (id) => id,
        });
        // `fieldChange` shaped the value as this field takes it.
        const params = {
          key: op.issueKey,
          field: op.field,
          value: change?.value ?? null,
        } as MutationParams<'issueSetField'>;
        return { call: { mutation: 'issueSetField', params } };
      }
      case 'addKnowledge':
        return { error: 'Product knowledge takes no notes yet.' };
      case 'addDecision': {
        if (!op.epicKey) return { error: `${op.issueKey} is in no epic.` };
        return {
          call: {
            mutation: 'decisionAdd',
            params: {
              id: newDecisionId(),
              epicKey: op.epicKey,
              text: op.text,
              source: decisionSource(op),
            },
          },
        };
      }
    }
  };

  /**
   * Where a proposed decision was made: the comment named, else the one
   * on its issue that holds its quote, else the issue; who and when then
   * come from that comment (`decisionAdd`).
   */
  const decisionSource = (
    op: Extract<ChangeOp, { kind: 'addDecision' }>,
  ): DecisionSource | null => {
    const issueKey = op.issueKey;
    if (!issueKey) return null;
    const comments =
      runQuery(queries, 'issueDetails', { key: issueKey }).data?.comments ?? [];
    const quote = op.evidence?.quote;
    const comment =
      comments.find((one) => one.id === op.commentId) ??
      (quote
        ? comments.find((one) => locateQuote(one.body, quote) !== null)
        : undefined);
    return comment
      ? { kind: 'comment', issueKey, commentId: comment.id }
      : { kind: 'issue', issueKey };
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
        resolved = { error: messageOf(error) };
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

/** The sets waiting for review, oldest first: query `changeSets`. */
export function createChangeSetQueries({
  repo,
}: {
  repo: Pick<ChangeSetRepository, 'pending'>;
}): Pick<Queries, 'changeSets'> {
  return {
    changeSets: () => ({ data: repo.pending(), syncedAt: null }),
  };
}
