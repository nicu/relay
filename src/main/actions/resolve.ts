// The one executor's first half (docs/actions.md): an action read against
// what the app holds now, as the write it makes (a mutation, so several go
// as one undo step) or the main command that does it. A value the target
// doesn't allow is refused, naming those it allows. Change sets, rules'
// Jira actions, playbook steps and `actions.run` all resolve here.

import type { Action } from '../../shared/actions';
import { planBatchMove } from '../../shared/batch';
import {
  CHANGE_FIELDS,
  type ChangeField,
} from '../../shared/change-sets/model';
import { locateQuote } from '../../shared/change-sets/normalize';
import type { CommandId, CommandParams } from '../../shared/commands';
import type { MutationParams } from '../../shared/data/mutations';
import { newDecisionId, type DecisionSource } from '../../shared/decisions';
import { fieldChange, sameName } from '../../shared/issue-choices';
import { moveMissing } from '../../shared/move';
import { ruleFieldValue } from '../../shared/rules/actions';
import type { CommandBus } from '../core/commands';
import type { WriteCall } from '../data/mutations';
import { runQuery, type Queries } from '../data/queries';

/** A command an action runs, by id, with its params. */
export interface ActionCommand {
  id: CommandId;
  params: unknown;
}

export type Resolved =
  | { call: WriteCall; draftKey?: string }
  | { command: ActionCommand }
  | { error: string };

export interface ActionResolverDeps {
  queries: Queries;
  commands: Pick<CommandBus, 'run'>;
  now?: () => number;
}

const listed = (names: readonly string[]) =>
  names.length ? names.join(', ') : 'none';

