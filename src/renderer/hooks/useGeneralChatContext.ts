import { useMemo } from 'react';
import {
  type ConversationDetail,
  mentionedEpics,
  mentionedKeys,
  scopeTarget,
  type ScopeTarget,
} from '../../shared/conversations';
import {
  useEpicsProgress,
  useIssuesDetails,
} from '../data/useAssistantContext';
import { useRuleRuns, useRules } from '../data/useRules';
import {
  contextRule,
  epicProgressRows,
  MENTIONED_MAX,
  mentionedRows,
} from '../view-models/assistantContext';
import { runCommand } from './useCommands';
import { useNow } from './useNow';

function openTarget(target: ScopeTarget) {
  switch (target.kind) {
    case 'myWork':
      return void runCommand('nav.myWork', undefined);
    case 'rule':
      return void runCommand('automation.edit', {
        kind: 'rule',
        id: target.id,
      });
  }
}

/**
 * What a chat's context lists: the issues it tags, then every other key
 * its answers name, newest answer first (the first few, the rest counted),
 * their epics with progress, and a rule chat's rule.
 */
export function useGeneralChatContext({
  conversation,
  messages,
}: ConversationDetail) {
  const { tags } = conversation;
  const allKeys = useMemo(
    () => mentionedKeys(messages).filter((key) => !tags.includes(key)),
    [messages, tags],
  );
  const keys = useMemo(() => allKeys.slice(0, MENTIONED_MAX), [allKeys]);
  const held = useMemo(() => [...tags, ...keys], [tags, keys]);
  const found = useIssuesDetails(held);
  const scope = conversation.scope;
  const epics = useMemo(() => mentionedEpics(found), [found]);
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
    tagged: mentionedRows(tags, found),
    mentioned: mentionedRows(keys, found),
    mentionedCount: allKeys.length,
    moreMentioned: allKeys.length - keys.length,
    epics: epicProgressRows(epics, progress),
  };
}
