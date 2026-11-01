import { useMemo } from 'react';
import type { ConversationDetail } from '../../shared/conversations';
import {
  useEpicsProgress,
  useIssuesDetails,
} from '../data/useAssistantContext';
import { useRuleRuns, useRules } from '../data/useRules';
import {
  contextRule,
  epicProgressRows,
  MENTIONED_MAX,
  mentionedEpics,
  mentionedRows,
  scopeTarget,
  type ScopeTarget,
} from '../view/assistantContextShape';
import { mentionedKeys } from '../view/assistantPageShape';
import { runCommand } from './useCommands';
import { useNow } from './useNow';

function openTarget(target: ScopeTarget) {
  switch (target.kind) {
    case 'issue':
      return void runCommand('issue.open', { key: target.key });
    case 'myWork':
      return void runCommand('nav.myWork', undefined);
    case 'rule':
      return void runCommand('rules.edit', { id: target.id });
  }
}

/**
 * What a general chat's context lists: every key its answers name, newest
 * answer first (the first few, the rest counted), their epics with
 * progress, and a rule chat's rule.
 */
export function useGeneralChatContext({
  conversation,
  messages,
}: ConversationDetail) {
  const allKeys = useMemo(() => mentionedKeys(messages), [messages]);
  const keys = useMemo(() => allKeys.slice(0, MENTIONED_MAX), [allKeys]);
  const found = useIssuesDetails(keys);
  const scope = conversation.scope;
  const epics = useMemo(() => mentionedEpics(scope, found), [scope, found]);
  const epicKeys = useMemo(() => epics.map((epic) => epic.key), [epics]);
  const progress = useEpicsProgress(epicKeys);

  const rule = useRules().data?.rules.find(
    (entry) => scope?.kind === 'rule' && entry.rule.id === scope.id,
  )?.rule;
  const lastRun = useRuleRuns(scope?.kind === 'rule' ? scope.id : '').data?.[0];
  const now = useNow(60_000);
  const target = scopeTarget(scope);

  return {
    scope,
    /** What the toolbar's Open opens, if anything. */
    open: target && (() => openTarget(target)),
    rule,
    ruleCard: rule && contextRule(rule, lastRun?.at, now),
    mentioned: mentionedRows(keys, found),
    mentionedCount: allKeys.length,
    moreMentioned: allKeys.length - keys.length,
    epics: epicProgressRows(epics, progress),
  };
}