export function createActionResolver(deps: ActionResolverDeps) {
  const { queries, commands } = deps;
  const now = deps.now ?? Date.now;
  const fieldsOf = (key: string) =>
    runQuery(queries, 'issueFields', { key }).data;

  /** A status by id or name: the move its workflow makes there, if it asks for nothing more. */
  const move = async (
    key: string,
    to: { id?: string; name?: string },
  ): Promise<Resolved> => {
    const fields = fieldsOf(key);
    if (!fields) return { error: `${key} isn’t stored.` };
    const name =
      to.name ??
      fields.statusChoices.find((one) => one.id === to.id)?.name ??
      to.id ??
      '';
    const read = await commands.run('issues.transitions', { key }, null);
    const moves =
      read?.state === 'ready' ? read.moves : (read?.state ?? 'failed');
    const [step] = planBatchMove(
      [{ key, status: fields.issue.status, moves }],
      { name },
    );
    if (step.do === 'already') return { error: `${key} is already ${name}.` };
    if (step.do === 'cannot') {
      const allowed = fields.statusChoices
        .filter((one) => one.id !== fields.issue.status.id)
        .map((one) => one.name);
      return {
        error: `${step.reason} It can move to: ${listed(allowed)}.`,
      };
    }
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

  /** A field by an id the app edits (`fixVersions`), else by the name a rule writes (`Priority`). */
  const setField = async (
    key: string,
    field: string,
    value: string | string[] | number | null,
  ): Promise<Resolved> => {
    if (field === 'status') {
      return value
        ? move(key, { name: String(value) })
        : { error: 'A status is needed.' };
    }
    if (CHANGE_FIELDS.includes(field as ChangeField)) {
      const details = runQuery(queries, 'issueDetails', { key }).data;
      if (!details) return { error: `${key} isn’t stored.` };
      const versions =
        field === 'fixVersions' && value !== null
          ? ((await commands.run('issues.versionChoices', { key }, null))
              ?.versions ?? [])
          : [];
      const change = fieldChange(
        details,
        field as Exclude<ChangeField, 'status'>,
        value,
        {
          versions,
          who: (id) => id,
        },
      );
      // `fieldChange` shaped the value as this field takes it.
      const params = {
        key,
        field,
        value: change?.value ?? null,
      } as MutationParams<'issueSetField'>;
      return { call: { mutation: 'issueSetField', params } };
    }
    const fields = fieldsOf(key);
    if (!fields) return { error: `${key} isn’t stored.` };
    try {
      const set = ruleFieldValue(
        field,
        value === null ? '' : String(value),
        fields,
      );
      return {
        call: {
          mutation: 'issueSetField',
          params: { key, ...set } as MutationParams<'issueSetField'>,
        },
      };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  };

  /** A fix version by name, or the next unreleased; the ones it has kept. */
  const addToRelease = async (
    key: string,
    version: string,
  ): Promise<Resolved> => {
    const fields = fieldsOf(key);
    if (!fields) return { error: `${key} isn’t stored.` };
    const { versions } = (await commands.run(
      'issues.versionChoices',
      { key },
      null,
    )) ?? { versions: [] };
    const next = version === 'next_unreleased';
    // Jira lists unreleased versions oldest first: the next is the first.
    const target = next
      ? versions.find((one) => one.unreleased)
      : versions.find((one) => one.name === version);
    if (!target) {
      return {
        error: next
          ? `${key}'s project has no unreleased version.`
          : `${key}'s project has no version ${version}; it has: ${listed(versions.map((one) => one.name))}.`,
      };
    }
    const kept = versions.filter(
      (one) => one.id !== target.id && fields.fixVersions.includes(one.name),
    );
    return {
      call: {
        mutation: 'issueSetField',
        params: {
          key,
          field: 'fixVersions',
          value: [...kept, target].map((one) => one.id),
        },
      },
    };
  };

  const createIssue = async (
    action: Extract<Action, { kind: 'createIssue' }>,
  ): Promise<Resolved> => {
    const options = await commands.run(
      'issues.createOptions',
      { projectKey: action.projectKey },
      null,
    );
    const types = options?.types ?? [];
    const type =
      types.find((t) => sameName(t.name, action.type)) ??
      types.find((t) => sameName(t.name, 'Task'));
    if (!type) {
      return { error: `No issue types known for ${action.projectKey}.` };
    }
    const key = await commands.run('issues.newDraftKey', undefined, null);
    if (!key) return { error: 'Relay gave no key for the draft.' };
    return {
      draftKey: key,
      call: {
        mutation: 'issueCreate',
        params: {
          key,
          projectKey: action.projectKey,
          type: { id: type.id, name: type.name },
          summary: action.summary,
          description: action.description ?? null,
          epicKey: action.epicKey ?? null,
        },
      },
    };
  };

  /**
   * Where a decision was made: the comment named, else the one on its
   * issue that holds `quote`, else the issue.
   */
  const decisionSource = (
    key: string | undefined,
    commentId: string | undefined,
    quote: string | undefined,
  ): DecisionSource | null => {
    if (!key) return null;
    const comments =
      runQuery(queries, 'issueDetails', { key }).data?.comments ?? [];
    const comment =
      comments.find((one) => one.id === commentId) ??
      (quote
        ? comments.find((one) => locateQuote(one.body, quote) !== null)
        : undefined);
    return comment
      ? { kind: 'comment', issueKey: key, commentId: comment.id }
      : { kind: 'issue', issueKey: key };
  };

  const command = <K extends CommandId>(
    id: K,
    params: CommandParams<K>,
  ): Resolved => ({ command: { id, params } });

  /**
   * The write or command an action makes. `epicKey` and `quote`: a
   * decision's epic and the words it was decided in, when the proposer
   * knows them.
   */
  const resolve = async (
    action: Action,
    extra: { epicKey?: string; quote?: string } = {},
  ): Promise<Resolved> => {
    switch (action.kind) {
      case 'move':
        return move(action.key, action.to);
      case 'assign': {
        if (action.to === 'me')
          return command('issues.assignToMe', { key: action.key });
        return {
          call: {
            mutation: 'issueAssign',
            params: { key: action.key, accountId: action.to?.id ?? null },
          },
        };
      }
      case 'comment':
        return {
          call: {
            mutation: 'issueCommentAdd',
            params: { key: action.key, body: action.body },
          },
        };
      case 'setField':
        return setField(action.key, action.field, action.value);
      case 'addToRelease':
        return addToRelease(action.key, action.version);
      case 'link':
        return {
          call: {
            mutation: 'issueRelationAdd',
            params: {
              key: action.key,
              otherKey: action.to,
              type: action.type,
              side: 'outward',
            },
          },
        };
      case 'logTime':
        return {
          call: {
            mutation: 'worklogAdd',
            params: {
              key: action.key,
              startedAt: action.startedAt ?? now() - action.seconds * 1000,
              seconds: action.seconds,
              ...(action.comment ? { comment: action.comment } : {}),
            },
          },
        };
      case 'startTimer':
        return command('timers.start', {
          key: action.key,
          source: 'playbook',
          from: 'playbook',
        });
      case 'stopTimer':
        return command('timers.stop', { key: action.key });
      case 'createIssue':
        return createIssue(action);
      case 'runSkill':
        return command('assistant.runSkill', {
          skillId: action.skillId,
          issueKey: action.key,
        });
      case 'openIn':
        return command('agents.open', {
          target: action.target as CommandParams<'agents.open'>['target'],
          tags: [action.key],
        });
      case 'runPlaybook':
        return command('playbooks.run', {
          id: action.playbookId,
          keys: [action.key],
        });
      case 'attachCapture':
        return command('captures.attach', {
          id: action.capture,
          key: action.key,
        });
      case 'addDecision': {
        const epicKey = extra.epicKey;
        if (!epicKey)
          return { error: `${action.key ?? 'The decision'} is in no epic.` };
        return {
          call: {
            mutation: 'decisionAdd',
            params: {
              id: newDecisionId(),
              epicKey,
              text: action.text,
              source: decisionSource(action.key, action.commentId, extra.quote),
            },
          },
        };
      }
    }
  };

  return { resolve };
}

export type ActionResolver = ReturnType<typeof createActionResolver>;
